import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

function loadMathModule(mathPath) {
  const code = fs.readFileSync(mathPath, "utf8");
  const plugin = {
    ensurePlotSeries(plot) {
      return plot?.series || [];
    },
    getSeriesById(plot, sid) {
      return plot?.series?.find((s) => s.id === sid) || plot?.series?.[0] || null;
    }
  };
  const sandbox = {
    ZotMeasurePlugin: plugin,
    TOOL_LABELS: { scale: "Scale Bar", calibX: "Cal X", calibY: "Cal Y", calibY2: "Cal Y2", calibPolar: "Polar" },
    Math,
    Number,
    Array,
    Object,
    String,
    Boolean,
    Infinity,
    NaN,
    isFinite
  };
  vm.runInNewContext(code, sandbox, { filename: mathPath });
  return plugin;
}

const DEFAULT_MATH_PATH = path.resolve(import.meta.dirname, "..", "modules", "math.js");
const mathPath = process.env.MATH_JS_PATH || DEFAULT_MATH_PATH;
const P = loadMathModule(mathPath);

const CFG = {
  decimalPlaces: 3,
  showDeltaXY: true,
  showAngle: true,
  showPdfPoints: false,
  aucBaseline: 0
};

test("solveLinearSystem solves 2x2 and returns null for singular matrix", () => {
  const sol = P.solveLinearSystem([[2, 1], [1, 3]], [5, 5]);
  assert.ok(Math.abs(sol[0] - 2) < 1e-9);
  assert.ok(Math.abs(sol[1] - 1) < 1e-9);
  assert.equal(P.solveLinearSystem([[1, 2], [2, 4]], [3, 6]), null);
});

test("fitCircle3Points fits known circle and rejects collinear points", () => {
  // Circle centered at (3, -2) with radius 5: (8,-2), (3,3), (-2,-2)
  const fit = P.fitCircle3Points([8, -2], [3, 3], [-2, -2]);
  assert.ok(Math.abs(fit.cx - 3) < 1e-9);
  assert.ok(Math.abs(fit.cy + 2) < 1e-9);
  assert.ok(Math.abs(fit.r - 5) < 1e-9);
  assert.equal(P.fitCircle3Points([0, 0], [1, 1], [2, 2]), null);
});

test("mapPointToPlotXY handles linear, log10, ln, skewed affine, and dual-Y", () => {
  const cal = {
    xAxis: { p1: [0, 0], p2: [100, 0], v1: 1, v2: 100, unit: "Hz", mode: "log" },
    yAxis: { p1: [0, 0], p2: [0, 100], v1: 0, v2: 10, unit: "V", mode: "linear" },
    y2Axis: { p1: [100, 0], p2: [100, 100], v1: 1, v2: Math.E * Math.E, unit: "A", mode: "ln" }
  };
  const mid = P.mapPointToPlotXY([50, 50], cal, "y1");
  assert.ok(Math.abs(mid.x - 10) < 1e-9);
  assert.ok(Math.abs(mid.y - 5) < 1e-9);

  const midY2 = P.mapPointToPlotXY([50, 50], cal, "y2");
  assert.ok(Math.abs(midY2.y - Math.E) < 1e-9);
  assert.equal(midY2.yUnit, "A");
});

test("computePolygonArea and computeShoelaceArea compute exact areas", () => {
  const rect = [[0, 0], [4, 0], [4, 3], [0, 3]];
  assert.equal(P.computeShoelaceArea(rect), 12);
  const cal = {
    xAxis: { p1: [0, 0], p2: [10, 0], v1: 0, v2: 20, unit: "s", mode: "linear" },
    yAxis: { p1: [0, 0], p2: [0, 10], v1: 0, v2: 30, unit: "m", mode: "linear" }
  };
  const poly = P.computePolygonArea(rect, cal, CFG);
  assert.ok(Math.abs(poly.areaVal - (8 * 9)) < 1e-9);
  assert.equal(poly.areaUnit, "s·m");
});

test("computeCurveAUC and computeSeriesStats enable AUC only when baseline is present", () => {
  const cal = {
    xAxis: { p1: [0, 0], p2: [10, 0], v1: 0, v2: 10, unit: "s", mode: "linear" },
    yAxis: { p1: [0, 0], p2: [0, 10], v1: 0, v2: 10, unit: "m", mode: "linear" }
  };
  // No baseline -> AUC disabled
  assert.equal(P.computeCurveAUC([[0, 0], [2, 4], [4, 4]], cal, CFG), null);

  const plot = {
    calibration: cal,
    series: [{ id: 1, name: "S1", color: "#000" }],
    activeSeriesId: 1,
    measurements: [
      { id: 1, type: "point", seriesId: 1, points: [[0, 1]] },
      { id: 2, type: "point", seriesId: 1, points: [[2, 5]] },
      { id: 3, type: "point", seriesId: 1, points: [[4, 9]] }
    ]
  };
  const statsNoBase = P.computeSeriesStats(plot, 1, CFG);
  assert.equal(statsNoBase.n, 3);
  assert.ok(Math.abs(statsNoBase.slope - 2) < 1e-9);
  assert.ok(Math.abs(statsNoBase.intercept - 1) < 1e-9);
  assert.ok(Math.abs(statsNoBase.r2 - 1) < 1e-9);
  assert.ok(Number.isNaN(statsNoBase.auc));

  // Flat baseline y = 0 -> exact expected AUC
  const calFlat = { ...cal, baseline: { points: [[0, 0], [4, 0]] } };
  const auc = P.computeCurveAUC([[0, 0], [2, 4], [4, 4]], calFlat, CFG);
  assert.ok(Math.abs(auc.aucVal - 12) < 1e-9);
  assert.equal(auc.aucUnit, "s·m");

  const statsWithBase = P.computeSeriesStats({ ...plot, calibration: calFlat }, 1, CFG);
  assert.ok(Math.abs(statsWithBase.auc - 20) < 1e-9);
});

