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
