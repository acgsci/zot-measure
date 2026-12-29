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

test("computeCurveAUC and computeSeriesStats compute trapezoidal AUC and OLS regression", () => {
  const cal = {
    xAxis: { p1: [0, 0], p2: [10, 0], v1: 0, v2: 10, unit: "s", mode: "linear" },
    yAxis: { p1: [0, 0], p2: [0, 10], v1: 0, v2: 10, unit: "m", mode: "linear" }
  };
  const auc = P.computeCurveAUC([[0, 0], [2, 4], [4, 4]], cal, CFG);
  assert.ok(Math.abs(auc.aucVal - 12) < 1e-9);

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
  const stats = P.computeSeriesStats(plot, 1, CFG);
  assert.equal(stats.n, 3);
  assert.ok(Math.abs(stats.slope - 2) < 1e-9);
  assert.ok(Math.abs(stats.intercept - 1) < 1e-9);
  assert.ok(Math.abs(stats.r2 - 1) < 1e-9);
  assert.ok(Math.abs(stats.auc - 20) < 1e-9);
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