test("computeCurveAUC projects onto curved baselines (Option A overlap) across calibration modes", () => {
  const linCal = {
    xAxis: { p1: [0, 0], p2: [10, 0], v1: 0, v2: 10, unit: "s", mode: "linear" },
    yAxis: { p1: [0, 0], p2: [0, 10], v1: 0, v2: 10, unit: "V", mode: "linear" },
    // Piecewise baseline: (0,0) -> (2,2) -> (4,0)
    baseline: { points: [[0, 0], [2, 2], [4, 0]] }
  };
  // Curve y = 4 across x in [0, 4]: total under y=4 is 16; under baseline triangle is 4 => 12
  const curved = P.computeCurveAUC([[0, 4], [4, 4]], linCal, CFG);
  assert.ok(Math.abs(curved.aucVal - 12) < 1e-9);

  // Monotonic right-to-left curve gives same positive sign
  const rtl = P.computeCurveAUC([[4, 4], [0, 4]], linCal, CFG);
  assert.ok(Math.abs(rtl.aucVal - 12) < 1e-9);

  // Option A overlap clipping: curve extends past baseline [-2, 6] => still integrates only [0, 4] => 12
  const extended = P.computeCurveAUC([[-2, 4], [6, 4]], linCal, CFG);
  assert.ok(Math.abs(extended.aucVal - 12) < 1e-9);

  // Below baseline gives negative AUC
  const below = P.computeCurveAUC([[0, 0], [4, 0]], linCal, CFG);
  assert.ok(Math.abs(below.aucVal + 4) < 1e-9);

  // Scale Bar only (unitsPerPt = 2 => area factor 4)
  const sbCal = {
    scaleBar: { p1: [0, 0], p2: [1, 0], knownLength: 2, unit: "um", unitsPerPt: 2 },
    baseline: { points: [[0, 0], [4, 0]] }
  };
  const sbAuc = P.computeCurveAUC([[0, 3], [4, 3]], sbCal, CFG);
  assert.ok(Math.abs(sbAuc.aucVal - 48) < 1e-9);
  assert.equal(sbAuc.aucUnit, "um²");

  // Polar: constant r=4 curve over r=2 baseline across theta=[0, pi/2] => 0.5*(16-4)*(pi/2) = 3*pi
  const polarCal = {
    polar: { center: [0, 0], refPt: [10, 0], rMax: 10, unit: "m", angleUnit: "deg", refAngle: 0, unitsPerPt: 1 },
    baseline: { points: [[2, 0], [0, 2]] }
  };
  const polarPts = [];
  for (let i = 0; i <= 16; i++) {
    const a = (i / 16) * (Math.PI / 2);
    polarPts.push([4 * Math.cos(a), 4 * Math.sin(a)]);
  }
  const polarBase = [];
  for (let i = 0; i <= 16; i++) {
    const a = (i / 16) * (Math.PI / 2);
    polarBase.push([2 * Math.cos(a), 2 * Math.sin(a)]);
  }
  polarCal.baseline.points = polarBase;
  const polAuc = P.computeCurveAUC(polarPts, polarCal, CFG);
  assert.ok(Math.abs(polAuc.aucVal - 3 * Math.PI) < 0.05, `Expected ~${3 * Math.PI}, got ${polAuc?.aucVal}`);
  assert.equal(polAuc.aucUnit, "m²");

  // Log10 XY + baseline: straight PDF line from (0,0)->(2,2) mapped to x=1..100, y=1..100 (so y=x)
  // Minus flat baseline y=1 across x=1..100 => int_1^100 (x - 1) dx = (10000-1)/2 - 99 = 4900.5
  const logCal = {
    xAxis: { p1: [0, 0], p2: [2, 0], v1: 1, v2: 100, unit: "Hz", mode: "log" },
    yAxis: { p1: [0, 0], p2: [0, 2], v1: 1, v2: 100, unit: "mV", mode: "log" },
    baseline: { points: [[0, 0], [2, 0]] }
  };
  const logAuc = P.computeCurveAUC([[0, 0], [2, 2]], logCal, CFG);
  assert.ok(Math.abs(logAuc.aucVal - 4900.5) < 5, `Expected ~4900.5, got ${logAuc?.aucVal}`);

  // Ternary + baseline returns null
  const ternCal = {
    ternary: { vertices: [[0, 0], [10, 0], [5, 10]], labels: ["A", "B", "C"], scale: 100 },
    baseline: { points: [[0, 0], [10, 0]] }
  };
  assert.equal(P.computeCurveAUC([[1, 1], [9, 1]], ternCal, CFG), null);
});

