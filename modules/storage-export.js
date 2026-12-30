/* global Zotero, Components, IOUtils, ZotMeasurePlugin, PLUGIN_ID, PLUGIN_VERSION */
// File, note, SVG, batch & clipboard exporters (Option A: unified one-row-per-point schema)

Object.assign(ZotMeasurePlugin, {
  dataURLToUint8Array(dataUrl) {
    const m = /^data:[^;]+;base64,([A-Za-z0-9+/=\r\n]+)$/.exec(String(dataUrl || ""));
    if (!m) return null;
    const b64 = m[1].replace(/\s+/g, "");
    const dec = typeof atob === "function"
      ? atob
      : (typeof Zotero !== "undefined" ? Zotero.getMainWindow?.()?.atob : null);
    if (typeof dec === "function") {
      const bin = dec(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return bytes;
    }
    if (typeof Buffer !== "undefined") {
      return new Uint8Array(Buffer.from(b64, "base64"));
    }
    return null;
  },

  escapeHTML(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  },

  escapeCSV(str) {
    let s = String(str ?? "").replace(/\r?\n/g, " ");
    // Guard against spreadsheet formula injection on non-numeric strings (keep negative numbers untouched)
    if (/^[=+@\t]/.test(s) || /^-(?![\d.])/.test(s)) {
      s = `'${s}`;
    }
    if (/[",]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  },

  escapeLaTeX(str) {
    const map = {
      "\\": "\\textbackslash{}",
      "{": "\\{",
      "}": "\\}",
      "_": "\\_",
      "%": "\\%",
      "&": "\\&",
      "#": "\\#",
      "$": "\\$",
      "^": "\\textasciicircum{}",
      "~": "\\textasciitilde{}",
      "Δ": "$\\Delta$",
      "θ": "$\\theta$",
      "→": "$\\to$",
      "°": "$^\\circ$",
      "²": "$^2$",
      "μ": "$\\mu$",
      "Ω": "$\\Omega$",
      "∠": "$\\angle$",
      "∈": "$\\in$",
      "·": "$\\cdot$"
    };
    return String(str ?? "").replace(/[\\{}_%&#$^~Δθ→°²μΩ∠∈·]/g, (ch) => map[ch] || ch);
  },

  mapPointForExport(pt, cal, config, yPref = "y1") {
    if (!Array.isArray(pt) || pt.length < 2) return null;
    if (cal?.polar) {
      const dx = pt[0] - cal.polar.center[0];
      const dy = pt[1] - cal.polar.center[1];
      const r = Math.hypot(dx, dy) * cal.polar.unitsPerPt;
      const tau = Math.PI * 2;
      const thetaRad = (((Math.atan2(dy, dx) - (cal.polar.refAngle || 0)) % tau) + tau) % tau;
      const thetaUnit = cal.polar.angleUnit === "rad" ? "rad" : "deg";
      const theta = thetaUnit === "rad" ? thetaRad : (thetaRad * 180) / Math.PI;
      return { mode: "polar", r, theta, rUnit: cal.polar.unit || "", thetaUnit };
    }
    if (cal?.ternary) {
      const [A, B, C] = cal.ternary.vertices;
      const denom = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1]);
      const scale = cal.ternary.scale || 100;
      const labels = Array.isArray(cal.ternary.labels) ? cal.ternary.labels.slice(0, 3) : ["A", "B", "C"];
      if (Math.abs(denom) <= 1e-9) {
        return { mode: "ternary", a: NaN, b: NaN, c: NaN, labels, scale };
      }
      const wA = ((B[1] - C[1]) * (pt[0] - C[0]) + (C[0] - B[0]) * (pt[1] - C[1])) / denom;
      const wB = ((C[1] - A[1]) * (pt[0] - C[0]) + (A[0] - C[0]) * (pt[1] - C[1])) / denom;
      const wC = 1 - wA - wB;
      return { mode: "ternary", a: wA * scale, b: wB * scale, c: wC * scale, labels, scale };
    }
    const mapped = this.mapPointToPlotXY(pt, cal, yPref);
    const yAx = yPref === "y2" && cal?.y2Axis ? cal.y2Axis : cal?.yAxis;
    return {
      mode: "cartesian",
      x: mapped.x,
      y: mapped.y,
      xUnit: mapped.xUnit || (cal?.xAxis || cal?.homography?.H ? "" : "pt"),
      yUnit: mapped.yUnit || (yAx || cal?.homography?.H ? "" : "pt")
    };
  },

  resolveFilePickerClass() {
    let FilePickerClass = null;
    try {
      const mod = ChromeUtils.importESModule(
        "chrome://zotero/content/modules/filePicker.mjs"
      );
      FilePickerClass = mod?.FilePicker || null;
    } catch (_) {
      // Fallback
    }
    if (!FilePickerClass && Zotero.FilePicker) {
      FilePickerClass = Zotero.FilePicker;
    }
    if (!FilePickerClass) {
      throw new Error("Zotero FilePicker module is unavailable.");
    }
    return FilePickerClass;
  },

  async pickSaveFile(defaultName, ext, label) {
    const FilePickerClass = this.resolveFilePickerClass();
    const fp = new FilePickerClass();
    fp.init(Zotero.getMainWindow(), `Export ${label}`, fp.modeSave);
    fp.appendFilter(label, `*.${ext}`);
    fp.defaultString = defaultName;
    fp.defaultExtension = ext;
    const res = await fp.show();
    if (res !== fp.returnOK && res !== fp.returnReplace) return null;
    return fp.file;
  },

  async pickOpenFile(ext, label) {
    const FilePickerClass = this.resolveFilePickerClass();
    const fp = new FilePickerClass();
    fp.init(Zotero.getMainWindow(), `Import ${label}`, fp.modeOpen);
    fp.appendFilter(label, `*.${ext}`);
    const res = await fp.show();
    if (res !== fp.returnOK) return null;
    return fp.file;
  },

  formatCSVRow(cols) {
    return cols.map((v) => this.escapeCSV(v)).join(",");
  },

  makeTidyExportRow(pt, cal, config, yAxis, base) {
    const dp = Number.isInteger(config?.decimalPlaces) ? config.decimalPlaces : 3;
    const fmt = (v) => (v !== null && v !== undefined && Number.isFinite(Number(v)) ? this.fmtNum(Number(v), dp) : "");
    const mapped = this.mapPointForExport(pt, cal, config, yAxis);

    let x = "", y = "", xUnit = "", yUnit = "";
    let polarR = "", polarTheta = "", polarThetaUnit = "";
    let ternA = "", ternB = "", ternC = "";

    if (mapped?.mode === "polar") {
      polarR = fmt(mapped.r);
      polarTheta = mapped.thetaUnit === "rad" ? fmt(mapped.theta) : this.fmtNum(mapped.theta, 2);
      polarThetaUnit = mapped.thetaUnit;
      xUnit = mapped.rUnit;
      yUnit = mapped.thetaUnit;
    } else if (mapped?.mode === "ternary") {
      ternA = fmt(mapped.a);
      ternB = fmt(mapped.b);
      ternC = fmt(mapped.c);
    } else if (mapped?.mode === "cartesian") {
      x = fmt(mapped.x);
      y = fmt(mapped.y);
      xUnit = mapped.xUnit || "";
      yUnit = mapped.yUnit || "";
    }

    return {
      id: base.id,
      series: base.series || "",
      typeLabel: base.typeLabel || "",
      yAxis,
      x,
      y,
      xUnit,
      yUnit,
      distance: base.distance ?? "",
      totalDistance: base.totalDistance ?? "",
      distanceUnit: base.distanceUnit ?? "",
      area: base.area ?? "",
      areaUnit: base.areaUnit ?? "",
      dx: base.dx ?? "",
      dy: base.dy ?? "",
      angleDeg: base.angleDeg ?? "",
      angleRad: base.angleRad ?? "",
      polarR,
      polarTheta,
      polarThetaUnit,
      ternA,
      ternB,
      ternC
    };
  },

  // Option A: one row per point across all measurement types (no sparse X1/Y1/X2/Y2/Vertices columns)
  collectPlotExportRows(plot, config) {
    const dp = Number.isInteger(config?.decimalPlaces) ? config.decimalPlaces : 3;
    const fmt = (v) => (v !== null && v !== undefined && Number.isFinite(Number(v)) ? this.fmtNum(Number(v), dp) : "");
    const cal = plot.calibration;
    const out = [];

    for (const m of plot.measurements || []) {
      const info = this.computeMeasurementInfo(m, cal, config, plot);
      const yAxis = m.yAxis === "y2" && cal?.y2Axis ? "y2" : "y1";
      const pts = Array.isArray(m.points) ? m.points : [];
      if (!pts.length) continue;

      if (m.type === "point") {
        out.push(this.makeTidyExportRow(pts[0], cal, config, yAxis, {
          id: m.id,
          series: info.seriesName || "",
          typeLabel: "point"
        }));
      } else if (m.type === "line" && pts.length >= 2) {
        out.push(this.makeTidyExportRow(pts[0], cal, config, yAxis, {
          id: m.id,
          series: "start",
          typeLabel: "line"
        }));
        out.push(this.makeTidyExportRow(pts[1], cal, config, yAxis, {
          id: m.id,
          series: "end",
          typeLabel: "line",
          distance: fmt(info.distanceVal),
          distanceUnit: info.distanceUnit || "",
          dx: fmt(info.dxVal),
          dy: fmt(info.dyVal),
          angleDeg: Number.isFinite(info.angleDeg) ? this.fmtNum(info.angleDeg, 2) : "",
          angleRad: Number.isFinite(info.angleRad) ? this.fmtNum(info.angleRad, 4) : ""
        }));
      } else if (m.type === "angle" && pts.length >= 3) {
        out.push(this.makeTidyExportRow(pts[0], cal, config, yAxis, {
          id: m.id,
          series: "P1",
          typeLabel: "angle"
        }));
        out.push(this.makeTidyExportRow(pts[1], cal, config, yAxis, {
          id: m.id,
          series: "vertex",
          typeLabel: "angle",
          angleDeg: Number.isFinite(info.angleDeg) ? this.fmtNum(info.angleDeg, 2) : "",
          angleRad: Number.isFinite(info.angleRad) ? this.fmtNum(info.angleRad, 4) : ""
        }));
        out.push(this.makeTidyExportRow(pts[2], cal, config, yAxis, {
          id: m.id,
          series: "P2",
          typeLabel: "angle"
        }));
      } else if (m.type === "circle") {
        if (info.circleFit) {
          out.push(this.makeTidyExportRow([info.circleFit.cx, info.circleFit.cy], cal, config, yAxis, {
            id: m.id,
            series: "center",
            typeLabel: "circle",
            distance: fmt(info.radiusVal),
            totalDistance: fmt(info.circumferenceVal),
            distanceUnit: info.distanceUnit || "",
            area: fmt(info.areaVal),
            areaUnit: info.areaUnit || ""
          }));
        }
        for (let i = 0; i < Math.min(3, pts.length); i++) {
          out.push(this.makeTidyExportRow(pts[i], cal, config, yAxis, {
            id: m.id,
            series: `p${i + 1}`,
            typeLabel: "circle"
          }));
        }
      } else if (m.type === "polyline") {
        const isClosed = Boolean(info.isClosed);
        const typeLabel = isClosed ? "polyline (closed)" : "polyline";
        let verts = pts.slice();
        if (
          isClosed &&
          verts.length >= 4 &&
          Math.hypot(verts[verts.length - 1][0] - verts[0][0], verts[verts.length - 1][1] - verts[0][1]) <= 1e-3
        ) {
          verts = verts.slice(0, -1);
        }
        const n = verts.length;
        for (let i = 0; i < n; i++) {
          const prev = i > 0 ? verts[i - 1] : isClosed ? verts[n - 1] : null;
          const next = i < n - 1 ? verts[i + 1] : isClosed ? verts[0] : null;
          let segDist = "";
          let segUnit = info.distanceUnit || "";
          if (prev) {
            const seg = this.computeSegmentStats(prev, verts[i], cal, config, yAxis);
            if (seg.distVal !== null && seg.distVal !== undefined && Number.isFinite(seg.distVal)) {
              segDist = fmt(seg.distVal);
              segUnit = seg.distUnit || segUnit;
            } else if (info.distanceUnit === "pt") {
              segDist = fmt(seg.distPt);
              segUnit = "pt";
            }
          }
          const vAng = prev && next ? this.computeVertexAngle(prev, verts[i], next, cal, yAxis) : null;
          const isLast = i === n - 1;
          out.push(this.makeTidyExportRow(verts[i], cal, config, yAxis, {
            id: m.id,
            series: `v${i + 1}`,
            typeLabel,
            distance: segDist,
            totalDistance: isLast ? fmt(info.distanceVal) : "",
            distanceUnit: prev || isLast ? segUnit : "",
            area: isLast ? fmt(isClosed ? info.areaVal : info.aucVal) : "",
            areaUnit: isLast ? (isClosed ? info.areaUnit || "" : info.aucUnit || "") : "",
            dx: isLast && !isClosed ? fmt(info.dxVal) : "",
            dy: isLast && !isClosed ? fmt(info.dyVal) : "",
            angleDeg: vAng ? this.fmtNum(vAng.deg, 2) : "",
            angleRad: vAng ? this.fmtNum(vAng.rad, 4) : ""
          }));
        }
      }
    }
    return out;
  },

  exportRowCSVFields(row, { hasPolar = false, hasTernary = false } = {}) {
    const cols = [
      row.id,
      row.series,
      row.typeLabel,
      row.yAxis,
      row.x,
      row.y,
      row.xUnit,
      row.yUnit,
      row.distance,
      row.totalDistance,
      row.distanceUnit,
      row.area,
      row.areaUnit,
      row.dx,
      row.dy,
      row.angleDeg,
      row.angleRad
    ];
    if (hasPolar) cols.push(row.polarR, row.polarTheta, row.polarThetaUnit);
    if (hasTernary) cols.push(row.ternA, row.ternB, row.ternC);
    return cols;
  },

  buildCSVExport(plots, config, { prefixHeaders = [], getPrefixCols = null, includeEmptyPlots = true } = {}) {
    const hasPolar = plots.some((p) => Boolean(p?.calibration?.polar));
    const hasTernary = plots.some((p) => Boolean(p?.calibration?.ternary));
    const hasAxisLinks = plots.some((p) => Boolean(p?.axisLinks && (p.axisLinks.x || p.axisLinks.y)));
    const headers = [
      ...prefixHeaders,
      "Plot", "Page", "ID", "Series", "Type", "YAxis",
      "X", "Y", "XUnit", "YUnit",
      "Distance", "TotalDistance", "DistanceUnit",
      "Area_AUC", "AreaUnit",
      "DeltaX", "DeltaY", "AngleDeg", "AngleRad",
      ...(hasPolar ? ["PolarR", "PolarTheta", "PolarThetaUnit"] : []),
      ...(hasTernary ? ["TernA", "TernB", "TernC"] : []),
      ...(hasAxisLinks ? ["AxisGroup"] : []),
      "PlotNote", "Calibration"
    ];
    const rows = [this.formatCSVRow(headers)];
    const blankMidCount = headers.length - prefixHeaders.length - (hasAxisLinks ? 5 : 4);
    const fmtAxisGroup = (p) =>
      ["x", "y"]
        .filter((a) => p?.axisLinks?.[a]?.groupId)
        .map((a) => `${a}:${p.axisLinks[a].groupId}`)
        .join("; ");

    for (const plot of plots) {
      const prefix = typeof getPrefixCols === "function" ? getPrefixCols(plot) : [];
      const calStr = this.formatCalibrationSummary(plot.calibration);
      const agStr = hasAxisLinks ? [fmtAxisGroup(plot)] : [];
      const tidyRows = this.collectPlotExportRows(plot, config);
      if (!tidyRows.length) {
        if (includeEmptyPlots) {
          rows.push(
            this.formatCSVRow([
              ...prefix,
              plot.label,
              plot.pageIndex + 1,
              ...Array(Math.max(0, blankMidCount)).fill(""),
              ...agStr,
              plot.note || "",
              calStr
            ])
          );
        }
        continue;
      }
      for (const row of tidyRows) {
        rows.push(
          this.formatCSVRow([
            ...prefix,
            plot.label,
            plot.pageIndex + 1,
            ...this.exportRowCSVFields(row, { hasPolar, hasTernary }),
            ...agStr,
            plot.note || "",
            calStr
          ])
        );
      }
    }
    return "\uFEFF" + rows.join("\n") + "\n";
  },

  buildSyncedWideCSVExport(plots, config) {
    const dp = Number.isInteger(config?.decimalPlaces) ? config.decimalPlaces : 3;
    const fmt = (v) => (Number.isFinite(v) ? this.fmtNum(v, dp) : "");
    const groupIds = [];
    const seenGroups = new Set();
    for (const plot of plots || []) {
      for (const ax of ["x", "y"]) {
        const gid = plot?.axisLinks?.[ax]?.groupId;
        if (gid && !seenGroups.has(gid)) {
          seenGroups.add(gid);
          groupIds.push(gid);
        }
      }
    }
    if (!groupIds.length) return "";

    const outRows = [];
    for (const gid of groupIds) {
      const members = [];
      for (const plot of plots || []) {
        const linkAxis = plot?.axisLinks?.x?.groupId === gid
          ? "x"
          : plot?.axisLinks?.y?.groupId === gid
            ? "y"
            : null;
        if (!linkAxis) continue;
        const pts = (plot.measurements || []).filter((m) => m.type === "point" && m.points?.length);
        if (pts.length) members.push({ plot, linkAxis, link: plot.axisLinks[linkAxis], pts });
      }
      if (!members.length) continue;

      const bySharedVal = new Map();
      const plotUnits = members.map(() => "");
      let sharedUnit = "";
      members.forEach((mem, idx) => {
        const cal = mem.plot.calibration;
        for (const m of mem.pts) {
          const yPref = m.yAxis === "y2" && cal?.y2Axis ? "y2" : "y1";
          const mapped = this.mapPointToPlotXY(m.points[0], cal, yPref);
          const sharedRaw = mem.linkAxis === "x" ? mapped.x : mapped.y;
          const otherVal = mem.linkAxis === "x" ? mapped.y : mapped.x;
          const otherUnit = mem.linkAxis === "x" ? (mapped.yUnit || "") : (mapped.xUnit || "");
          if (!sharedUnit && (!mem.link.transform || mem.link.transform.type === "identity")) {
            sharedUnit = mem.linkAxis === "x" ? (mapped.xUnit || "") : (mapped.yUnit || "");
          }
          if (!plotUnits[idx] && otherUnit) plotUnits[idx] = otherUnit;
          const vGroup = this.invertAxisLinkTransform(sharedRaw, mem.link.transform);
          if (!Number.isFinite(vGroup) || !Number.isFinite(otherVal)) continue;
          const key = fmt(vGroup);
          if (!bySharedVal.has(key)) {
            bySharedVal.set(key, { num: vGroup, vals: Array(members.length).fill("") });
          }
          const slot = bySharedVal.get(key).vals;
          slot[idx] = slot[idx] ? `${slot[idx]}; ${fmt(otherVal)}` : fmt(otherVal);
        }
      });
      if (!bySharedVal.size) continue;

      const header = [
        "Group",
        sharedUnit ? `SharedAxis (${sharedUnit})` : "SharedAxis",
        ...members.map((mem, idx) =>
          plotUnits[idx] ? `${mem.plot.label} (${plotUnits[idx]})` : mem.plot.label
        )
      ];
      outRows.push(this.formatCSVRow(header));
      const sorted = Array.from(bySharedVal.entries()).sort((a, b) => a[1].num - b[1].num);
      for (const [key, entry] of sorted) {
        outRows.push(this.formatCSVRow([gid, key, ...entry.vals]));
      }
    }
    return outRows.length ? "\uFEFF" + outRows.join("\n") + "\n" : "";
  },

  buildPointsCSVExport(plots, config) {
    const dp = Number.isInteger(config?.decimalPlaces) ? config.decimalPlaces : 3;
    const fmt = (v) => (v !== null && v !== undefined && Number.isFinite(Number(v)) ? this.fmtNum(Number(v), dp) : "");
    const hasPolar = plots.some((p) => Boolean(p?.calibration?.polar));
    const hasTernary = plots.some((p) => Boolean(p?.calibration?.ternary));
    const headers = [
      "Plot", "Page", "Series", "PointID", "YAxis",
      "X", "Y", "XUnit", "YUnit",
      ...(hasPolar ? ["PolarR", "PolarTheta", "PolarThetaUnit"] : []),
      ...(hasTernary ? ["TernA", "TernB", "TernC"] : [])
    ];
    const rows = [this.formatCSVRow(headers)];

    for (const plot of plots) {
      const cal = plot.calibration;
      for (const m of plot.measurements || []) {
        if (m.type !== "point") continue;
        const yAxis = m.yAxis === "y2" && cal?.y2Axis ? "y2" : "y1";
        const series = this.getSeriesById(plot, m.seriesId, config);
        const mapped = this.mapPointForExport(m.points[0], cal, config, yAxis);
        if (!mapped) continue;
        const cols = [
          plot.label,
          plot.pageIndex + 1,
          series?.name || "",
          m.id,
          yAxis,
          mapped.mode === "cartesian" ? fmt(mapped.x) : "",
          mapped.mode === "cartesian" ? fmt(mapped.y) : "",
          mapped.mode === "cartesian" ? (mapped.xUnit || "") : mapped.mode === "polar" ? (mapped.rUnit || "") : "",
          mapped.mode === "cartesian" ? (mapped.yUnit || "") : mapped.mode === "polar" ? (mapped.thetaUnit || "") : ""
        ];
        if (hasPolar) {
          cols.push(
            mapped.mode === "polar" ? fmt(mapped.r) : "",
            mapped.mode === "polar" ? (mapped.thetaUnit === "rad" ? fmt(mapped.theta) : this.fmtNum(mapped.theta, 2)) : "",
            mapped.mode === "polar" ? mapped.thetaUnit : ""
          );
        }
        if (hasTernary) {
          cols.push(
            mapped.mode === "ternary" ? fmt(mapped.a) : "",
            mapped.mode === "ternary" ? fmt(mapped.b) : "",
            mapped.mode === "ternary" ? fmt(mapped.c) : ""
          );
        }
        rows.push(this.formatCSVRow(cols));
      }
    }
    return "\uFEFF" + rows.join("\n") + "\n";
  },

  collectSeriesStatsList(plot, config) {
    return (plot.series || [])
      .map((s) => this.computeSeriesStats(plot, s.id, config))
      .filter((st) => st && st.n >= 2);
  },

  buildPlotTableRowCells(plot, r) {
    const isPolar = Boolean(plot.calibration?.polar);
    const isTernary = Boolean(plot.calibration?.ternary);
    const coords = isPolar
      ? [r.polarR, r.polarTheta]
      : isTernary
        ? [r.ternA, r.ternB, r.ternC]
        : [r.x, r.y];
    return [r.id, r.series, r.typeLabel, ...coords, r.distance, r.totalDistance, r.area, r.dx, r.dy, r.angleDeg, r.angleRad];
  },

  buildSummaryNoteHTML(plots, config, docTitle = "PDF") {
    const dp = Number.isInteger(config?.decimalPlaces) ? config.decimalPlaces : 3;
    const fmt = (v) => (Number.isFinite(v) ? this.fmtNum(v, dp) : "");
    const totalMeas = plots.reduce((acc, p) => acc + (p.measurements?.length || 0), 0);
    const html = [
      `<h1>Plot Measurements — ${this.escapeHTML(docTitle)}</h1>`,
      `<p><em>${plots.length} plot(s), ${totalMeas} measurement(s) recorded by ZotMeasure.</em></p>`
    ];

    for (const plot of plots) {
      html.push(
        `<h2>${this.escapeHTML(plot.label)} (Page ${plot.pageIndex + 1})</h2>`,
        `<p><strong>Calibration:</strong> ${this.escapeHTML(this.formatCalibrationSummary(plot.calibration))}</p>`
      );
      if (plot.note) {
        html.push(`<p><strong>Note:</strong> ${this.escapeHTML(plot.note)}</p>`);
      }
      const rows = this.collectPlotExportRows(plot, config);
      if (!rows.length) {
        html.push("<p><em>No measurements recorded in this plot.</em></p>");
        continue;
      }
      const isPolar = Boolean(plot.calibration?.polar);
      const isTernary = Boolean(plot.calibration?.ternary);
      const hdrs = this.buildPlotTableHeaders(plot, rows);
      const coordHeaders = isPolar
        ? `<th>${this.escapeHTML(hdrs[3])}</th><th>${this.escapeHTML(hdrs[4])}</th>`
        : isTernary
          ? `<th>${this.escapeHTML(hdrs[3])}</th><th>${this.escapeHTML(hdrs[4])}</th><th>${this.escapeHTML(hdrs[5])}</th>`
          : `<th>${this.escapeHTML(hdrs[3])}</th><th>${this.escapeHTML(hdrs[4])}</th>`;
      const tailStart = isTernary ? 6 : 5;
      html.push(
        `<table><thead><tr><th>ID</th><th>Series</th><th>Type</th>${coordHeaders}${hdrs.slice(tailStart).map((h) => `<th>${this.escapeHTML(h)}</th>`).join("")}</tr></thead><tbody>`
      );
      for (const r of rows) {
        const cells = this.buildPlotTableRowCells(plot, r);
        html.push(
          `<tr>${cells.map((c, i) => (i === 0 ? `<td>${c}</td>` : `<td>${this.escapeHTML(c)}</td>`)).join("")}</tr>`
        );
      }
      html.push("</tbody></table>");

      const statsList = this.collectSeriesStatsList(plot, config);
      if (statsList.length) {
        html.push(
          "<h3>Series Summary Stats</h3>",
          "<table><thead><tr><th>Series</th><th>n</th><th>X Range</th><th>Y Range</th><th>Mean (X, Y)</th><th>OLS Fit</th><th>R²</th><th>AUC</th></tr></thead><tbody>"
        );
        for (const st of statsList) {
          const sign = st.intercept >= 0 ? "+" : "-";
          const fitStr = `y = ${fmt(st.slope)}x ${sign} ${fmt(Math.abs(st.intercept))}`;
          html.push(
            `<tr><td>${this.escapeHTML(st.seriesName)}</td><td>${st.n}</td>` +
              `<td>${fmt(st.minX)} to ${fmt(st.maxX)}</td>` +
              `<td>${fmt(st.minY)} to ${fmt(st.maxY)}</td>` +
              `<td>(${fmt(st.meanX)}, ${fmt(st.meanY)})</td>` +
              `<td><code>${this.escapeHTML(fitStr)}</code></td>` +
              `<td>${Number.isFinite(st.r2) ? this.fmtNum(st.r2, 4) : ""}</td>` +
              `<td>${Number.isFinite(st.auc) ? fmt(st.auc) : ""}</td></tr>`
          );
        }
        html.push("</tbody></table>");
      }
    }
    return html.join("\n");
  },

  async exportToChildNote(reader) {
    const session = this.sessions.get(reader);
    if (!session || !session.plots.length) {
      this.showToast("No plots or measurements to summarize yet.", 3000);
      return;
    }

    const attachment = await this.resolveAttachmentForReader(reader);
    if (!attachment) return;
    if (!attachment.library.editable) {
      this.showToast("This PDF library is read-only.", 3000);
      return;
    }

    const config = this.getConfig();
    const title = attachment.getField("title") || "PDF";
    const note = new Zotero.Item("note");
    note.libraryID = attachment.libraryID;
    const parentID = attachment.parentItemID || attachment.id;
    if (parentID) note.parentID = parentID;
    note.setNote(this.buildSummaryNoteHTML(session.plots, config, title));
    if (config.annotationTag) note.addTag(config.annotationTag, 0);
    await note.saveTx();

    this.showToast(
      `Created summary child note for ${session.plots.length} plot(s).`,
      3500
    );
  },

  buildMarkdownExport(plots, config, docTitle = "PDF") {
    const dp = Number.isInteger(config?.decimalPlaces) ? config.decimalPlaces : 3;
    const fmt = (v) => (Number.isFinite(v) ? this.fmtNum(v, dp) : "");
    const escPipe = (s) =>
      String(s ?? "")
        .replace(/\|/g, "\\|")
        .replace(/\r?\n/g, " ");
    const totalMeas = plots.reduce((acc, p) => acc + (p.measurements?.length || 0), 0);
    const md = [
      `# Plot Measurements: ${docTitle}`,
      "",
      `Total: **${plots.length}** plot(s), **${totalMeas}** measurement(s).`,
      ""
    ];
    for (const plot of plots) {
      md.push(
        `## ${plot.label} (Page ${plot.pageIndex + 1})`,
        "",
        `- **Calibration:** ${this.formatCalibrationSummary(plot.calibration)}`
      );
      if (plot.note) md.push(`- **Note:** ${plot.note}`);
      md.push("");
      const rows = this.collectPlotExportRows(plot, config);
      if (!rows.length) {
        md.push("_No measurements recorded in this plot._", "");
        continue;
      }
      const isPolar = Boolean(plot.calibration?.polar);
      const isTernary = Boolean(plot.calibration?.ternary);
      const hdrs = this.buildPlotTableHeaders(plot, rows);
      const aligns = hdrs.map((h, i) => (i === 1 || i === 2 ? "---" : "---:"));
      md.push(`| ${hdrs.join(" | ")} |`, `| ${aligns.join(" | ")} |`);
      for (const r of rows) {
        const cells = this.buildPlotTableRowCells(plot, r);
        md.push(`| ${cells.map((c, i) => (i === 0 ? c : escPipe(c))).join(" | ")} |`);
      }
      md.push("");

      const statsList = this.collectSeriesStatsList(plot, config);
      if (statsList.length) {
        md.push(
          "### Series Summary Stats",
          "",
          "| Series | n | X Range | Y Range | Mean (X, Y) | OLS Fit | R² | AUC |",
          "| --- | ---: | --- | --- | --- | --- | ---: | ---: |"
        );
        for (const st of statsList) {
          const sign = st.intercept >= 0 ? "+" : "-";
          const fitStr = `y = ${fmt(st.slope)}x ${sign} ${fmt(Math.abs(st.intercept))}`;
          md.push(
            `| ${escPipe(st.seriesName)} | ${st.n} | ${fmt(st.minX)} to ${fmt(st.maxX)} | ${fmt(st.minY)} to ${fmt(st.maxY)} | (${fmt(st.meanX)}, ${fmt(st.meanY)}) | \`${fitStr}\` | ${Number.isFinite(st.r2) ? this.fmtNum(st.r2, 4) : ""} | ${Number.isFinite(st.auc) ? fmt(st.auc) : ""} |`
          );
        }
        md.push("");
      }
    }
    return md.join("\n") + "\n";
  },

  buildJSONExport(plots, config, docTitle = "PDF") {
    const pluginId = typeof this.getPluginId === "function"
      ? this.getPluginId()
      : (typeof PLUGIN_ID !== "undefined" ? PLUGIN_ID : "zot-measure@acgsci.github.io");
    const pluginVersion = typeof this.getPluginVersion === "function"
      ? this.getPluginVersion()
      : (typeof PLUGIN_VERSION !== "undefined" ? PLUGIN_VERSION : "1.9.0");
    return {
      format: "zot-measure-export",
      schemaVersion: 1,
      pluginId,
      pluginVersion,
      exportedAt: new Date().toISOString(),
      documentTitle: docTitle,
      plots: plots.map((plot) => ({
        id: plot.id,
        label: plot.label,
        note: plot.note,
        page: plot.pageIndex + 1,
        rectPdf: plot.rectPdf,
        calibration: plot.calibration,
        series: plot.series,
        seriesStats: (plot.series || []).map((s) => this.computeSeriesStats(plot, s.id, config)).filter(Boolean),
        measurements: (plot.measurements || []).map((m) => {
          const yAxis = m.yAxis === "y2" && plot.calibration?.y2Axis ? "y2" : "y1";
          return {
            ...m,
            coords: m.points.map((pt) => this.mapPointForExport(pt, plot.calibration, config, yAxis)),
            computed: (() => {
              const info = { ...this.computeMeasurementInfo(m, plot.calibration, config, plot) };
              delete info.fullComment;
              return info;
            })()
          };
        })
      }))
    };
  },

  async exportMeasurementsFile(reader, format) {
    const session = this.sessions.get(reader);
    if (!session || !session.plots.length) {
      this.showToast("No plots or measurements to export yet.", 3000);
      return;
    }

    const attachment = await this.resolveAttachmentForReader(reader);
    const config = this.getConfig();
    const rawTitle = attachment?.getField("title") || "zot-measure-export";
    const safeTitle = rawTitle
      .replace(/\.pdf$/i, "")
      .replace(/[^A-Za-z0-9._-]+/g, "_")
      .slice(0, 60);

    const fmt = String(format || "csv").toLowerCase();
    if (fmt === "points-csv") {
      const hasAnyPoint = session.plots.some((p) => (p.measurements || []).some((m) => m.type === "point"));
      if (!hasAnyPoint) {
        this.showToast("No point measurements to export (use full CSV for lines, angles, circles, or polylines).", 3500);
        return;
      }
    }
    let syncedWideContent = "";
    if (fmt === "synced-csv") {
      syncedWideContent = this.buildSyncedWideCSVExport(session.plots, config);
      if (!syncedWideContent) {
        this.showToast("No point measurements in linked plots to export.", 3500);
        return;
      }
    }
    const extMap = {
      csv: ["csv", "CSV Spreadsheet", `${safeTitle}-zot-measure.csv`],
      "points-csv": ["csv", "Tidy Points CSV", `${safeTitle}-zot-measure-points.csv`],
      "synced-csv": ["csv", "Synced Wide CSV", `${safeTitle}-zot-measure-synced.csv`],
      md: ["md", "Markdown Document", `${safeTitle}-zot-measure.md`],
      json: ["json", "JSON Data", `${safeTitle}-zot-measure.json`],
      svg: ["svg", "Vector SVG Overlay", `${safeTitle}-zot-measure.svg`],
      png: ["png", "PNG Image (with PDF)", `${safeTitle}-zot-measure.png`],
      "svg-pdf": ["svg", "SVG with Embedded PDF", `${safeTitle}-zot-measure-with-pdf.svg`]
    };
    const activePlot = this.getActivePlot(session) || session.plots[0];
    let renderedDataUrl = null;
    if (fmt === "png" || fmt === "svg-pdf") {
      renderedDataUrl = this.renderAreaThumbnailDataURL(session, activePlot, config, {
        maxDim: 2400,
        bakeOverlay: fmt === "png"
      });
      if (!renderedDataUrl) {
        this.showToast("Scroll the plot's page into view first to render the PDF image.", 3500);
        return;
      }
    }
    const [ext, extLabel, defaultFile] = extMap[fmt] || extMap.csv;
    const filePath = await this.pickSaveFile(defaultFile, ext, extLabel);
    if (!filePath) return;

    if (fmt === "png") {
      const bytes = this.dataURLToUint8Array(renderedDataUrl);
      if (!bytes) {
        this.showToast("Failed to encode plot image as PNG.", 3500);
        return;
      }
      try {
        const ioUtils = typeof IOUtils !== "undefined" ? IOUtils : Zotero.getMainWindow?.()?.IOUtils;
        if (!ioUtils || typeof ioUtils.write !== "function") {
          this.showToast("IOUtils.write is unavailable in this Zotero version.", 4000);
          return;
        }
        await ioUtils.write(filePath, bytes);
      } catch (err) {
        this.showToast(`Failed to write PNG file: ${err?.message || err}`, 3500);
        return;
      }
      this.showToast(`Exported ${activePlot.label} as PNG (with PDF background).`, 3500);
      return;
    }

    let content = "";
    const totalMeas = session.plots.reduce((acc, p) => acc + p.measurements.length, 0);

    if (fmt === "json") {
      content = JSON.stringify(this.buildJSONExport(session.plots, config, rawTitle), null, 2) + "\n";
    } else if (fmt === "svg") {
      content = this.buildPlotSVG(activePlot, config);
    } else if (fmt === "svg-pdf") {
      content = this.buildPlotSVG(activePlot, config, { backgroundDataUrl: renderedDataUrl });
    } else if (fmt === "points-csv") {
      content = this.buildPointsCSVExport(session.plots, config);
    } else if (fmt === "synced-csv") {
      content = syncedWideContent;
    } else if (fmt === "csv") {
      content = this.buildCSVExport(session.plots, config);
    } else {
      content = this.buildMarkdownExport(session.plots, config, rawTitle);
    }

    await Zotero.File.putContentsAsync(filePath, content);
    if (fmt === "svg-pdf") {
      this.showToast(`Exported ${activePlot.label} as SVG (with PDF background).`, 3500);
    } else {
      this.showToast(
        `Exported ${session.plots.length} plot(s) (${totalMeas} measurement(s)) to ${fmt.toUpperCase()}.`,
        3500
      );
    }
  },

  buildPlotTableHeaders(plot, rows) {
    const isPolar = Boolean(plot.calibration?.polar);
    const isTernary = Boolean(plot.calibration?.ternary);
    const pickUnit = (getter) => {
      const vals = Array.from(new Set(rows.map(getter).filter(Boolean)));
      return vals.length === 1 ? vals[0] : "";
    };
    const withU = (name, u) => (u ? `${name} (${u})` : name);
    const xU = pickUnit((r) => r.xUnit);
    const yU = pickUnit((r) => r.yUnit);
    const dU = pickUnit((r) => r.distanceUnit);
    const aU = pickUnit((r) => r.areaUnit);
    const coordCols = isPolar
      ? [withU("r", xU), withU("Theta", yU)]
      : isTernary
        ? ["A", "B", "C"]
        : [withU("X", xU), withU("Y", yU)];
    return [
      "ID", "Series", "Type", ...coordCols,
      withU("Distance", dU), withU("TotalDistance", dU), withU("Area_AUC", aU),
      "DeltaX", "DeltaY", "AngleDeg", "AngleRad"
    ];
  },

  buildClipboardExport(plot, config, format = "tsv") {
    const tidyRows = this.collectPlotExportRows(plot, config);
    const isPolar = Boolean(plot.calibration?.polar);
    const isTernary = Boolean(plot.calibration?.ternary);
    const headers = this.buildPlotTableHeaders(plot, tidyRows);
    const align = isTernary ? "rllrrrrrrrrrr" : "rllrrrrrrrrr";

    const rows = tidyRows.map((r) => this.buildPlotTableRowCells(plot, r));

    const fmt = String(format || "tsv").toLowerCase();
    if (fmt === "md") {
      const escPipe = (c) => String(c ?? "").replace(/\|/g, "\\|");
      const sepRow = align.split("").map((a) => (a === "r" ? "---:" : "---")).join(" | ");
      return [
        `| ${headers.join(" | ")} |`,
        `| ${sepRow} |`,
        ...rows.map((row) => `| ${row.map(escPipe).join(" | ")} |`)
      ].join("\n");
    }
    if (fmt === "latex") {
      const escTex = (c) => this.escapeLaTeX(c);
      const calLine = `% Calibration: ${String(this.formatCalibrationSummary(plot.calibration)).replace(/\r?\n/g, " ")}`;
      return [
        calLine,
        `\\begin{tabular}{${align}}`,
        "\\hline",
        `${headers.map(escTex).join(" & ")} \\\\`,
        "\\hline",
        ...rows.map((row) => `${row.map(escTex).join(" & ")} \\\\`),
        "\\hline",
        "\\end{tabular}"
      ].join("\n");
    }
    return [headers.join("\t"), ...rows.map((row) => row.join("\t"))].join("\n");
  },

  async copyToClipboard(reader, format = "tsv") {
    const session = this.sessions.get(reader);
    const plot = this.getActivePlot(session);
    if (!plot) {
      this.showToast("No active plot to copy.", 2500);
      return;
    }
    const config = this.getConfig();
    const text = this.buildClipboardExport(plot, config, format);
    try {
      if (session.viewerWin?.navigator?.clipboard?.writeText) {
        await session.viewerWin.navigator.clipboard.writeText(text);
      } else {
        throw new Error("navigator.clipboard unavailable");
      }
    } catch (_) {
      try {
        const cb = Components.classes["@mozilla.org/widget/clipboardhelper;1"]
          .getService(Components.interfaces.nsIClipboardHelper);
        cb.copyString(text);
      } catch (e) {
        this.showToast(`Clipboard copy failed: ${e.message || e}`, 3500);
        return;
      }
    }
    this.showToast(`Copied ${plot.label} (${plot.measurements.length} measurement(s)) as ${format.toUpperCase()} to clipboard.`, 3000);
  },

  buildPlotSVG(plot, config, { backgroundDataUrl = null } = {}) {
    const [x1, y1, x2, y2] = plot.rectPdf;
    const w = Math.max(10, x2 - x1);
    const h = Math.max(10, y2 - y1);
    const esc = (s) => this.escapeHTML(s);
    const saveColor = esc(config.saveColor || "#2ea8e5");
    const lineColor = esc(config.lineColor || "#2ea8e5");
    const strokeWidth = Number(config.lineWidth) || 2;
    const toSvg = (pt) => [Number((pt[0] - x1).toFixed(2)), Number((y2 - pt[1]).toFixed(2))];
    const addLabel = (lx, ly, txt, col, anchor = "middle") => {
      const x = Math.max(2, Math.min(w - 2, lx)).toFixed(2);
      const y = Math.max(9, Math.min(h - 3, ly)).toFixed(2);
      els.push(
        `  <text x="${x}" y="${y}" font-family="ui-monospace, SFMono-Regular, monospace" font-size="8.5" font-weight="600" text-anchor="${anchor}" fill="${col}" stroke="#ffffff" stroke-width="2.5" paint-order="stroke">${esc(txt)}</text>`
      );
    };
    const addDot = (sx, sy, r, fill) => {
      els.push(`  <circle cx="${sx}" cy="${sy}" r="${r}" fill="${fill}" stroke="#ffffff" stroke-width="0.8"/>`);
    };
    const addCalLine = (p1, p2, col, labelText) => {
      const a = toSvg(p1);
      const b = toSvg(p2);
      els.push(`  <line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${col}" stroke-width="1.5" stroke-dasharray="5,3"/>`);
      addDot(a[0], a[1], 2.8, col);
      addDot(b[0], b[1], 2.8, col);
      if (labelText) {
        const mx = (a[0] + b[0]) / 2;
        const my = (a[1] + b[1]) / 2;
        const isVert = Math.abs(b[1] - a[1]) > Math.abs(b[0] - a[0]) * 1.5;
        const lx = isVert ? (mx < w / 2 ? mx + 6 : mx - 6) : mx;
        const ly = isVert ? my + 3 : (my > h - 18 ? my - 6 : my + 11);
        const anchor = isVert ? (mx < w / 2 ? "start" : "end") : "middle";
        addLabel(lx, ly, labelText, col, anchor);
      }
    };

    const els = [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w.toFixed(2)} ${h.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}">`,
      `  <title>${esc(plot.label || "ZotMeasure Plot")}</title>`,
      ...(typeof backgroundDataUrl === "string" && /^data:image\/(png|jpeg|webp);base64,/i.test(backgroundDataUrl)
        ? [`  <image href="${esc(backgroundDataUrl)}" x="0" y="0" width="${w.toFixed(2)}" height="${h.toFixed(2)}" preserveAspectRatio="none"/>`]
        : []),
      `  <rect x="0" y="0" width="${w.toFixed(2)}" height="${h.toFixed(2)}" fill="none" stroke="${saveColor}" stroke-opacity="0.45" stroke-width="1" stroke-dasharray="4,3"/>`
    ];

    const cal = plot.calibration;
    if (cal && config.showCalibLines !== false) {
      if (cal.scaleBar?.p1 && cal.scaleBar?.p2) {
        const sb = cal.scaleBar;
        addCalLine(sb.p1, sb.p2, esc(config.scaleBarColor || "#f19837"), `Scale: ${sb.knownLength}${sb.unit ? " " + sb.unit : ""}`);
      }
      if (cal.xAxis?.p1 && cal.xAxis?.p2) {
        const ax = cal.xAxis;
        const modeSuf = ax.mode && ax.mode !== "linear" ? ` (${ax.mode})` : "";
        addCalLine(ax.p1, ax.p2, esc(config.calibXColor || "#ff6666"), `X: ${ax.v1}→${ax.v2}${ax.unit ? " " + ax.unit : ""}${modeSuf}`);
      }
      if (cal.yAxis?.p1 && cal.yAxis?.p2) {
        const ay = cal.yAxis;
        const modeSuf = ay.mode && ay.mode !== "linear" ? ` (${ay.mode})` : "";
        addCalLine(ay.p1, ay.p2, esc(config.calibYColor || "#5fb236"), `Y: ${ay.v1}→${ay.v2}${ay.unit ? " " + ay.unit : ""}${modeSuf}`);
      }
      if (cal.y2Axis?.p1 && cal.y2Axis?.p2) {
        const ay2 = cal.y2Axis;
        const modeSuf = ay2.mode && ay2.mode !== "linear" ? ` (${ay2.mode})` : "";
        addCalLine(ay2.p1, ay2.p2, "#f59e0b", `Y2: ${ay2.v1}→${ay2.v2}${ay2.unit ? " " + ay2.unit : ""}${modeSuf}`);
      }
      if (cal.homography?.srcPts?.length === 4) {
        const sPts = cal.homography.srcPts.map(toSvg);
        const ptsAttr = sPts.map((p) => `${p[0]},${p[1]}`).join(" ");
        els.push(`  <polygon points="${ptsAttr}" fill="none" stroke="#a855f7" stroke-width="1.4" stroke-dasharray="5,3"/>`);
        for (const [sx, sy] of sPts) addDot(sx, sy, 2.8, "#a855f7");
        const cx = sPts.reduce((acc, p) => acc + p[0], 0) / 4;
        const minY = Math.min(...sPts.map((p) => p[1]));
        addLabel(cx, minY + 11, "4-Pt Warp", "#a855f7");
      }
      if (cal.polar?.center && cal.polar?.refPt) {
        const sc = toSvg(cal.polar.center);
        const sr = toSvg(cal.polar.refPt);
        const r = Math.hypot(sr[0] - sc[0], sr[1] - sc[1]);
        els.push(`  <circle cx="${sc[0]}" cy="${sc[1]}" r="${r.toFixed(2)}" fill="none" stroke="#06b6d4" stroke-width="1.2" stroke-dasharray="5,3"/>`);
        els.push(`  <line x1="${sc[0]}" y1="${sc[1]}" x2="${sr[0]}" y2="${sr[1]}" stroke="#06b6d4" stroke-width="1.4" stroke-dasharray="5,3"/>`);
        addDot(sc[0], sc[1], 2.8, "#06b6d4");
        addDot(sr[0], sr[1], 2.8, "#06b6d4");
        addLabel((sc[0] + sr[0]) / 2, (sc[1] + sr[1]) / 2 - 5, `Polar rMax=${cal.polar.rMax}${cal.polar.unit ? " " + cal.polar.unit : ""}`, "#06b6d4");
      }
      if (cal.ternary?.vertices?.length === 3) {
        const sPts = cal.ternary.vertices.map(toSvg);
        const ptsAttr = sPts.map((p) => `${p[0]},${p[1]}`).join(" ");
        els.push(`  <polygon points="${ptsAttr}" fill="none" stroke="#ec4899" stroke-width="1.4" stroke-dasharray="5,3"/>`);
        const tLabels = Array.isArray(cal.ternary.labels) ? cal.ternary.labels : ["A", "B", "C"];
        for (let i = 0; i < 3; i++) {
          const [sx, sy] = sPts[i];
          addDot(sx, sy, 2.8, "#ec4899");
          addLabel(sx, sy < h / 2 ? sy - 5 : sy + 11, String(tLabels[i] || ""), "#ec4899");
        }
      }
      if (cal.baseline?.points?.length >= 2) {
        const sPts = cal.baseline.points.map(toSvg);
        const ptsAttr = sPts.map((p) => `${p[0]},${p[1]}`).join(" ");
        els.push(`  <polyline points="${ptsAttr}" fill="none" stroke="#14b8a6" stroke-width="1.4" stroke-dasharray="5,3"/>`);
        for (const [sx, sy] of sPts) addDot(sx, sy, 2.4, "#14b8a6");
        const mid = Math.floor(sPts.length / 2);
        const prev = Math.max(0, mid - 1);
        addLabel((sPts[mid][0] + sPts[prev][0]) / 2, (sPts[mid][1] + sPts[prev][1]) / 2 - 5, "Baseline", "#14b8a6");
      }
    }

    for (const m of plot.measurements) {
      const sPts = m.points.map(toSvg);
      if (m.type === "point") {
        const series = this.getSeriesById(plot, m.seriesId, config);
        const col = esc(series?.color || config.lineColor || "#2ea8e5");
        addDot(sPts[0][0], sPts[0][1], 3, col);
      } else if (m.type === "circle" && m.points.length >= 3) {
        const fit = this.fitCircle3Points(m.points[0], m.points[1], m.points[2]);
        if (fit) {
          const sc = toSvg([fit.cx, fit.cy]);
          els.push(`  <circle cx="${sc[0]}" cy="${sc[1]}" r="${fit.r.toFixed(2)}" fill="none" stroke="${lineColor}" stroke-width="${strokeWidth}"/>`);
          addDot(sc[0], sc[1], 2.2, lineColor);
          for (const [sx, sy] of sPts) addDot(sx, sy, 2.2, lineColor);
        }
      } else if (m.type === "angle" && sPts.length >= 3) {
        const ptsAttr = sPts.map((p) => `${p[0]},${p[1]}`).join(" ");
        els.push(`  <polyline points="${ptsAttr}" fill="none" stroke="${lineColor}" stroke-width="${strokeWidth}"/>`);
        for (const [sx, sy] of sPts) addDot(sx, sy, 2.4, lineColor);
        const arc = typeof this.computeAngleArc === "function"
          ? this.computeAngleArc(sPts[0], sPts[1], sPts[2], 22, 2)
          : null;
        if (arc) {
          const sv = sPts[1];
          const xStart = (sv[0] + arc.rArc * Math.cos(arc.a1)).toFixed(2);
          const yStart = (sv[1] + arc.rArc * Math.sin(arc.a1)).toFixed(2);
          const xEnd = (sv[0] + arc.rArc * Math.cos(arc.a2)).toFixed(2);
          const yEnd = (sv[1] + arc.rArc * Math.sin(arc.a2)).toFixed(2);
          const sweep = arc.diff >= 0 ? 1 : 0;
          els.push(`  <path d="M ${xStart} ${yStart} A ${arc.rArc.toFixed(2)} ${arc.rArc.toFixed(2)} 0 0 ${sweep} ${xEnd} ${yEnd}" fill="none" stroke="#f59e0b" stroke-width="${strokeWidth}"/>`);
          const info = this.computeMeasurementInfo(m, cal, config, plot);
          if (Number.isFinite(info?.angleDeg)) {
            const midAng = arc.a1 + arc.diff / 2;
            const lx = sv[0] + (arc.rArc + 12) * Math.cos(midAng);
            const ly = sv[1] + (arc.rArc + 12) * Math.sin(midAng) + 3;
            addLabel(lx, ly, `${this.fmtNum(info.angleDeg, 1)}°`, "#d97706");
          }
        }
      } else {
        const ptsAttr = sPts.map((p) => `${p[0]},${p[1]}`).join(" ");
        const isClosed = this.isPolylineClosed(m);
        if (isClosed) {
          els.push(`  <polygon points="${ptsAttr}" fill="${lineColor}" fill-opacity="0.14" stroke="${lineColor}" stroke-width="${strokeWidth}"/>`);
        } else {
          els.push(`  <polyline points="${ptsAttr}" fill="none" stroke="${lineColor}" stroke-width="${strokeWidth}"/>`);
        }
        for (const [sx, sy] of sPts) addDot(sx, sy, 2.2, lineColor);
      }
    }
    els.push("</svg>");
    return els.join("\n") + "\n";
  },

  async exportBatchSelectedItemsCSV() {
    try {
      const zp = Zotero.getActiveZoteroPane();
      const items = zp ? zp.getSelectedItems() : [];
      if (!items.length) {
        this.showToast("Select one or more items/PDFs in the Zotero library first.", 3500);
        return;
      }
      const config = this.getConfig();
      const allAttIds = [];
      const itemAttIdsMap = new Map();
      for (const item of items) {
        if (!(item.isAttachment?.() && item.attachmentContentType === "application/pdf") && typeof item.getAttachments === "function") {
          const attIds = item.getAttachments();
          itemAttIdsMap.set(item, attIds);
          for (const aid of attIds) allAttIds.push(aid);
        }
      }
      const attById = new Map();
      if (allAttIds.length) {
        const uniqueIds = Array.from(new Set(allAttIds));
        const fetched = await Zotero.Items.getAsync(uniqueIds);
        for (const att of (fetched || [])) {
          if (att && att.attachmentContentType === "application/pdf") {
            attById.set(att.id, att);
          }
        }
      }
      const plotEntries = [];
      const metaByPlot = new Map();
      let totalMeas = 0;
      for (const item of items) {
        const attachments = [];
        if (item.isAttachment?.() && item.attachmentContentType === "application/pdf") {
          attachments.push(item);
        } else {
          for (const aid of (itemAttIdsMap.get(item) || [])) {
            const att = attById.get(aid);
            if (att) attachments.push(att);
          }
        }
        const parentTitle = item.getField?.("title") || "Untitled";
        const year = item.getField?.("year") || item.getField?.("date") || "";
        const doi = item.getField?.("DOI") || "";
        const itemKey = item.key || "";
        for (const att of attachments) {
          const storeMap = await this.loadAttachmentPlotsFromStoreNote(att);
          const anns = typeof att.getAnnotations === "function" ? await Promise.resolve(att.getAnnotations() || []) : [];
          for (const ann of Array.isArray(anns) ? anns : []) {
            const storeEntry = ann?.key ? storeMap[ann.key] || null : null;
            const plot = this.parsePlotFromZoteroAnnotation(ann, config, storeEntry);
            if (!plot) continue;
            plotEntries.push(plot);
            metaByPlot.set(plot, [itemKey, att.key || "", year, doi, parentTitle, att.getField?.("title") || ""]);
            totalMeas += plot.measurements?.length || 0;
          }
        }
      }
      if (!plotEntries.length) {
        this.showToast("No saved ZotMeasure annotations found in the selected items.", 3500);
        return;
      }
      const csv = this.buildCSVExport(plotEntries, config, {
        prefixHeaders: ["ItemKey", "AttachmentKey", "Year", "DOI", "PaperTitle", "Attachment"],
        getPrefixCols: (plot) => metaByPlot.get(plot) || ["", "", "", "", "", ""],
        includeEmptyPlots: false
      });
      const filePath = await this.pickSaveFile("zot-measure-batch.csv", "csv", "CSV Spreadsheet");
      if (!filePath) return;
      await Zotero.File.putContentsAsync(filePath, csv);
      this.showToast(`Batch exported ${plotEntries.length} plot(s) (${totalMeas} measurement(s)) from ${items.length} item(s).`, 4000);
    } catch (err) {
      this.showToast(`Batch export error: ${err.message || err}`, 4000);
    }
  }
});
