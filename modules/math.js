/* global ZotMeasurePlugin */
// Geometry, coordinate transforms, calibration solvers, statistics & formatting

Object.assign(ZotMeasurePlugin, {
  solveLinearSystem(A, b) {
    const n = b.length;
    const M = A.map((row, i) => [...row, b[i]]);
    for (let col = 0; col < n; col++) {
      let maxRow = col;
      for (let r = col + 1; r < n; r++) {
        if (Math.abs(M[r][col]) > Math.abs(M[maxRow][col])) maxRow = r;
      }
      if (Math.abs(M[maxRow][col]) < 1e-12) return null;
      [M[col], M[maxRow]] = [M[maxRow], M[col]];
      const piv = M[col][col];
      for (let j = col; j <= n; j++) M[col][j] /= piv;
      for (let r = 0; r < n; r++) {
        if (r === col) continue;
        const f = M[r][col];
        for (let j = col; j <= n; j++) M[r][j] -= f * M[col][j];
      }
    }
    return M.map((row) => row[n]);
  },

  fitCircle3Points(p1, p2, p3) {
    const [x1, y1] = p1, [x2, y2] = p2, [x3, y3] = p3;
    const d = 2 * (x1 * (y2 - y3) + x2 * (y3 - y1) + x3 * (y1 - y2));
    if (Math.abs(d) < 1e-9) return null;
    const s1 = x1 * x1 + y1 * y1;
    const s2 = x2 * x2 + y2 * y2;
    const s3 = x3 * x3 + y3 * y3;
    const cx = (s1 * (y2 - y3) + s2 * (y3 - y1) + s3 * (y1 - y2)) / d;
    const cy = (s1 * (x3 - x2) + s2 * (x1 - x3) + s3 * (x2 - x1)) / d;
    const r = Math.hypot(x1 - cx, y1 - cy);
    return { cx, cy, r };
  },

  valueFromAxisT(t, axis) {
    if (axis.mode === "log" || axis.mode === "ln") {
      const isLog10 = axis.mode === "log";
      const logFn = isLog10 ? Math.log10 : Math.log;
      const l1 = logFn(axis.v1);
      const val = l1 + t * (logFn(axis.v2) - l1);
      return isLog10 ? Math.pow(10, val) : Math.exp(val);
    }
    return axis.v1 + t * (axis.v2 - axis.v1);
  },

  axisTFromValue(val, axis) {
    if (!axis || !Number.isFinite(val)) return NaN;
    if (axis.mode === "log" || axis.mode === "ln") {
      if (val <= 0 || axis.v1 <= 0 || axis.v2 <= 0) return NaN;
      const logFn = axis.mode === "log" ? Math.log10 : Math.log;
      const l1 = logFn(axis.v1);
      const span = logFn(axis.v2) - l1;
      return Math.abs(span) > 1e-12 ? (logFn(val) - l1) / span : NaN;
    }
    return Math.abs(axis.v2 - axis.v1) > 1e-12 ? (val - axis.v1) / (axis.v2 - axis.v1) : NaN;
  },

  plotXYToPdfPoint(x, y, cal, yAxisPref = "y1") {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    if (!cal) return [x, y];
    if (cal.homography?.H) {
      const H = cal.homography.H;
      const sol = this.solveLinearSystem(
        [
          [H[0] - H[6] * x, H[1] - H[7] * x],
          [H[3] - H[6] * y, H[4] - H[7] * y]
        ],
        [x - H[2], y - H[5]]
      );
      return sol && Number.isFinite(sol[0]) && Number.isFinite(sol[1]) ? sol : null;
    }
    const yAx = yAxisPref === "y2" && cal.y2Axis ? cal.y2Axis : cal.yAxis;
    if (cal.xAxis && yAx) {
      const tx = this.axisTFromValue(x, cal.xAxis);
      const ty = this.axisTFromValue(y, yAx);
      if (!Number.isFinite(tx) || !Number.isFinite(ty)) return null;
      const ux = cal.xAxis.p2[0] - cal.xAxis.p1[0];
      const uy = cal.xAxis.p2[1] - cal.xAxis.p1[1];
      const vx = yAx.p2[0] - yAx.p1[0];
      const vy = yAx.p2[1] - yAx.p1[1];
      const det = ux * vy - uy * vx;
      if (Math.abs(det) <= 1e-6) return null;
      return this.solveLinearSystem(
        [
          [vy, -vx],
          [-uy, ux]
        ],
        [
          tx * det + vy * cal.xAxis.p1[0] - vx * cal.xAxis.p1[1],
          ty * det - uy * yAx.p1[0] + ux * yAx.p1[1]
        ]
      );
    }
    if (cal.xAxis && !yAx) {
      const tx = this.axisTFromValue(x, cal.xAxis);
      if (!Number.isFinite(tx)) return null;
      const ux = cal.xAxis.p2[0] - cal.xAxis.p1[0];
      const uy = cal.xAxis.p2[1] - cal.xAxis.p1[1];
      const lenSq = ux * ux + uy * uy;
      if (Math.abs(ux) <= 1e-6 || lenSq <= 1e-9) return null;
      const px = cal.xAxis.p1[0] + (tx * lenSq - (y - cal.xAxis.p1[1]) * uy) / ux;
      return [px, y];
    }
    if (!cal.xAxis && yAx) {
      const ty = this.axisTFromValue(y, yAx);
      if (!Number.isFinite(ty)) return null;
      const vx = yAx.p2[0] - yAx.p1[0];
      const vy = yAx.p2[1] - yAx.p1[1];
      const lenSq = vx * vx + vy * vy;
      if (Math.abs(vy) <= 1e-6 || lenSq <= 1e-9) return null;
      const py = yAx.p1[1] + (ty * lenSq - (x - yAx.p1[0]) * vx) / vy;
      return [x, py];
    }
    if (!cal.xAxis && !yAx) return [x, y];
    return null;
  },

  projectOntoAxis(pt, axis) {
    const ux = axis.p2[0] - axis.p1[0];
    const uy = axis.p2[1] - axis.p1[1];
    const lenSq = ux * ux + uy * uy;
    if (lenSq <= 1e-9) return NaN;
    const t = ((pt[0] - axis.p1[0]) * ux + (pt[1] - axis.p1[1]) * uy) / lenSq;
    return this.valueFromAxisT(t, axis);
  },

  mapPointToPlotXY(pt, cal, yAxisPref = "y1") {
    if (!cal) return { x: pt[0], y: pt[1], xUnit: "pt", yUnit: "pt", mode: "pt" };
    if (cal.homography?.H) {
      const H = cal.homography.H;
      const w = H[6] * pt[0] + H[7] * pt[1] + 1;
      if (Math.abs(w) > 1e-9) {
        const x = (H[0] * pt[0] + H[1] * pt[1] + H[2]) / w;
        const y = (H[3] * pt[0] + H[4] * pt[1] + H[5]) / w;
        return { x, y, xUnit: cal.homography.xUnit || "", yUnit: cal.homography.yUnit || "", mode: "homography" };
      }
    }
    const yAx = yAxisPref === "y2" && cal.y2Axis ? cal.y2Axis : cal.yAxis;
    if (cal.xAxis && yAx) {
      const ux = cal.xAxis.p2[0] - cal.xAxis.p1[0];
      const uy = cal.xAxis.p2[1] - cal.xAxis.p1[1];
      const vx = yAx.p2[0] - yAx.p1[0];
      const vy = yAx.p2[1] - yAx.p1[1];
      const det = ux * vy - uy * vx;
      if (Math.abs(det) > 1e-6) {
        const dx1 = pt[0] - cal.xAxis.p1[0];
        const dy1 = pt[1] - cal.xAxis.p1[1];
        const tx = (dx1 * vy - dy1 * vx) / det;
        const dx2 = pt[0] - yAx.p1[0];
        const dy2 = pt[1] - yAx.p1[1];
        const ty = (ux * dy2 - uy * dx2) / det;
        return {
          x: this.valueFromAxisT(tx, cal.xAxis),
          y: this.valueFromAxisT(ty, yAx),
          xUnit: cal.xAxis.unit || "",
          yUnit: yAx.unit || "",
          xMode: cal.xAxis.mode,
          yMode: yAx.mode,
          mode: "affine"
        };
      }
    }
    const x = cal.xAxis ? this.projectOntoAxis(pt, cal.xAxis) : pt[0];
    const y = yAx ? this.projectOntoAxis(pt, yAx) : pt[1];
    return {
      x,
      y,
      xUnit: cal.xAxis ? cal.xAxis.unit || "" : "pt",
      yUnit: yAx ? yAx.unit || "" : "pt",
      xMode: cal.xAxis?.mode || "linear",
      yMode: yAx?.mode || "linear",
      mode: cal.xAxis || yAx ? "axes" : "pt"
    };
  },

  completeScaleBarCalibration(session, plot, p1, p2, { isEdit = false } = {}) {
    const distPt = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const prev = plot.calibration.scaleBar;
    this.openCalibrationPopover(session, {
      title: `${isEdit ? "Edit " : ""}Scale Bar (${plot.label})`,
      fields: [
        { name: "length", label: "Length", value: prev ? String(prev.knownLength) : "", placeholder: "Length (e.g. 100)" },
        { name: "unit", label: "Unit", value: prev ? prev.unit : "", placeholder: "Unit (e.g. um)" }
      ],
      onSubmit: ({ length, unit }) => {
        const knownLength = parseFloat(String(length).trim());
        const u = String(unit || "").trim();
        if (!Number.isFinite(knownLength) || knownLength <= 0 || distPt <= 0) {
          this.showToast("Scale length must be a positive number.", 3500);
          return false;
        }
        this.pushHistory(session, isEdit ? "Edit Scale Bar" : "Calibrate Scale");
        plot.calibration.scaleBar = { p1, p2, knownLength, unit: u, unitsPerPt: knownLength / distPt };
        plot.dirty = true;
        if (!isEdit) {
          session.tool = null;
          this.hideToolCursorBadge?.(session);
        }
        this.renderPageOverlay(session, plot.pageIndex);
        this.updateHUD(session, `${plot.label} scale: ${knownLength}${u ? " " + u : ""}`);
        return true;
      },
      onCancel: () => {
        this.renderPageOverlay(session, plot.pageIndex);
        this.updateHUD(session);
      }
    });
  },

  completeAxisCalibration(session, plot, axisKey, p1, p2, { isEdit = false } = {}) {
    const axisName = axisKey === "xAxis" ? "X-Axis" : axisKey === "y2Axis" ? "Y2-Axis" : "Y-Axis";
    const prev = plot.calibration[axisKey];
    this.openCalibrationPopover(session, {
      title: `${isEdit ? "Edit " : ""}${axisName} (${plot.label})`,
      fields: [
        { name: "v1", label: "Start", value: prev ? String(prev.v1) : "", placeholder: "Start (e.g. 0)" },
        { name: "v2", label: "End", value: prev ? String(prev.v2) : "", placeholder: "End (e.g. 10)" },
        { name: "unit", label: "Unit", value: prev ? prev.unit : "", placeholder: "Unit (optional)" },
        {
          name: "mode",
          label: "Scale",
          type: "select",
          value: prev ? prev.mode : "linear",
          options: [["linear", "Linear"], ["log", "Log10"], ["ln", "Natural Log (ln)"]]
        }
      ],
      onSubmit: ({ v1: s1, v2: s2, unit, mode }) => {
        const v1 = parseFloat(String(s1).trim());
        const v2 = parseFloat(String(s2).trim());
        const u = String(unit || "").trim();
        if (!Number.isFinite(v1) || !Number.isFinite(v2) || v1 === v2) {
          this.showToast("Start and end values must be two distinct numbers.", 3500);
          return false;
        }
        if ((mode === "log" || mode === "ln") && (v1 <= 0 || v2 <= 0)) {
          this.showToast("Logarithmic axis calibration requires strictly positive values (> 0).", 4000);
          return false;
        }
        this.pushHistory(session, `${isEdit ? "Edit " : "Calibrate "}${axisName}`);
        plot.calibration[axisKey] = { p1, p2, v1, v2, unit: u, mode };
        plot.dirty = true;
        const syncedCount = this.propagateLinkedAxisCalibration(session, plot, axisKey);
        if (!isEdit) {
          if (axisKey === "xAxis" && !plot.calibration.yAxis) {
            session.tool = "calibY";
          } else if (axisKey === "y2Axis") {
            session.activeYAxis = "y2";
            session.tool = null;
            this.hideToolCursorBadge?.(session);
          } else {
            session.tool = null;
            this.hideToolCursorBadge?.(session);
          }
        }
        if (syncedCount > 0) this.renderAllOverlays(session);
        else this.renderPageOverlay(session, plot.pageIndex);
        this.updateHUD(
          session,
          `${plot.label} ${axisName} (${v1}→${v2}${u ? " " + u : ""}${mode !== "linear" ? ", " + mode : ""})${syncedCount > 0 ? ` (+${syncedCount} synced)` : ""}`
        );
        return true;
      },
      onCancel: () => {
        this.renderPageOverlay(session, plot.pageIndex);
        this.updateHUD(session);
      }
    });
  },

  completeHomographyCalibration(session, plot, srcPts, { isEdit = false } = {}) {
    const prev = plot.calibration.homography;
    const defaultPairs = prev?.dstPts?.length === 4
      ? prev.dstPts.map((p) => `${p[0]},${p[1]}`).join("; ")
      : "0,0; 10,0; 10,10; 0,10";
    this.openCalibrationPopover(session, {
      title: `${isEdit ? "Edit " : ""}4-Pt Warp (${plot.label})`,
      fields: [
        { name: "pairs", label: "4 Coords", value: defaultPairs, placeholder: "x1,y1; x2,y2; x3,y3; x4,y4" },
        { name: "xUnit", label: "X unit", value: prev?.xUnit || "", placeholder: "X unit" },
        { name: "yUnit", label: "Y unit", value: prev?.yUnit || "", placeholder: "Y unit" }
      ],
      onSubmit: ({ pairs: coordPart, xUnit: rawXu, yUnit: rawYu }) => {
        const pairs = String(coordPart || "")
          .split(";")
          .map((s) => s.trim().split(",").map((v) => parseFloat(v.trim())))
          .filter((p) => p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]));
        if (pairs.length !== 4) {
          this.showToast("Please provide 4 valid x,y pairs separated by semicolons.", 3800);
          return false;
        }
        const A = [];
        const b = [];
        for (let i = 0; i < 4; i++) {
          const [x, y] = srcPts[i];
          const [X, Y] = pairs[i];
          A.push([x, y, 1, 0, 0, 0, -x * X, -y * X]);
          b.push(X);
          A.push([0, 0, 0, x, y, 1, -x * Y, -y * Y]);
          b.push(Y);
        }
        const H = this.solveLinearSystem(A, b);
        if (!H) {
          this.showToast("Could not solve homography (points may be collinear).", 3800);
          return false;
        }
        const xUnit = String(rawXu || "").trim();
        const yUnit = String(rawYu || "").trim();
        this.pushHistory(session, isEdit ? "Edit Homography" : "Calibrate Homography");
        plot.calibration.homography = { srcPts, dstPts: pairs, H, xUnit, yUnit };
        plot.dirty = true;
        if (!isEdit) {
          session.tool = null;
          this.hideToolCursorBadge?.(session);
        }
        this.renderPageOverlay(session, plot.pageIndex);
        this.updateHUD(session, `${plot.label}: 4-Point Homography ${isEdit ? "updated" : "calibrated"}`);
        return true;
      },
      onCancel: () => {
        this.renderPageOverlay(session, plot.pageIndex);
        this.updateHUD(session);
      }
    });
  },

  completePolarCalibration(session, plot, center, refPt, { isEdit = false } = {}) {
    const prev = plot.calibration.polar;
    this.openCalibrationPopover(session, {
      title: `${isEdit ? "Edit " : ""}Polar (${plot.label})`,
      fields: [
        { name: "rMax", label: "Ref radius", value: prev ? String(prev.rMax) : "", placeholder: "Ref radius (e.g. 1)" },
        { name: "unit", label: "Unit", value: prev?.unit || "", placeholder: "Unit (optional)" },
        {
          name: "angleUnit",
          label: "Angle",
          type: "select",
          value: prev?.angleUnit === "rad" ? "rad" : "deg",
          options: [["deg", "Degrees (deg)"], ["rad", "Radians (rad)"]]
        }
      ],
      onSubmit: ({ rMax: rawR, unit: rawUnit, angleUnit: rawAng }) => {
        const rMax = parseFloat(String(rawR || "").trim());
        const distPt = Math.hypot(refPt[0] - center[0], refPt[1] - center[1]);
        if (!Number.isFinite(rMax) || rMax <= 0 || distPt <= 0) {
          this.showToast("Enter a positive reference radius.", 3200);
          return false;
        }
        const unit = String(rawUnit || "").trim();
        const angleUnit = rawAng === "rad" ? "rad" : "deg";
        const refAngle = Math.atan2(refPt[1] - center[1], refPt[0] - center[0]);
        this.pushHistory(session, isEdit ? "Edit Polar Calibration" : "Calibrate Polar");
        plot.calibration.polar = {
          center,
          refPt,
          rMax,
          unit,
          angleUnit,
          refAngle,
          unitsPerPt: rMax / distPt
        };
        plot.dirty = true;
        if (!isEdit) {
          session.tool = null;
          this.hideToolCursorBadge?.(session);
        }
        this.renderPageOverlay(session, plot.pageIndex);
        this.updateHUD(session, `${plot.label}: Polar ${isEdit ? "updated" : "calibrated"} (rMax=${rMax})`);
        return true;
      },
      onCancel: () => {
        this.renderPageOverlay(session, plot.pageIndex);
        this.updateHUD(session);
      }
    });
  },

  completeTernaryCalibration(session, plot, vertices, { isEdit = false } = {}) {
    const prev = plot.calibration.ternary;
    this.openCalibrationPopover(session, {
      title: `${isEdit ? "Edit " : ""}Ternary (${plot.label})`,
      fields: [
        { name: "labels", label: "Labels", value: prev?.labels ? prev.labels.join(", ") : "", placeholder: "Labels (A, B, C)" },
        { name: "scale", label: "Sum scale", value: prev ? String(prev.scale || 100) : "", placeholder: "Sum scale (100)" }
      ],
      onSubmit: ({ labels: rawLabels, scale: rawScale }) => {
        const parts = String(rawLabels || "").split(",").map((s) => s.trim()).filter(Boolean);
        const labels = [parts[0] || "A", parts[1] || "B", parts[2] || "C"];
        const sc = parseFloat(String(rawScale || "").trim());
        const scale = Number.isFinite(sc) && sc > 0 ? sc : 100;
        this.pushHistory(session, isEdit ? "Edit Ternary Calibration" : "Calibrate Ternary");
        plot.calibration.ternary = { vertices, labels, scale };
        plot.dirty = true;
        if (!isEdit) {
          session.tool = null;
          this.hideToolCursorBadge?.(session);
        }
        this.renderPageOverlay(session, plot.pageIndex);
        this.updateHUD(session, `${plot.label}: Ternary (${labels.join("/")}) ${isEdit ? "updated" : "calibrated"}`);
        return true;
      },
      onCancel: () => {
        this.renderPageOverlay(session, plot.pageIndex);
        this.updateHUD(session);
      }
    });
  },

  editCalibrationByKey(session, plot, calKey) {
    const cal = plot?.calibration;
    if (!cal || !cal[calKey]) return;
    if (calKey === "scaleBar") {
      this.completeScaleBarCalibration(session, plot, cal.scaleBar.p1, cal.scaleBar.p2, { isEdit: true });
    } else if (calKey === "xAxis" || calKey === "yAxis" || calKey === "y2Axis") {
      this.completeAxisCalibration(session, plot, calKey, cal[calKey].p1, cal[calKey].p2, { isEdit: true });
    } else if (calKey === "homography") {
      this.completeHomographyCalibration(session, plot, cal.homography.srcPts, { isEdit: true });
    } else if (calKey === "polar") {
      this.completePolarCalibration(session, plot, cal.polar.center, cal.polar.refPt, { isEdit: true });
    } else if (calKey === "ternary") {
      this.completeTernaryCalibration(session, plot, cal.ternary.vertices, { isEdit: true });
    }
  },

  isPolylineClosed(m) {
    if (!m || m.type !== "polyline" || !Array.isArray(m.points)) return false;
    if (m.closed && m.points.length >= 3) return true;
    if (m.points.length >= 4) {
      const first = m.points[0];
      const last = m.points[m.points.length - 1];
      if (Math.hypot(last[0] - first[0], last[1] - first[1]) <= 1.5) {
        return true;
      }
    }
    return false;
  },

  getClosedPolylinePoints(points, isClosed) {
    const out = points.slice();
    if (isClosed && out.length >= 3) {
      const first = out[0];
      const last = out[out.length - 1];
      if (Math.hypot(last[0] - first[0], last[1] - first[1]) > 0.01) {
        out.push([first[0], first[1]]);
      }
    }
    return out;
  },

  pointToSegmentDist(pt, a, b) {
    const vx = b[0] - a[0];
    const vy = b[1] - a[1];
    const lenSq = vx * vx + vy * vy;
    if (lenSq <= 1e-12) return Math.hypot(pt[0] - a[0], pt[1] - a[1]);
    const t = Math.max(0, Math.min(1, ((pt[0] - a[0]) * vx + (pt[1] - a[1]) * vy) / lenSq));
    return Math.hypot(pt[0] - (a[0] + t * vx), pt[1] - (a[1] + t * vy));
  },

  computeAngleArc(p1, pv, p2, maxR = 24, minR = 2) {
    const rArc = Math.min(
      maxR,
      Math.hypot(p1[0] - pv[0], p1[1] - pv[1]) * 0.45,
      Math.hypot(p2[0] - pv[0], p2[1] - pv[1]) * 0.45
    );
    if (rArc <= minR) return null;
    const a1 = Math.atan2(p1[1] - pv[1], p1[0] - pv[0]);
    const a2 = Math.atan2(p2[1] - pv[1], p2[0] - pv[0]);
    let diff = a2 - a1;
    while (diff <= -Math.PI) diff += Math.PI * 2;
    while (diff > Math.PI) diff -= Math.PI * 2;
    return { rArc, a1, a2, diff };
  },

  computeSignedShoelaceArea(pts) {
    if (!Array.isArray(pts) || pts.length < 3) return 0;
    let sum = 0;
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[(i + 1) % n];
      sum += x1 * y2 - x2 * y1;
    }
    return sum * 0.5;
  },

  computeShoelaceArea(pts) {
    return Math.abs(this.computeSignedShoelaceArea(pts));
  },

  computeWindingNumber(pt, ring) {
    if (!pt || !Array.isArray(ring) || ring.length < 3) return 0;
    const [px, py] = pt;
    let wn = 0;
    const n = ring.length;
    for (let i = 0; i < n; i++) {
      const [x1, y1] = ring[i];
      const [x2, y2] = ring[(i + 1) % n];
      if (y1 <= py) {
        if (y2 > py && (x2 - x1) * (py - y1) - (px - x1) * (y2 - y1) > 0) {
          wn++;
        }
      } else if (y2 <= py && (x2 - x1) * (py - y1) - (px - x1) * (y2 - y1) < 0) {
        wn--;
      }
    }
    return wn;
  },

  findPolygonInteriorPoint(face) {
    const n = Array.isArray(face) ? face.length : 0;
    if (n < 3) return [0, 0];
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const pointInOrOnTri = (p, a, b, c) => {
      const c1 = cross(a, b, p);
      const c2 = cross(b, c, p);
      const c3 = cross(c, a, p);
      return c1 >= -1e-10 && c2 >= -1e-10 && c3 >= -1e-10;
    };
    for (let i = 0; i < n; i++) {
      const a = face[(i - 1 + n) % n];
      const b = face[i];
      const c = face[(i + 1) % n];
      if (cross(a, b, c) <= 1e-10) continue;
      let empty = true;
      for (let j = 0; j < n; j++) {
        if (j === (i - 1 + n) % n || j === i || j === (i + 1) % n) continue;
        if (pointInOrOnTri(face[j], a, b, c)) {
          empty = false;
          break;
        }
      }
      if (empty) {
        return [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3];
      }
    }
    return this.getPolygonCentroid(face);
  },

  decomposeSelfIntersectingPolygon(ring) {
    if (!Array.isArray(ring) || ring.length < 3) return [];
    const cleaned = [];
    for (const p of ring) {
      if (!Array.isArray(p) || p.length < 2) continue;
      const x = Number(p[0]);
      const y = Number(p[1]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      const prev = cleaned[cleaned.length - 1];
      if (prev && Math.hypot(x - prev[0], y - prev[1]) <= 1e-7) continue;
      cleaned.push([x, y]);
    }
    while (
      cleaned.length > 1 &&
      Math.hypot(
        cleaned[cleaned.length - 1][0] - cleaned[0][0],
        cleaned[cleaned.length - 1][1] - cleaned[0][1]
      ) <= 1e-7
    ) {
      cleaned.pop();
    }
    const n = cleaned.length;
    if (n < 3) return [];

    const splits = Array.from({ length: n }, () => []);
    let hasIntersection = false;

    for (let i = 0; i < n; i++) {
      const a = cleaned[i];
      const b = cleaned[(i + 1) % n];
      const rdx = b[0] - a[0];
      const rdy = b[1] - a[1];
      const rLenSq = rdx * rdx + rdy * rdy;
      if (rLenSq <= 1e-14) continue;

      for (let j = i + 1; j < n; j++) {
        if (j === i + 1 || (i === 0 && j === n - 1)) continue;
        const c = cleaned[j];
        const d = cleaned[(j + 1) % n];
        const sdx = d[0] - c[0];
        const sdy = d[1] - c[1];
        const sLenSq = sdx * sdx + sdy * sdy;
        if (sLenSq <= 1e-14) continue;

        const denom = rdx * sdy - rdy * sdx;
        const cmpx = c[0] - a[0];
        const cmpy = c[1] - a[1];
        if (Math.abs(denom) > 1e-12) {
          const t = (cmpx * sdy - cmpy * sdx) / denom;
          const u = (cmpx * rdy - cmpy * rdx) / denom;
          if (t >= -1e-9 && t <= 1 + 1e-9 && u >= -1e-9 && u <= 1 + 1e-9) {
            const tc = Math.max(0, Math.min(1, t));
            const uc = Math.max(0, Math.min(1, u));
            splits[i].push(tc);
            splits[j].push(uc);
            hasIntersection = true;
          }
        } else {
          // Collinear check via perpendicular distance
          const perpDist = Math.abs(cmpx * rdy - cmpy * rdx) / Math.sqrt(rLenSq);
          if (perpDist <= 1e-7) {
            const tc1 = ((c[0] - a[0]) * rdx + (c[1] - a[1]) * rdy) / rLenSq;
            const tc2 = ((d[0] - a[0]) * rdx + (d[1] - a[1]) * rdy) / rLenSq;
            const ua1 = ((a[0] - c[0]) * sdx + (a[1] - c[1]) * sdy) / sLenSq;
            const ua2 = ((b[0] - c[0]) * sdx + (b[1] - c[1]) * sdy) / sLenSq;
            if (tc1 > 1e-7 && tc1 < 1 - 1e-7) { splits[i].push(tc1); hasIntersection = true; }
            if (tc2 > 1e-7 && tc2 < 1 - 1e-7) { splits[i].push(tc2); hasIntersection = true; }
            if (ua1 > 1e-7 && ua1 < 1 - 1e-7) { splits[j].push(ua1); hasIntersection = true; }
            if (ua2 > 1e-7 && ua2 < 1 - 1e-7) { splits[j].push(ua2); hasIntersection = true; }
          }
        }
      }
    }

    if (!hasIntersection) return [cleaned];

    const vertices = [];
    const getVertexId = (x, y) => {
      for (let k = 0; k < vertices.length; k++) {
        if (Math.hypot(vertices[k][0] - x, vertices[k][1] - y) <= 1e-5) return k;
      }
      vertices.push([x, y]);
      return vertices.length - 1;
    };

    const edgeSet = new Set();
    const edges = [];
    const addUndirectedEdge = (u, v) => {
      if (u === v) return;
      const key = u < v ? `${u}:${v}` : `${v}:${u}`;
      if (edgeSet.has(key)) return;
      edgeSet.add(key);
      edges.push([u, v]);
    };

    for (let i = 0; i < n; i++) {
      const a = cleaned[i];
      const b = cleaned[(i + 1) % n];
      const rawTs = [0, ...splits[i], 1].sort((p, q) => p - q);
      const ts = [];
      for (const t of rawTs) {
        if (!ts.length || t - ts[ts.length - 1] > 1e-7) ts.push(t);
      }
      if (ts[ts.length - 1] !== 1) ts[ts.length - 1] = 1;
      for (let s = 0; s < ts.length - 1; s++) {
        const t0 = ts[s];
        const t1 = ts[s + 1];
        const u = getVertexId(a[0] + t0 * (b[0] - a[0]), a[1] + t0 * (b[1] - a[1]));
        const v = getVertexId(a[0] + t1 * (b[0] - a[0]), a[1] + t1 * (b[1] - a[1]));
        addUndirectedEdge(u, v);
      }
    }

    const halfEdges = [];
    const outEdges = Array.from({ length: vertices.length }, () => []);
    for (const [u, v] of edges) {
      const pu = vertices[u];
      const pv = vertices[v];
      const i0 = halfEdges.length;
      const i1 = i0 + 1;
      halfEdges.push({ u, v, twin: i1, angle: Math.atan2(pv[1] - pu[1], pv[0] - pu[0]) });
      halfEdges.push({ u: v, v: u, twin: i0, angle: Math.atan2(pu[1] - pv[1], pu[0] - pv[0]) });
      outEdges[u].push(i0);
      outEdges[v].push(i1);
    }
    for (const list of outEdges) {
      list.sort((a, b) => halfEdges[a].angle - halfEdges[b].angle);
    }

    const visited = new Uint8Array(halfEdges.length);
    const keptFaces = [];
    for (let startIdx = 0; startIdx < halfEdges.length; startIdx++) {
      if (visited[startIdx]) continue;
      const facePts = [];
      let cur = startIdx;
      let closed = false;
      for (let step = 0; step < halfEdges.length; step++) {
        if (visited[cur]) break;
        visited[cur] = 1;
        const e = halfEdges[cur];
        facePts.push(vertices[e.u]);
        const list = outEdges[e.v];
        const deg = list.length;
        if (!deg) break;
        const pos = list.indexOf(e.twin);
        if (pos === -1) break;
        const nextIdx = list[(pos - 1 + deg) % deg];
        if (nextIdx === startIdx) {
          closed = true;
          break;
        }
        cur = nextIdx;
      }
      if (!closed || facePts.length < 3) continue;
      if (this.computeSignedShoelaceArea(facePts) <= 1e-9) continue;
      const interior = this.findPolygonInteriorPoint(facePts);
      if (this.computeWindingNumber(interior, cleaned) !== 0) {
        keptFaces.push(facePts);
      }
    }

    return keptFaces.length ? keptFaces : [cleaned];
  },

  getPolygonCentroid(pts) {
    if (!Array.isArray(pts) || !pts.length) return [0, 0];
    let ring = pts;
    if (pts.length >= 4) {
      const first = pts[0];
      const last = pts[pts.length - 1];
      if (Math.hypot(last[0] - first[0], last[1] - first[1]) <= 1.5) {
        ring = pts.slice(0, -1);
      }
    }
    const n = ring.length;
    if (n < 3) {
      return [
        ring.reduce((a, p) => a + p[0], 0) / n,
        ring.reduce((a, p) => a + p[1], 0) / n
      ];
    }
    let area2 = 0;
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < n; i++) {
      const [x1, y1] = ring[i];
      const [x2, y2] = ring[(i + 1) % n];
      const cross = x1 * y2 - x2 * y1;
      area2 += cross;
      cx += (x1 + x2) * cross;
      cy += (y1 + y2) * cross;
    }
    if (Math.abs(area2) > 1e-6) {
      return [cx / (3 * area2), cy / (3 * area2)];
    }
    return [
      ring.reduce((a, p) => a + p[0], 0) / n,
      ring.reduce((a, p) => a + p[1], 0) / n
    ];
  },

  computePolygonArea(points, cal, config, yAxisPref = "y1") {
    const dp = config.decimalPlaces;
    let ring = points.slice();
    if (ring.length >= 4) {
      const first = ring[0], last = ring[ring.length - 1];
      if (Math.hypot(last[0] - first[0], last[1] - first[1]) <= 1.5) ring = ring.slice(0, -1);
    }
    if (ring.length < 3) return { areaVal: 0, areaUnit: "pt²", areaStr: "0 pt²" };

    const faces = this.decomposeSelfIntersectingPolygon(ring);
    const areaPt2 = faces.reduce((acc, f) => acc + this.computeShoelaceArea(f), 0);
    let areaVal = areaPt2;
    let areaUnit = "pt²";
    const yAx = yAxisPref === "y2" && cal?.y2Axis ? cal.y2Axis : cal?.yAxis;

    if (cal?.homography?.H || (cal?.xAxis && yAx)) {
      const needsSubdiv =
        Boolean(cal.homography?.H) ||
        cal.xAxis?.mode === "log" || cal.xAxis?.mode === "ln" ||
        yAx?.mode === "log" || yAx?.mode === "ln";
      areaVal = 0;
      for (const face of faces) {
        const calPts = [];
        if (needsSubdiv) {
          const steps = 16;
          for (let i = 0; i < face.length; i++) {
            const p1 = face[i], p2 = face[(i + 1) % face.length];
            for (let s = 0; s < steps; s++) {
              const f = s / steps;
              const m = this.mapPointToPlotXY([p1[0] + f * (p2[0] - p1[0]), p1[1] + f * (p2[1] - p1[1])], cal, yAxisPref);
              calPts.push([m.x, m.y]);
            }
          }
        } else {
          for (const p of face) {
            const m = this.mapPointToPlotXY(p, cal, yAxisPref);
            calPts.push([m.x, m.y]);
          }
        }
        areaVal += this.computeShoelaceArea(calPts);
      }
      const sample = this.mapPointToPlotXY(ring[0], cal, yAxisPref);
      const ux = (sample.xUnit || "").trim();
      const uy = (sample.yUnit || "").trim();
      if (ux && uy) {
        areaUnit = ux.toLowerCase() === uy.toLowerCase() ? `${ux}²` : `${ux}·${uy}`;
      } else if (ux || uy) {
        areaUnit = ux ? `${ux}·Y` : `X·${uy}`;
      } else {
        areaUnit = "";
      }
    } else if (cal?.scaleBar) {
      const k = cal.scaleBar.unitsPerPt;
      areaVal = areaPt2 * k * k;
      const u = (cal.scaleBar.unit || "").trim();
      areaUnit = u ? `${u}²` : "";
    }

    const areaStr = `${this.fmtNum(areaVal, dp)}${areaUnit ? " " + areaUnit : ""}`;
    return { areaVal, areaUnit, areaStr };
  },

  computeSegmentStats(p1, p2, cal, config, yAxisPref = "y1") {
    const dp = config.decimalPlaces;
    const dxPt = p2[0] - p1[0];
    const dyPt = p2[1] - p1[1];
    const distPt = Math.hypot(dxPt, dyPt);
    const angleDeg = (Math.atan2(dyPt, dxPt) * 180) / Math.PI;

    let distVal = distPt;
    let distUnit = "pt";
    let hasUniformDist = true;
    let dxVal = dxPt;
    let dyVal = dyPt;
    let dxUnit = "pt";
    let dyUnit = "pt";
    let xRatio = null;
    let yRatio = null;
    let x1 = p1[0], x2 = p2[0], y1 = p1[1], y2 = p2[1];

    const yAx = yAxisPref === "y2" && cal?.y2Axis ? cal.y2Axis : cal?.yAxis;
    if (cal?.homography?.H || cal?.xAxis || yAx) {
      const m1 = this.mapPointToPlotXY(p1, cal, yAxisPref);
      const m2 = this.mapPointToPlotXY(p2, cal, yAxisPref);
      x1 = m1.x; y1 = m1.y; x2 = m2.x; y2 = m2.y;
      dxVal = x2 - x1; dyVal = y2 - y1;
      dxUnit = m1.xUnit || ""; dyUnit = m1.yUnit || "";
      if ((m1.xMode === "log" || m1.xMode === "ln") && x1 !== 0) xRatio = x2 / x1;
      if ((m1.yMode === "log" || m1.yMode === "ln") && y1 !== 0) yRatio = y2 / y1;

      const linearBoth =
        (cal.homography?.H || (cal.xAxis && yAx && cal.xAxis.mode === "linear" && yAx.mode === "linear")) &&
        dxUnit.toLowerCase() === dyUnit.toLowerCase();
      if (linearBoth) {
        distVal = Math.hypot(dxVal, dyVal);
        distUnit = dxUnit;
        hasUniformDist = true;
      } else if (cal.scaleBar) {
        distVal = distPt * cal.scaleBar.unitsPerPt;
        distUnit = cal.scaleBar.unit || "";
        hasUniformDist = true;
      } else {
        hasUniformDist = false;
      }
    } else if (cal?.scaleBar) {
      const k = cal.scaleBar.unitsPerPt;
      distVal = distPt * k;
      dxVal = dxPt * k;
      dyVal = dyPt * k;
      distUnit = cal.scaleBar.unit || "";
      dxUnit = distUnit;
      dyUnit = distUnit;
      hasUniformDist = true;
    }

    const uSuffix = (u) => (u ? " " + u : "");
    const parts = [];
    if (hasUniformDist) parts.push(`d=${this.fmtNum(distVal, dp)}${uSuffix(distUnit)}`);
    if (config.showDeltaXY || !hasUniformDist) {
      parts.push(
        xRatio !== null
          ? `ΔX=${this.fmtNum(dxVal, dp)}${uSuffix(dxUnit)} (×${this.fmtNum(xRatio, dp)})`
          : `ΔX=${this.fmtNum(dxVal, dp)}${uSuffix(dxUnit)}`,
        yRatio !== null
          ? `ΔY=${this.fmtNum(dyVal, dp)}${uSuffix(dyUnit)} (×${this.fmtNum(yRatio, dp)})`
          : `ΔY=${this.fmtNum(dyVal, dp)}${uSuffix(dyUnit)}`
      );
    }
    if (config.showAngle) parts.push(`θ=${this.fmtNum(angleDeg, 1)}°`);
    if (config.showPdfPoints && (cal?.scaleBar || cal?.xAxis || yAx || cal?.homography?.H)) {
      parts.push(`${this.fmtNum(distPt, 1)} pt`);
    }

    return {
      distPt,
      distVal: hasUniformDist ? distVal : null,
      distUnit: hasUniformDist ? distUnit : "",
      dxVal, dyVal, dxUnit, dyUnit, angleDeg, x1, y1, x2, y2,
      shortLabel: parts.join(" | ")
    };
  },

  computeVertexAngle(pPrev, pCurr, pNext, cal, yAxisPref = "y1") {
    if (!pPrev || !pCurr || !pNext) return null;
    const yAx = yAxisPref === "y2" && cal?.y2Axis ? cal.y2Axis : cal?.yAxis;
    const useDataSpace =
      !cal?.polar &&
      !cal?.ternary &&
      Boolean(
        cal?.homography?.H ||
          (cal?.xAxis && yAx && cal.xAxis.mode === "linear" && yAx.mode === "linear")
      );
    const a = useDataSpace ? this.mapPointToPlotXY(pPrev, cal, yAxisPref) : { x: pPrev[0], y: pPrev[1] };
    const b = useDataSpace ? this.mapPointToPlotXY(pCurr, cal, yAxisPref) : { x: pCurr[0], y: pCurr[1] };
    const c = useDataSpace ? this.mapPointToPlotXY(pNext, cal, yAxisPref) : { x: pNext[0], y: pNext[1] };
    const v1x = a.x - b.x, v1y = a.y - b.y;
    const v2x = c.x - b.x, v2y = c.y - b.y;
    const n1 = Math.hypot(v1x, v1y), n2 = Math.hypot(v2x, v2y);
    if (n1 <= 1e-9 || n2 <= 1e-9) return null;
    const cosA = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (n1 * n2)));
    const rad = Math.acos(cosA);
    return { deg: (rad * 180) / Math.PI, rad };
  },

  computeMeasurementInfo(m, cal, config, plot = null) {
    const dp = config.decimalPlaces;
    const yPref = m.yAxis === "y2" && cal?.y2Axis ? "y2" : "y1";
    if (m.type === "angle" && m.points.length >= 3) {
      const [p1, v, p2] = m.points;
      const v1x = p1[0] - v[0], v1y = p1[1] - v[1];
      const v2x = p2[0] - v[0], v2y = p2[1] - v[1];
      const n1 = Math.hypot(v1x, v1y), n2 = Math.hypot(v2x, v2y);
      const cosA = n1 > 1e-9 && n2 > 1e-9 ? Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (n1 * n2))) : 1;
      const rad = Math.acos(cosA);
      const deg = (rad * 180) / Math.PI;
      const shortLabel = `#${m.id} ∠=${this.fmtNum(deg, 2)}° (${this.fmtNum(rad, 3)} rad)`;
      return {
        shortLabel,
        fullComment: `Plot Angle #${m.id} [Page ${m.pageIndex + 1}]: ${this.fmtNum(deg, 2)}° (${this.fmtNum(rad, 4)} rad) | Calibration: ${this.formatCalibrationSummary(cal)}`,
        distanceStr: "",
        areaStr: "",
        dxStr: "",
        dyStr: "",
        angleStr: `${this.fmtNum(deg, 2)}°`,
        angleDeg: deg,
        angleRad: rad
      };
    }
    if (m.type === "circle" && m.points.length >= 3) {
      const fit = this.fitCircle3Points(m.points[0], m.points[1], m.points[2]);
      if (!fit) {
        return {
          shortLabel: `#${m.id} Circle (collinear)`,
          fullComment: `Plot Circle #${m.id} [Page ${m.pageIndex + 1}]: Collinear points`,
          distanceStr: "",
          areaStr: "",
          dxStr: "",
          dyStr: "",
          angleStr: ""
        };
      }
      let rVal = fit.r;
      let unit = "pt";
      const yAx = yPref === "y2" && cal?.y2Axis ? cal.y2Axis : cal?.yAxis;
      if (cal?.scaleBar) {
        rVal = fit.r * cal.scaleBar.unitsPerPt;
        unit = cal.scaleBar.unit || "";
      } else if (cal?.xAxis && yAx && cal.xAxis.mode === "linear" && yAx.mode === "linear") {
        const cMapped = this.mapPointToPlotXY([fit.cx, fit.cy], cal, yPref);
        const pMapped = this.mapPointToPlotXY(m.points[0], cal, yPref);
        if ((cal.xAxis.unit || "").toLowerCase() === (yAx.unit || "").toLowerCase()) {
          rVal = Math.hypot(pMapped.x - cMapped.x, pMapped.y - cMapped.y);
          unit = cal.xAxis.unit || "";
        }
      }
      const uSuf = unit ? ` ${unit}` : "";
      const areaU = unit ? ` ${unit}²` : " pt²";
      const diam = rVal * 2;
      const circ = 2 * Math.PI * rVal;
      const area = Math.PI * rVal * rVal;
      const shortLabel = `#${m.id} r=${this.fmtNum(rVal, dp)}${uSuf} | A=${this.fmtNum(area, dp)}${areaU}`;
      return {
        circleFit: fit,
        shortLabel,
        fullComment: `Plot Circle #${m.id} [Page ${m.pageIndex + 1}]: Center=${this.formatCursorReadout([fit.cx, fit.cy], cal, config, yPref)} | r=${this.fmtNum(rVal, dp)}${uSuf} | d=${this.fmtNum(diam, dp)}${uSuf} | C=${this.fmtNum(circ, dp)}${uSuf} | A=${this.fmtNum(area, dp)}${areaU}`,
        distanceStr: `r=${this.fmtNum(rVal, dp)}${uSuf}, C=${this.fmtNum(circ, dp)}${uSuf}`,
        areaStr: `${this.fmtNum(area, dp)}${areaU}`,
        dxStr: "",
        dyStr: "",
        angleStr: "",
        radiusVal: rVal,
        diameterVal: diam,
        circumferenceVal: circ,
        areaVal: area,
        distanceUnit: unit,
        areaUnit: unit ? `${unit}²` : "pt²",
        yAxis: yPref
      };
    }
    if (m.type === "point") {
      const pt = m.points[0];
      const coordStr = this.formatCursorReadout(pt, cal, config, yPref);
      const series = plot ? this.getSeriesById(plot, m.seriesId, config) : null;
      const seriesName = series ? series.name : "";
      const showSeriesTag = Boolean(
        plot &&
          series &&
          ((plot.series && plot.series.length > 1) || series.name !== "Series 1")
      );
      const prefix = showSeriesTag ? `${seriesName} #${m.id}` : `#${m.id}`;
      const seriesTag = seriesName ? ` [${seriesName}]` : "";
      const mappedPt = this.mapPointToPlotXY(pt, cal, yPref);
      const yAx = yPref === "y2" && cal?.y2Axis ? cal.y2Axis : cal?.yAxis;
      return {
        seriesName,
        shortLabel: `${prefix} ${coordStr}`,
        fullComment: `Plot Point${seriesTag} #${m.id} [Page ${m.pageIndex + 1}]: ${coordStr} | Calibration: ${this.formatCalibrationSummary(cal)}`,
        distanceStr: "",
        dxStr: cal?.homography?.H || cal?.xAxis
          ? `${this.fmtNum(mappedPt.x, dp)} ${mappedPt.xUnit}`.trim()
          : `${this.fmtNum(pt[0], 1)} pt`,
        dyStr: cal?.homography?.H || yAx
          ? `${this.fmtNum(mappedPt.y, dp)} ${mappedPt.yUnit}`.trim()
          : `${this.fmtNum(pt[1], 1)} pt`,
        angleStr: "",
        xVal: mappedPt.x,
        yVal: mappedPt.y,
        xUnit: mappedPt.xUnit || (cal?.xAxis || cal?.homography?.H ? "" : "pt"),
        yUnit: mappedPt.yUnit || (yAx || cal?.homography?.H ? "" : "pt"),
        yAxis: yPref
      };
    }

    if (m.type === "line") {
      const seg = this.computeSegmentStats(m.points[0], m.points[1], cal, config, yPref);
      const p1Str = this.formatCursorReadout(m.points[0], cal, config, yPref);
      const p2Str = this.formatCursorReadout(m.points[1], cal, config, yPref);
      return {
        shortLabel: `#${m.id} ${seg.shortLabel}`,
        fullComment: `Plot Line #${m.id} [Page ${m.pageIndex + 1}]: ${seg.shortLabel}\nFrom ${p1Str} to ${p2Str}\nCalibration: ${this.formatCalibrationSummary(cal)}`,
        distanceStr:
          seg.distVal !== null
            ? `${this.fmtNum(seg.distVal, dp)}${seg.distUnit ? " " + seg.distUnit : ""}`
            : "",
        dxStr: `${this.fmtNum(seg.dxVal, dp)}${seg.dxUnit ? " " + seg.dxUnit : ""}`,
        dyStr: `${this.fmtNum(seg.dyVal, dp)}${seg.dyUnit ? " " + seg.dyUnit : ""}`,
        angleStr: `${this.fmtNum(seg.angleDeg, 1)}°`,
        distanceVal: seg.distVal,
        distanceUnit: seg.distUnit || "",
        dxVal: seg.dxVal,
        dyVal: seg.dyVal,
        xUnit: seg.dxUnit || "",
        yUnit: seg.dyUnit || "",
        angleDeg: seg.angleDeg,
        angleRad: (seg.angleDeg * Math.PI) / 180,
        yAxis: yPref
      };
    }

    // Polyline (open or closed)
    const isClosed = this.isPolylineClosed(m);
    const segPts = this.getClosedPolylinePoints(m.points, isClosed);

    let totalPt = 0;
    let totalCal = 0;
    let allHaveDist = true;
    let unit = "";
    const segLabels = [];
    for (let i = 1; i < segPts.length; i++) {
      const seg = this.computeSegmentStats(segPts[i - 1], segPts[i], cal, config, yPref);
      totalPt += seg.distPt;
      if (seg.distVal !== null) {
        totalCal += seg.distVal;
        unit = seg.distUnit;
      } else {
        allHaveDist = false;
      }
      segLabels.push(
        seg.distVal !== null
          ? `${this.fmtNum(seg.distVal, dp)}${seg.distUnit ? " " + seg.distUnit : ""}`
          : `${this.fmtNum(seg.distPt, 1)} pt`
      );
    }
    const net = this.computeSegmentStats(
      segPts[0],
      segPts[segPts.length - 1],
      cal,
      config,
      yPref
    );
    const lenStr = allHaveDist
      ? `${this.fmtNum(totalCal, dp)}${unit ? " " + unit : ""}`
      : `${this.fmtNum(totalPt, 1)} pt`;

    if (isClosed) {
      const areaInfo = this.computePolygonArea(segPts, cal, config, yPref);
      const areaStr = areaInfo.areaStr;
      const vertCount = Math.max(3, segPts.length - 1);
      const shortLabel = `#${m.id} P=${lenStr} | A=${areaStr}`;
      return {
        isClosed: true,
        areaVal: areaInfo.areaVal,
        areaUnit: areaInfo.areaUnit,
        areaStr,
        vertexCount: vertCount,
        shortLabel,
        fullComment:
          `Plot Closed Polyline #${m.id} [Page ${m.pageIndex + 1}]: Perimeter = ${lenStr} | Area = ${areaStr} (${vertCount} vertices)\n` +
          `Segments: [${segLabels.join(", ")}]\n` +
          `Calibration: ${this.formatCalibrationSummary(cal)}`,
        distanceStr: lenStr,
        distanceVal: allHaveDist ? totalCal : totalPt,
        distanceUnit: allHaveDist ? unit : "pt",
        dxStr: "",
        dyStr: "",
        angleStr: "",
        yAxis: yPref
      };
    }

    const aucInfo = this.computeCurveAUC(segPts, cal, config, yPref);
    const aucSuffix = aucInfo ? ` | AUC=${aucInfo.aucStr}` : "";
    const shortLabel = `#${m.id} L=${lenStr}${aucSuffix}`;
    return {
      isClosed: false,
      areaVal: aucInfo ? aucInfo.aucVal : null,
      areaUnit: aucInfo ? aucInfo.aucUnit : "",
      areaStr: aucInfo ? `AUC=${aucInfo.aucStr}` : "",
      aucVal: aucInfo ? aucInfo.aucVal : null,
      aucUnit: aucInfo ? aucInfo.aucUnit : "",
      shortLabel,
      fullComment:
        `Plot Polyline #${m.id} [Page ${m.pageIndex + 1}]: Total Length = ${lenStr} (${segPts.length} pts)${aucSuffix}\n` +
        `Segments: [${segLabels.join(", ")}]\n` +
        `Net Displacement: ${net.shortLabel}\n` +
        `Calibration: ${this.formatCalibrationSummary(cal)}`,
      distanceStr: lenStr,
      distanceVal: allHaveDist ? totalCal : totalPt,
      distanceUnit: allHaveDist ? unit : "pt",
      dxStr: `${this.fmtNum(net.dxVal, dp)}${net.dxUnit ? " " + net.dxUnit : ""}`,
      dyStr: `${this.fmtNum(net.dyVal, dp)}${net.dyUnit ? " " + net.dyUnit : ""}`,
      dxVal: net.dxVal,
      dyVal: net.dyVal,
      angleStr: `${this.fmtNum(net.angleDeg, 1)}°`,
      angleDeg: net.angleDeg,
      yAxis: yPref
    };
  },

  computeTrapezoidalAUC(coords, baseline = 0) {
    let auc = 0;
    for (let i = 1; i < coords.length; i++) {
      auc += (coords[i].x - coords[i - 1].x) * (((coords[i].y - baseline) + (coords[i - 1].y - baseline)) / 2);
    }
    return auc;
  },

  integrateCurveOverBaseline(curveXY, baseXY, { polar = false } = {}) {
    if (!Array.isArray(curveXY) || curveXY.length < 2 || !Array.isArray(baseXY) || baseXY.length < 2) {
      return null;
    }
    const rawBase = baseXY
      .filter((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y))
      .slice()
      .sort((a, b) => a.x - b.x);
    if (rawBase.length < 2) return null;

    const base = [];
    for (const p of rawBase) {
      const prev = base[base.length - 1];
      if (prev && Math.abs(p.x - prev.x) <= 1e-12) {
        prev.y = p.y;
      } else {
        base.push({ x: p.x, y: p.y });
      }
    }
    if (base.length < 2) return null;
    const bMin = base[0].x;
    const bMax = base[base.length - 1].x;
    if (bMax - bMin <= 1e-12) return null;

    const evalBaseY = (x) => {
      if (x <= bMin) return base[0].y;
      if (x >= bMax) return base[base.length - 1].y;
      for (let i = 1; i < base.length; i++) {
        const b0 = base[i - 1];
        const b1 = base[i];
        if (x <= b1.x) {
          const span = b1.x - b0.x;
          if (span <= 1e-12) return b1.y;
          const t = (x - b0.x) / span;
          return b0.y + t * (b1.y - b0.y);
        }
      }
      return base[base.length - 1].y;
    };

    let curve = curveXY.filter((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y));
    if (curve.length < 2) return null;
    let allNonInc = true;
    let hasStrictDec = false;
    for (let i = 1; i < curve.length; i++) {
      if (curve[i].x > curve[i - 1].x + 1e-12) {
        allNonInc = false;
        break;
      }
      if (curve[i].x < curve[i - 1].x - 1e-12) hasStrictDec = true;
    }
    if (allNonInc && hasStrictDec) curve = curve.slice().reverse();

    let auc = 0;
    let hasOverlap = false;
    for (let i = 1; i < curve.length; i++) {
      const p1 = curve[i - 1];
      const p2 = curve[i];
      const segMin = Math.min(p1.x, p2.x);
      const segMax = Math.max(p1.x, p2.x);
      if (segMax <= bMin + 1e-12 || segMin >= bMax - 1e-12 || segMax - segMin <= 1e-12) continue;

      const forward = p2.x >= p1.x;
      const dxFull = p2.x - p1.x;
      const clipAt = (x) => ({ x, y: p1.y + ((x - p1.x) / dxFull) * (p2.y - p1.y) });
      const lo = Math.max(segMin, bMin);
      const hi = Math.min(segMax, bMax);
      if (hi - lo <= 1e-12) continue;

      const xa = forward ? lo : hi;
      const xb = forward ? hi : lo;
      const ya = clipAt(xa).y;
      const yb = clipAt(xb).y;

      const knots = [xa];
      for (const bp of base) {
        if (bp.x > lo + 1e-12 && bp.x < hi - 1e-12) knots.push(bp.x);
      }
      knots.push(xb);
      knots.sort((a, b) => (forward ? a - b : b - a));

      const yAt = (x) => ya + ((x - xa) / (xb - xa)) * (yb - ya);
      for (let k = 1; k < knots.length; k++) {
        const u0 = knots[k - 1];
        const u1 = knots[k];
        if (Math.abs(u1 - u0) <= 1e-12) continue;
        const v0 = yAt(u0);
        const v1 = yAt(u1);
        const b0 = evalBaseY(u0);
        const b1 = evalBaseY(u1);
        if (polar) {
          auc += (u1 - u0) * (((v0 * v0 - b0 * b0) + (v1 * v1 - b1 * b1)) / 4);
        } else {
          auc += (u1 - u0) * (((v0 - b0) + (v1 - b1)) / 2);
        }
        hasOverlap = true;
      }
    }
    return hasOverlap ? auc : null;
  },

  computeCurveAUC(points, cal, config, yAxisPref = "y1") {
    const basePts = cal?.baseline?.points;
    if (!Array.isArray(points) || points.length < 2 || !Array.isArray(basePts) || basePts.length < 2) {
      return null;
    }
    if (cal?.ternary) return null;

    const subdivide = (pts, steps = 16) => {
      const out = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const p1 = pts[i];
        const p2 = pts[i + 1];
        for (let s = 0; s < steps; s++) {
          const f = s / steps;
          out.push([p1[0] + f * (p2[0] - p1[0]), p1[1] + f * (p2[1] - p1[1])]);
        }
      }
      out.push(pts[pts.length - 1]);
      return out;
    };

    const yAx = yAxisPref === "y2" && cal?.y2Axis ? cal.y2Axis : cal?.yAxis;
    let auc = null;
    let aucUnit = "";

    if (cal?.polar?.center && Number.isFinite(cal.polar.unitsPerPt) && cal.polar.unitsPerPt > 0) {
      const mapPolar = (pts) => {
        const sub = subdivide(pts, 16);
        const ref = cal.polar.refAngle || 0;
        const tau = Math.PI * 2;
        const out = [];
        let prevTheta = null;
        for (const p of sub) {
          const dx = p[0] - cal.polar.center[0];
          const dy = p[1] - cal.polar.center[1];
          const r = Math.hypot(dx, dy) * cal.polar.unitsPerPt;
          let theta = (((Math.atan2(dy, dx) - ref) % tau) + tau) % tau;
          if (prevTheta !== null) {
            while (theta - prevTheta > Math.PI) theta -= tau;
            while (theta - prevTheta < -Math.PI) theta += tau;
          }
          prevTheta = theta;
          out.push({ x: theta, y: r });
        }
        return out;
      };
      const curvePol = mapPolar(points);
      const basePol = mapPolar(basePts);
      const tau = Math.PI * 2;
      const shift = Math.round((curvePol[0].x - basePol[0].x) / tau) * tau;
      for (const bp of basePol) bp.x += shift;
      auc = this.integrateCurveOverBaseline(curvePol, basePol, { polar: true });
      const u = (cal.polar.unit || "").trim();
      aucUnit = u ? `${u}²` : "pt²";
    } else if (cal?.homography?.H || (cal?.xAxis && yAx)) {
      const needsSubdiv =
        Boolean(cal.homography?.H) ||
        cal.xAxis?.mode === "log" || cal.xAxis?.mode === "ln" ||
        yAx?.mode === "log" || yAx?.mode === "ln";
      const mapPolyline = (pts) =>
        (needsSubdiv ? subdivide(pts, 16) : pts).map((p) => this.mapPointToPlotXY(p, cal, yAxisPref));
      const curveXY = mapPolyline(points);
      const baseXY = mapPolyline(basePts);
      if (
        curveXY.some((m) => !Number.isFinite(m.x) || !Number.isFinite(m.y)) ||
        baseXY.some((m) => !Number.isFinite(m.x) || !Number.isFinite(m.y))
      ) {
        return null;
      }
      auc = this.integrateCurveOverBaseline(curveXY, baseXY);
      const xU = curveXY[0].xUnit || "";
      const yU = curveXY[0].yUnit || "";
      aucUnit = xU && yU ? (xU === yU ? `${xU}²` : `${xU}·${yU}`) : xU || yU || "pt²";
    } else if (cal?.scaleBar && Number.isFinite(cal.scaleBar.unitsPerPt) && cal.scaleBar.unitsPerPt > 0) {
      const k = cal.scaleBar.unitsPerPt;
      const curveXY = points.map((p) => ({ x: p[0] * k, y: p[1] * k }));
      const baseXY = basePts.map((p) => ({ x: p[0] * k, y: p[1] * k }));
      auc = this.integrateCurveOverBaseline(curveXY, baseXY);
      const u = (cal.scaleBar.unit || "").trim();
      aucUnit = u ? `${u}²` : "pt²";
    } else {
      return null;
    }

    if (auc === null || !Number.isFinite(auc)) return null;
    return {
      aucVal: auc,
      aucUnit,
      aucStr: `${this.fmtNum(auc, config.decimalPlaces)} ${aucUnit}`.trim()
    };
  },

  computeSeriesFWHM(sortedCoords, cal) {
    if (!Array.isArray(sortedCoords) || sortedCoords.length < 3) return NaN;
    const n = sortedCoords.length;
    let baseEval = null;
    if (cal?.baseline?.points?.length >= 2 && !cal.ternary && !cal.polar) {
      const bMapped = cal.baseline.points
        .map((bp) => this.mapPointToPlotXY(bp, cal, "y1"))
        .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y))
        .sort((a, b) => a.x - b.x);
      if (bMapped.length >= 2) {
        baseEval = (x) => {
          if (x <= bMapped[0].x) return bMapped[0].y;
          if (x >= bMapped[bMapped.length - 1].x) return bMapped[bMapped.length - 1].y;
          for (let i = 1; i < bMapped.length; i++) {
            const b0 = bMapped[i - 1];
            const b1 = bMapped[i];
            if (x <= b1.x) {
              const span = b1.x - b0.x;
              return span <= 1e-12 ? b1.y : b0.y + ((x - b0.x) / span) * (b1.y - b0.y);
            }
          }
          return bMapped[bMapped.length - 1].y;
        };
      }
    }
    let heights;
    if (baseEval) {
      heights = sortedCoords.map((c) => c.y - baseEval(c.x));
    } else {
      let minY = Infinity;
      for (const c of sortedCoords) {
        if (c.y < minY) minY = c.y;
      }
      heights = sortedCoords.map((c) => c.y - minY);
    }

    let peakIdx = 0;
    for (let i = 1; i < n; i++) {
      if (heights[i] > heights[peakIdx]) peakIdx = i;
    }
    const peakH = heights[peakIdx];
    if (peakIdx <= 0 || peakIdx >= n - 1 || !Number.isFinite(peakH) || peakH <= 1e-12) {
      return NaN;
    }
    const halfH = peakH * 0.5;

    let xL = null;
    for (let i = peakIdx - 1; i >= 0; i--) {
      if (heights[i] <= halfH) {
        const dh = heights[i + 1] - heights[i];
        const f = Math.abs(dh) > 1e-12 ? (halfH - heights[i]) / dh : 0;
        xL = sortedCoords[i].x + f * (sortedCoords[i + 1].x - sortedCoords[i].x);
        break;
      }
    }
    let xR = null;
    for (let j = peakIdx + 1; j < n; j++) {
      if (heights[j] <= halfH) {
        const dh = heights[j - 1] - heights[j];
        const f = Math.abs(dh) > 1e-12 ? (heights[j - 1] - halfH) / dh : 0;
        xR = sortedCoords[j - 1].x + f * (sortedCoords[j].x - sortedCoords[j - 1].x);
        break;
      }
    }
    return xL !== null && xR !== null && xR > xL ? xR - xL : NaN;
  },

  computeSeriesStats(plot, seriesId, config) {
    if (!plot) return null;
    this.ensurePlotSeries(plot, config);
    const defaultSid = plot.series[0].id;
    const sid = seriesId || plot.activeSeriesId || defaultSid;
    const series = this.getSeriesById(plot, sid, config);
    const pts = plot.measurements.filter(
      (m) => m.type === "point" && (Number(m.seriesId) || defaultSid) === sid
    );
    if (pts.length < 2) return null;
    const mappedRows = pts
      .map((m) => {
        const yPref = m.yAxis === "y2" && plot.calibration?.y2Axis ? "y2" : "y1";
        const c = this.mapPointToPlotXY(m.points[0], plot.calibration, yPref);
        return { ...c, pdf: m.points[0] };
      })
      .filter((c) => Number.isFinite(c.x) && Number.isFinite(c.y));
    const n = mappedRows.length;
    if (n < 2) return null;
    const xUnit = String(mappedRows[0].xUnit || "").trim();
    const yUnit = String(mappedRows[0].yUnit || "").trim();
    let sumX = 0, sumY = 0, minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const c of mappedRows) {
      sumX += c.x; sumY += c.y;
      if (c.x < minX) minX = c.x;
      if (c.x > maxX) maxX = c.x;
      if (c.y < minY) minY = c.y;
      if (c.y > maxY) maxY = c.y;
    }
    const meanX = sumX / n;
    const meanY = sumY / n;
    const medianOf = (arr) => {
      const sorted = arr.slice().sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    };
    const medianX = medianOf(mappedRows.map((c) => c.x));
    const medianY = medianOf(mappedRows.map((c) => c.y));
    let sxx = 0, syy = 0, sxy = 0;
    for (const c of mappedRows) {
      const dx = c.x - meanX;
      const dy = c.y - meanY;
      sxx += dx * dx;
      syy += dy * dy;
      sxy += dx * dy;
    }
    const slope = sxx > 1e-12 ? sxy / sxx : 0;
    const intercept = meanY - slope * meanX;
    const r2 = sxx > 1e-12 && syy > 1e-12 ? (sxy * sxy) / (sxx * syy) : NaN;

    const cal = plot.calibration;
    let avgDist = NaN;
    let avgDistUnit = "";
    const hasXYCal = Boolean(cal?.xAxis || cal?.yAxis || cal?.homography?.H);
    if (cal?.scaleBar?.unitsPerPt > 0 && !hasXYCal) {
      let dSum = 0;
      for (let i = 1; i < n; i++) {
        dSum += Math.hypot(
          mappedRows[i].pdf[0] - mappedRows[i - 1].pdf[0],
          mappedRows[i].pdf[1] - mappedRows[i - 1].pdf[1]
        );
      }
      avgDist = (dSum / (n - 1)) * cal.scaleBar.unitsPerPt;
      avgDistUnit = String(cal.scaleBar.unit || "").trim();
    } else if (xUnit.toLowerCase() === yUnit.toLowerCase()) {
      let dSum = 0;
      for (let i = 1; i < n; i++) {
        dSum += Math.hypot(
          mappedRows[i].x - mappedRows[i - 1].x,
          mappedRows[i].y - mappedRows[i - 1].y
        );
      }
      avgDist = dSum / (n - 1);
      avgDistUnit = xUnit;
    }

    const sortedRows = mappedRows.slice().sort((a, b) => a.x - b.x);
    const dxs = [];
    for (let i = 1; i < sortedRows.length; i++) dxs.push(sortedRows[i].x - sortedRows[i - 1].x);
    const meanDx = dxs.reduce((a, b) => a + b, 0) / dxs.length;
    const sdDx = dxs.length >= 2
      ? Math.sqrt(dxs.reduce((a, d) => a + (d - meanDx) * (d - meanDx), 0) / (dxs.length - 1))
      : 0;
    const xuLower = xUnit.toLowerCase();
    const isiRateHz = meanDx > 0
      ? xuLower === "s" ? 1 / meanDx
        : xuLower === "ms" ? 1000 / meanDx
          : (xuLower === "us" || xuLower === "μs" || xuLower === "µs") ? 1e6 / meanDx
            : NaN
      : NaN;

    const fwhm = n >= 3 ? this.computeSeriesFWHM(sortedRows, cal) : NaN;

    let auc = NaN;
    let aucUnit = "";
    if (cal?.baseline?.points?.length >= 2) {
      const sortedPdfPts = sortedRows.map((r) => r.pdf);
      const aucInfo = this.computeCurveAUC(sortedPdfPts, cal, config, "y1");
      if (aucInfo && Number.isFinite(aucInfo.aucVal)) {
        auc = aucInfo.aucVal;
        aucUnit = aucInfo.aucUnit || "";
      }
    }
    return {
      seriesName: series?.name || `Series ${sid}`,
      n, minX, maxX, minY, maxY, meanX, meanY, medianX, medianY, slope, intercept, r2, auc, aucUnit,
      xUnit, yUnit, avgDist, avgDistUnit, meanDx, sdDx, isiRateHz, fwhm
    };
  },

  fmtNum(n, dp) {
    if (!Number.isFinite(n)) return "NaN";
    const abs = Math.abs(n);
    if (abs !== 0 && (abs >= 1e6 || abs < Math.pow(10, -Math.max(3, dp)))) {
      return n.toExponential(Math.max(1, dp));
    }
    return Number(n.toFixed(dp)).toString();
  },

  formatCalibrationSummary(cal) {
    if (!cal) return "Uncalibrated (pt)";
    const parts = [];
    if (cal.homography?.H) {
      parts.push(`4-Pt Homography${cal.homography.xUnit || cal.homography.yUnit ? ` (${cal.homography.xUnit || "X"}, ${cal.homography.yUnit || "Y"})` : ""}`);
    }
    if (cal.polar) {
      parts.push(`Polar(r=${cal.polar.rMax}${cal.polar.unit ? " " + cal.polar.unit : ""}, ${cal.polar.angleUnit || "deg"})`);
    }
    if (cal.ternary) {
      parts.push(`Ternary(${cal.ternary.labels.join("/")}, sum=${cal.ternary.scale})`);
    }
    for (const [label, ax] of [["X", cal.xAxis], ["Y", cal.yAxis], ["Y2", cal.y2Axis]]) {
      if (ax) {
        parts.push(
          `${label}:${ax.v1}→${ax.v2}${ax.unit ? " " + ax.unit : ""}${ax.mode !== "linear" ? `(${ax.mode})` : ""}`
        );
      }
    }
    if (!parts.length && cal.scaleBar) {
      parts.push(
        `Scale:${cal.scaleBar.knownLength}${cal.scaleBar.unit ? " " + cal.scaleBar.unit : ""}`
      );
    }
    if (cal.baseline?.points?.length >= 2) {
      parts.push("Base");
    }
    return parts.length ? parts.join(" | ") : "Uncalibrated (pt)";
  },

  formatCursorReadout(pt, cal, config, yAxisPref = "y1") {
    const dp = config.decimalPlaces;
    if (cal?.polar) {
      const dx = pt[0] - cal.polar.center[0];
      const dy = pt[1] - cal.polar.center[1];
      const rPt = Math.hypot(dx, dy);
      const rVal = rPt * cal.polar.unitsPerPt;
      const tau = Math.PI * 2;
      const thetaRad = (((Math.atan2(dy, dx) - (cal.polar.refAngle || 0)) % tau) + tau) % tau;
      const angStr =
        cal.polar.angleUnit === "rad"
          ? `${this.fmtNum(thetaRad, dp)} rad`
          : `${this.fmtNum((thetaRad * 180) / Math.PI, 1)}°`;
      return `(r=${this.fmtNum(rVal, dp)}${cal.polar.unit ? " " + cal.polar.unit : ""}, θ=${angStr})`;
    }
    if (cal?.ternary) {
      const [A, B, C] = cal.ternary.vertices;
      const denom = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1]);
      if (Math.abs(denom) > 1e-9) {
        const wA = ((B[1] - C[1]) * (pt[0] - C[0]) + (C[0] - B[0]) * (pt[1] - C[1])) / denom;
        const wB = ((C[1] - A[1]) * (pt[0] - C[0]) + (A[0] - C[0]) * (pt[1] - C[1])) / denom;
        const wC = 1 - wA - wB;
        const sc = cal.ternary.scale || 100;
        const [nA, nB, nC] = cal.ternary.labels;
        return `(${nA}=${this.fmtNum(wA * sc, 1)}, ${nB}=${this.fmtNum(wB * sc, 1)}, ${nC}=${this.fmtNum(wC * sc, 1)})`;
      }
    }
    if (cal?.homography?.H || cal?.xAxis || cal?.yAxis || cal?.y2Axis) {
      const effectiveY = yAxisPref === "y2" && cal.y2Axis
        ? "y2"
        : !cal.yAxis && cal.y2Axis
          ? "y2"
          : "y1";
      const mapped = this.mapPointToPlotXY(pt, cal, effectiveY);
      const xStr = cal.homography?.H || cal.xAxis
        ? `${this.fmtNum(mapped.x, dp)}${mapped.xUnit ? " " + mapped.xUnit : ""}`
        : `${this.fmtNum(pt[0], 1)} pt`;
      const hasY = Boolean(cal.homography?.H || (effectiveY === "y2" && cal.y2Axis) || cal.yAxis);
      const yStr = hasY
        ? `${this.fmtNum(mapped.y, dp)}${mapped.yUnit ? " " + mapped.yUnit : ""}`
        : `${this.fmtNum(pt[1], 1)} pt`;
      const yTag = effectiveY === "y2" && cal.y2Axis ? " [Y2]" : "";
      return `(${xStr}, ${yStr})${yTag}`;
    }
    if (cal?.scaleBar?.unitsPerPt > 0 && Array.isArray(cal.scaleBar.p1)) {
      const u = Number(cal.scaleBar.unitsPerPt);
      const uSuf = cal.scaleBar.unit ? ` ${cal.scaleBar.unit}` : "";
      const dx = (pt[0] - cal.scaleBar.p1[0]) * u;
      const dy = (pt[1] - cal.scaleBar.p1[1]) * u;
      return `(${this.fmtNum(dx, dp)}${uSuf}, ${this.fmtNum(dy, dp)}${uSuf})`;
    }
    return `(${this.fmtNum(pt[0], 1)}, ${this.fmtNum(pt[1], 1)}) pt`;
  },

  formatLiveDraftReadout(session, config) {
    const d = session.draft;
    if (!d || !d.points.length || !d.hoverPt) return "Drawing...";
    if (d.tool === "area") {
      const p1 = d.points[0], p2 = d.hoverPt;
      return `New Plot Area: ${this.fmtNum(Math.abs(p2[0] - p1[0]), 0)} × ${this.fmtNum(Math.abs(p2[1] - p1[1]), 0)} pt`;
    }
    const plot = session.plots.find((p) => p.id === d.plotId);
    const cal = plot?.calibration || null;
    if (["scale", "calibX", "calibY", "calibY2", "calibPolar"].includes(d.tool)) {
      const p1 = d.points[0], p2 = d.hoverPt;
      const dist = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
      const ang = (Math.atan2(p2[1] - p1[1], p2[0] - p1[0]) * 180) / Math.PI;
      return `${plot?.label || "Plot"} ${TOOL_LABELS[d.tool]}: ${this.fmtNum(dist, 1)} pt | θ=${this.fmtNum(ang, 1)}°`;
    }
    if (d.tool === "calibHomography") {
      return `4-Pt Warp: click corner ${d.points.length + 1} of 4`;
    }
    if (d.tool === "calibTernary") {
      return `Ternary: click vertex ${["A", "B", "C"][d.points.length] || "?"} (${d.points.length + 1}/3)`;
    }
    if (d.tool === "calibBaseline") {
      return `Baseline: ${d.points.length} pt(s) — Enter or dbl-click to finish (min 2 pts)`;
    }
    if (d.tool === "line") {
      return this.computeSegmentStats(d.points[0], d.hoverPt, cal, config, session.activeYAxis).shortLabel;
    }
    if (d.tool === "angle") {
      if (d.points.length === 1) return "Angle: click vertex (point 2 of 3)";
      const tmp = { id: 0, pageIndex: d.pageIndex, type: "angle", points: [d.points[0], d.points[1], d.hoverPt] };
      return this.computeMeasurementInfo(tmp, cal, config, plot).shortLabel.replace(/^#0\s+/, "");
    }
    if (d.tool === "circle") {
      if (d.points.length === 1) return "Circle: click point 2 of 3";
      const tmp = { id: 0, pageIndex: d.pageIndex, type: "circle", points: [d.points[0], d.points[1], d.hoverPt] };
      return this.computeMeasurementInfo(tmp, cal, config, plot).shortLabel.replace(/^#0\s+/, "");
    }
    const previewPts = [...d.points, d.hoverPt];
    const tmp = {
      id: 0, pageIndex: d.pageIndex, type: "polyline",
      closed: Boolean(d.snappingToClose && d.points.length >= 3),
      yAxis: session.activeYAxis,
      points: previewPts
    };
    const txt = this.computeMeasurementInfo(tmp, cal, config, plot).shortLabel.replace(/^#0\s+/, "");
    return d.snappingToClose ? `Close loop: ${txt}` : txt;
  },

  normalizeAxisTransform(tr) {
    if (!tr || typeof tr !== "object" || tr.type === "identity" || !tr.type) {
      return { type: "identity" };
    }
    if (tr.type === "linear") {
      const a = Number(tr.a);
      const b = tr.b === undefined || tr.b === "" ? 0 : Number(tr.b);
      if (!Number.isFinite(a) || Math.abs(a) <= 1e-12 || !Number.isFinite(b)) return null;
      return { type: "linear", a, b };
    }
    if (tr.type === "reciprocal") {
      const c = Number(tr.c);
      if (!Number.isFinite(c) || Math.abs(c) <= 1e-12) return null;
      return { type: "reciprocal", c };
    }
    return null;
  },

  applyAxisLinkTransform(val, tr) {
    if (!Number.isFinite(val)) return NaN;
    if (!tr || tr.type === "identity") return val;
    if (tr.type === "linear") {
      if (!Number.isFinite(tr.a) || !Number.isFinite(tr.b)) return NaN;
      return tr.a * val + tr.b;
    }
    if (tr.type === "reciprocal") {
      if (!Number.isFinite(tr.c) || Math.abs(val) <= 1e-12) return NaN;
      return tr.c / val;
    }
    return NaN;
  },

  invertAxisLinkTransform(val, tr) {
    if (!Number.isFinite(val)) return NaN;
    if (!tr || tr.type === "identity") return val;
    if (tr.type === "linear") {
      if (!Number.isFinite(tr.a) || Math.abs(tr.a) <= 1e-12 || !Number.isFinite(tr.b)) return NaN;
      return (val - tr.b) / tr.a;
    }
    if (tr.type === "reciprocal") {
      if (!Number.isFinite(tr.c) || Math.abs(val) <= 1e-12) return NaN;
      return tr.c / val;
    }
    return NaN;
  },

  buildOffsetAxisFromSource(srcAxis, anchorPdfPt, anchorVal) {
    if (
      !srcAxis ||
      !Array.isArray(srcAxis.p1) ||
      !Array.isArray(srcAxis.p2) ||
      !Array.isArray(anchorPdfPt) ||
      anchorPdfPt.length < 2
    ) {
      return null;
    }
    const mode = srcAxis.mode === "log" || srcAxis.mode === "ln" ? srcAxis.mode : "linear";
    const ax = Number(anchorPdfPt[0]);
    const ay = Number(anchorPdfPt[1]);
    const av = Number(anchorVal);
    if (!Number.isFinite(ax) || !Number.isFinite(ay) || !Number.isFinite(av)) return null;
    const dx = Number(srcAxis.p2[0]) - Number(srcAxis.p1[0]);
    const dy = Number(srcAxis.p2[1]) - Number(srcAxis.p1[1]);
    if (!Number.isFinite(dx) || !Number.isFinite(dy) || Math.hypot(dx, dy) <= 1e-9) return null;
    let v2;
    if (mode === "log" || mode === "ln") {
      if (av <= 0 || srcAxis.v1 <= 0 || srcAxis.v2 <= 0) return null;
      v2 = av * (srcAxis.v2 / srcAxis.v1);
    } else {
      v2 = av + (srcAxis.v2 - srcAxis.v1);
    }
    if (!Number.isFinite(v2) || v2 === av) return null;
    return {
      p1: [ax, ay],
      p2: [ax + dx, ay + dy],
      v1: av,
      v2,
      unit: String(srcAxis.unit || ""),
      mode
    };
  },

  clipLineToRect(p0, dir, rectPdf) {
    if (!Array.isArray(p0) || !Array.isArray(dir) || !Array.isArray(rectPdf) || rectPdf.length < 4) {
      return null;
    }
    const rx1 = Math.min(rectPdf[0], rectPdf[2]);
    const ry1 = Math.min(rectPdf[1], rectPdf[3]);
    const rx2 = Math.max(rectPdf[0], rectPdf[2]);
    const ry2 = Math.max(rectPdf[1], rectPdf[3]);
    const dx = dir[0];
    const dy = dir[1];
    if (Math.hypot(dx, dy) <= 1e-9) return null;

    let tMin = -Infinity;
    let tMax = Infinity;
    if (Math.abs(dx) <= 1e-9) {
      if (p0[0] < rx1 - 1e-6 || p0[0] > rx2 + 1e-6) return null;
    } else {
      let tx1 = (rx1 - p0[0]) / dx;
      let tx2 = (rx2 - p0[0]) / dx;
      if (tx1 > tx2) [tx1, tx2] = [tx2, tx1];
      tMin = Math.max(tMin, tx1);
      tMax = Math.min(tMax, tx2);
    }
    if (Math.abs(dy) <= 1e-9) {
      if (p0[1] < ry1 - 1e-6 || p0[1] > ry2 + 1e-6) return null;
    } else {
      let ty1 = (ry1 - p0[1]) / dy;
      let ty2 = (ry2 - p0[1]) / dy;
      if (ty1 > ty2) [ty1, ty2] = [ty2, ty1];
      tMin = Math.max(tMin, ty1);
      tMax = Math.min(tMax, ty2);
    }
    if (!Number.isFinite(tMin) || !Number.isFinite(tMax) || tMax < tMin) return null;
    return [
      [p0[0] + tMin * dx, p0[1] + tMin * dy],
      [p0[0] + tMax * dx, p0[1] + tMax * dy]
    ];
  },

  mapAxisValueToPlotLine(plot, targetAxis, dataVal, yAxisPref = "y1") {
    const cal = plot?.calibration;
    const rect = plot?.rectPdf;
    if (!cal || !Array.isArray(rect) || rect.length < 4 || !Number.isFinite(dataVal)) return null;
    const yAx = yAxisPref === "y2" && cal.y2Axis ? cal.y2Axis : cal.yAxis;

    if (cal.homography?.H) {
      const corners = [
        [rect[0], rect[1]],
        [rect[2], rect[1]],
        [rect[2], rect[3]],
        [rect[0], rect[3]]
      ].map((c) => this.mapPointToPlotXY(c, cal, yAxisPref));
      const xs = corners.map((c) => c.x).filter(Number.isFinite);
      const ys = corners.map((c) => c.y).filter(Number.isFinite);
      if (!xs.length || !ys.length) return null;
      const a = targetAxis === "x"
        ? this.plotXYToPdfPoint(dataVal, Math.min(...ys), cal, yAxisPref)
        : this.plotXYToPdfPoint(Math.min(...xs), dataVal, cal, yAxisPref);
      const b = targetAxis === "x"
        ? this.plotXYToPdfPoint(dataVal, Math.max(...ys), cal, yAxisPref)
        : this.plotXYToPdfPoint(Math.max(...xs), dataVal, cal, yAxisPref);
      if (!a || !b) return null;
      const clipped = this.clipLineToRect(a, [b[0] - a[0], b[1] - a[1]], rect);
      if (!clipped) return null;
      return {
        p1: clipped[0],
        p2: clipped[1],
        mid: [(clipped[0][0] + clipped[1][0]) / 2, (clipped[0][1] + clipped[1][1]) / 2],
        unit: targetAxis === "x" ? cal.homography.xUnit || "" : cal.homography.yUnit || ""
      };
    }

    if (targetAxis === "x") {
      const ax = cal.xAxis;
      if (!ax) return null;
      const tx = this.axisTFromValue(dataVal, ax);
      if (!Number.isFinite(tx)) return null;
      const basePt = [ax.p1[0] + tx * (ax.p2[0] - ax.p1[0]), ax.p1[1] + tx * (ax.p2[1] - ax.p1[1])];
      const dir = yAx ? [yAx.p2[0] - yAx.p1[0], yAx.p2[1] - yAx.p1[1]] : [0, 1];
      const clipped = this.clipLineToRect(basePt, dir, rect);
      if (!clipped) return null;
      return {
        p1: clipped[0],
        p2: clipped[1],
        mid: [(clipped[0][0] + clipped[1][0]) / 2, (clipped[0][1] + clipped[1][1]) / 2],
        unit: ax.unit || ""
      };
    }

    if (targetAxis === "y") {
      if (!yAx) return null;
      const ty = this.axisTFromValue(dataVal, yAx);
      if (!Number.isFinite(ty)) return null;
      const basePt = [yAx.p1[0] + ty * (yAx.p2[0] - yAx.p1[0]), yAx.p1[1] + ty * (yAx.p2[1] - yAx.p1[1])];
      const dir = cal.xAxis ? [cal.xAxis.p2[0] - cal.xAxis.p1[0], cal.xAxis.p2[1] - cal.xAxis.p1[1]] : [1, 0];
      const clipped = this.clipLineToRect(basePt, dir, rect);
      if (!clipped) return null;
      return {
        p1: clipped[0],
        p2: clipped[1],
        mid: [(clipped[0][0] + clipped[1][0]) / 2, (clipped[0][1] + clipped[1][1]) / 2],
        unit: yAx.unit || ""
      };
    }
    return null;
  },

  computeLinkedAxisProjections(session, sourcePlot, sourcePt, yAxisPref = "y1", { samePageOnly = true } = {}) {
    if (!session?.plots?.length || !sourcePlot?.axisLinks || !Array.isArray(sourcePt) || sourcePt.length < 2) {
      return [];
    }
    const cal = sourcePlot.calibration;
    if (!cal) return [];
    const mapped = this.mapPointToPlotXY(sourcePt, cal, yAxisPref);
    const results = [];
    for (const srcAxis of ["x", "y"]) {
      const srcLink = sourcePlot.axisLinks[srcAxis];
      if (!srcLink?.groupId) continue;
      const hasSrcCal = srcAxis === "x"
        ? Boolean(cal.homography?.H || cal.xAxis)
        : Boolean(cal.homography?.H || cal.yAxis || cal.y2Axis);
      if (!hasSrcCal) continue;
      const vSrc = srcAxis === "x" ? mapped.x : mapped.y;
      const vGroup = this.invertAxisLinkTransform(vSrc, srcLink.transform);
      if (!Number.isFinite(vGroup)) continue;

      for (const dstPlot of session.plots) {
        if (!dstPlot || dstPlot.id === sourcePlot.id) continue;
        if (samePageOnly && dstPlot.pageIndex !== sourcePlot.pageIndex) continue;
        if (!dstPlot.axisLinks) continue;
        for (const dstAxis of ["x", "y"]) {
          const dstLink = dstPlot.axisLinks[dstAxis];
          if (dstLink?.groupId !== srcLink.groupId) continue;
          const vDst = this.applyAxisLinkTransform(vGroup, dstLink.transform);
          if (!Number.isFinite(vDst)) continue;
          const line = this.mapAxisValueToPlotLine(dstPlot, dstAxis, vDst, yAxisPref);
          if (!line) continue;
          results.push({
            plot: dstPlot,
            srcAxis,
            dstAxis,
            groupId: srcLink.groupId,
            value: vDst,
            groupValue: vGroup,
            unit: line.unit || "",
            p1: line.p1,
            p2: line.p2,
            mid: line.mid
          });
        }
      }
    }
    return results;
  },

  projectAxisGeometryToPlot(srcObj, srcPlot, dstPlot, srcAxis, dstAxis) {
    if (!Array.isArray(srcPlot?.rectPdf) || !Array.isArray(dstPlot?.rectPdf) ||
        srcPlot.rectPdf.length < 4 || dstPlot.rectPdf.length < 4) {
      return [srcObj.p1.slice(), srcObj.p2.slice()];
    }
    const [sx1, sy1, sx2, sy2] = srcPlot.rectPdf;
    const [dx1, dy1, dx2, dy2] = dstPlot.rectPdf;
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const sw = Math.max(1e-6, sx2 - sx1);
    const sh = Math.max(1e-6, sy2 - sy1);
    const dw = Math.max(1e-6, dx2 - dx1);
    const dh = Math.max(1e-6, dy2 - dy1);

    if (srcAxis === dstAxis) {
      if (srcAxis === "x") {
        const offY = dy1 - sy1;
        return [
          [srcObj.p1[0], clamp(srcObj.p1[1] + offY, dy1, dy2)],
          [srcObj.p2[0], clamp(srcObj.p2[1] + offY, dy1, dy2)]
        ];
      }
      const offX = dx1 - sx1;
      return [
        [clamp(srcObj.p1[0] + offX, dx1, dx2), srcObj.p1[1]],
        [clamp(srcObj.p2[0] + offX, dx1, dx2), srcObj.p2[1]]
      ];
    }

    // Cross-axis ("x" -> "y" or "y" -> "x"): map normalized 1D span onto destination axis edge
    const norm = (pt) => (srcAxis === "x" ? (pt[0] - sx1) / sw : (pt[1] - sy1) / sh);
    const n1 = norm(srcObj.p1);
    const n2 = norm(srcObj.p2);
    if (dstAxis === "y") {
      return [
        [Number(dx1.toFixed(2)), Number((dy1 + n1 * dh).toFixed(2))],
        [Number(dx1.toFixed(2)), Number((dy1 + n2 * dh).toFixed(2))]
      ];
    }
    return [
      [Number((dx1 + n1 * dw).toFixed(2)), Number(dy1.toFixed(2))],
      [Number((dx1 + n2 * dw).toFixed(2)), Number(dy1.toFixed(2))]
    ];
  },

  propagateLinkedAxisCalibration(session, sourcePlot, axisKey) {
    if (!session?.syncSampleActive || !sourcePlot?.axisLinks) return 0;
    const srcAxis = axisKey === "xAxis" ? "x" : axisKey === "yAxis" ? "y" : null;
    if (!srcAxis) return 0;
    const srcLink = sourcePlot.axisLinks[srcAxis];
    const srcObj = sourcePlot.calibration?.[axisKey];
    if (!srcLink?.groupId || !srcObj?.p1 || !srcObj?.p2) return 0;
    const g1 = this.invertAxisLinkTransform(srcObj.v1, srcLink.transform);
    const g2 = this.invertAxisLinkTransform(srcObj.v2, srcLink.transform);
    if (!Number.isFinite(g1) || !Number.isFinite(g2) || g1 === g2) return 0;
    const mode = srcObj.mode === "log" || srcObj.mode === "ln" ? srcObj.mode : "linear";

    let count = 0;
    for (const dstPlot of session.plots || []) {
      if (!dstPlot || dstPlot.id === sourcePlot.id || !dstPlot.axisLinks) continue;
      for (const dstAxis of ["x", "y"]) {
        const dstLink = dstPlot.axisLinks[dstAxis];
        if (dstLink?.groupId !== srcLink.groupId) continue;
        const dv1 = this.applyAxisLinkTransform(g1, dstLink.transform);
        const dv2 = this.applyAxisLinkTransform(g2, dstLink.transform);
        if (!Number.isFinite(dv1) || !Number.isFinite(dv2) || dv1 === dv2) continue;
        const dstCalKey = dstAxis === "x" ? "xAxis" : "yAxis";
        if (!dstPlot.calibration) dstPlot.calibration = {};
        const dstObj = dstPlot.calibration[dstCalKey];
        const keepDstUnit = Boolean(
          dstLink.transform && dstLink.transform.type !== "identity" && dstObj?.unit
        );
        const unit = keepDstUnit ? dstObj.unit : (srcObj.unit || "");

        // Only propagate where geometry is exact (stacked / offset); leave "data" ("Use Own Calibration") peers independent.
        if (dstLink.mode === "stacked" || (srcLink.mode === "stacked" && dstAxis === srcAxis)) {
          const [p1, p2] = this.projectAxisGeometryToPlot(srcObj, sourcePlot, dstPlot, srcAxis, dstAxis);
          dstPlot.calibration[dstCalKey] = { p1, p2, v1: dv1, v2: dv2, unit, mode };
          dstPlot.dirty = true;
          count++;
        } else if (dstLink.mode === "offset" && dstObj?.p1) {
          const nextAx = this.buildOffsetAxisFromSource(
            { ...srcObj, v1: dv1, v2: dv2, unit, mode },
            dstObj.p1,
            dstObj.v1
          );
          if (nextAx) {
            dstPlot.calibration[dstCalKey] = nextAx;
            dstPlot.dirty = true;
            count++;
          }
        }
      }
    }
    return count;
  }
});