test("formatCursorReadout wraps polar angles to [0, 2pi) and computes ternary coordinates", () => {
  const polarCal = {
    polar: { center: [0, 0], refPt: [0, -10], rMax: 10, unit: "m", angleUnit: "deg", refAngle: -Math.PI / 2, unitsPerPt: 1 }
  };
  const out = P.formatCursorReadout([0, -5], polarCal, CFG);
  assert.ok(out.includes("θ=0°"), `Expected θ=0° in ${out}`);

  const ternCal = {
    ternary: { vertices: [[0, 0], [10, 0], [0, 10]], labels: ["A", "B", "C"], scale: 100 }
  };
  const tOut = P.formatCursorReadout([5, 0], ternCal, CFG);
  assert.ok(tOut.includes("A=50") && tOut.includes("B=50") && tOut.includes("C=0"), tOut);

  const scaleCal = {
    scaleBar: { p1: [10, 20], p2: [110, 20], knownLength: 50, unit: "um", unitsPerPt: 0.5 }
  };
  const sOut = P.formatCursorReadout([30, 60], scaleCal, CFG);
  assert.equal(sOut, "(10 um, 20 um)");

  const xyCal = {
    xAxis: { p1: [0, 0], p2: [10, 0], v1: 0, v2: 100, unit: "s", mode: "linear" },
    yAxis: { p1: [0, 0], p2: [0, 10], v1: 0, v2: 50, unit: "V", mode: "linear" }
  };
  assert.equal(P.formatCursorReadout([5, 5], xyCal, CFG), "(50 s, 25 V)");

  const y2OnlyCal = {
    y2Axis: { p1: [0, 0], p2: [0, 10], v1: 0, v2: 200, unit: "mA", mode: "linear" }
  };
  assert.equal(P.formatCursorReadout([3, 5], y2OnlyCal, CFG, "y1"), "(3 pt, 100 mA) [Y2]");

  const homCal = {
    homography: {
      H: [2, 0, 0, 0, 3, 0, 0, 0],
      srcPts: [[0, 0], [1, 0], [1, 1], [0, 1]],
      dstPts: [[0, 0], [2, 0], [2, 3], [0, 3]],
      xUnit: "cm",
      yUnit: "mm"
    }
  };
  assert.equal(P.formatCursorReadout([4, 5], homCal, CFG), "(8 cm, 15 mm)");
});

test("computeMeasurementInfo propagates y2Axis to line and polyline measurements", () => {
  const cal = {
    xAxis: { p1: [0, 0], p2: [10, 0], v1: 0, v2: 10, unit: "s", mode: "linear" },
    yAxis: { p1: [0, 0], p2: [0, 10], v1: 0, v2: 10, unit: "V", mode: "linear" },
    y2Axis: { p1: [10, 0], p2: [10, 10], v1: 0, v2: 100, unit: "mA", mode: "linear" }
  };
  const lineInfo = P.computeMeasurementInfo(
    { id: 1, pageIndex: 0, type: "line", yAxis: "y2", points: [[0, 0], [0, 5]] },
    cal,
    CFG
  );
  assert.ok(lineInfo.dyStr.includes("50 mA"), `Expected 50 mA in ${lineInfo.dyStr}`);
});

test("plotXYToPdfPoint inverts mapPointToPlotXY for linear and log axes", () => {
  const cal = {
    xAxis: { p1: [10, 20], p2: [110, 20], v1: 1, v2: 100, unit: "Hz", mode: "log" },
    yAxis: { p1: [10, 20], p2: [10, 120], v1: 0, v2: 50, unit: "V", mode: "linear" }
  };
  const pdf = P.plotXYToPdfPoint(10, 25, cal, "y1");
  assert.ok(Math.abs(pdf[0] - 60) < 1e-9);
  assert.ok(Math.abs(pdf[1] - 70) < 1e-9);
});

test("computeMeasurementInfo uses y2Axis for circle measurements when m.yAxis is y2", () => {
  const cal = {
    xAxis: { p1: [0, 0], p2: [10, 0], v1: 0, v2: 10, unit: "m", mode: "linear" },
    yAxis: { p1: [0, 0], p2: [0, 10], v1: 0, v2: 10, unit: "V", mode: "linear" },
    y2Axis: { p1: [10, 0], p2: [10, 10], v1: 0, v2: 10, unit: "m", mode: "linear" }
  };
  const info = P.computeMeasurementInfo(
    { id: 1, pageIndex: 0, type: "circle", yAxis: "y2", points: [[5, 0], [0, 5], [-5, 0]] },
    cal,
    CFG
  );
  assert.ok(info.shortLabel.includes("r=5 m"), `Expected r=5 m in ${info.shortLabel}`);
  assert.ok(info.shortLabel.includes("m²"), `Expected m² in ${info.shortLabel}`);
});

test("formatCalibrationSummary formats xAxis ln mode", () => {
  const cal = {
    xAxis: { p1: [0, 0], p2: [10, 0], v1: 1, v2: 10, unit: "s", mode: "ln" },
    yAxis: { p1: [0, 0], p2: [0, 10], v1: 0, v2: 5, unit: "V", mode: "linear" }
  };
  const summary = P.formatCalibrationSummary(cal);
  assert.ok(summary.includes("X:1→10 s(ln)"), `Expected X:1→10 s(ln) in ${summary}`);
  assert.ok(summary.includes("Y:0→5 V"), `Expected Y:0→5 V in ${summary}`);
});

