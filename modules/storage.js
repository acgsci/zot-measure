/* global Zotero, Components, Services, ZotMeasurePlugin, PLUGIN_ID, PLUGIN_VERSION, SVG_NS, CALIB_EXTRA_COLORS */
// Zotero annotation persistence, baked PNG thumbnails, import & file/clipboard exporters

Object.assign(ZotMeasurePlugin, {
  async resolveAttachmentForReader(reader) {
    const itemID =
      reader.itemID ??
      reader._itemID ??
      reader._internalReader?._itemID;
    if (!itemID) {
      this.showToast("Could not determine the active PDF attachment ID.", 3500);
      return null;
    }
    const attachment = await Zotero.Items.getAsync(itemID);
    if (!attachment || !attachment.isPDFAttachment()) {
      this.showToast("Active tab is not a PDF attachment.", 3000);
      return null;
    }
    return attachment;
  },

  buildSortIndex(pageIndex, seq, pageHeight, topY) {
    const p = String(Math.max(0, Math.min(99999, pageIndex))).padStart(5, "0");
    const s = String(Math.max(0, Math.min(999999, seq))).padStart(6, "0");
    const y = String(
      Math.max(0, Math.min(99999, Math.round((pageHeight || 792) - topY)))
    ).padStart(5, "0");
    return `${p}|${s}|${y}`;
  },

  STORE_NOTE_FORMAT: "zot-measure-store",
  STORE_NOTE_SCHEMA_VERSION: 1,
  STORE_NOTE_TAG: "zot-measure-store",
  PLOT_PAYLOAD_FORMAT: "zot-measure-plot",
  PLOT_PAYLOAD_SCHEMA_VERSION: 1,
  MAX_STORE_NOTE_CHARS: 220000,
  MAX_FUTURE_CLOCK_SKEW_MS: 5 * 60 * 1000,

  getPluginId() {
    return typeof PLUGIN_ID !== "undefined" ? PLUGIN_ID : "zot-measure@acgsci.github.io";
  },

  getPluginVersion() {
    return typeof PLUGIN_VERSION !== "undefined" ? PLUGIN_VERSION : "1.9.0";
  },

  createEmptyStore() {
    return {
      format: this.STORE_NOTE_FORMAT,
      schemaVersion: this.STORE_NOTE_SCHEMA_VERSION,
      pluginId: this.getPluginId(),
      pluginVersion: this.getPluginVersion(),
      updatedAt: Date.now(),
      attachments: Object.create(null)
    };
  },

  isSafeObjectKey(k) {
    return Boolean(k && k !== "__proto__" && k !== "constructor" && k !== "prototype");
  },

  unescapeHTML(str) {
    return String(str || "")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&#x27;/gi, "'")
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, "&");
  },

  canonicalStringify(val) {
    if (val === null || typeof val !== "object") {
      return JSON.stringify(val);
    }
    if (Array.isArray(val)) {
      return "[" + val.map((v) => this.canonicalStringify(v === undefined ? null : v)).join(",") + "]";
    }
    const keys = Object.keys(val).sort();
    const parts = [];
    for (const k of keys) {
      const v = val[k];
      if (v === undefined) continue;
      parts.push(`${JSON.stringify(k)}:${this.canonicalStringify(v)}`);
    }
    return "{" + parts.join(",") + "}";
  },

  computeStoreChecksum(attachments) {
    const str = this.canonicalStringify(attachments || {});
    let h1 = 0x811c9dc5;
    let h2 = 0x9e3779b9;
    for (let i = 0; i < str.length; i++) {
      const code = str.charCodeAt(i);
      h1 ^= code;
      h1 = Math.imul(h1, 0x01000193);
      h2 ^= code;
      h2 = Math.imul(h2, 0x85ebca6b);
    }
    const p1 = (h1 >>> 0).toString(16).padStart(8, "0");
    const p2 = (h2 >>> 0).toString(16).padStart(8, "0");
    return `fnv1a64:${p1}${p2}`;
  },

  serializePlotPayload(plot) {
    const r2 = (n) => Number(Number(n).toFixed(2));
    const cal = {};
    if (plot.calibration?.scaleBar) {
      const sb = plot.calibration.scaleBar;
      const sbObj = {
        p1: [r2(sb.p1[0]), r2(sb.p1[1])],
        p2: [r2(sb.p2[0]), r2(sb.p2[1])],
        knownLength: Number(sb.knownLength)
      };
      if (sb.unit) sbObj.unit = String(sb.unit);
      cal.scaleBar = sbObj;
    }
    for (const axisKey of ["xAxis", "yAxis", "y2Axis"]) {
      const ax = plot.calibration?.[axisKey];
      if (!ax) continue;
      const axObj = {
        p1: [r2(ax.p1[0]), r2(ax.p1[1])],
        p2: [r2(ax.p2[0]), r2(ax.p2[1])],
        v1: Number(ax.v1),
        v2: Number(ax.v2)
      };
      if (ax.unit) axObj.unit = String(ax.unit);
      if (ax.mode === "log" || ax.mode === "ln") axObj.mode = ax.mode;
      cal[axisKey] = axObj;
    }
    if (plot.calibration?.homography?.H) {
      cal.homography = plot.calibration.homography;
    }
    if (plot.calibration?.polar) {
      cal.polar = plot.calibration.polar;
    }
    if (plot.calibration?.ternary) {
      cal.ternary = plot.calibration.ternary;
    }
    if (Array.isArray(plot.calibration?.baseline?.points) && plot.calibration.baseline.points.length >= 2) {
      cal.baseline = {
        points: plot.calibration.baseline.points.map((pt) => [r2(pt[0]), r2(pt[1])])
      };
    }
    this.ensurePlotSeries(plot);
    const rectPdf = Array.isArray(plot.rectPdf) && plot.rectPdf.length >= 4
      ? [r2(plot.rectPdf[0]), r2(plot.rectPdf[1]), r2(plot.rectPdf[2]), r2(plot.rectPdf[3])]
      : null;
    const payload = {
      format: this.PLOT_PAYLOAD_FORMAT,
      schemaVersion: this.PLOT_PAYLOAD_SCHEMA_VERSION,
      pluginId: this.getPluginId(),
      pluginVersion: this.getPluginVersion(),
      updatedAt: Date.now(),
      pageIndex: Math.max(0, Number(plot.pageIndex) || 0),
      rectPdf,
      label: String(plot.label || `Plot ${plot.id}`),
      series: plot.series.map((s) => ({
        id: Number(s.id),
        name: String(s.name),
        color: String(s.color)
      })),
      activeSeriesId: Number(plot.activeSeriesId) || plot.series[0].id,
      m: plot.measurements.map((m) => {
        const entry = {
          id: Number(m.id),
          t: String(m.type),
          pts: m.points.map((pt) => [r2(pt[0]), r2(pt[1])])
        };
        if (m.type === "point" && m.seriesId != null) {
          entry.sid = Number(m.seriesId);
        }
        if (m.type === "polyline" && this.isPolylineClosed(m)) {
          entry.c = 1;
        }
        if (m.yAxis === "y2") {
          entry.y2 = 1;
        }
        return entry;
      })
    };
    const trimmedNote = String(plot.note || "").trim();
    if (trimmedNote) payload.note = String(plot.note);
    if (Object.keys(cal).length) payload.cal = cal;
    if (plot.axisLinks && typeof plot.axisLinks === "object") {
      const linksOut = {};
      for (const axisKey of ["x", "y"]) {
        const l = plot.axisLinks[axisKey];
        if (!l || !l.groupId) continue;
        const entry = { groupId: String(l.groupId) };
        if (l.mode === "stacked" || l.mode === "offset") entry.mode = l.mode;
        const tr = typeof this.normalizeAxisTransform === "function"
          ? this.normalizeAxisTransform(l.transform)
          : null;
        if (tr && tr.type !== "identity") entry.transform = tr;
        linksOut[axisKey] = entry;
      }
      if (Object.keys(linksOut).length) payload.axisLinks = linksOut;
    }
    return payload;
  },

  serializePlotData(plot) {
    return `[zot-measure-data:${JSON.stringify(this.serializePlotPayload(plot))}]`;
  },

  hydratePlotPayload(data, { pageIndex = null, rectPdf = null, label = null, note = null, savedAreaKey = null, config = {}, warnings = null } = {}) {
    const warn = (msg) => {
      if (Array.isArray(warnings)) warnings.push(msg);
    };
    if (!data || typeof data !== "object") {
      warn("Invalid plot payload object");
      return null;
    }
    const resolvedPage =
      pageIndex != null
        ? Math.max(0, Number(pageIndex) || 0)
        : Number.isFinite(Number(data.pageIndex))
          ? Math.max(0, Number(data.pageIndex))
          : null;
    const rawRect = rectPdf || data.rectPdf;
    if (resolvedPage === null || !Array.isArray(rawRect) || rawRect.length < 4) {
      warn("Skipped plot with missing page or bounds");
      return null;
    }
    const resolvedRect = [
      Number(Math.min(rawRect[0], rawRect[2]).toFixed(2)),
      Number(Math.min(rawRect[1], rawRect[3]).toFixed(2)),
      Number(Math.max(rawRect[0], rawRect[2]).toFixed(2)),
      Number(Math.max(rawRect[1], rawRect[3]).toFixed(2))
    ];
    if (!resolvedRect.every(Number.isFinite)) {
      warn("Skipped plot with non-finite bounds");
      return null;
    }
    const plotName = label || String(data.label || "Imported Plot");

    const toFinitePts = (arr, expectedLen) => {
      if (!Array.isArray(arr) || arr.length !== expectedLen) return null;
      const out = [];
      for (const p of arr) {
        if (!Array.isArray(p) || p.length < 2) return null;
        const x = Number(p[0]);
        const y = Number(p[1]);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
        out.push([x, y]);
      }
      return out;
    };

    const cal = {};
    if (data.cal?.scaleBar) {
      const sb = data.cal.scaleBar;
      const pair = toFinitePts([sb.p1, sb.p2], 2);
      const distPt = pair ? Math.hypot(pair[1][0] - pair[0][0], pair[1][1] - pair[0][1]) : 0;
      if (pair && distPt > 0 && Number.isFinite(Number(sb.knownLength))) {
        cal.scaleBar = {
          p1: pair[0],
          p2: pair[1],
          knownLength: Number(sb.knownLength),
          unit: String(sb.unit || ""),
          unitsPerPt: Number(sb.knownLength) / distPt
        };
      } else {
        warn(`${plotName}: dropped invalid scaleBar calibration`);
      }
    }
    for (const axisKey of ["xAxis", "yAxis", "y2Axis"]) {
      const ax = data.cal?.[axisKey];
      if (!ax) continue;
      const pair = toFinitePts([ax.p1, ax.p2], 2);
      if (pair && Number.isFinite(Number(ax.v1)) && Number.isFinite(Number(ax.v2))) {
        cal[axisKey] = {
          p1: pair[0],
          p2: pair[1],
          v1: Number(ax.v1),
          v2: Number(ax.v2),
          unit: String(ax.unit || ""),
          mode: ax.mode === "log" || ax.mode === "ln" ? ax.mode : "linear"
        };
      } else {
        warn(`${plotName}: dropped invalid ${axisKey} calibration`);
      }
    }
    const h = data.cal?.homography;
    if (h) {
      const H = Array.isArray(h.H) && h.H.length === 8 ? h.H.map(Number) : null;
      const srcPts = toFinitePts(h.srcPts, 4);
      const dstPts = toFinitePts(h.dstPts, 4);
      if (H && H.every(Number.isFinite) && srcPts && dstPts) {
        cal.homography = {
          srcPts,
          dstPts,
          H,
          xUnit: String(h.xUnit || ""),
          yUnit: String(h.yUnit || "")
        };
      } else {
        warn(`${plotName}: dropped invalid homography calibration`);
      }
    }
    const pol = data.cal?.polar;
    if (pol) {
      const pair = toFinitePts([pol.center, pol.refPt], 2);
      const rMax = Number(pol.rMax);
      const unitsPerPt = Number(pol.unitsPerPt);
      if (pair && Number.isFinite(rMax) && rMax > 0 && Number.isFinite(unitsPerPt) && unitsPerPt > 0) {
        cal.polar = {
          center: pair[0],
          refPt: pair[1],
          rMax,
          unit: String(pol.unit || ""),
          angleUnit: pol.angleUnit === "rad" ? "rad" : "deg",
          refAngle: Number.isFinite(Number(pol.refAngle)) ? Number(pol.refAngle) : 0,
          unitsPerPt
        };
      } else {
        warn(`${plotName}: dropped invalid polar calibration`);
      }
    }
    const tern = data.cal?.ternary;
    if (tern) {
      const vertices = toFinitePts(tern.vertices, 3);
      if (vertices) {
        cal.ternary = {
          vertices,
          labels: Array.isArray(tern.labels) ? tern.labels.slice(0, 3).map(String) : ["A", "B", "C"],
          scale: Number(tern.scale) > 0 ? Number(tern.scale) : 100
        };
      } else {
        warn(`${plotName}: dropped invalid ternary calibration`);
      }
    }
    const base = data.cal?.baseline;
    if (base) {
      const rawPts = Array.isArray(base.points) ? base.points : null;
      const pts = rawPts ? toFinitePts(rawPts, rawPts.length) : null;
      if (pts && pts.length >= 2) {
        cal.baseline = { points: pts };
      } else {
        warn(`${plotName}: dropped invalid baseline calibration`);
      }
    }

    const tmpPlot = {
      series: Array.isArray(data.series) && data.series.length ? data.series : null,
      activeSeriesId: data.activeSeriesId
    };
    this.ensurePlotSeries(tmpPlot, config);
    const series = tmpPlot.series;
    const defaultSid = series[0].id;
    const activeSeriesId = tmpPlot.activeSeriesId;

    const measurements = [];
    const minPtsByType = { point: 1, line: 2, polyline: 2, angle: 3, circle: 3 };
    for (const item of Array.isArray(data.m) ? data.m : []) {
      if (!item || !Array.isArray(item.pts) || !item.pts.length) {
        warn(`${plotName}: skipped empty measurement entry`);
        continue;
      }
      const pts = [];
      for (const p of item.pts) {
        if (!Array.isArray(p) || p.length < 2) continue;
        const x = Number(p[0]);
        const y = Number(p[1]);
        if (Number.isFinite(x) && Number.isFinite(y)) pts.push([x, y]);
      }
      if (!pts.length) {
        warn(`${plotName}: skipped measurement with non-finite points`);
        continue;
      }
      const mType = ["line", "polyline", "point", "angle", "circle"].includes(item.t)
        ? item.t
        : pts.length === 1
          ? "point"
          : pts.length === 2
            ? "line"
            : "polyline";
      if (pts.length < (minPtsByType[mType] || 1)) {
        warn(`${plotName}: skipped ${mType} measurement with too few points`);
        continue;
      }
      const rawId = Number(item.id);
      const meas = {
        id: Number.isInteger(rawId) && rawId > 0 ? rawId : 0,
        pageIndex: resolvedPage,
        type: mType,
        points: pts,
        savedInk: false,
        createdAt: Date.now()
      };
      if (mType === "point") {
        const sid = Number(item.sid);
        meas.seriesId = series.some((s) => s.id === sid) ? sid : defaultSid;
      }
      if (item.y2) meas.yAxis = "y2";
      if (mType === "polyline") {
        const autoClosed =
          pts.length >= 4 &&
          Math.hypot(pts[pts.length - 1][0] - pts[0][0], pts[pts.length - 1][1] - pts[0][1]) <= 1.5;
        if (item.c === 1 || item.closed === true || autoClosed) meas.closed = true;
      }
      measurements.push(meas);
    }

    let axisLinks = null;
    if (data.axisLinks && typeof data.axisLinks === "object" && !Array.isArray(data.axisLinks)) {
      const cleanLinks = {};
      for (const axisKey of ["x", "y"]) {
        const rawLink = data.axisLinks[axisKey];
        if (!rawLink) continue;
        if (typeof rawLink !== "object" || Array.isArray(rawLink) || typeof rawLink.groupId !== "string" || !rawLink.groupId.trim()) {
          warn(`${plotName}: dropped invalid axisLinks.${axisKey}`);
          continue;
        }
        const entry = {
          groupId: rawLink.groupId.trim(),
          mode: rawLink.mode === "stacked" || rawLink.mode === "offset" ? rawLink.mode : "data"
        };
        if (rawLink.transform != null) {
          const tr = typeof this.normalizeAxisTransform === "function"
            ? this.normalizeAxisTransform(rawLink.transform)
            : { type: "identity" };
          if (!tr) {
            warn(`${plotName}: dropped invalid transform on axisLinks.${axisKey}`);
            continue;
          }
          if (tr.type !== "identity") entry.transform = tr;
        }
        cleanLinks[axisKey] = entry;
      }
      if (Object.keys(cleanLinks).length) axisLinks = cleanLinks;
    }

    return {
      label: label || String(data.label || "Imported Plot"),
      note: note !== null && note !== "" ? note : String(data.note || ""),
      pageIndex: resolvedPage,
      rectPdf: resolvedRect,
      calibration: cal,
      axisLinks,
      series,
      activeSeriesId,
      measurements,
      savedAreaKey: savedAreaKey || null
    };
  },

  extractStoreNoteEnvelope(html) {
    if (!html || typeof html !== "string") return null;
    const candidates = [];
    for (const regex of [/<code[^>]*>([\s\S]*?)<\/code>/gi, /<pre[^>]*>([\s\S]*?)<\/pre>/gi]) {
      let match;
      while ((match = regex.exec(html)) !== null) {
        candidates.push(match[1]);
      }
    }
    for (const snippet of candidates) {
      const stripped = snippet.replace(/<[^>]+>/g, "");
      const raw = this.unescapeHTML(stripped).trim();
      if (!raw.startsWith("{") || !raw.endsWith("}")) continue;
      try {
        const parsed = JSON.parse(raw);
        if (
          !parsed ||
          typeof parsed !== "object" ||
          parsed.format !== this.STORE_NOTE_FORMAT ||
          !Number.isInteger(parsed.schemaVersion) ||
          parsed.schemaVersion < 1 ||
          !parsed.attachments ||
          typeof parsed.attachments !== "object" ||
          Array.isArray(parsed.attachments)
        ) {
          continue;
        }
        const attachments = Object.create(null);
        for (const [attKey, map] of Object.entries(parsed.attachments)) {
          if (!this.isSafeObjectKey(attKey) || !map || typeof map !== "object" || Array.isArray(map)) continue;
          const cleanMap = Object.create(null);
          for (const [annKey, entry] of Object.entries(map)) {
            if (!this.isSafeObjectKey(annKey)) continue;
            if (entry && typeof entry === "object" && !Array.isArray(entry)) cleanMap[annKey] = entry;
          }
          attachments[attKey] = cleanMap;
        }
        const maxAllowedTs = Date.now() + this.MAX_FUTURE_CLOCK_SKEW_MS;
        const rawUpdatedAt = Number(parsed.updatedAt);
        const storedChecksum = typeof parsed.checksum === "string" ? parsed.checksum : null;
        const checksumMismatch = Boolean(
          storedChecksum &&
          storedChecksum.startsWith("fnv1a64:") &&
          storedChecksum !== this.computeStoreChecksum(attachments)
        );
        const axisGroups = Object.create(null);
        if (parsed.axisGroups && typeof parsed.axisGroups === "object" && !Array.isArray(parsed.axisGroups)) {
          for (const [gid, gVal] of Object.entries(parsed.axisGroups)) {
            if (!this.isSafeObjectKey(gid) || !gVal || typeof gVal !== "object" || Array.isArray(gVal)) continue;
            axisGroups[gid] = gVal;
          }
        }
        return {
          format: this.STORE_NOTE_FORMAT,
          schemaVersion: parsed.schemaVersion,
          pluginId: String(parsed.pluginId || this.getPluginId()),
          pluginVersion: String(parsed.pluginVersion || this.getPluginVersion()),
          updatedAt:
            Number.isFinite(rawUpdatedAt) && rawUpdatedAt > 0 && rawUpdatedAt <= maxAllowedTs
              ? rawUpdatedAt
              : 0,
          checksum: storedChecksum,
          checksumMismatch,
          attachments,
          ...(Object.keys(axisGroups).length ? { axisGroups } : {})
        };
      } catch (err) {
        Zotero.debug(`[ZotMeasure] Failed parsing store note JSON: ${err}`);
      }
    }
    return null;
  },

  parseStoreNoteHTML(html) {
    return this.extractStoreNoteEnvelope(html) || this.createEmptyStore();
  },

  buildStoreNoteHTML(store) {
    const attachments = store?.attachments && typeof store.attachments === "object" ? store.attachments : {};
    const hasAxisGroups = store?.axisGroups && typeof store.axisGroups === "object" && Object.keys(store.axisGroups).length > 0;
    const envelope = {
      format: this.STORE_NOTE_FORMAT,
      schemaVersion: this.STORE_NOTE_SCHEMA_VERSION,
      pluginId: store?.pluginId || this.getPluginId(),
      pluginVersion: store?.pluginVersion || this.getPluginVersion(),
      updatedAt: Number.isFinite(Number(store?.updatedAt)) ? Number(store.updatedAt) : Date.now(),
      checksum: this.computeStoreChecksum(attachments),
      attachments,
      ...(hasAxisGroups ? { axisGroups: store.axisGroups } : {})
    };
    return [
      `<h1>ZotMeasure Data</h1>`,
      `<p><em>Managed by ZotMeasure. Do not edit.</em></p>`,
      `<pre><code data-zot-measure-store="1">${this.escapeHTML(JSON.stringify(envelope))}</code></pre>`
    ].join("\n");
  },

  async getParentRegularItem(attachment) {
    if (!attachment?.parentItemID) return null;
    try {
      const parent = await Zotero.Items.getAsync(attachment.parentItemID);
      if (!parent || parent.isAttachment?.() || parent.isNote?.()) return null;
      return parent;
    } catch (_) {
      return null;
    }
  },

  async findStoreNoteForParent(parentItem) {
    if (!parentItem || typeof parentItem.getNotes !== "function") return null;
    const noteIDs = parentItem.getNotes() || [];
    if (!noteIDs.length) return null;
    try {
      const notes = await Zotero.Items.getAsync(noteIDs);
      for (const note of Array.isArray(notes) ? notes : [notes]) {
        if (!note || note.deleted || typeof note.getNote !== "function") continue;
        if (this.extractStoreNoteEnvelope(note.getNote()) !== null) {
          return note;
        }
      }
    } catch (err) {
      Zotero.debug(`[ZotMeasure] findStoreNoteForParent failed: ${err}`);
    }
    return null;
  },

  async findTaggedStoreNote(parentItem) {
    if (!parentItem || typeof parentItem.getNotes !== "function") return null;
    const noteIDs = parentItem.getNotes() || [];
    if (!noteIDs.length) return null;
    try {
      const notes = await Zotero.Items.getAsync(noteIDs);
      for (const note of Array.isArray(notes) ? notes : [notes]) {
        if (!note || note.deleted || typeof note.hasTag !== "function") continue;
        if (note.hasTag(this.STORE_NOTE_TAG)) return note;
      }
    } catch (err) {
      Zotero.debug(`[ZotMeasure] findTaggedStoreNote failed: ${err}`);
    }
    return null;
  },

  async inspectStoreNoteForAttachment(attachment) {
    const empty = Object.create(null);
    const parent = await this.getParentRegularItem(attachment);
    if (!parent) return { status: "none", note: null, store: null, plotMap: empty, message: "" };
    const note = await this.findStoreNoteForParent(parent);
    if (!note) {
      const corruptNote = await this.findTaggedStoreNote(parent);
      if (corruptNote) {
        return {
          status: "corrupt",
          note: corruptNote,
          store: null,
          plotMap: empty,
          message: "ZotMeasure Data note JSON is corrupted."
        };
      }
      return { status: "none", note: null, store: null, plotMap: empty, message: "" };
    }
    const store = this.extractStoreNoteEnvelope(note.getNote());
    const plotMap = store?.attachments?.[attachment.key] || empty;
    if (store?.checksumMismatch) {
      return {
        status: "checksum_mismatch",
        note,
        store,
        plotMap,
        message: "ZotMeasure Data note checksum mismatch (edited externally)."
      };
    }
    return { status: "ok", note, store, plotMap, message: "" };
  },

  async loadAttachmentPlotsFromStoreNote(attachment) {
    const res = await this.inspectStoreNoteForAttachment(attachment);
    return res.plotMap;
  },

  withStoreNoteLock(parentKey, fn) {
    if (!this._storeNoteLocks) this._storeNoteLocks = new Map();
    const key = String(parentKey ?? "default");
    const prev = this._storeNoteLocks.get(key) || Promise.resolve();
    const run = prev.catch(() => {}).then(fn);
    this._storeNoteLocks.set(key, run);
    return run.finally(() => {
      if (this._storeNoteLocks.get(key) === run) {
        this._storeNoteLocks.delete(key);
      }
    });
  },

  async upsertPlotsInStoreNote(attachment, updatesByKey = {}, removeKeys = [], { forceRepair = false } = {}) {
    const parent = await this.getParentRegularItem(attachment);
    if (!parent) return { ok: false, reason: "standalone" };
    return this.withStoreNoteLock(parent.id ?? parent.key ?? "default", async () => {
      let note = await this.findStoreNoteForParent(parent);
      let parsedStore = null;
      if (!note) {
        const corruptNote = await this.findTaggedStoreNote(parent);
        if (corruptNote) {
          if (!forceRepair) {
            return { ok: false, reason: "corrupt_store", note: corruptNote };
          }
          note = corruptNote;
          parsedStore = this.createEmptyStore();
        }
      } else {
        parsedStore = this.extractStoreNoteEnvelope(note.getNote());
        if (parsedStore?.checksumMismatch && !forceRepair) {
          return { ok: false, reason: "checksum_mismatch", note };
        }
      }
      const store = parsedStore || this.createEmptyStore();
      store.pluginId = this.getPluginId();
      store.pluginVersion = this.getPluginVersion();
      store.updatedAt = Date.now();
      const attKey = attachment.key;
      if (!attKey) return { ok: false, reason: "no_key" };
      if (!store.attachments[attKey]) store.attachments[attKey] = Object.create(null);
      const map = store.attachments[attKey];

      for (const rk of removeKeys) {
        if (rk && Object.prototype.hasOwnProperty.call(map, rk)) {
          delete map[rk];
        }
      }
      const maxAllowedTs = Date.now() + this.MAX_FUTURE_CLOCK_SKEW_MS;
      for (const [k, entry] of Object.entries(updatesByKey)) {
        if (!this.isSafeObjectKey(k)) continue;
        const existing = map[k];
        const existingTs = Number(existing?.updatedAt);
        const incomingTs = Number(entry?.updatedAt || 0);
        if (
          existing &&
          Number.isFinite(existingTs) &&
          existingTs > 0 &&
          existingTs <= maxAllowedTs &&
          existingTs > incomingTs
        ) {
          continue;
        }
        map[k] = entry;
      }
      if (!Object.keys(map).length) {
        delete store.attachments[attKey];
      }

      if (!Object.keys(store.attachments).length) {
        if (note && typeof note.eraseTx === "function") {
          await note.eraseTx();
          return { ok: true, note: null };
        }
        if (!note) return { ok: true, note: null };
      }

      const html = this.buildStoreNoteHTML(store);
      if (html.length > this.MAX_STORE_NOTE_CHARS) {
        return { ok: false, reason: "size_limit", length: html.length };
      }
      if (!note) {
        note = new Zotero.Item("note");
        note.libraryID = attachment.libraryID;
        note.parentID = parent.id;
      }
      note.setNote(html);
      if (typeof note.addTag === "function" && !note.hasTag?.(this.STORE_NOTE_TAG)) {
        note.addTag(this.STORE_NOTE_TAG, 0);
      }
      await note.saveTx();
      return { ok: true, note };
    });
  },

  async deleteZoteroAnnotationsByKeys(reader, keys) {
    const cleanKeys = Array.from(new Set((keys || []).filter(Boolean)));
    if (!cleanKeys.length) return 0;
    try {
      const attachment = await this.resolveAttachmentForReader(reader);
      if (!attachment || !attachment.library?.editable) return 0;
      const toDelete = [];
      for (const key of cleanKeys) {
        let annItem = null;
        if (typeof Zotero.Items?.getByLibraryAndKeyAsync === "function") {
          try {
            annItem = await Zotero.Items.getByLibraryAndKeyAsync(attachment.libraryID, key);
          } catch (_) {}
        }
        if (annItem && !annItem.deleted) {
          toDelete.push(annItem);
        }
      }
      if (!toDelete.length && typeof attachment.getAnnotations === "function") {
        try {
          const anns = await Promise.resolve(attachment.getAnnotations() || []);
          const keySet = new Set(cleanKeys);
          for (const ann of Array.isArray(anns) ? anns : []) {
            if (ann?.key && keySet.has(ann.key) && !ann.deleted) toDelete.push(ann);
          }
        } catch (_) {}
      }
      let deletedCount = 0;
      if (!this._internalDeleteKeys) this._internalDeleteKeys = new Set();
      for (const annItem of toDelete) {
        const k = annItem?.key;
        if (k) this._internalDeleteKeys.add(k);
        try {
          if (typeof annItem.eraseTx === "function") {
            await annItem.eraseTx();
          } else if (typeof Zotero.Items?.trashTx === "function" && annItem.id) {
            await Zotero.Items.trashTx([annItem.id]);
          }
          deletedCount++;
        } catch (err) {
          Zotero.debug(`[ZotMeasure] deleteZoteroAnnotationsByKeys item failed: ${err}`);
        } finally {
          if (k) this._internalDeleteKeys.delete(k);
        }
      }
      return deletedCount;
    } catch (err) {
      Zotero.debug(`[ZotMeasure] deleteZoteroAnnotationsByKeys failed: ${err}`);
      return 0;
    }
  },

  async removePlotsFromStoreNote(reader, keys) {
    const cleanKeys = (keys || []).filter(Boolean);
    if (!cleanKeys.length) return;
    try {
      const attachment = await this.resolveAttachmentForReader(reader);
      if (!attachment || !attachment.library?.editable) return;
      await this.upsertPlotsInStoreNote(attachment, {}, cleanKeys);
    } catch (err) {
      Zotero.debug(`[ZotMeasure] removePlotsFromStoreNote failed: ${err}`);
    }
  },

  async pruneOrphanedPlotsInStoreNote(reader) {
    const attachment = await this.resolveAttachmentForReader(reader);
    if (!attachment) return 0;
    if (!attachment.library?.editable) {
      this.showToast("This PDF library is read-only.", 3000);
      return 0;
    }
    const storeMap = await this.loadAttachmentPlotsFromStoreNote(attachment);
    const storedKeys = Object.keys(storeMap);
    if (!storedKeys.length) {
      this.showToast("No plots stored in data note for this PDF.", 2500);
      return 0;
    }
    let anns = [];
    try {
      const raw = await Promise.resolve(attachment.getAnnotations?.() || []);
      anns = Array.isArray(raw) ? raw : [];
    } catch (_) {}
    const liveKeys = new Set(anns.filter((a) => a?.key && !a.deleted).map((a) => a.key));
    const orphans = storedKeys.filter((k) => !liveKeys.has(k));
    if (!orphans.length) {
      this.showToast("Data note has no orphaned plots.", 2500);
      return 0;
    }
    const res = await this.upsertPlotsInStoreNote(attachment, {}, orphans);
    if (!res.ok && (res.reason === "corrupt_store" || res.reason === "checksum_mismatch")) {
      this.showToast("ZotMeasure Data note needs repair before pruning.", 4000);
      return 0;
    }
    this.showToast(`Pruned ${orphans.length} deleted plot(s) from data note.`, 3500);
    return orphans.length;
  },

  async handleItemNotifierEvent(event, type, ids, extraData) {
    if (type !== "item" || (event !== "delete" && event !== "trash") || !ids?.length) return;
    const entries = [];
    if (event === "delete") {
      for (const id of ids) {
        const meta = extraData?.[id]?.old || extraData?.[id] || null;
        const key = meta?.key || null;
        if (!key || this._internalDeleteKeys?.has(key)) continue;
        entries.push({ key, parentItem: meta?.parentItem || null, libraryID: meta?.libraryID || null });
      }
    } else if (event === "trash") {
      try {
        const items = await Zotero.Items.getAsync(ids);
        for (const item of Array.isArray(items) ? items : [items]) {
          if (!item?.isAnnotation?.() || !item.key || this._internalDeleteKeys?.has(item.key)) continue;
          entries.push({ key: item.key, parentItem: item.parentItemID || null, libraryID: item.libraryID || null });
        }
      } catch (_) {}
    }
    if (!entries.length) return;

    const sessionDeletes = new Map();
    const closedDeletes = new Map();

    for (const { key, parentItem, libraryID } of entries) {
      let handledInSession = false;
      for (const session of Array.from(this.allSessions || [])) {
        const plot = session.plots?.find((p) => p.savedAreaKey === key);
        if (!plot) continue;
        handledInSession = true;
        if (event === "delete") {
          let batch = sessionDeletes.get(session);
          if (!batch) {
            batch = { keys: [], plotIds: new Set(), labels: [], pageIndex: plot.pageIndex };
            sessionDeletes.set(session, batch);
          }
          batch.keys.push(key);
          batch.plotIds.add(plot.id);
          batch.labels.push(plot.label);
        } else {
          // Trash-aware: keep store entry so user can restore cleanly
          plot.savedAreaKey = null;
          plot.recoveredStoreKey = key;
          plot.dirty = true;
          this.renderPageOverlay(session, plot.pageIndex);
          this.updateHUD(session, `${plot.label} annotation trashed — Save to restore`);
        }
      }
      if (!handledInSession && event === "delete" && parentItem) {
        const pKey = `${libraryID || ""}:${parentItem}`;
        let group = closedDeletes.get(pKey);
        if (!group) {
          group = { parentItem, libraryID, keys: [] };
          closedDeletes.set(pKey, group);
        }
        group.keys.push(key);
      }
    }

    const removedDocStates = new Set();
    for (const [session, batch] of sessionDeletes.entries()) {
      const uniqueKeys = Array.from(new Set(batch.keys));
      const stateKey = session._docState || session;
      if (uniqueKeys.length && !removedDocStates.has(stateKey)) {
        removedDocStates.add(stateKey);
        this.pushHistory?.(session, "Delete Annotation", { deletedKeys: uniqueKeys });
        await this.removePlotsFromStoreNote(session.reader, uniqueKeys);
      }
      session.plots = session.plots.filter((p) => !batch.plotIds.has(p.id));
      session.draft = null;
      this.clearSelection?.(session);
      if (!session.plots.length) {
        session.activePlotId = null;
        session.tool = "area";
      } else if (batch.plotIds.has(session.activePlotId)) {
        const samePage = session.plots.find((p) => p.pageIndex === batch.pageIndex);
        session.activePlotId = (samePage || session.plots[session.plots.length - 1] || null)?.id ?? null;
      }
      this.renderAllOverlays(session);
      const summary = batch.labels.length === 1
        ? `Removed ${batch.labels[0]} — click Undo or press Ctrl+Z to restore`
        : `Removed ${batch.labels.length} plots — click Undo or press Ctrl+Z to restore`;
      if (session.active) this.showToast?.(summary, 4000);
      this.updateHUD(session, summary);
    }

    for (const { parentItem, libraryID, keys } of closedDeletes.values()) {
      const uniqueKeys = Array.from(new Set(keys));
      if (!uniqueKeys.length) continue;
      try {
        let att = null;
        if (typeof parentItem === "number" && Zotero.Items?.getAsync) {
          att = await Zotero.Items.getAsync(parentItem);
        } else if (typeof parentItem === "string" && libraryID && Zotero.Items?.getByLibraryAndKeyAsync) {
          att = await Zotero.Items.getByLibraryAndKeyAsync(libraryID, parentItem);
        }
        if (att?.isPDFAttachment?.() && att.library?.editable) {
          await this.upsertPlotsInStoreNote(att, {}, uniqueKeys);
        }
      } catch (_) {}
    }
  },

  async repairStoreNoteFromSession(reader) {
    const session = this.sessions.get(reader);
    if (!session) return false;
    const attachment = await this.resolveAttachmentForReader(reader);
    if (!attachment) return false;
    if (!attachment.library?.editable) {
      this.showToast("This PDF library is read-only.", 3000);
      return false;
    }
    const parent = await this.getParentRegularItem(attachment);
    if (!parent) {
      this.showToast("No parent item found for this standalone PDF.", 3000);
      return false;
    }
    const updatesByKey = {};
    for (const plot of session.plots || []) {
      const k = plot.savedAreaKey || plot.recoveredStoreKey;
      if (k) updatesByKey[k] = this.serializePlotPayload(plot);
    }
    const res = await this.upsertPlotsInStoreNote(attachment, updatesByKey, [], { forceRepair: true });
    if (!res.ok) {
      this.showToast(`Could not repair data note (${res.reason || "error"}).`, 4000);
      return false;
    }
    session.storeHealth = null;
    this.updateHUD(session, `Data note repaired (${Object.keys(updatesByKey).length} plot(s))`);
    this.showToast(`Repaired ZotMeasure Data note (${Object.keys(updatesByKey).length} plot(s)).`, 3500);
    return true;
  },

  buildDelimitedPlotSections(plot, config, sep) {
    const dp = config.decimalPlaces;
    const cal = plot.calibration;
    const defaultSid = plot.series[0].id;
    const out = [];
    const fmt = (n) => this.fmtNum(n, dp);
    const fmtUnits = (pairs) => {
      const parts = pairs.filter(([, u]) => u).map(([k, u]) => `${k}: ${u}`);
      return parts.length ? ` (${parts.join(", ")})` : "";
    };

    // Point series (one block per non-empty series)
    for (const s of plot.series) {
      const pts = plot.measurements.filter(
        (m) => m.type === "point" && (Number(m.seriesId) || defaultSid) === s.id
      );
      if (!pts.length) continue;
      out.push("");
      if (cal?.polar) {
        const angUnit = cal.polar.angleUnit === "rad" ? "rad" : "deg";
        out.push(`[${s.name}]${fmtUnits([["r", cal.polar.unit], ["θ", angUnit]])}`);
        out.push(`r${sep}theta`);
        for (const m of pts) {
          const mapped = typeof this.mapPointForExport === "function"
            ? this.mapPointForExport(m.points[0], cal, config, m.yAxis || "y1")
            : null;
          if (!mapped) continue;
          const tVal = angUnit === "rad" ? fmt(mapped.theta) : this.fmtNum(mapped.theta, 1);
          out.push(`${fmt(mapped.r)}${sep}${tVal}`);
        }
      } else if (cal?.ternary) {
        const [nA, nB, nC] = cal.ternary.labels;
        const sc = cal.ternary.scale || 100;
        out.push(`[${s.name}] (sum: ${sc})`);
        out.push([nA, nB, nC].join(sep));
        for (const m of pts) {
          const mapped = typeof this.mapPointForExport === "function"
            ? this.mapPointForExport(m.points[0], cal, config, m.yAxis || "y1")
            : null;
          if (!mapped || !Number.isFinite(mapped.a)) continue;
          out.push([this.fmtNum(mapped.a, 1), this.fmtNum(mapped.b, 1), this.fmtNum(mapped.c, 1)].join(sep));
        }
      } else {
        const sample = this.mapPointToPlotXY(pts[0].points[0], cal, pts[0].yAxis || "y1");
        out.push(`[${s.name}]${fmtUnits([["x", sample.xUnit], ["y", sample.yUnit]])}`);
        out.push(`x${sep}y`);
        for (const m of pts) {
          const mapped = this.mapPointToPlotXY(m.points[0], cal, m.yAxis || "y1");
          out.push(`${fmt(mapped.x)}${sep}${fmt(mapped.y)}`);
        }
        const st = this.computeSeriesStats(plot, s.id, config);
        if (st && st.n >= 2) {
          const sign = st.intercept >= 0 ? "+" : "-";
          const r2Txt = Number.isFinite(st.r2) ? `, R²=${this.fmtNum(st.r2, 4)}` : "";
          const aucTxt = Number.isFinite(st.auc) ? `, AUC=${fmt(st.auc)}` : "";
          out.push(`OLS: y=${fmt(st.slope)}x${sign}${fmt(Math.abs(st.intercept))}${r2Txt}${aucTxt}`);
        }
      }
    }

    const lineMeas = plot.measurements.filter((m) => m.type === "line");
    if (lineMeas.length) {
      const s0 = this.computeSegmentStats(lineMeas[0].points[0], lineMeas[0].points[1], cal, config, lineMeas[0].yAxis || "y1");
      out.push("", `[Lines]${fmtUnits([["d", s0.distUnit], ["dX", s0.dxUnit], ["dY", s0.dyUnit], ["angle", "deg"]])}`);
      out.push(["#", "d", "dX", "dY", "deg"].join(sep));
      for (const m of lineMeas) {
        const seg = this.computeSegmentStats(m.points[0], m.points[1], cal, config, m.yAxis || "y1");
        out.push([m.id, seg.distVal !== null ? fmt(seg.distVal) : "", fmt(seg.dxVal), fmt(seg.dyVal), this.fmtNum(seg.angleDeg, 1)].join(sep));
      }
    }

    const polyMeas = plot.measurements.filter((m) => m.type === "polyline");
    if (polyMeas.length) {
      const i0 = this.computeMeasurementInfo(polyMeas[0], cal, config, plot);
      out.push("", `[Polylines]${fmtUnits([["area/AUC", i0.areaUnit]])}`);
      out.push(["#", "len", "area/AUC"].join(sep));
      for (const m of polyMeas) {
        const info = this.computeMeasurementInfo(m, cal, config, plot);
        const lenNum = info.distanceStr.split(/\s+/)[0] || "";
        const areaNum = info.areaVal !== null && info.areaVal !== undefined ? fmt(info.areaVal) : "";
        out.push([m.id, lenNum, areaNum].join(sep));
      }
    }

    const angleMeas = plot.measurements.filter((m) => m.type === "angle");
    if (angleMeas.length) {
      out.push("", `[Angles] (deg, rad)`);
      out.push(["#", "deg", "rad"].join(sep));
      for (const m of angleMeas) {
        const info = this.computeMeasurementInfo(m, cal, config, plot);
        out.push([m.id, Number.isFinite(info.angleDeg) ? this.fmtNum(info.angleDeg, 2) : "", Number.isFinite(info.angleRad) ? this.fmtNum(info.angleRad, 4) : ""].join(sep));
      }
    }

    const circleMeas = plot.measurements.filter((m) => m.type === "circle");
    if (circleMeas.length) {
      out.push("", `[Circles]`);
      out.push(["#", "r", "area"].join(sep));
      for (const m of circleMeas) {
        const info = this.computeMeasurementInfo(m, cal, config, plot);
        const rStr = (info.distanceStr.match(/r=([^\s,]+)/) || [])[1] || "";
        const aStr = (info.areaStr || "").split(/\s+/)[0] || "";
        out.push([m.id, rStr, aStr].join(sep));
      }
    }

    return out;
  },

  buildPlotComment(plot, config, { embedData = true } = {}) {
    this.ensurePlotSeries(plot, config);
    const lines = [
      `${plot.label} [Page ${plot.pageIndex + 1}] — ${plot.measurements.length} measurement${plot.measurements.length === 1 ? "" : "s"}`
    ];
    if (plot.note) {
      lines.push(`Note: ${plot.note}`);
    }
    lines.push(`Calibration: ${this.formatCalibrationSummary(plot.calibration)}`);

    const fmtMode = config.commentFormat || "csv";
    if (fmtMode === "prose") {
      if (plot.series.length > 1) {
        const defaultSid = plot.series[0].id;
        const summary = plot.series
          .map((s) => {
            const cnt = plot.measurements.filter(
              (m) => m.type === "point" && (Number(m.seriesId) || defaultSid) === s.id
            ).length;
            return `${s.name} (${cnt})`;
          })
          .join(", ");
        lines.push(`Point Series: ${summary}`);
      }
      for (const m of plot.measurements) {
        const info = this.computeMeasurementInfo(m, plot.calibration, config, plot);
        if (m.type === "line") {
          const yPref = m.yAxis || "y1";
          const p1Str = this.formatCursorReadout(m.points[0], plot.calibration, config, yPref);
          const p2Str = this.formatCursorReadout(m.points[1], plot.calibration, config, yPref);
          lines.push(`${info.shortLabel} [${p1Str} → ${p2Str}]`);
        } else if (m.type === "polyline") {
          if (info.isClosed) {
            lines.push(`${info.shortLabel} [${info.vertexCount} vertices]`);
          } else {
            lines.push(`${info.shortLabel} [ΔX=${info.dxStr}, ΔY=${info.dyStr}, θ=${info.angleStr}]`);
          }
        } else {
          lines.push(info.shortLabel);
        }
      }
      for (const s of plot.series) {
        const st = this.computeSeriesStats(plot, s.id, config);
        if (st && st.n >= 2) {
          const dp = config.decimalPlaces;
          lines.push(
            `Stats [${s.name}]: n=${st.n}, X∈[${this.fmtNum(st.minX, dp)}, ${this.fmtNum(st.maxX, dp)}], Y∈[${this.fmtNum(st.minY, dp)}, ${this.fmtNum(st.maxY, dp)}], mean=(${this.fmtNum(st.meanX, dp)}, ${this.fmtNum(st.meanY, dp)}), OLS y=${this.fmtNum(st.slope, dp)}x+${this.fmtNum(st.intercept, dp)} (R²=${this.fmtNum(st.r2, 4)})${Number.isFinite(st.auc) ? `, AUC=${this.fmtNum(st.auc, dp)}` : ""}`
          );
        }
      }
    } else {
      lines.push(...this.buildDelimitedPlotSections(plot, config, fmtMode === "tsv" ? "\t" : ","));
    }

    if (embedData) {
      lines.push(this.serializePlotData(plot));
    }
    return lines.join("\n");
  },

  parsePlotFromZoteroAnnotation(ann, config, storeEntry = null, warnings = null) {
    const comment = String(ann.annotationComment || "").trim();
    if (!comment && !storeEntry) return null;

    let pos = null;
    try {
      pos =
        typeof ann.annotationPosition === "string"
          ? JSON.parse(ann.annotationPosition)
          : ann.annotationPosition;
    } catch (_) {
      return null;
    }
    if (!pos || !Array.isArray(pos.rects) || !pos.rects.length) return null;

    const pageIndex = Math.max(0, Number(pos.pageIndex) || 0);
    const r = pos.rects[0];
    if (!Array.isArray(r) || r.length < 4) return null;
    const rectPdf = [
      Number(Math.min(r[0], r[2]).toFixed(2)),
      Number(Math.min(r[1], r[3]).toFixed(2)),
      Number(Math.max(r[0], r[2]).toFixed(2)),
      Number(Math.max(r[1], r[3]).toFixed(2))
    ];

    const lines = comment ? comment.split(/\r?\n/).map((l) => l.trim()).filter(Boolean) : [];
    let labelFromHeader = null;
    let noteFromHeader = "";
    const headerMatch = lines[0]?.match(/^(.+?)\s*(?:\[Page\s+\d+\]|\(Page\s+\d+)/i);
    if (headerMatch) {
      labelFromHeader = headerMatch[1].trim();
    }
    for (const ln of lines) {
      const nm = ln.match(/^Note:\s*(.+)$/i);
      if (nm) {
        noteFromHeader = nm[1].trim();
        break;
      }
    }

    // 1. Prefer synced child data-note entry by annotation key
    if (storeEntry) {
      const hydrated = this.hydratePlotPayload(storeEntry, {
        pageIndex,
        rectPdf,
        label: labelFromHeader,
        note: noteFromHeader,
        savedAreaKey: ann.key || null,
        config,
        warnings
      });
      if (hydrated) return hydrated;
    }

    // 2. Standalone / overflow embedded [zot-measure-data:{...}] block in annotation comment
    const dataMatch = comment.match(/\[zot-measure-data:(\{[\s\S]*\})\]/);
    if (dataMatch) {
      try {
        const data = JSON.parse(dataMatch[1]);
        if (
          data &&
          typeof data === "object" &&
          data.format === this.PLOT_PAYLOAD_FORMAT &&
          Number.isInteger(data.schemaVersion) &&
          data.schemaVersion >= 1
        ) {
          const hydrated = this.hydratePlotPayload(data, {
            pageIndex,
            rectPdf,
            label: labelFromHeader,
            note: noteFromHeader,
            savedAreaKey: ann.key || null,
            config,
            warnings
          });
          if (hydrated) return hydrated;
        }
      } catch (err) {
        Zotero.debug(`[ZotMeasure] Failed parsing embedded plot data: ${err}`);
      }
    }

    return null;
  },

  addImportedPlot(session, parsed, { recoveredStoreKey = null, dirty = false } = {}, config) {
    const plotId = session.nextPlotId++;
    const plot = {
      id: plotId,
      label: parsed.label || `Plot ${plotId}`,
      note: parsed.note || "",
      pageIndex: parsed.pageIndex,
      rectPdf: parsed.rectPdf,
      calibration: parsed.calibration || {},
      axisLinks: parsed.axisLinks || null,
      series: parsed.series || null,
      activeSeriesId: parsed.activeSeriesId || 1,
      measurements: [],
      savedAreaKey: recoveredStoreKey ? null : parsed.savedAreaKey,
      recoveredStoreKey,
      dirty,
      createdAt: Date.now()
    };
    this.ensurePlotSeries(plot, config);
    plot.measurements = this.normalizePlotMeasurementIds(parsed.measurements, plotId, plot.series[0].id);
    session.plots.push(plot);
    return plot;
  },

  normalizeExportPlotToPayload(rawPlot) {
    if (!rawPlot || typeof rawPlot !== "object" || Array.isArray(rawPlot)) return null;
    const hasOverride =
      rawPlot.measurements !== undefined ||
      rawPlot.calibration !== undefined ||
      (rawPlot.pageIndex == null && rawPlot.page != null);
    if (
      rawPlot.format === this.PLOT_PAYLOAD_FORMAT &&
      (rawPlot.m !== undefined || rawPlot.cal !== undefined) &&
      !hasOverride
    ) {
      return rawPlot;
    }
    let pageIndex = null;
    if (rawPlot.pageIndex != null && rawPlot.pageIndex !== "" && Number.isFinite(Number(rawPlot.pageIndex))) {
      pageIndex = Math.max(0, Number(rawPlot.pageIndex));
    } else if (rawPlot.page != null && rawPlot.page !== "" && Number.isFinite(Number(rawPlot.page))) {
      pageIndex = Math.max(0, Number(rawPlot.page) - 1);
    }
    const m = Array.isArray(rawPlot.m)
      ? rawPlot.m
      : Array.isArray(rawPlot.measurements)
        ? rawPlot.measurements.map((item) => {
            if (!item || typeof item !== "object") return null;
            const entry = {
              id: item.id,
              t: item.type || item.t,
              pts: item.points || item.pts
            };
            if (item.seriesId != null) entry.sid = item.seriesId;
            else if (item.sid != null) entry.sid = item.sid;
            if (item.closed || item.c === 1) entry.c = 1;
            if (item.yAxis === "y2" || item.y2 === 1) entry.y2 = 1;
            return entry;
          })
        : [];
    const payload = {
      pageIndex,
      rectPdf: rawPlot.rectPdf,
      label: rawPlot.label,
      note: rawPlot.note,
      cal: rawPlot.cal || rawPlot.calibration || {},
      series: rawPlot.series,
      activeSeriesId: rawPlot.activeSeriesId,
      m
    };
    if (rawPlot.axisLinks && typeof rawPlot.axisLinks === "object") {
      payload.axisLinks = rawPlot.axisLinks;
    }
    return payload;
  },

  parseImportedJSONPlots(rawData, { attachmentKey = null, config = {}, warnings = null } = {}) {
    const warn = (msg) => {
      if (Array.isArray(warnings)) warnings.push(msg);
    };
    const candidates = [];
    let format = "unknown";

    if (Array.isArray(rawData)) {
      format = "array";
      candidates.push(...rawData);
    } else if (rawData && typeof rawData === "object") {
      format = typeof rawData.format === "string" ? rawData.format : "unknown";
      if (
        rawData.format === this.STORE_NOTE_FORMAT &&
        rawData.attachments &&
        typeof rawData.attachments === "object" &&
        !Array.isArray(rawData.attachments)
      ) {
        const ownBucket =
          attachmentKey &&
          this.isSafeObjectKey(attachmentKey) &&
          rawData.attachments[attachmentKey] &&
          typeof rawData.attachments[attachmentKey] === "object" &&
          !Array.isArray(rawData.attachments[attachmentKey])
            ? rawData.attachments[attachmentKey]
            : null;
        if (ownBucket && Object.keys(ownBucket).length > 0) {
          for (const [annKey, entry] of Object.entries(ownBucket)) {
            if (this.isSafeObjectKey(annKey)) candidates.push(entry);
          }
        } else {
          for (const [attKey, bucket] of Object.entries(rawData.attachments)) {
            if (!this.isSafeObjectKey(attKey) || !bucket || typeof bucket !== "object" || Array.isArray(bucket)) {
              continue;
            }
            for (const [annKey, entry] of Object.entries(bucket)) {
              if (this.isSafeObjectKey(annKey)) candidates.push(entry);
            }
          }
        }
      } else if (Array.isArray(rawData.plots)) {
        candidates.push(...rawData.plots);
      } else if (rawData.format === this.PLOT_PAYLOAD_FORMAT) {
        candidates.push(rawData);
      }
    }

    const plots = [];
    for (const rawPlot of candidates) {
      const normalized = this.normalizeExportPlotToPayload(rawPlot);
      if (!normalized) {
        warn("Skipped invalid plot entry in JSON");
        continue;
      }
      const hydrated = this.hydratePlotPayload(normalized, {
        savedAreaKey: null,
        config,
        warnings
      });
      if (hydrated) {
        hydrated.savedAreaKey = null;
        plots.push(hydrated);
      }
    }
    return { plots, format };
  },

  async importPlotsFromZotero(reader, { showToast = true, silentIfNone = false } = {}) {
    const session = this.sessions.get(reader);
    if (!session) return 0;

    const attachment = await this.resolveAttachmentForReader(reader);
    if (!attachment) return 0;

    const config = this.getConfig();
    const inspection = await this.inspectStoreNoteForAttachment(attachment);
    const storeMap = inspection.plotMap;
    const warnings = [];
    let annotations = [];
    try {
      const raw = await Promise.resolve(attachment.getAnnotations?.() || []);
      annotations = Array.isArray(raw) ? raw : [];
    } catch (err) {
      Zotero.debug(`[ZotMeasure] getAnnotations failed: ${err}`);
      return 0;
    }

    let importedPlots = 0;
    let recoveredPlots = 0;
    let importedMeas = 0;
    const seenAnnKeys = new Set();
    const existingByKey = new Map();
    const existingRecoveredKeys = new Set();
    for (const p of session.plots) {
      if (p.savedAreaKey) existingByKey.set(p.savedAreaKey, p);
      if (p.recoveredStoreKey) existingRecoveredKeys.add(p.recoveredStoreKey);
    }

    for (const ann of annotations) {
      if (!ann || ann.deleted || ann.annotationType !== "image") continue;
      if (ann.key) seenAnnKeys.add(ann.key);
      const storeEntry = ann.key ? storeMap[ann.key] || null : null;
      const parsed = this.parsePlotFromZoteroAnnotation(ann, config, storeEntry, warnings);
      if (!parsed) continue;

      if (parsed.savedAreaKey && existingByKey.has(parsed.savedAreaKey)) {
        // Refresh existing imported plot if it is not dirty
        const existing = existingByKey.get(parsed.savedAreaKey);
        if (!existing.dirty) {
          existing.label = parsed.label;
          existing.note = parsed.note;
          existing.rectPdf = parsed.rectPdf;
          existing.calibration = parsed.calibration;
          existing.axisLinks = parsed.axisLinks || null;
          existing.series = parsed.series || existing.series;
          existing.activeSeriesId = parsed.activeSeriesId || existing.activeSeriesId;
          this.ensurePlotSeries(existing, config);
          existing.measurements = this.normalizePlotMeasurementIds(
            parsed.measurements,
            existing.id,
            existing.series[0].id
          );
        }
        continue;
      }

      const plot = this.addImportedPlot(session, parsed, { recoveredStoreKey: null, dirty: false }, config);
      if (plot.savedAreaKey) existingByKey.set(plot.savedAreaKey, plot);
      importedPlots++;
      importedMeas += plot.measurements.length;
    }

    // Recover plots present in the child data note whose PDF annotation was deleted
    for (const [storedKey, entry] of Object.entries(storeMap)) {
      if (seenAnnKeys.has(storedKey) || existingByKey.has(storedKey) || existingRecoveredKeys.has(storedKey)) {
        continue;
      }
      const parsed = this.hydratePlotPayload(entry, { config, warnings });
      if (!parsed) continue;
      const plot = this.addImportedPlot(session, parsed, { recoveredStoreKey: storedKey, dirty: true }, config);
      existingRecoveredKeys.add(storedKey);
      importedPlots++;
      recoveredPlots++;
      importedMeas += plot.measurements.length;
    }

    if (inspection.status === "corrupt" || inspection.status === "checksum_mismatch") {
      session.storeHealth = { status: inspection.status, message: inspection.message, warnings };
      if (showToast) this.showToast(`${inspection.message} Open "Store !" to repair.`, 5000);
    } else if (warnings.length > 0) {
      session.storeHealth = {
        status: "warnings",
        message: `${warnings.length} invalid plot item(s) skipped on import.`,
        warnings
      };
    } else {
      session.storeHealth = null;
    }

    if (importedPlots > 0) {
      const curPage = this.getCurrentPageIndex(session);
      const onCurPage = session.plots.find((p) => p.pageIndex === curPage);
      if (!this.getActivePlot(session)) {
        session.activePlotId = (onCurPage || session.plots[0]).id;
        if (session.tool === "area" && !session.draft) session.tool = null;
      }
      this.syncPageOverlays(session, { forceRender: true });
      const recNote = recoveredPlots > 0 ? ` (${recoveredPlots} recovered from data note — Save to restore annotations)` : "";
      this.updateHUD(
        session,
        `Imported ${importedPlots} plot(s), ${importedMeas} measurement(s)${recoveredPlots > 0 ? ` [${recoveredPlots} recovered]` : ""}`
      );
      if (showToast) {
        this.showToast(
          `Imported ${importedPlots} plot(s) (${importedMeas} measurement(s)) from Zotero${recNote}.`,
          recoveredPlots > 0 ? 5000 : 3500
        );
      }
    } else {
      if (session.storeHealth) this.updateHUD(session);
      if (showToast && !silentIfNone) {
        this.showToast("No new Zotero plot comments found to import.", 3000);
      }
    }

    return importedPlots;
  },

  async importPlotsFromJSONFile(reader) {
    const session = this.sessions.get(reader);
    if (!session) return 0;

    const attachment = await this.resolveAttachmentForReader(reader);
    if (!attachment) return 0;
    if (!attachment.library?.editable) {
      this.showToast("This PDF library is read-only.", 3000);
      return 0;
    }

    const filePath = await this.pickOpenFile("json", "JSON Data");
    if (!filePath) return 0;

    let rawText = "";
    let parsedJson = null;
    try {
      rawText = await Zotero.File.getContentsAsync(filePath);
      parsedJson = JSON.parse(rawText);
    } catch (err) {
      this.showToast(`Failed to read JSON file: ${err?.message || err}`, 4000);
      return 0;
    }

    const config = this.getConfig();
    const warnings = [];
    const { plots: parsedPlots } = this.parseImportedJSONPlots(parsedJson, {
      attachmentKey: attachment.key || null,
      config,
      warnings
    });
    if (!parsedPlots.length) {
      this.showToast("No valid ZotMeasure plots found in the selected JSON file.", 3500);
      return 0;
    }

    const existingGroupIds = new Set();
    for (const p of session.plots || []) {
      for (const axisKey of ["x", "y"]) {
        const gid = p?.axisLinks?.[axisKey]?.groupId;
        if (gid) existingGroupIds.add(gid);
      }
    }
    const groupRemap = new Map();
    const stamp = Date.now();
    const addedPlots = [];
    for (const parsed of parsedPlots) {
      if (parsed.axisLinks) {
        for (const axisKey of ["x", "y"]) {
          const link = parsed.axisLinks[axisKey];
          if (!link?.groupId || !existingGroupIds.has(link.groupId)) continue;
          if (!groupRemap.has(link.groupId)) {
            let candidate = `${link.groupId}_imp_${stamp}`;
            let n = 2;
            while (existingGroupIds.has(candidate)) {
              candidate = `${link.groupId}_imp_${stamp}_${n++}`;
            }
            groupRemap.set(link.groupId, candidate);
            existingGroupIds.add(candidate);
          }
          link.groupId = groupRemap.get(link.groupId);
        }
      }
      parsed.savedAreaKey = null;
      const plot = this.addImportedPlot(session, parsed, { recoveredStoreKey: null, dirty: true }, config);
      addedPlots.push(plot);
    }

    const curPage = this.getCurrentPageIndex(session);
    const onCurPage = addedPlots.find((p) => p.pageIndex === curPage);
    if (!this.getActivePlot(session)) {
      session.activePlotId = (onCurPage || addedPlots[0]).id;
    }
    if (session.tool === "area") {
      session.tool = null;
      session.draft = null;
    }
    this.syncPageOverlays(session, { forceRender: true });

    const totalMeas = addedPlots.reduce((acc, p) => acc + p.measurements.length, 0);
    await this.savePlotsBatch(
      session,
      reader,
      addedPlots,
      `Imported & saved ${addedPlots.length} plot(s) (${totalMeas} measurement(s)) from JSON.`,
      `Imported ${addedPlots.length} plot(s) from JSON ✓`,
      true
    );

    if (warnings.length > 0 && !session.storeHealth) {
      session.storeHealth = {
        status: "warnings",
        message: `${warnings.length} invalid plot item(s) skipped on JSON import.`,
        warnings
      };
      this.updateHUD(session);
    }

    return addedPlots.length;
  },

  renderAreaThumbnailDataURL(session, plot, config, { maxDim = 1400, bakeOverlay = null } = {}) {
    try {
      const pageIndex = plot.pageIndex;
      const rectPdf = plot.rectPdf;
      const entry = session.overlays.get(pageIndex);
      const pageEl =
        entry?.pageEl ||
        session.viewerDoc?.querySelector(
          `#viewer .page[data-page-number="${pageIndex + 1}"]`
        );
      const { pageView, viewport, pageWidth, pageHeight } = this.getPageMetrics(
        session,
        pageIndex,
        pageEl
      );
      const pdfCanvas =
        pageView?.canvas ||
        pageEl?.querySelector(".canvasWrapper canvas") ||
        pageEl?.querySelector("canvas");
      if (!pdfCanvas || !pdfCanvas.width || !pdfCanvas.height) {
        Zotero.debug(
          `[ZotMeasure] Snapshot canvas unavailable on page ${pageIndex + 1} (scroll page into view to bake snapshot).`
        );
        return null;
      }

      const canvasRect = pdfCanvas.getBoundingClientRect?.();
      const pageRect =
        canvasRect && canvasRect.width > 0 && canvasRect.height > 0
          ? canvasRect
          : pageEl?.getBoundingClientRect?.();

      const vpW = viewport?.width || pageRect?.width || pageWidth;
      const vpH = viewport?.height || pageRect?.height || pageHeight;
      if (!vpW || !vpH) return null;

      const scaleX = pdfCanvas.width / vpW;
      const scaleY = pdfCanvas.height / vpH;

      const pdfToCanvasPt = (pt) => {
        if (viewport && typeof viewport.convertToViewportPoint === "function") {
          const vp = viewport.convertToViewportPoint(pt[0], pt[1]);
          return [vp[0] * scaleX, vp[1] * scaleY];
        }
        return [
          (pt[0] / pageWidth) * pdfCanvas.width,
          ((pageHeight - pt[1]) / pageHeight) * pdfCanvas.height
        ];
      };

      const c1 = pdfToCanvasPt([rectPdf[0], rectPdf[1]]);
      const c2 = pdfToCanvasPt([rectPdf[2], rectPdf[3]]);
      const sx = Math.max(0, Math.floor(Math.min(c1[0], c2[0])));
      const sy = Math.max(0, Math.floor(Math.min(c1[1], c2[1])));
      const ex = Math.min(pdfCanvas.width, Math.ceil(Math.max(c1[0], c2[0])));
      const ey = Math.min(pdfCanvas.height, Math.ceil(Math.max(c1[1], c2[1])));
      const sw = Math.max(1, ex - sx);
      const sh = Math.max(1, ey - sy);

      const limitDim = Math.max(100, Number(maxDim) || 1400);
      const ratio = Math.min(1, limitDim / Math.max(sw, sh));
      const outW = Math.max(1, Math.round(sw * ratio));
      const outH = Math.max(1, Math.round(sh * ratio));

      const outCanvas = session.viewerDoc.createElement("canvas");
      outCanvas.width = outW;
      outCanvas.height = outH;
      const ctx = outCanvas.getContext("2d");
      if (!ctx) return null;

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, outW, outH);
      ctx.drawImage(pdfCanvas, sx, sy, sw, sh, 0, 0, outW, outH);

      // Always bake points, lines, polylines, and labels into the snapshot when bakeOverlay/bakeAreaOverlay is enabled,
      // regardless of whether the live display overlay is currently toggled hidden.
      if (bakeOverlay === null ? config.bakeAreaOverlay : Boolean(bakeOverlay)) {
        const toLocal = (pt) => {
          const [cx, cy] = pdfToCanvasPt(pt);
          return [(cx - sx) * ratio, (cy - sy) * ratio];
        };

        const cssScale =
          pageRect && pageRect.width > 0
            ? (pdfCanvas.width / pageRect.width) * ratio
            : scaleX * ratio;
        const lw = Math.max(1.8, config.lineWidth * cssScale * 0.9);
        const rDot = Math.max(3.5, lw * 1.75);

        this.drawPlotShapesOnCanvas(ctx, plot, toLocal, config, {
          lw,
          rDot,
          viewerWin: session.viewerWin
        });
      }

      return outCanvas.toDataURL("image/png");
    } catch (err) {
      Zotero.debug(`[ZotMeasure] Thumbnail render skipped: ${err?.message || err}`);
      return null;
    }
  },

  drawPlotShapesOnCanvas(ctx, plot, toLocal, config, { lw = 1.8, rDot = 3.5, viewerWin = null } = {}) {
    if (!ctx || !plot) return;

    const applyLineDash = (pattern) => {
      if (typeof ctx.setLineDash !== "function") return;
      try {
        const cloned = typeof this.cloneForObject === "function"
          ? this.cloneForObject(pattern, ctx, viewerWin)
          : pattern;
        ctx.setLineDash(cloned);
      } catch (_) {
        // Fall back to solid line if compartment rejects dash array
      }
    };

    const drawCanvasDot = (x, y, color) => {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, rDot, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = Math.max(1.2, lw * 0.55);
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
      ctx.restore();
    };

    const drawCanvasCrosshairPoint = (x, y, color) => {
      const arm = rDot * 2.1;
      ctx.save();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = lw + 1.4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x - arm, y);
      ctx.lineTo(x + arm, y);
      ctx.moveTo(x, y - arm);
      ctx.lineTo(x, y + arm);
      ctx.stroke();

      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1.5, lw * 0.85);
      ctx.beginPath();
      ctx.moveTo(x - arm, y);
      ctx.lineTo(x + arm, y);
      ctx.moveTo(x, y - arm);
      ctx.lineTo(x, y + arm);
      ctx.stroke();
      ctx.restore();
      drawCanvasDot(x, y, color);
    };

    const drawCanvasPoly = (pts, color, dashed, filled = false) => {
      if (!Array.isArray(pts) || !pts.length) return [];
      const lPts = pts.map(toLocal);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(lPts[0][0], lPts[0][1]);
      for (let i = 1; i < lPts.length; i++) {
        ctx.lineTo(lPts[i][0], lPts[i][1]);
      }
      if (filled && lPts.length >= 3) {
        ctx.closePath();
        ctx.save();
        ctx.globalAlpha = 0.16;
        ctx.fillStyle = color;
        ctx.fill();
        ctx.restore();
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      if (dashed) applyLineDash([lw * 3, lw * 2]);
      ctx.stroke();
      ctx.restore();
      for (const [lx, ly] of lPts) drawCanvasDot(lx, ly, color);
      return lPts;
    };

    const cal = plot.calibration;
    if (cal && config.showCalibLines) {
      for (const [cObj, col] of [
        [cal.scaleBar, config.scaleBarColor],
        [cal.xAxis, config.calibXColor],
        [cal.yAxis, config.calibYColor],
        [cal.y2Axis, "#f59e0b"]
      ]) {
        if (cObj) drawCanvasPoly([cObj.p1, cObj.p2], col, true);
      }
      if (cal.homography?.srcPts?.length === 4) {
        drawCanvasPoly([...cal.homography.srcPts, cal.homography.srcPts[0]], CALIB_EXTRA_COLORS.homography, true);
      }
      if (cal.polar?.center && cal.polar?.refPt) {
        drawCanvasPoly([cal.polar.center, cal.polar.refPt], CALIB_EXTRA_COLORS.polar, true);
      }
      if (cal.ternary?.vertices?.length === 3) {
        const v = cal.ternary.vertices;
        drawCanvasPoly([v[0], v[1], v[2], v[0]], CALIB_EXTRA_COLORS.ternary, true);
      }
      if (cal.baseline?.points?.length >= 2) {
        drawCanvasPoly(cal.baseline.points, CALIB_EXTRA_COLORS.baseline, true);
      }
    }

    for (const m of plot.measurements || []) {
      if (m.type === "point") {
        const ptSeries = this.getSeriesById(plot, m.seriesId, config);
        const ptColor = ptSeries?.color || config.lineColor;
        const [lx, ly] = toLocal(m.points[0]);
        drawCanvasCrosshairPoint(lx, ly, ptColor);
      } else if (m.type === "angle" && m.points.length >= 3) {
        const lPts = drawCanvasPoly(m.points, config.lineColor, false, false);
        const arc = this.computeAngleArc(lPts[0], lPts[1], lPts[2], 24, 2);
        if (arc) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(lPts[1][0], lPts[1][1], arc.rArc, arc.a1, arc.a2, arc.diff < 0);
          ctx.strokeStyle = CALIB_EXTRA_COLORS.y2Axis;
          ctx.lineWidth = lw;
          ctx.stroke();
          ctx.restore();
        }
      } else if (m.type === "circle" && m.points.length >= 3) {
        const info = this.computeMeasurementInfo(m, cal, config, plot);
        const lPts = m.points.map(toLocal);
        for (const [lx, ly] of lPts) drawCanvasDot(lx, ly, config.lineColor);
        if (info.circleFit) {
          const lc = toLocal([info.circleFit.cx, info.circleFit.cy]);
          const lr = Math.hypot(lPts[0][0] - lc[0], lPts[0][1] - lc[1]);
          ctx.save();
          ctx.beginPath();
          ctx.arc(lc[0], lc[1], lr, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(46, 168, 229, 0.08)";
          ctx.fill();
          ctx.strokeStyle = config.lineColor;
          ctx.lineWidth = lw;
          ctx.stroke();
          ctx.restore();
          drawCanvasDot(lc[0], lc[1], CALIB_EXTRA_COLORS.y2Axis);
        }
      } else {
        const isClosed = this.isPolylineClosed(m);
        drawCanvasPoly(this.getClosedPolylinePoints(m.points, isClosed), config.lineColor, false, isClosed);
      }
    }
  },

  async resolveAnnotationItem(attachment, savedResult, fallbackKey, checkFnName = "isAnnotation") {
    if (savedResult && typeof savedResult[checkFnName] === "function") {
      return savedResult;
    }
    let annItem = null;
    const k = typeof savedResult?.key === "string" ? savedResult.key : fallbackKey;
    if (k && typeof Zotero.Items?.getByLibraryAndKeyAsync === "function") {
      try {
        annItem = await Zotero.Items.getByLibraryAndKeyAsync(attachment.libraryID, k);
      } catch (_) {
        // Ignore
      }
    }
    if (!annItem && typeof savedResult?.id === "number") {
      try {
        annItem = await Zotero.Items.getAsync(savedResult.id);
      } catch (_) {
        // Ignore
      }
    }
    return annItem;
  },

  async writeAnnotationCacheImage(attachment, savedResult, fallbackKey, imageDataURL) {
    if (!imageDataURL) return;
    const b64 = imageDataURL.replace(/^data:image\/png;base64,/, "");
    if (!b64) return;

    const annItem = await this.resolveAnnotationItem(attachment, savedResult, fallbackKey, "isAnnotation");
    if (!annItem) return;

    try {
      const mainWin = Zotero.getMainWindow();
      const ioUtils =
        typeof IOUtils !== "undefined" ? IOUtils : mainWin?.IOUtils;
      const pathUtils =
        typeof PathUtils !== "undefined" ? PathUtils : mainWin?.PathUtils;
      const cachePath = Zotero.Annotations?.getCacheImagePath?.(annItem);
      if (!cachePath) return;

      const atobFn =
        typeof atob === "function" ? atob : mainWin?.atob;
      if (!atobFn) return;

      const binStr = atobFn(b64);
      const bytes = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i++) {
        bytes[i] = binStr.charCodeAt(i);
      }

      if (ioUtils && typeof ioUtils.write === "function") {
        if (pathUtils?.parent && typeof ioUtils.makeDirectory === "function") {
          try {
            const dir = pathUtils.parent(cachePath);
            if (dir) {
              await ioUtils.makeDirectory(dir, { ignoreExisting: true });
            }
          } catch (_) {
            // Directory may already exist
          }
        }
        await ioUtils.write(cachePath, bytes);
      } else if (typeof Zotero.File?.putContentsAsync === "function") {
        await Zotero.File.putContentsAsync(cachePath, bytes);
      }

      if (typeof Zotero.Notifier?.trigger === "function") {
        Zotero.Notifier.trigger("modify", "item", [annItem.id]);
      }
    } catch (err) {
      Zotero.debug(`[ZotMeasure] writeAnnotationCacheImage failed: ${err?.message || err}`);
    }
  },

  async savePlotObject(session, attachment, plot, config, pendingTagOps, { embedData = true } = {}) {
    const pageIndex = plot.pageIndex;
    const entry = session.overlays.get(pageIndex);
    const pageHeight = entry?.pageHeight || 792;
    const pageLabel = String(
      session.pdfApp?.pdfViewer?.getPageView?.(pageIndex)?.pageLabel ||
        pageIndex + 1
    );

    if (config.saveType === "ink" || config.saveType === "note") {
      let count = 0;
      for (const m of plot.measurements) {
        if (m.savedInk) continue;
        await this.saveSingleMeasurement(
          session,
          attachment,
          plot,
          m,
          config,
          config.saveType,
          pendingTagOps
        );
        m.savedInk = true;
        count++;
      }
      plot.dirty = false;
      return count;
    }

    const comment = this.buildPlotComment(plot, config, { embedData });
    const sortIndex = this.buildSortIndex(
      pageIndex,
      plot.id,
      pageHeight,
      plot.rectPdf[3]
    );

    const isNewAnnotation = !plot.savedAreaKey;
    const key =
      plot.savedAreaKey ||
      (typeof Zotero.Utilities?.generateObjectKey === "function"
        ? Zotero.Utilities.generateObjectKey()
        : undefined);

    const imageDataURL = this.renderAreaThumbnailDataURL(session, plot, config);

    const buildAreaPayload = (withImage, useKey) => {
      const p = {
        type: "image",
        color: "#5fb236",
        comment,
        pageLabel,
        sortIndex,
        position: {
          pageIndex: Number(pageIndex),
          rects: [plot.rectPdf.map((v) => Number(Number(v).toFixed(2)))]
        }
      };
      if (withImage && imageDataURL) {
        p.image = imageDataURL;
      }
      if (useKey) p.key = useKey;
      return this.deepClone(p);
    };

    const genKey = () =>
      typeof Zotero.Utilities?.generateObjectKey === "function"
        ? Zotero.Utilities.generateObjectKey()
        : undefined;
    const buildNoteFallback = (useKey) => {
      const p = {
        type: "note",
        color: "#5fb236",
        comment,
        pageLabel,
        sortIndex,
        position: {
          pageIndex: Number(pageIndex),
          rects: [[plot.rectPdf[0], Math.max(0, plot.rectPdf[3] - 8), plot.rectPdf[0] + 8, plot.rectPdf[3]]]
        }
      };
      if (useKey) p.key = useKey;
      return this.deepClone(p);
    };

    let savedResult = null;
    let usedKey = key;
    const attempts = [
      () => buildAreaPayload(true, usedKey),
      () => buildAreaPayload(false, usedKey),
      () => {
        usedKey = genKey();
        return buildAreaPayload(false, usedKey);
      },
      () => buildNoteFallback(usedKey)
    ];

    const plotDataSig = () => {
      const snap = this.serializePlotPayload(plot);
      delete snap.updatedAt;
      return JSON.stringify(snap);
    };
    const preSaveSig = plotDataSig();
    let lastErr = null;
    for (let i = 0; i < attempts.length; i++) {
      try {
        savedResult = await Zotero.Annotations.saveFromJSON(attachment, attempts[i]());
        lastErr = null;
        break;
      } catch (err) {
        lastErr = err;
        Zotero.debug(`[ZotMeasure] Save attempt ${i + 1} failed: ${err}`);
      }
    }
    if (lastErr) throw lastErr;

    plot.savedAreaKey =
      (typeof savedResult?.key === "string" && savedResult.key) ||
      usedKey ||
      plot.savedAreaKey;

    // Ensure prebaked snapshot PNG (with placed points and lines) is written to Zotero's annotation image cache
    if (config.bakeAreaOverlay && imageDataURL) {
      await this.writeAnnotationCacheImage(
        attachment,
        savedResult,
        plot.savedAreaKey,
        imageDataURL
      );
      if (isNewAnnotation) {
        // Zotero's PDF reader may overwrite the cache PNG with an un-annotated crop shortly after creation
        const savedKey = plot.savedAreaKey;
        (this.scheduleInSession || ((_s, fn, ms) => setTimeout(fn, ms)))(session, () => {
          Promise.resolve(
            this.writeAnnotationCacheImage(attachment, savedResult, savedKey, imageDataURL)
          ).catch(() => {});
        }, 650);
      }
    }

    if (config.annotationTag) {
      pendingTagOps.push({
        savedResult,
        fallbackKey: plot.savedAreaKey || null,
        tag: config.annotationTag
      });
    }

    if (config.saveType === "area+ink") {
      for (const m of plot.measurements) {
        if (!m.savedInk) {
          await this.saveSingleMeasurement(
            session,
            attachment,
            plot,
            m,
            config,
            "ink",
            pendingTagOps
          );
          m.savedInk = true;
        }
      }
    }

    if (plotDataSig() === preSaveSig) {
      plot.dirty = false;
      plot._syncedAnnState = "saved";
    }
    return 1;
  },

  async syncPlotAnnotationColor(reader, plot, hexColor) {
    if (!plot?.savedAreaKey || !hexColor) return false;
    try {
      const attachment = await this.resolveAttachmentForReader(reader);
      if (!attachment || !attachment.library?.editable) return false;
      let annItem = null;
      if (typeof Zotero.Items?.getByLibraryAndKeyAsync === "function") {
        annItem = await Zotero.Items.getByLibraryAndKeyAsync(attachment.libraryID, plot.savedAreaKey);
      }
      if (!annItem || annItem.deleted) return false;
      if (String(annItem.annotationColor || "").toLowerCase() === String(hexColor).toLowerCase()) {
        return true;
      }
      annItem.annotationColor = hexColor;
      await annItem.saveTx();
      return true;
    } catch (err) {
      Zotero.debug(`[ZotMeasure] syncPlotAnnotationColor failed: ${err}`);
      return false;
    }
  },

  async saveSingleMeasurement(session, attachment, plot, m, config, mode, pendingTagOps) {
    const cal = plot.calibration;
    const info = this.computeMeasurementInfo(m, cal, config, plot);
    const entry = session.overlays.get(m.pageIndex);
    const pageHeight = entry?.pageHeight || 792;
    const pageLabel = String(
      session.pdfApp?.pdfViewer?.getPageView?.(m.pageIndex)?.pageLabel ||
        m.pageIndex + 1
    );

    const maxY = Math.max(...m.points.map((p) => p[1]));
    const midPt = m.points[Math.floor(m.points.length / 2)];
    const sortIndex = this.buildSortIndex(
      m.pageIndex,
      plot.id * 1000 + m.id,
      pageHeight,
      maxY
    );

    const flatPath = [];
    if (m.type === "point") {
      const [px, py] = m.points[0];
      flatPath.push(px - 4, py, px + 4, py);
    } else {
      for (const [px, py] of m.points) {
        flatPath.push(Number(px.toFixed(2)), Number(py.toFixed(2)));
      }
    }

    const key =
      typeof Zotero.Utilities?.generateObjectKey === "function"
        ? Zotero.Utilities.generateObjectKey()
        : undefined;

    const fullComment = `[${plot.label}] ${info.fullComment}`;

    const buildNotePayload = () => {
      const [mx, my] = midPt;
      const p = {
        type: "note",
        color: config.saveColor,
        comment: fullComment,
        pageLabel,
        sortIndex,
        position: {
          pageIndex: Number(m.pageIndex),
          rects: [
            [
              Number((mx - 4).toFixed(2)),
              Number((my - 4).toFixed(2)),
              Number((mx + 4).toFixed(2)),
              Number((my + 4).toFixed(2))
            ]
          ]
        }
      };
      if (key) p.key = key;
      return this.deepClone(p);
    };

    const buildInkPayload = () => {
      const paths = [flatPath];
      if (m.type === "point") {
        const [px, py] = m.points[0];
        paths.push([px, py - 4, px, py + 4]);
      }
      const p = {
        type: "ink",
        color: config.saveColor,
        comment: fullComment,
        pageLabel,
        sortIndex,
        position: {
          pageIndex: Number(m.pageIndex),
          paths,
          width: Number(config.lineWidth)
        }
      };
      if (key) p.key = key;
      return this.deepClone(p);
    };

    let savedResult = null;
    if (mode === "ink") {
      try {
        savedResult = await Zotero.Annotations.saveFromJSON(
          attachment,
          buildInkPayload()
        );
      } catch (inkErr) {
        Zotero.debug(
          `[ZotMeasure] Ink annotation failed, falling back to note pin: ${inkErr}`
        );
        savedResult = await Zotero.Annotations.saveFromJSON(
          attachment,
          buildNotePayload()
        );
      }
    } else {
      savedResult = await Zotero.Annotations.saveFromJSON(
        attachment,
        buildNotePayload()
      );
    }

    if (config.annotationTag) {
      pendingTagOps.push({
        savedResult,
        fallbackKey: key || null,
        tag: config.annotationTag
      });
    }
    return savedResult;
  },

  async savePlotsBatch(session, reader, plots, toastMsg, statusMsg, renderAll = false) {
    if (session._isSaving) return;
    const attachment = await this.resolveAttachmentForReader(reader);
    if (!attachment) return;
    if (!attachment.library.editable) {
      this.showToast("This PDF library is read-only.", 3000);
      return;
    }

    session._isSaving = true;
    this.updateHUD(session, "Saving…");
    let finishedOk = false;
    try {
      const config = this.getConfig();
      const parentItem = await this.getParentRegularItem(attachment);
      const useStoreNote = Boolean(parentItem) && config.saveType !== "ink" && config.saveType !== "note";
      const pendingTagOps = [];
      const updatesByKey = {};
      const removeKeys = [];
      for (const plot of plots) {
        await this.savePlotObject(session, attachment, plot, config, pendingTagOps, { embedData: !useStoreNote });
        if (useStoreNote && plot.savedAreaKey) {
          updatesByKey[plot.savedAreaKey] = this.serializePlotPayload(plot);
          if (plot.recoveredStoreKey && plot.recoveredStoreKey !== plot.savedAreaKey) {
            removeKeys.push(plot.recoveredStoreKey);
          }
        }
      }

      if (useStoreNote && (Object.keys(updatesByKey).length || removeKeys.length)) {
        const storeRes = await this.upsertPlotsInStoreNote(attachment, updatesByKey, removeKeys);
        if (storeRes.ok) {
          for (const plot of plots) plot.recoveredStoreKey = null;
          if (session.storeHealth && (session.storeHealth.status === "corrupt" || session.storeHealth.status === "checksum_mismatch")) {
            session.storeHealth = null;
          }
        } else if (storeRes.reason === "corrupt_store" || storeRes.reason === "checksum_mismatch") {
          const msg = storeRes.reason === "corrupt_store"
            ? "ZotMeasure Data note JSON is corrupted."
            : "ZotMeasure Data note checksum mismatch (edited externally).";
          session.storeHealth = { status: storeRes.reason === "corrupt_store" ? "corrupt" : "checksum_mismatch", message: msg, warnings: [] };
          this.showToast(
            `${msg} Refusing to overwrite; falling back to annotation comments.`,
            5500
          );
          for (const plot of plots) {
            await this.savePlotObject(session, attachment, plot, config, pendingTagOps, { embedData: true });
          }
        } else if (storeRes.reason === "size_limit") {
          this.showToast(
            `Data note exceeded ${Math.round(this.MAX_STORE_NOTE_CHARS / 1000)}k chars (${storeRes.length}); falling back to annotation comments.`,
            5000
          );
          for (const plot of plots) {
            await this.savePlotObject(session, attachment, plot, config, pendingTagOps, { embedData: true });
          }
        }
      }

      if (pendingTagOps.length) {
        await this.batchApplyTags(attachment, pendingTagOps);
      }

      const flashUntil = Date.now() + 900;
      for (const plot of plots) {
        plot._savedFlashUntil = flashUntil;
      }
      if (renderAll) this.renderAllOverlays(session);
      else this.renderPageOverlay(session, plots[0].pageIndex);
      (this.scheduleInSession || ((_s, fn, ms) => setTimeout(fn, ms)))(session, () => {
        for (const plot of plots) {
          if (plot._savedFlashUntil === flashUntil) plot._savedFlashUntil = 0;
        }
        if (renderAll) this.renderAllOverlays(session);
        else this.renderPageOverlay(session, plots[0].pageIndex);
      }, 950);
      finishedOk = true;
    } finally {
      session._isSaving = false;
      if (finishedOk) {
        this.showToast(toastMsg, 3500);
        this.updateHUD(session, statusMsg);
        if (typeof this.flashSaveButton === "function") this.flashSaveButton(session);
      } else {
        this.updateHUD(session);
      }
    }
  },

  async saveActivePlotToZotero(reader) {
    const session = this.sessions.get(reader);
    const plot = this.getActivePlot(session);
    if (!plot) {
      this.showToast("Select a Plot Area first before saving.", 3000);
      return;
    }
    const n = plot.measurements.length;
    await this.savePlotsBatch(
      session,
      reader,
      [plot],
      `Saved ${plot.label} (${n} measurement${n === 1 ? "" : "s"}) to Zotero.`,
      `Saved ${plot.label} ✓`,
      false
    );
  },

  async saveAllPlotsToZotero(reader) {
    const session = this.sessions.get(reader);
    if (!session || !session.plots.length) {
      this.showToast("No plots to save yet.", 3000);
      return;
    }
    const dirtyPlots = session.plots.filter((p) => p.dirty);
    if (!dirtyPlots.length) {
      this.showToast("All plots are already saved to Zotero.", 3000);
      return;
    }
    await this.savePlotsBatch(
      session,
      reader,
      dirtyPlots,
      `Saved ${dirtyPlots.length} plot(s) to Zotero.`,
      `Saved ${dirtyPlots.length} plot(s) ✓`,
      true
    );
  },

  async batchApplyTags(attachment, pendingTagOps) {
    const resolved = [];
    for (const op of pendingTagOps) {
      const annItem = await this.resolveAnnotationItem(
        attachment,
        op.savedResult,
        op.fallbackKey,
        "addTag"
      );
      if (annItem && typeof annItem.addTag === "function") {
        resolved.push({ annItem, tag: op.tag });
      }
    }
    if (!resolved.length) return;

    try {
      if (Zotero.DB?.executeTransaction) {
        await Zotero.DB.executeTransaction(async () => {
          for (const { annItem, tag } of resolved) {
            annItem.addTag(tag, 0);
            await annItem.save();
          }
        });
        return;
      }
    } catch (_) {
      // Fallback per-item
    }
    for (const { annItem, tag } of resolved) {
      try {
        annItem.addTag(tag, 0);
        await annItem.saveTx();
      } catch (_) {
        // Ignore
      }
    }
  },
});