test("getClosedPolylinePoints closes open ring without mutating input", () => {
  const pts = [[0, 0], [10, 0], [10, 10]];
  const closed = P.getClosedPolylinePoints(pts, true);
  assert.equal(pts.length, 3);
  assert.equal(closed.length, 4);
  assert.deepEqual(Array.from(closed[3]), [0, 0]);
  const already = P.getClosedPolylinePoints([[0, 0], [10, 0], [10, 10], [0, 0]], true);
  assert.equal(already.length, 4);
});

test("computeAngleArc computes wrapped arc geometry and skips tiny segments", () => {
  const arc = P.computeAngleArc([10, 0], [0, 0], [0, 10], 24, 2);
  assert.ok(arc);
  assert.ok(Math.abs(arc.rArc - 4.5) < 1e-9);
  assert.ok(Math.abs(arc.diff - Math.PI / 2) < 1e-9);
  assert.equal(P.computeAngleArc([1, 0], [0, 0], [0, 1], 24, 2), null);
});

test("pointToSegmentDist computes perpendicular and endpoint distances", () => {
  assert.ok(Math.abs(P.pointToSegmentDist([5, 3], [0, 0], [10, 0]) - 3) < 1e-9);
  assert.ok(Math.abs(P.pointToSegmentDist([-3, 4], [0, 0], [10, 0]) - 5) < 1e-9);
  assert.ok(Math.abs(P.pointToSegmentDist([2, 2], [2, 2], [2, 2]) - 0) < 1e-9);
});

test("applyAxisLinkTransform and invertAxisLinkTransform round-trip identity, linear, and reciprocal", () => {
  const idTr = P.normalizeAxisTransform({ type: "identity" });
  assert.equal(P.applyAxisLinkTransform(42, idTr), 42);
  assert.equal(P.invertAxisLinkTransform(42, idTr), 42);

  const linTr = P.normalizeAxisTransform({ type: "linear", a: 60, b: 10 });
  const vLin = P.applyAxisLinkTransform(2.5, linTr);
  assert.ok(Math.abs(vLin - 160) < 1e-9);
  assert.ok(Math.abs(P.invertAxisLinkTransform(vLin, linTr) - 2.5) < 1e-9);
  assert.equal(P.normalizeAxisTransform({ type: "linear", a: 0, b: 5 }), null);

  const recTr = P.normalizeAxisTransform({ type: "reciprocal", c: 1240 });
  const vRec = P.applyAxisLinkTransform(500, recTr);
  assert.ok(Math.abs(vRec - 2.48) < 1e-9);
  assert.ok(Math.abs(P.invertAxisLinkTransform(vRec, recTr) - 500) < 1e-9);
  assert.ok(Number.isNaN(P.applyAxisLinkTransform(0, recTr)));
  assert.equal(P.normalizeAxisTransform({ type: "reciprocal", c: 0 }), null);
});

test("buildOffsetAxisFromSource shifts linear and log10 axes while preserving scale", () => {
  const linSrc = { p1: [10, 20], p2: [110, 20], v1: 0, v2: 10, unit: "s", mode: "linear" };
  const linDst = P.buildOffsetAxisFromSource(linSrc, [50, 200], 100);
  assert.deepEqual(Array.from(linDst.p1), [50, 200]);
  assert.deepEqual(Array.from(linDst.p2), [150, 200]);
  assert.equal(linDst.v1, 100);
  assert.equal(linDst.v2, 110);
  assert.equal(linDst.unit, "s");

  const logSrc = { p1: [0, 0], p2: [100, 0], v1: 1, v2: 100, unit: "Hz", mode: "log" };
  const logDst = P.buildOffsetAxisFromSource(logSrc, [20, 50], 10);
  assert.equal(logDst.v1, 10);
  assert.ok(Math.abs(logDst.v2 - 1000) < 1e-9);
  assert.equal(P.buildOffsetAxisFromSource(logSrc, [20, 50], 0), null);
});

test("computeLinkedAxisProjections handles stacked, offset, inset bounds, linear-log, unit transform, and cross-axis", () => {
  const p1 = {
    id: 1,
    pageIndex: 0,
    rectPdf: [0, 0, 100, 100],
    calibration: {
      xAxis: { p1: [0, 0], p2: [100, 0], v1: 0, v2: 100, unit: "s", mode: "linear" },
      yAxis: { p1: [0, 0], p2: [0, 100], v1: 0, v2: 10, unit: "V", mode: "linear" }
    },
    axisLinks: { x: { groupId: "g1", mode: "data" } }
  };
  // Offset plot, zoomed inset 20..40 s
  const pInset = {
    id: 2,
    pageIndex: 0,
    rectPdf: [200, 50, 300, 150],
    calibration: {
      xAxis: { p1: [200, 50], p2: [300, 50], v1: 20, v2: 40, unit: "s", mode: "linear" },
      yAxis: { p1: [200, 50], p2: [200, 150], v1: 0, v2: 5, unit: "mV", mode: "linear" }
    },
    axisLinks: { x: { groupId: "g1", mode: "data" } }
  };
  // Log plot in minutes (v2 = (1/60) * v1 + 0)
  const pLogMin = {
    id: 3,
    pageIndex: 0,
    rectPdf: [0, 200, 100, 300],
    calibration: {
      xAxis: { p1: [0, 200], p2: [100, 200], v1: 0.1, v2: 10, unit: "min", mode: "log" },
      yAxis: { p1: [0, 200], p2: [0, 300], v1: 0, v2: 1, unit: "A", mode: "linear" }
    },
    axisLinks: { x: { groupId: "g1", mode: "data", transform: { type: "linear", a: 1 / 60, b: 0 } } }
  };
  // Cross-axis: Y axis of pCross linked to X group g1
  const pCross = {
    id: 4,
    pageIndex: 0,
    rectPdf: [400, 0, 500, 100],
    calibration: {
      xAxis: { p1: [400, 0], p2: [500, 0], v1: 0, v2: 1, unit: "", mode: "linear" },
      yAxis: { p1: [400, 0], p2: [400, 100], v1: 0, v2: 100, unit: "s", mode: "linear" }
    },
    axisLinks: { y: { groupId: "g1", mode: "data" } }
  };
  const session = { plots: [p1, pInset, pLogMin, pCross] };

  // At x = 30 s in p1: inside pInset (mid x = 250), inside pLogMin (0.5 min), inside pCross (y = 30)
  const projs30 = P.computeLinkedAxisProjections(session, p1, [30, 50], "y1", { samePageOnly: true });
  assert.equal(projs30.length, 3);
  const insetProj = projs30.find((r) => r.plot.id === 2);
  assert.ok(insetProj && Math.abs(insetProj.p1[0] - 250) < 1e-6);
  const logProj = projs30.find((r) => r.plot.id === 3);
  assert.ok(logProj && Math.abs(logProj.value - 0.5) < 1e-6);
  const expectedLogX = (Math.log10(0.5) - Math.log10(0.1)) / (Math.log10(10) - Math.log10(0.1)) * 100;
  assert.ok(Math.abs(logProj.p1[0] - expectedLogX) < 1e-5);
  const crossProj = projs30.find((r) => r.plot.id === 4);
  assert.ok(crossProj && crossProj.dstAxis === "y" && Math.abs(crossProj.p1[1] - 30) < 1e-6);

  // At x = 80 s in p1: outside pInset (20..40 s) so inset is omitted
  const projs80 = P.computeLinkedAxisProjections(session, p1, [80, 50], "y1", { samePageOnly: true });
  assert.equal(projs80.some((r) => r.plot.id === 2), false);
  assert.equal(projs80.some((r) => r.plot.id === 3), true);
  assert.equal(projs80.some((r) => r.plot.id === 4), true);
});

test("computePolygonArea decomposes self-intersecting polygons (bowtie, multi-lobe, pentagram)", () => {
  // 1. Simple polygon fast path (single face)
  const rect = [[0, 0], [4, 0], [4, 3], [0, 3]];
  assert.equal(P.decomposeSelfIntersectingPolygon(rect).length, 1);
  assert.equal(P.computePolygonArea(rect, {}, CFG).areaVal, 12);

  // 2. Symmetric bowtie: two right/isosceles triangles of area 4 each => 8 (not 0)
  const bowtie = [[0, 0], [4, 4], [4, 0], [0, 4]];
  assert.equal(P.computeShoelaceArea(bowtie), 0);
  const bowtieFaces = P.decomposeSelfIntersectingPolygon(bowtie);
  assert.equal(bowtieFaces.length, 2);
  assert.ok(Math.abs(P.computePolygonArea(bowtie, {}, CFG).areaVal - 8) < 1e-6);

  // Scale bar (2 um/pt => area factor 4)
  const sbCal = { scaleBar: { p1: [0, 0], p2: [1, 0], knownLength: 2, unit: "um", unitsPerPt: 2 } };
  const sbRes = P.computePolygonArea(bowtie, sbCal, CFG);
  assert.ok(Math.abs(sbRes.areaVal - 32) < 1e-6);
  assert.equal(sbRes.areaUnit, "um²");

  // Linear XY calibration (X: 0..4 => 0..8 s, Y: 0..4 => 0..20 V; scale 2*5 = 10)
  const linCal = {
    xAxis: { p1: [0, 0], p2: [4, 0], v1: 0, v2: 8, unit: "s", mode: "linear" },
    yAxis: { p1: [0, 0], p2: [0, 4], v1: 0, v2: 20, unit: "V", mode: "linear" }
  };
  assert.ok(Math.abs(P.computePolygonArea(bowtie, linCal, CFG).areaVal - 80) < 1e-6);

  // Log10 XY calibration: shifted bowtie in [1, 5] x [1, 5] mapped to [1, 100] x [1, 100]
  // Two triangles split at (3, 3): left [x:1..3] and right [x:3..5]
  // In log-log space (u=log10 x, v=log10 y): linear map maps PDF square [1,5]^2 to [0,2]^2 in (log10 x, log10 y)
  // Verify calibrated area equals sum of the two decomposed faces mapped separately (positive and > 0)
  const logBowtie = [[1, 1], [5, 5], [5, 1], [1, 5]];
  const logCal = {
    xAxis: { p1: [1, 1], p2: [5, 1], v1: 1, v2: 100, unit: "Hz", mode: "log" },
    yAxis: { p1: [1, 1], p2: [1, 5], v1: 1, v2: 100, unit: "mV", mode: "log" }
  };
  const logArea = P.computePolygonArea(logBowtie, logCal, CFG).areaVal;
  // Exact integral for two triangles:
  // Upper/lower lobe in data space: y goes from 1 to 10^(0.5*(x_pdf-1)) for left, wait:
  // At x_pdf in [1,3]: diagonal y_pdf=x_pdf -> y=10^((x_pdf-1)/2) and anti-diag y_pdf=6-x_pdf -> y=10^((5-x_pdf)/2)
  // Let t = (x_pdf-1)/2 in [0,1], x = 10^t, dx = ln(10)*10^t dt.
  // Left lobe area = int_0^1 (10^(2-t) - 10^t) * ln(10) * 10^t dt = ln(10) * (100 - (99)/(2*ln(10)))
  // Right lobe (t in [1,2]): int_1^2 (10^t - 10^(2-t)) * ln(10) * 10^t dt = ln(10) * (9900/(2*ln(10)) - 100)
  const ln10 = Math.log(10);
  const expectedLeft = 100 * ln10 - 99 / 2;
  const expectedRight = 9900 / 2 - 100 * ln10;
  const expectedLogTotal = expectedLeft + expectedRight; // 4950 - 49.5 = 4900.5!
  assert.ok(Math.abs(logArea - expectedLogTotal) < 5, `Expected ~${expectedLogTotal}, got ${logArea}`);

  // 3. Asymmetric 3-lobe crossing loop:
  // Left triangle: (0,0)-(2,2)-(0,2) area = 2
  // Middle diamond/triangle: (2,2)-(4,0)-(6,2)-(4,4) area = 8
  // Right triangle: (6,2)-(8,0)-(8,4) area = 4
  // Walk crossing at (2,2) and (6,2):
  const threeLobe = [[0, 0], [4, 4], [8, 0], [8, 4], [4, 0], [0, 2]];
  const threeFaces = P.decomposeSelfIntersectingPolygon(threeLobe);
  assert.ok(threeFaces.length >= 3, `Expected >=3 faces, got ${threeFaces.length}`);
  const threeArea = P.computePolygonArea(threeLobe, {}, CFG).areaVal;
  // Direct face sum check matches exact sum of absolute face areas and is strictly > naive shoelace
  const expectedThree = threeFaces.reduce((a, f) => a + P.computeShoelaceArea(f), 0);
  assert.ok(Math.abs(threeArea - expectedThree) < 1e-6);
  assert.ok(threeArea > P.computeShoelaceArea(threeLobe));

  // 4. Overlapping crossing: regular 5-pointed star (pentagram), circumradius R = 10
  // Non-zero winding counts the center pentagon ONCE (not twice).
  const R = 10;
  const pentagram = [];
  for (let i = 0; i < 5; i++) {
    const ang = Math.PI / 2 + (i * 4 * Math.PI) / 5;
    pentagram.push([R * Math.cos(ang), R * Math.sin(ang)]);
  }
  const starFaces = P.decomposeSelfIntersectingPolygon(pentagram);
  assert.equal(starFaces.length, 6); // 1 inner pentagon + 5 outer tips
  const rIn = R * Math.cos((2 * Math.PI) / 5) / Math.cos(Math.PI / 5);
  const exactStarArea = 5 * rIn * R * Math.sin(Math.PI / 5); // ~112.25699
  const starArea = P.computePolygonArea(pentagram, {}, CFG).areaVal;
  assert.ok(
    Math.abs(starArea - exactStarArea) < 1e-5,
    `Expected pentagram area ${exactStarArea.toFixed(5)}, got ${starArea.toFixed(5)}`
  );
});

test("computeSeriesStats computes avgDist, ISI (mean/SD/Hz), and FWHM", () => {
  // 1. Scale bar => avgDist scaled by unitsPerPt
  const sbPlot = {
    calibration: { scaleBar: { p1: [0, 0], p2: [1, 0], knownLength: 2, unit: "um", unitsPerPt: 2 } },
    series: [{ id: 1, name: "S1", color: "#000" }],
    activeSeriesId: 1,
    measurements: [
      { id: 1, type: "point", seriesId: 1, points: [[0, 0]] },
      { id: 2, type: "point", seriesId: 1, points: [[3, 4]] }, // dist = 5 pt
      { id: 3, type: "point", seriesId: 1, points: [[3, 14]] } // dist = 10 pt
    ]
  };
  const sbStats = P.computeSeriesStats(sbPlot, 1, CFG);
  assert.ok(Math.abs(sbStats.avgDist - 15) < 1e-9); // ((5 + 10) / 2) * 2 = 15 um
  assert.equal(sbStats.avgDistUnit, "um");

  // 2. Same-unit XY => avgDist in calibrated units
  const sameUnitCal = {
    xAxis: { p1: [0, 0], p2: [10, 0], v1: 0, v2: 10, unit: "mm", mode: "linear" },
    yAxis: { p1: [0, 0], p2: [0, 10], v1: 0, v2: 10, unit: "mm", mode: "linear" }
  };
  const sameStats = P.computeSeriesStats({
    calibration: sameUnitCal,
    series: [{ id: 1, name: "S1", color: "#000" }],
    activeSeriesId: 1,
    measurements: [
      { id: 1, type: "point", seriesId: 1, points: [[0, 0]] },
      { id: 2, type: "point", seriesId: 1, points: [[3, 4]] }
    ]
  }, 1, CFG);
  assert.ok(Math.abs(sameStats.avgDist - 5) < 1e-9);
  assert.equal(sameStats.avgDistUnit, "mm");

  // 3. Mismatched units (ms vs mV) => avgDist NaN, ISI computes mean/SD/Hz
  const spikeCal = {
    xAxis: { p1: [0, 0], p2: [100, 0], v1: 0, v2: 100, unit: "ms", mode: "linear" },
    yAxis: { p1: [0, 0], p2: [0, 10], v1: 0, v2: 10, unit: "mV", mode: "linear" }
  };
  const spikeStats = P.computeSeriesStats({
    calibration: spikeCal,
    series: [{ id: 1, name: "Spikes", color: "#000" }],
    activeSeriesId: 1,
    measurements: [
      { id: 1, type: "point", seriesId: 1, points: [[10, 8]] },
      { id: 2, type: "point", seriesId: 1, points: [[30, 8]] }, // dx = 20
      { id: 3, type: "point", seriesId: 1, points: [[60, 8]] }  // dx = 30
    ]
  }, 1, CFG);
  assert.ok(Number.isNaN(spikeStats.avgDist));
  assert.ok(Math.abs(spikeStats.meanDx - 25) < 1e-9); // 25 ms => 40 Hz
  assert.ok(Math.abs(spikeStats.medianX - 30) < 1e-9);
  assert.ok(Math.abs(spikeStats.medianY - 8) < 1e-9);
  assert.ok(Math.abs(spikeStats.sdDx - Math.sqrt(50)) < 1e-9);
  assert.ok(Math.abs(spikeStats.isiRateHz - 40) < 1e-9);

  // Even-count median check
  const evenStats = P.computeSeriesStats({
    calibration: spikeCal,
    series: [{ id: 1, name: "Even", color: "#000" }],
    activeSeriesId: 1,
    measurements: [
      { id: 1, type: "point", seriesId: 1, points: [[0, 2]] },
      { id: 2, type: "point", seriesId: 1, points: [[10, 4]] },
      { id: 3, type: "point", seriesId: 1, points: [[30, 10]] },
      { id: 4, type: "point", seriesId: 1, points: [[100, 100]] }
    ]
  }, 1, CFG);
  assert.ok(Math.abs(evenStats.medianX - 20) < 1e-9);
  assert.ok(Math.abs(evenStats.medianY - 7) < 1e-9);

  // 4. Symmetric peak FWHM (without baseline => minY=0, peak=10 at x=4, half=5 at x=2 and x=6 => FWHM=4)
  const peakPlot = {
    calibration: spikeCal,
    series: [{ id: 1, name: "Peak", color: "#000" }],
    activeSeriesId: 1,
    measurements: [
      { id: 1, type: "point", seriesId: 1, points: [[0, 0]] },
      { id: 2, type: "point", seriesId: 1, points: [[4, 10]] },
      { id: 3, type: "point", seriesId: 1, points: [[8, 0]] }
    ]
  };
  assert.ok(Math.abs(P.computeSeriesStats(peakPlot, 1, CFG).fwhm - 4) < 1e-9);

  // 5. Tilted baseline FWHM: baseline y = x from (0,0) to (10,10); peak at x=5, y=15 => height=10
  // Side points at x=0,y=0 (h=0) and x=10,y=10 (h=0) => half-max h=5 at x=2.5 and x=7.5 => FWHM=5
  const tiltedPlot = {
    calibration: {
      xAxis: { p1: [0, 0], p2: [10, 0], v1: 0, v2: 10, unit: "s", mode: "linear" },
      yAxis: { p1: [0, 0], p2: [0, 20], v1: 0, v2: 20, unit: "V", mode: "linear" },
      baseline: { points: [[0, 0], [10, 10]] }
    },
    series: [{ id: 1, name: "Tilted", color: "#000" }],
    activeSeriesId: 1,
    measurements: [
      { id: 1, type: "point", seriesId: 1, points: [[0, 0]] },
      { id: 2, type: "point", seriesId: 1, points: [[5, 15]] },
      { id: 3, type: "point", seriesId: 1, points: [[10, 10]] }
    ]
  };
  assert.ok(Math.abs(P.computeSeriesStats(tiltedPlot, 1, CFG).fwhm - 5) < 1e-9);

  // 6. Monotonic ramp (peak at endpoint) => FWHM NaN
  const monoPlot = {
    calibration: spikeCal,
    series: [{ id: 1, name: "Mono", color: "#000" }],
    activeSeriesId: 1,
    measurements: [
      { id: 1, type: "point", seriesId: 1, points: [[0, 0]] },
      { id: 2, type: "point", seriesId: 1, points: [[5, 5]] },
      { id: 3, type: "point", seriesId: 1, points: [[10, 10]] }
    ]
  };
  assert.ok(Number.isNaN(P.computeSeriesStats(monoPlot, 1, CFG).fwhm));
});

test("propagateLinkedAxisCalibration propagates stacked and offset peers only when sync is ON, leaving data peers independent", () => {
  const src = {
    id: 1,
    pageIndex: 0,
    calibration: {
      xAxis: { p1: [0, 0], p2: [100, 0], v1: 0, v2: 120, unit: "s", mode: "linear" }
    },
    axisLinks: { x: { groupId: "g1", mode: "data" } }
  };
  const stackedPeer = {
    id: 2,
    pageIndex: 0,
    calibration: {
      xAxis: { p1: [10, 10], p2: [90, 10], v1: 0, v2: 60, unit: "s", mode: "linear" }
    },
    axisLinks: { x: { groupId: "g1", mode: "stacked" } },
    dirty: false
  };
  const offsetPeer = {
    id: 3,
    pageIndex: 0,
    calibration: {
      xAxis: { p1: [20, 50], p2: [120, 50], v1: 100, v2: 160, unit: "s", mode: "linear" }
    },
    axisLinks: { x: { groupId: "g1", mode: "offset" } },
    dirty: false
  };
  const dataPeer = {
    id: 4,
    pageIndex: 1,
    calibration: {
      xAxis: { p1: [5, 5], p2: [55, 5], v1: 0, v2: 1, unit: "min", mode: "linear" }
    },
    axisLinks: { x: { groupId: "g1", mode: "data", transform: { type: "linear", a: 1 / 60, b: 0 } } },
    dirty: false
  };
  const session = { syncSampleActive: false, plots: [src, stackedPeer, offsetPeer, dataPeer] };

  // Sync OFF -> peers untouched
  assert.equal(P.propagateLinkedAxisCalibration(session, src, "xAxis"), 0);
  assert.equal(stackedPeer.calibration.xAxis.v2, 60);
  assert.equal(offsetPeer.calibration.xAxis.v2, 160);
  assert.equal(dataPeer.calibration.xAxis.v2, 1);

  // Sync ON -> stacked and offset peers updated; data ("Use Own Calibration") peer left untouched
  session.syncSampleActive = true;
  assert.equal(P.propagateLinkedAxisCalibration(session, src, "xAxis"), 2);
  assert.deepEqual(Array.from(stackedPeer.calibration.xAxis.p1), [0, 0]);
  assert.deepEqual(Array.from(stackedPeer.calibration.xAxis.p2), [100, 0]);
  assert.equal(stackedPeer.calibration.xAxis.v2, 120);
  assert.equal(stackedPeer.dirty, true);

  // Offset keeps anchor p1=[20,50] and v1=100, shifts v2 by src span (120) => 220
  assert.deepEqual(Array.from(offsetPeer.calibration.xAxis.p1), [20, 50]);
  assert.deepEqual(Array.from(offsetPeer.calibration.xAxis.p2), [120, 50]);
  assert.equal(offsetPeer.calibration.xAxis.v1, 100);
  assert.equal(offsetPeer.calibration.xAxis.v2, 220);

  // Data peer ("Use Own Calibration") remains completely untouched
  assert.deepEqual(Array.from(dataPeer.calibration.xAxis.p1), [5, 5]);
  assert.deepEqual(Array.from(dataPeer.calibration.xAxis.p2), [55, 5]);
  assert.equal(dataPeer.calibration.xAxis.unit, "min");
  assert.equal(dataPeer.calibration.xAxis.v2, 1);
  assert.equal(dataPeer.dirty, false);

  // With rectPdf bounds: stacked shifts Y into peer bounds (keeping exact X), and uncalibrated data peer stays untouched
  const topPlot = {
    id: 10,
    pageIndex: 0,
    rectPdf: [50, 500, 350, 700],
    calibration: { xAxis: { p1: [50, 500], p2: [350, 500], v1: 0, v2: 10, unit: "s", mode: "linear" } },
    axisLinks: { x: { groupId: "g2", mode: "data" } }
  };
  const bottomStacked = {
    id: 11,
    pageIndex: 0,
    rectPdf: [50, 200, 350, 400],
    calibration: {},
    axisLinks: { x: { groupId: "g2", mode: "stacked" } },
    dirty: false
  };
  const uncalDataPeer = {
    id: 12,
    pageIndex: 0,
    rectPdf: [400, 200, 550, 300],
    calibration: {},
    axisLinks: { x: { groupId: "g2", mode: "data" } },
    dirty: false
  };
  const bSession = { syncSampleActive: true, plots: [topPlot, bottomStacked, uncalDataPeer] };
  assert.equal(P.propagateLinkedAxisCalibration(bSession, topPlot, "xAxis"), 1);
  assert.deepEqual(Array.from(bottomStacked.calibration.xAxis.p1), [50, 200]);
  assert.deepEqual(Array.from(bottomStacked.calibration.xAxis.p2), [350, 200]);
  assert.equal(uncalDataPeer.calibration.xAxis, undefined);
  assert.equal(uncalDataPeer.dirty, false);
});
