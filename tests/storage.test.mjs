import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

function loadStorageModules(baseDir) {
  const plugin = {
    ensurePlotSeries(plot, config = null) {
      const defaultColor = config?.lineColor || "#2ea8e5";
      if (!Array.isArray(plot.series) || !plot.series.length) {
        plot.series = [{ id: 1, name: "Series 1", color: defaultColor }];
      } else {
        plot.series = plot.series.map((s, idx) => ({
          id: Number.isInteger(Number(s.id)) && Number(s.id) > 0 ? Number(s.id) : idx + 1,
          name: String(s.name || `Series ${idx + 1}`).trim() || `Series ${idx + 1}`,
          color: /^#[0-9a-fA-F]{3,8}$/.test(String(s.color || "").trim())
            ? String(s.color).trim()
            : defaultColor
        }));
      }
      if (!plot.series.some((s) => s.id === Number(plot.activeSeriesId))) {
        plot.activeSeriesId = plot.series[0].id;
      } else {
        plot.activeSeriesId = Number(plot.activeSeriesId);
      }
      return plot.series;
    },
    isPolylineClosed(m) {
      return Boolean(m && m.type === "polyline" && m.closed && m.points.length >= 3);
    },
    getSeriesById(plot, sid) {
      return plot?.series?.find((s) => s.id === sid) || plot?.series?.[0] || null;
    }
  };
  const sandbox = {
    ZotMeasurePlugin: plugin,
    PLUGIN_ID: "zot-measure@acgsci.github.io",
    PLUGIN_VERSION: "1.9.8",
    SERIES_COLORS: ["#2ea8e5", "#2e9e4f", "#f59e0b"],
    SVG_NS: "http://www.w3.org/2000/svg",
    Zotero: { debug() {} },
    Components: {},
    Services: {},
    atob,
    Uint8Array,
    Math,
    Number,
    Array,
    Object,
    String,
    Boolean,
    Date,
    JSON,
    Infinity,
    NaN,
    isFinite
  };
  plugin._testZotero = sandbox.Zotero;
  for (const rel of ["modules/math.js", "modules/storage.js", "modules/storage-export.js"]) {
    const file = path.join(baseDir, rel);
    vm.runInNewContext(fs.readFileSync(file, "utf8"), sandbox, { filename: file });
  }
  return plugin;
}

const DEFAULT_BASE = path.resolve(import.meta.dirname, "..");
const baseDir = process.env.PLUGIN_DIR || DEFAULT_BASE;
const P = loadStorageModules(baseDir);

const CFG = {
  lineColor: "#2ea8e5",
  annotationTag: "zot-measurement",
  decimalPlaces: 3
};

test("serializePlotPayload and hydratePlotPayload round-trip full plot state", () => {
  const plot = {
    id: 1,
    label: "Fig 2a <stress & strain>",
    note: 'Sample "A" > B',
    pageIndex: 3,
    rectPdf: [10.123, 20.456, 300.789, 400.111],
    calibration: {
      xAxis: { p1: [20, 30], p2: [220, 30], v1: 1, v2: 100, unit: "Hz", mode: "ln" },
      y2Axis: { p1: [220, 30], p2: [220, 330], v1: 0, v2: 50, unit: "mA", mode: "log" }
    },
    series: [
      { id: 1, name: "Control", color: "#2ea8e5" },
      { id: 2, name: "Treated", color: "#2e9e4f" }
    ],
    activeSeriesId: 2,
    measurements: [
      { id: 1, type: "point", seriesId: 2, yAxis: "y2", points: [[50, 60]] },
      { id: 2, type: "polyline", closed: true, yAxis: "y2", points: [[10, 10], [50, 10], [50, 50]] }
    ]
  };
  const payload = P.serializePlotPayload(plot);
  assert.equal(payload.format, "zot-measure-plot");
  assert.equal(payload.schemaVersion, 1);
  assert.equal(payload.pluginId, "zot-measure@acgsci.github.io");
  assert.equal(payload.pluginVersion, "1.9.8");
  assert.equal(payload.pageIndex, 3);
  assert.deepEqual(Array.from(payload.rectPdf), [10.12, 20.46, 300.79, 400.11]);
  assert.equal(payload.note, 'Sample "A" > B');
  assert.equal(payload.cal.xAxis.mode, "ln");
  assert.equal(payload.cal.y2Axis.mode, "log");

  const hydrated = P.hydratePlotPayload(payload, { config: CFG });
  assert.equal(hydrated.label, "Fig 2a <stress & strain>");
  assert.equal(hydrated.note, 'Sample "A" > B');
  assert.equal(hydrated.pageIndex, 3);
  assert.deepEqual(Array.from(hydrated.rectPdf), [10.12, 20.46, 300.79, 400.11]);
  assert.equal(hydrated.calibration.xAxis.mode, "ln");
  assert.equal(hydrated.calibration.y2Axis.mode, "log");
  assert.equal(hydrated.activeSeriesId, 2);
  assert.equal(hydrated.measurements[0].seriesId, 2);
  assert.equal(hydrated.measurements[0].yAxis, "y2");
  assert.equal(hydrated.measurements[1].closed, true);
  assert.equal(hydrated.measurements[1].yAxis, "y2");
});

test("buildStoreNoteHTML and parseStoreNoteHTML preserve HTML-special chars and drop dangerous keys", () => {
  const store = {
    format: "zot-measure-store",
    schemaVersion: 1,
    attachments: {
      ATT123: {
        ANN456: {
          format: "zot-measure-plot",
          schemaVersion: 1,
          updatedAt: 1000,
          pageIndex: 0,
          rectPdf: [10, 20, 100, 200],
          label: "Test <script>&\"' &amp;lt;",
          note: "a < b & c > d",
          cal: {},
          series: [{ id: 1, name: "S1", color: "#2ea8e5" }],
          activeSeriesId: 1,
          m: []
        }
      }
    }
  };
  const html = P.buildStoreNoteHTML(store);
  assert.ok(html.includes("<h1>ZotMeasure Data</h1>"));
  assert.ok(html.includes('<pre><code data-zot-measure-store="1">{'));
  assert.ok(!html.includes("<script>"));
  const parsed = P.parseStoreNoteHTML(html);
  assert.equal(parsed.format, "zot-measure-store");
  assert.equal(parsed.schemaVersion, 1);
  assert.equal(parsed.pluginId, "zot-measure@acgsci.github.io");
  assert.equal(parsed.pluginVersion, "1.9.8");
  assert.equal(parsed.attachments.ATT123.ANN456.label, "Test <script>&\"' &amp;lt;");
  assert.equal(parsed.attachments.ATT123.ANN456.note, "a < b & c > d");

  const polluted = '<pre><code>{"format":"zot-measure-store","schemaVersion":1,"attachments":{"__proto__":{"x":1},"ATT":{"constructor":{"y":2},"OK":{"label":"ok"}}}}</code></pre>';
  const clean = P.parseStoreNoteHTML(polluted);
  assert.equal(clean.attachments.__proto__, undefined);
  assert.equal(clean.attachments.ATT.constructor, undefined);
  assert.equal(clean.attachments.ATT.OK.label, "ok");

  // Legacy prefixed store notes must be rejected (no fallback)
  const legacy = '<pre><code>ppr-store-v4:{"v":4,"attachments":{"ATT1":{"ANN1":{"label":"old"}}}}</code></pre>';
  assert.equal(P.extractStoreNoteEnvelope(legacy), null);
  assert.deepEqual(Object.keys(P.parseStoreNoteHTML(legacy).attachments), []);

  // Missing or wrong format/schemaVersion must be rejected
  const wrongFmt = '<pre><code>{"format":"other-store","schemaVersion":1,"attachments":{}}</code></pre>';
  assert.equal(P.extractStoreNoteEnvelope(wrongFmt), null);
});

test("buildStoreNoteHTML omits summary table and preserves JSON verbatim", () => {
  const store = {
    attachments: {
      ATT1: {
        ANN1: { label: "Plot A", note: "x".repeat(50), pageIndex: 0, rectPdf: [0, 0, 10, 10], m: [] }
      }
    }
  };
  const html = P.buildStoreNoteHTML(store);
  assert.ok(!html.includes("<table>"));
  assert.ok(html.includes('<pre><code data-zot-measure-store="1">{'));
  assert.equal(P.parseStoreNoteHTML(html).attachments.ATT1.ANN1.label, "Plot A");
});

test("parsePlotFromZoteroAnnotation prioritizes storeEntry and preserves sidebar label/note edits", () => {
  const ann = {
    key: "ANN1",
    annotationType: "image",
    annotationPosition: JSON.stringify({ pageIndex: 1, rects: [[10, 20, 100, 200]] }),
    annotationComment:
      'Sidebar Renamed [Page 2] — 1 measurement\nNote: Sidebar Note\nCalibration: Uncalibrated (pt)\n[zot-measure-data:{"format":"zot-measure-plot","schemaVersion":1,"label":"Embedded","cal":{},"series":[{"id":1,"name":"S1","color":"#000"}],"activeSeriesId":1,"m":[{"id":1,"t":"point","pts":[[1,1]]}]}]'
  };
  const storeEntry = {
    format: "zot-measure-plot",
    schemaVersion: 1,
    label: "Store Label",
    note: "Store Note",
    cal: {},
    series: [{ id: 1, name: "S1", color: "#2ea8e5" }],
    activeSeriesId: 1,
    m: [{ id: 1, t: "point", pts: [[99, 88]] }]
  };
  const parsed = P.parsePlotFromZoteroAnnotation(ann, CFG, storeEntry);
  assert.equal(parsed.label, "Sidebar Renamed");
  assert.equal(parsed.note, "Sidebar Note");
  assert.deepEqual(Array.from(parsed.measurements[0].points[0]), [99, 88]);

  // Embedded zot-measure-data works when storeEntry is absent
  const embedded = P.parsePlotFromZoteroAnnotation(ann, CFG, null);
  assert.equal(embedded.label, "Sidebar Renamed");
  assert.deepEqual(Array.from(embedded.measurements[0].points[0]), [1, 1]);
});

test("parsePlotFromZoteroAnnotation rejects unrecognized embedded data and prose comments", () => {
  const unknownEmbedded = {
    key: "ANN2",
    annotationType: "image",
    annotationPosition: JSON.stringify({ pageIndex: 0, rects: [[0, 0, 100, 100]] }),
    annotationComment:
      'Plot 1 [Page 1]\n[other-plugin-data:{"v":3,"label":"Other","cal":{},"series":[{"id":1,"name":"S1","color":"#000"}],"activeSeriesId":1,"m":[{"id":1,"t":"point","pts":[[1,1]]}]}]'
  };
  assert.equal(P.parsePlotFromZoteroAnnotation(unknownEmbedded, CFG, null), null);

  const proseOnly = {
    key: "ANN3",
    annotationType: "image",
    annotationPosition: JSON.stringify({ pageIndex: 0, rects: [[0, 0, 100, 100]] }),
    annotationComment:
      "Plot 1 [Page 1]\nCalibration: X: 0 -> 10 s | Y: 0 -> 100 V\n#1 (5, 50)"
  };
  assert.equal(P.parsePlotFromZoteroAnnotation(proseOnly, CFG, null), null);
});

test("upsertPlotsInStoreNote tags child note with zot-measure-store and writes envelope", async () => {
  const savedNotes = [];
  class MockNote {
    constructor(type) {
      this.type = type;
      this._note = "";
      this._tags = new Set();
    }
    getNote() { return this._note; }
    setNote(html) { this._note = html; }
    hasTag(t) { return this._tags.has(t); }
    addTag(t) { this._tags.add(t); }
    async saveTx() { savedNotes.push(this); }
  }
  const parentItem = {
    id: 10,
    isAttachment: () => false,
    isNote: () => false,
    getNotes: () => []
  };
  const attachment = {
    key: "ATT9",
    libraryID: 1,
    parentItemID: 10,
    isPDFAttachment: () => true
  };
  const plugin = loadStorageModules(baseDir);
  // Inject mock Zotero.Items.getAsync & Zotero.Item via sandbox re-eval
  const origGetParent = plugin.getParentRegularItem;
  const origFind = plugin.findStoreNoteForParent;
  const sandbox = {
    ZotMeasurePlugin: plugin,
    PLUGIN_ID: "zot-measure@acgsci.github.io",
    PLUGIN_VERSION: "1.9.8",
    SERIES_COLORS: ["#2ea8e5"],
    SVG_NS: "http://www.w3.org/2000/svg",
    Zotero: {
      debug() {},
      Item: MockNote,
      Items: { getAsync: async () => parentItem }
    },
    Components: {},
    Services: {},
    Math, Number, Array, Object, String, Boolean, Date, JSON, Infinity, NaN, isFinite
  };
  plugin._testZotero = sandbox.Zotero;
  for (const rel of ["modules/math.js", "modules/storage.js", "modules/storage-export.js"]) {
    const file = path.join(baseDir, rel);
    vm.runInNewContext(fs.readFileSync(file, "utf8"), sandbox, { filename: file });
  }
  assert.equal(typeof origGetParent, "function");
  assert.equal(typeof origFind, "function");

  const res = await plugin.upsertPlotsInStoreNote(attachment, {
    ANN9: { format: "zot-measure-plot", schemaVersion: 1, updatedAt: 123, label: "Saved" }
  });
  assert.equal(res.ok, true);
  assert.equal(savedNotes.length, 1);
  assert.ok(savedNotes[0].hasTag("zot-measure-store"));
  const env = plugin.extractStoreNoteEnvelope(savedNotes[0].getNote());
  assert.ok(env);
  assert.equal(env.format, "zot-measure-store");
  assert.equal(env.schemaVersion, 1);
  assert.equal(env.attachments.ATT9.ANN9.label, "Saved");
});

test("upsertPlotsInStoreNote erases existing child note when removing the last plot", async () => {
  let erasedCount = 0;
  let savedCount = 0;
  const plugin = loadStorageModules(baseDir);
  const existingHtml = plugin.buildStoreNoteHTML({
    attachments: {
      ATT9: {
        ANN9: { format: "zot-measure-plot", schemaVersion: 1, updatedAt: 123, label: "Only Plot" }
      }
    }
  });
  const existingNote = {
    _note: existingHtml,
    getNote() { return this._note; },
    setNote(html) { this._note = html; },
    hasTag() { return true; },
    addTag() {},
    async saveTx() { savedCount++; },
    async eraseTx() { erasedCount++; }
  };
  const parentItem = {
    id: 10,
    isAttachment: () => false,
    isNote: () => false,
    getNotes: () => [99]
  };
  const attachment = {
    key: "ATT9",
    libraryID: 1,
    parentItemID: 10,
    isPDFAttachment: () => true
  };
  const sandbox = {
    ZotMeasurePlugin: plugin,
    PLUGIN_ID: "zot-measure@acgsci.github.io",
    PLUGIN_VERSION: "1.9.8",
    SERIES_COLORS: ["#2ea8e5"],
    SVG_NS: "http://www.w3.org/2000/svg",
    Zotero: {
      debug() {},
      Items: {
        getAsync: async (id) => (Array.isArray(id) ? [existingNote] : parentItem)
      }
    },
    Components: {},
    Services: {},
    Math, Number, Array, Object, String, Boolean, Date, JSON, Infinity, NaN, isFinite
  };
  plugin._testZotero = sandbox.Zotero;
  for (const rel of ["modules/math.js", "modules/storage.js", "modules/storage-export.js"]) {
    const file = path.join(baseDir, rel);
    vm.runInNewContext(fs.readFileSync(file, "utf8"), sandbox, { filename: file });
  }

  const res = await plugin.upsertPlotsInStoreNote(attachment, {}, ["ANN9"]);
  assert.equal(res.ok, true);
  assert.equal(res.note, null);
  assert.equal(erasedCount, 1);
  assert.equal(savedCount, 0);
});

test("deleteZoteroAnnotationsByKeys erases matching annotations and skips read-only libraries", async () => {
  const erased = [];
  const annsByKey = {
    ANN1: { key: "ANN1", id: 1, deleted: false, async eraseTx() { erased.push("ANN1"); } },
    ANN2: { key: "ANN2", id: 2, deleted: true, async eraseTx() { erased.push("ANN2"); } },
    ANN3: { key: "ANN3", id: 3, deleted: false, async eraseTx() { erased.push("ANN3"); } }
  };
  let currentAttachment = {
    libraryID: 7,
    library: { editable: true },
    getAnnotations: () => []
  };
  const plugin = loadStorageModules(baseDir);
  const sandbox = {
    ZotMeasurePlugin: plugin,
    PLUGIN_ID: "zot-measure@acgsci.github.io",
    PLUGIN_VERSION: "1.9.8",
    SERIES_COLORS: ["#2ea8e5"],
    SVG_NS: "http://www.w3.org/2000/svg",
    Zotero: {
      debug() {},
      Items: {
        getByLibraryAndKeyAsync: async (libID, key) => (libID === 7 ? annsByKey[key] || null : null)
      }
    },
    Components: {},
    Services: {},
    Math, Number, Array, Object, String, Boolean, Date, JSON, Infinity, NaN, isFinite
  };
  plugin._testZotero = sandbox.Zotero;
  for (const rel of ["modules/math.js", "modules/storage.js", "modules/storage-export.js"]) {
    const file = path.join(baseDir, rel);
    vm.runInNewContext(fs.readFileSync(file, "utf8"), sandbox, { filename: file });
  }
  plugin.resolveAttachmentForReader = async () => currentAttachment;

  const deleted = await plugin.deleteZoteroAnnotationsByKeys({}, ["ANN1", "ANN2", "ANN3", "MISSING"]);
  assert.equal(deleted, 2);
  assert.deepEqual(erased, ["ANN1", "ANN3"]);

  erased.length = 0;
  currentAttachment = {
    libraryID: 7,
    library: { editable: false },
    getAnnotations: () => []
  };
  const readOnlyDeleted = await plugin.deleteZoteroAnnotationsByKeys({}, ["ANN1"]);
  assert.equal(readOnlyDeleted, 0);
  assert.deepEqual(erased, []);
});

test("upsertPlotsInStoreNote detects tagged corrupted store note and avoids creating duplicate", async () => {
  let savedCount = 0;
  const corruptNote = {
    _note: "<h1>ZotMeasure Data</h1><pre><code>{broken json</code></pre>",
    getNote() { return this._note; },
    hasTag(t) { return t === "zot-measure-store"; },
    async saveTx() { savedCount++; }
  };
  const parentItem = {
    id: 10,
    isAttachment: () => false,
    isNote: () => false,
    getNotes: () => [42]
  };
  const attachment = {
    key: "ATT9",
    libraryID: 1,
    parentItemID: 10,
    isPDFAttachment: () => true
  };
  const plugin = loadStorageModules(baseDir);
  const sandbox = {
    ZotMeasurePlugin: plugin,
    PLUGIN_ID: "zot-measure@acgsci.github.io",
    PLUGIN_VERSION: "1.9.8",
    SERIES_COLORS: ["#2ea8e5"],
    SVG_NS: "http://www.w3.org/2000/svg",
    Zotero: {
      debug() {},
      Item: function () { throw new Error("Should not create duplicate note"); },
      Items: {
        getAsync: async (id) => (Array.isArray(id) ? [corruptNote] : parentItem)
      }
    },
    Components: {},
    Services: {},
    Math, Number, Array, Object, String, Boolean, Date, JSON, Infinity, NaN, isFinite
  };
  plugin._testZotero = sandbox.Zotero;
  for (const rel of ["modules/math.js", "modules/storage.js", "modules/storage-export.js"]) {
    const file = path.join(baseDir, rel);
    vm.runInNewContext(fs.readFileSync(file, "utf8"), sandbox, { filename: file });
  }

  const res = await plugin.upsertPlotsInStoreNote(attachment, {
    ANN1: { format: "zot-measure-plot", schemaVersion: 1, updatedAt: Date.now(), label: "New" }
  });
  assert.equal(res.ok, false);
  assert.equal(res.reason, "corrupt_store");
  assert.equal(savedCount, 0);
});

test("upsertPlotsInStoreNote overwrites poisoned far-future updatedAt timestamp", async () => {
  const savedNotes = [];
  const plugin = loadStorageModules(baseDir);
  const futureTs = Date.now() + 1000 * 60 * 60 * 24 * 365;
  const existingHtml = plugin.buildStoreNoteHTML({
    attachments: {
      ATT9: {
        ANN9: { format: "zot-measure-plot", schemaVersion: 1, updatedAt: futureTs, label: "Poisoned" }
      }
    }
  });
  const existingNote = {
    _note: existingHtml,
    getNote() { return this._note; },
    setNote(html) { this._note = html; },
    hasTag() { return true; },
    addTag() {},
    async saveTx() { savedNotes.push(this); }
  };
  const parentItem = {
    id: 10,
    isAttachment: () => false,
    isNote: () => false,
    getNotes: () => [99]
  };
  const attachment = {
    key: "ATT9",
    libraryID: 1,
    parentItemID: 10,
    isPDFAttachment: () => true
  };
  const sandbox = {
    ZotMeasurePlugin: plugin,
    PLUGIN_ID: "zot-measure@acgsci.github.io",
    PLUGIN_VERSION: "1.9.8",
    SERIES_COLORS: ["#2ea8e5"],
    SVG_NS: "http://www.w3.org/2000/svg",
    Zotero: {
      debug() {},
      Items: {
        getAsync: async (id) => (Array.isArray(id) ? [existingNote] : parentItem)
      }
    },
    Components: {},
    Services: {},
    Math, Number, Array, Object, String, Boolean, Date, JSON, Infinity, NaN, isFinite
  };
  plugin._testZotero = sandbox.Zotero;
  for (const rel of ["modules/math.js", "modules/storage.js", "modules/storage-export.js"]) {
    const file = path.join(baseDir, rel);
    vm.runInNewContext(fs.readFileSync(file, "utf8"), sandbox, { filename: file });
  }

  const res = await plugin.upsertPlotsInStoreNote(attachment, {
    ANN9: { format: "zot-measure-plot", schemaVersion: 1, updatedAt: Date.now(), label: "Recovered" }
  });
  assert.equal(res.ok, true);
  assert.equal(savedNotes.length, 1);
  const env = plugin.extractStoreNoteEnvelope(savedNotes[0].getNote());
  assert.equal(env.attachments.ATT9.ANN9.label, "Recovered");
});

test("hydratePlotPayload rejects non-finite calibration endpoints and measurement points", () => {
  const hydrated = P.hydratePlotPayload(
    {
      format: "zot-measure-plot",
      schemaVersion: 1,
      pageIndex: 0,
      rectPdf: [0, 0, 100, 100],
      cal: {
        scaleBar: { p1: [0, "NaN"], p2: [10, 0], knownLength: 5, unit: "m" },
        xAxis: { p1: [0, 0], p2: [Infinity, 0], v1: 0, v2: 10, unit: "s", mode: "linear" },
        yAxis: { p1: [0, 0], p2: [0, 100], v1: 0, v2: 100, unit: "V", mode: "linear" }
      },
      m: [
        { id: 1, t: "point", pts: [[10, "NaN"]] },
        { id: 2, t: "line", pts: [[10, 20], [Infinity, 30]] },
        { id: 3, t: "angle", pts: [[0, 0], [10, 0], [NaN, 10]] },
        { id: 4, t: "point", pts: [[25, 35]] },
        { id: -5, t: "line", pts: [[0, 0], [10, 10]] }
      ]
    },
    { config: CFG }
  );
  assert.equal(hydrated.calibration.scaleBar, undefined);
  assert.equal(hydrated.calibration.xAxis, undefined);
  assert.ok(hydrated.calibration.yAxis);
  assert.equal(hydrated.measurements.length, 2);
  assert.equal(hydrated.measurements[0].id, 4);
  assert.deepEqual(Array.from(hydrated.measurements[0].points, (p) => Array.from(p)), [[25, 35]]);
  assert.equal(hydrated.measurements[1].id, 0);
});

test("renumberSeriesPoints sequentially renumbers remaining points after deleting #4 of 1..10", () => {
  const bs = fs.readFileSync(path.join(baseDir, "bootstrap.js"), "utf8");
  const match = bs.match(/renumberSeriesPoints\(plot, seriesId\)\s*\{[\s\S]*?\n  \},/);
  assert.ok(match, "renumberSeriesPoints not found in bootstrap.js");
  const holder = {};
  vm.runInNewContext(`Object.assign(holder, { ${match[0]} });`, { holder, Number, Array });
  const plot = {
    id: 1, label: "Fig", note: "", pageIndex: 0, rectPdf: [0, 0, 100, 100],
    calibration: {},
    series: [{ id: 1, name: "S1", color: "#2ea8e5" }, { id: 2, name: "S2", color: "#5fb236" }],
    activeSeriesId: 1,
    measurements: [
      ...Array.from({ length: 10 }, (_, i) => ({ id: i + 1, type: "point", seriesId: 1, points: [[i, i]] })),
      { id: 1, type: "point", seriesId: 2, points: [[50, 50]] }
    ]
  };
  // Delete point #4 (index 3)
  plot.measurements.splice(3, 1);
  holder.renumberSeriesPoints(plot, 1);
  const s1Ids = plot.measurements.filter((m) => m.seriesId === 1).map((m) => m.id);
  const s2Ids = plot.measurements.filter((m) => m.seriesId === 2).map((m) => m.id);
  assert.deepEqual(s1Ids, [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(s2Ids, [1]);

  const payload = P.serializePlotPayload(plot);
  assert.deepEqual(payload.m.filter((m) => m.sid === 1).map((m) => m.id), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
});

test("hydratePlotPayload rejects malformed homography, polar, and ternary calibrations", () => {
  const bad = P.hydratePlotPayload(
    {
      v: 4,
      pageIndex: 0,
      rectPdf: [0, 0, 100, 100],
      cal: {
        homography: {
          H: [1, 0, 0, 0, 1, 0, 0, 0],
          srcPts: [[0, 0], [1, "NaN"], [1, 1], [0, 1]],
          dstPts: [[0, 0], [10, 0], [10, 10], [0, 10]]
        },
        polar: { center: [0, 0], refPt: [10, 0], rMax: -5, unitsPerPt: 1 },
        ternary: { vertices: [[0, 0], [10, 0]] }
      },
      m: []
    },
    { config: CFG }
  );
  assert.equal(bad.calibration.homography, undefined);
  assert.equal(bad.calibration.polar, undefined);
  assert.equal(bad.calibration.ternary, undefined);

  const good = P.hydratePlotPayload(
    {
      v: 4,
      pageIndex: 0,
      rectPdf: [0, 0, 100, 100],
      cal: {
        homography: {
          H: [1, 0, 0, 0, 1, 0, 0, 0],
          srcPts: [[0, 0], [1, 0], [1, 1], [0, 1]],
          dstPts: [[0, 0], [10, 0], [10, 10], [0, 10]]
        },
        polar: { center: [0, 0], refPt: [10, 0], rMax: 10, unitsPerPt: 1 },
        ternary: { vertices: [[0, 0], [10, 0], [5, 10]] }
      },
      m: []
    },
    { config: CFG }
  );
  assert.ok(good.calibration.homography);
  assert.ok(good.calibration.polar);
  assert.ok(good.calibration.ternary);
});

test("buildPlotSVG escapes color attribute values", () => {
  const plot = {
    rectPdf: [0, 0, 100, 100],
    series: [{ id: 1, name: "S1", color: '#000" onload="alert(1)' }],
    measurements: [{ id: 1, type: "point", seriesId: 1, points: [[10, 20]] }]
  };
  const svg = P.buildPlotSVG(plot, {
    saveColor: '#2ea8e5" onclick="x()',
    lineColor: '#ff0000" onmouseover="y()',
    lineWidth: "2"
  });
  assert.ok(!svg.includes('onload="alert(1)"'));
  assert.ok(!svg.includes('onclick="x()"'));
  assert.ok(svg.includes("&quot;"));
});

test("buildPlotSVG renders calibration guides and angle arcs with degree labels", () => {
  const plot = {
    rectPdf: [0, 0, 200, 150],
    calibration: {
      scaleBar: { p1: [10, 10], p2: [110, 10], knownLength: 50, unit: "um", unitsPerPt: 0.5 },
      xAxis: { p1: [0, 0], p2: [200, 0], v1: 0, v2: 10, unit: "s", mode: "linear" },
      yAxis: { p1: [0, 0], p2: [0, 150], v1: 0, v2: 100, unit: "V", mode: "linear" }
    },
    series: [{ id: 1, name: "S1", color: "#2ea8e5" }],
    measurements: [
      { id: 1, pageIndex: 0, type: "angle", points: [[120, 40], [60, 40], [60, 100]] }
    ]
  };
  const svg = P.buildPlotSVG(plot, {
    saveColor: "#2ea8e5",
    lineColor: "#2ea8e5",
    lineWidth: 2,
    decimalPlaces: 2,
    showCalibLines: true
  });
  assert.ok(svg.includes("<title>"));
  assert.ok(svg.includes('stroke-opacity="0.45"'));
  assert.ok(svg.includes("Scale: 50 um"));
  assert.ok(svg.includes("X: 0→10 s"));
  assert.ok(svg.includes("Y: 0→100 V"));
  assert.ok(svg.includes("<path d=\"M "));
  assert.ok(svg.includes("90°"));
});

test("buildPlotComment formats csv, tsv, and prose cleanly", () => {
  const plot = {
    id: 1,
    label: "Fig 1",
    note: "",
    pageIndex: 0,
    rectPdf: [0, 0, 100, 100],
    calibration: {
      xAxis: { p1: [0, 0], p2: [100, 0], v1: 0, v2: 10, unit: "s", mode: "linear" },
      yAxis: { p1: [0, 0], p2: [0, 100], v1: 0, v2: 100, unit: "V", mode: "linear" }
    },
    series: [{ id: 1, name: "Control", color: "#2ea8e5" }],
    activeSeriesId: 1,
    measurements: [
      { id: 1, pageIndex: 0, type: "point", seriesId: 1, yAxis: "y1", points: [[10, 20]] },
      { id: 2, pageIndex: 0, type: "point", seriesId: 1, yAxis: "y1", points: [[30, 60]] },
      { id: 1, pageIndex: 0, type: "line", yAxis: "y1", points: [[0, 0], [10, 20]] }
    ]
  };
  const csvOut = P.buildPlotComment(plot, { ...CFG, commentFormat: "csv", showDeltaXY: true, showAngle: true }, { embedData: false });
  assert.ok(csvOut.includes("[Control] (x: s, y: V)"));
  assert.ok(csvOut.includes("x,y\n1,20\n3,60"));
  assert.ok(csvOut.includes("OLS: y=20x+0, R²=1"));
  assert.ok(csvOut.includes("[Lines] (dX: s, dY: V, angle: deg)"));
  assert.ok(!csvOut.includes("[zot-measure-data:"));

  const tsvOut = P.buildPlotComment(plot, { ...CFG, commentFormat: "tsv", showDeltaXY: true, showAngle: true }, { embedData: false });
  assert.ok(tsvOut.includes("x\ty\n1\t20\n3\t60"));

  const proseOut = P.buildPlotComment(plot, { ...CFG, commentFormat: "prose", showDeltaXY: true, showAngle: true }, { embedData: true });
  assert.ok(proseOut.includes("Stats [Control]:"));
  assert.ok(proseOut.includes("[zot-measure-data:"));
});

test("buildCSVExport and buildPointsCSVExport emit Option A tidy rows, BOM, and escape formulas", () => {
  const plot = {
    id: 1,
    label: "Fig 1",
    note: "=SUM(A1)",
    pageIndex: 0,
    rectPdf: [0, 0, 100, 100],
    calibration: {
      xAxis: { p1: [0, 0], p2: [100, 0], v1: -10, v2: 10, unit: "s", mode: "linear" },
      yAxis: { p1: [0, 0], p2: [0, 100], v1: 0, v2: 100, unit: "V", mode: "linear" }
    },
    series: [{ id: 1, name: "Control", color: "#2ea8e5" }],
    activeSeriesId: 1,
    measurements: [
      { id: 1, pageIndex: 0, type: "point", seriesId: 1, yAxis: "y1", points: [[25, 40]] },
      { id: 2, pageIndex: 0, type: "line", yAxis: "y1", points: [[0, 0], [50, 50]] },
      { id: 3, pageIndex: 0, type: "angle", yAxis: "y1", points: [[10, 0], [0, 0], [0, 10]] },
      { id: 4, pageIndex: 0, type: "circle", yAxis: "y1", points: [[50, 60], [60, 50], [40, 50]] }
    ]
  };
  const csv = P.buildCSVExport([plot], { ...CFG, decimalPlaces: 2 });
  assert.ok(csv.startsWith("\uFEFF"));
  const lines = csv.trim().split("\n");
  assert.equal(
    lines[0],
    "Plot,Page,ID,Series,Type,YAxis,X,Y,XUnit,YUnit,Distance,TotalDistance,DistanceUnit,Area_AUC,AreaUnit,DeltaX,DeltaY,AngleDeg,AngleRad,PlotNote,Calibration"
  );
  // 1 point + 2 line + 3 angle + 4 circle = 10 data rows + 1 header
  assert.equal(lines.length, 11);
  assert.ok(lines[1].includes(",1,Control,point,y1,-5,40,s,V,"));
  assert.ok(lines[1].includes("'=SUM(A1)")); // formula guarded
  assert.ok(lines[2].includes(",2,start,line,y1,-10,0,s,V,"));
  assert.ok(lines[3].includes(",2,end,line,y1,0,50,s,V,"));
  assert.ok(lines[4].includes(",3,P1,angle,y1,-8,0,s,V,"));
  assert.ok(lines[5].includes(",3,vertex,angle,y1,-10,0,s,V,"));
  assert.ok(lines[6].includes(",3,P2,angle,y1,-10,10,s,V,"));
  assert.ok(lines[7].includes(",4,center,circle,y1,0,50,s,V,"));
  assert.ok(lines[8].includes(",4,p1,circle,y1,0,60,s,V,"));

  const ptsCsv = P.buildPointsCSVExport([plot], { ...CFG, decimalPlaces: 2 });
  assert.ok(ptsCsv.startsWith("\uFEFF"));
  const pLines = ptsCsv.trim().split("\n");
  assert.equal(pLines[0], "Plot,Page,Series,PointID,YAxis,X,Y,XUnit,YUnit");
  assert.equal(pLines.length, 2);
  assert.equal(pLines[1], "Fig 1,1,Control,1,y1,-5,40,s,V");
});

test("buildCSVExport includes per-vertex segment distances and interior angles for closed polylines", () => {
  const plot = {
    id: 1,
    label: "Tri",
    note: "",
    pageIndex: 0,
    rectPdf: [0, 0, 100, 100],
    calibration: {
      scaleBar: { p1: [0, 0], p2: [1, 0], knownLength: 1, unit: "m", unitsPerPt: 1 }
    },
    series: [{ id: 1, name: "S1", color: "#000" }],
    measurements: [
      { id: 1, pageIndex: 0, type: "polyline", closed: true, points: [[0, 0], [4, 0], [4, 3], [0, 0]] }
    ]
  };
  const csv = P.buildCSVExport([plot], { ...CFG, decimalPlaces: 2 });
  const lines = csv.trim().split("\n");
  // Duplicate closing vertex deduplicated -> 3 rows + header
  assert.equal(lines.length, 4);
  assert.ok(lines[1].includes(",1,v1,polyline (closed),y1,0,0,pt,pt,5,,m,"));
  assert.ok(lines[1].includes(",36.87,0.6435,"));
  assert.ok(lines[2].includes(",1,v2,polyline (closed),y1,4,0,pt,pt,4,,m,"));
  assert.ok(lines[2].includes(",90,1.5708,"));
  assert.ok(lines[3].includes(",1,v3,polyline (closed),y1,4,3,pt,pt,3,12,m,6,m²,"));
  assert.ok(lines[3].includes(",53.13,0.9273,"));
});

test("buildCSVExport includes polar and ternary columns when present", () => {
  const polarPlot = {
    id: 1, label: "Polar", note: "", pageIndex: 0, rectPdf: [0, 0, 100, 100],
    calibration: { polar: { center: [0, 0], refPt: [10, 0], rMax: 10, unit: "m", angleUnit: "deg", refAngle: 0, unitsPerPt: 1 } },
    series: [{ id: 1, name: "S1", color: "#000" }],
    measurements: [{ id: 1, pageIndex: 0, type: "point", seriesId: 1, points: [[0, 10]] }]
  };
  const ternPlot = {
    id: 2, label: "Tern", note: "", pageIndex: 1, rectPdf: [0, 0, 100, 100],
    calibration: { ternary: { vertices: [[0, 100], [100, 0], [0, 0]], labels: ["A", "B", "C"], scale: 100 } },
    series: [{ id: 1, name: "S1", color: "#000" }],
    measurements: [{ id: 1, pageIndex: 1, type: "point", seriesId: 1, points: [[0, 100]] }]
  };
  const csv = P.buildCSVExport([polarPlot, ternPlot], { ...CFG, decimalPlaces: 2 });
  assert.ok(csv.includes("PolarR,PolarTheta,PolarThetaUnit,TernA,TernB,TernC"));
  assert.ok(csv.includes(",10,90,deg,"));
  assert.ok(csv.includes(",100,0,0,"));
});

test("buildClipboardExport formats tsv, md, and escaped latex with Option A columns", () => {
  const plot = {
    id: 1, label: "Fig", note: "", pageIndex: 0, rectPdf: [0, 0, 100, 100],
    calibration: {
      xAxis: { p1: [0, 0], p2: [100, 0], v1: 0, v2: 10, unit: "s", mode: "linear" },
      yAxis: { p1: [0, 0], p2: [0, 100], v1: 0, v2: 100, unit: "V", mode: "linear" }
    },
    series: [{ id: 1, name: "A_1 {Δ°}", color: "#000" }],
    measurements: [
      { id: 1, pageIndex: 0, type: "point", seriesId: 1, points: [[10, 20]] },
      { id: 2, pageIndex: 0, type: "line", points: [[0, 0], [10, 20]] }
    ]
  };
  const tsv = P.buildClipboardExport(plot, { ...CFG, decimalPlaces: 2 }, "tsv");
  assert.ok(tsv.startsWith("ID\tSeries\tType\tX (s)\tY (V)\tDistance\tTotalDistance\tArea_AUC\tDeltaX\tDeltaY\tAngleDeg\tAngleRad"));
  assert.ok(tsv.includes("1\tA_1 {Δ°}\tpoint\t1\t20\t"));
  assert.ok(tsv.includes("2\tstart\tline\t0\t0\t"));
  assert.ok(tsv.includes("2\tend\tline\t1\t20\t"));

  const md = P.buildClipboardExport(plot, { ...CFG, decimalPlaces: 2 }, "md");
  assert.ok(md.includes("| ID | Series | Type | X (s) | Y (V) | Distance | TotalDistance | Area_AUC | DeltaX | DeltaY | AngleDeg | AngleRad |"));

  const tex = P.buildClipboardExport(plot, { ...CFG, decimalPlaces: 2 }, "latex");
  assert.ok(tex.startsWith("% Calibration: "));
  assert.ok(tex.includes("A\\_1 \\{$\\Delta$$^\\circ$\\}"));
  assert.ok(tex.includes("\\begin{tabular}{rllrrrrrrrrr}"));
  assert.ok(P.escapeLaTeX("\\{}^~%&#$_→²").includes("\\textbackslash{}"));
  assert.ok(P.escapeLaTeX("\\{}^~%&#$_→²").includes("\\textasciicircum{}"));
  assert.ok(P.escapeLaTeX("\\{}^~%&#$_→²").includes("\\textasciitilde{}"));
});

test("buildMarkdownExport, buildSummaryNoteHTML, and buildJSONExport include Option A rows, stats, and envelope", () => {
  const plot = {
    id: 1, label: "Fig 1", note: "test", pageIndex: 0, rectPdf: [0, 0, 100, 100],
    calibration: {
      xAxis: { p1: [0, 0], p2: [100, 0], v1: 0, v2: 10, unit: "s", mode: "linear" },
      yAxis: { p1: [0, 0], p2: [0, 100], v1: 0, v2: 100, unit: "V", mode: "linear" }
    },
    series: [{ id: 1, name: "Control", color: "#2ea8e5" }],
    activeSeriesId: 1,
    measurements: [
      { id: 1, pageIndex: 0, type: "point", seriesId: 1, points: [[10, 20]] },
      { id: 2, pageIndex: 0, type: "point", seriesId: 1, points: [[30, 60]] }
    ]
  };
  const md = P.buildMarkdownExport([plot], { ...CFG, decimalPlaces: 2 }, "Paper");
  assert.ok(md.includes("| ID | Series | Type | X (s) | Y (V) | Distance | TotalDistance | Area_AUC | DeltaX | DeltaY | AngleDeg | AngleRad |"));
  assert.ok(md.includes("### Series Summary Stats"));
  assert.ok(md.includes("y = 20x + 0"));

  const html = P.buildSummaryNoteHTML([plot], { ...CFG, decimalPlaces: 2 }, "Paper");
  assert.ok(html.includes("<th>X (s)</th><th>Y (V)</th><th>Distance</th><th>TotalDistance</th>"));
  assert.ok(html.includes("<h3>Series Summary Stats</h3>"));

  const json = P.buildJSONExport([plot], { ...CFG, decimalPlaces: 2 }, "Paper");
  assert.equal(json.format, "zot-measure-export");
  assert.equal(json.schemaVersion, 1);
  assert.equal(json.pluginId, "zot-measure@acgsci.github.io");
  assert.equal(json.pluginVersion, "1.9.8");
  assert.equal(json.plots[0].measurements[0].coords[0].x, 1);
  assert.equal(json.plots[0].measurements[0].coords[0].y, 20);
  assert.equal(json.plots[0].measurements[0].computed.fullComment, undefined);
});

test("standard all-calibrations fixture exports cleanly across every format", () => {
  const fixturePath = path.join(baseDir, "tests", "fixtures", "all-calibrations-export-fixture.json");
  const fixture = JSON.parse(fs.readFileSync(fixturePath, "utf8"));
  assert.equal(fixture.format, "zot-measure-export-fixture");
  assert.equal(fixture.plots.length, 8);

  const csv = P.buildCSVExport(fixture.plots, fixture.config);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.includes("PolarR,PolarTheta,PolarThetaUnit,TernA,TernB,TernC"));
  const csvLines = csv.trim().split("\n");
  assert.ok(csvLines.length > 100, `Expected >100 tidy rows, got ${csvLines.length}`);
  assert.ok(!csv.includes("NaN"));
  assert.ok(!csv.includes("undefined"));

  const ptsCsv = P.buildPointsCSVExport(fixture.plots, fixture.config);
  assert.ok(ptsCsv.startsWith("\uFEFF"));
  assert.ok(!ptsCsv.includes("NaN"));

  const md = P.buildMarkdownExport(fixture.plots, fixture.config, "All Calibrations");
  assert.ok(md.includes("Cal 1 - Scale Bar"));
  assert.ok(md.includes("Cal 8 - Ternary"));
  assert.ok(!md.includes("NaN"));

  const html = P.buildSummaryNoteHTML(fixture.plots, fixture.config, "All Calibrations");
  assert.ok(html.includes("<h1>Plot Measurements — All Calibrations</h1>"));
  assert.ok(!html.includes("NaN"));

  const jsonOut = P.buildJSONExport(fixture.plots, fixture.config, "All Calibrations");
  assert.equal(jsonOut.format, "zot-measure-export");
  assert.equal(jsonOut.plots.length, 8);
  assert.equal(jsonOut.pluginVersion, "1.9.8");

  for (const plot of fixture.plots) {
    for (const fmt of ["tsv", "md", "latex"]) {
      const clip = P.buildClipboardExport(plot, fixture.config, fmt);
      assert.ok(clip.length > 20);
      assert.ok(!clip.includes("NaN"), `NaN in ${fmt} for ${plot.label}`);
    }
    const svg = P.buildPlotSVG(plot, fixture.config);
    assert.ok(svg.startsWith("<svg "));
  }
});

test("buildPlotSVG embeds safe image backgrounds and dataURLToUint8Array decodes base64 PNG data", () => {
  const plot = {
    id: 1,
    label: "BgPlot",
    pageIndex: 0,
    rectPdf: [0, 0, 100, 80],
    calibration: {},
    series: [{ id: 1, name: "S1", color: "#2ea8e5" }],
    measurements: []
  };
  const validBg = "data:image/png;base64,iVBORw0KGgo=";
  const svgWithBg = P.buildPlotSVG(plot, CFG, { backgroundDataUrl: validBg });
  assert.ok(svgWithBg.includes(`<image href="${validBg}"`));
  assert.ok(svgWithBg.includes('preserveAspectRatio="none"'));

  const svgPlain = P.buildPlotSVG(plot, CFG);
  assert.ok(!svgPlain.includes("<image "));

  const svgUnsafe = P.buildPlotSVG(plot, CFG, { backgroundDataUrl: "javascript:alert(1)" });
  assert.ok(!svgUnsafe.includes("<image "));

  const bytes = P.dataURLToUint8Array("data:image/png;base64,AQID");
  assert.deepEqual(Array.from(bytes), [1, 2, 3]);
  assert.equal(P.dataURLToUint8Array("not-a-data-url"), null);
});

test("store note envelope writes fnv1a64 checksum and flags external tampering", () => {
  const store = {
    attachments: {
      ATT1: {
        ANN1: { label: "Plot 1", pageIndex: 0, rectPdf: [0, 0, 10, 10], m: [] }
      }
    }
  };
  const html = P.buildStoreNoteHTML(store);
  assert.ok(html.includes("&quot;checksum&quot;:&quot;fnv1a64:"));
  const valid = P.extractStoreNoteEnvelope(html);
  assert.equal(valid.checksumMismatch, false);
  assert.ok(valid.checksum.startsWith("fnv1a64:"));

  const tampered = html.replace("Plot 1", "Plot X");
  const bad = P.extractStoreNoteEnvelope(tampered);
  assert.equal(bad.checksumMismatch, true);

  // Legacy note without checksum remains valid with checksumMismatch: false
  const noChecksum = '<pre><code>{"format":"zot-measure-store","schemaVersion":1,"attachments":{"ATT1":{"ANN1":{"label":"Old"}}}}</code></pre>';
  const legacyOk = P.extractStoreNoteEnvelope(noChecksum);
  assert.equal(legacyOk.checksum, null);
  assert.equal(legacyOk.checksumMismatch, false);
});

test("upsertPlotsInStoreNote guards checksum_mismatch and repairs with forceRepair", async () => {
  const saved = [];
  const storeNote = {
    _note: P.buildStoreNoteHTML({
      attachments: {
        ATT1: {
          ANN1: { label: "Plot 1", pageIndex: 0, rectPdf: [0, 0, 10, 10], m: [] }
        }
      }
    }).replace("Plot 1", "Tampered"),
    getNote() { return this._note; },
    setNote(h) { this._note = h; },
    hasTag(t) { return t === "zot-measure-store"; },
    addTag() {},
    async saveTx() { saved.push(this); }
  };
  const parentItem = {
    id: 1,
    isAttachment: () => false,
    isNote: () => false,
    getNotes: () => [2]
  };
  const attachment = { key: "ATT1", libraryID: 1, parentItemID: 1, isPDFAttachment: () => true };

  const origFind = P.findStoreNoteForParent;
  const origParent = P.getParentRegularItem;
  P.getParentRegularItem = async () => parentItem;
  P.findStoreNoteForParent = async () => storeNote;
  try {
    const blocked = await P.upsertPlotsInStoreNote(attachment, { ANN2: { label: "New", updatedAt: 1 } }, []);
    assert.equal(blocked.ok, false);
    assert.equal(blocked.reason, "checksum_mismatch");
    assert.equal(saved.length, 0);

    const repaired = await P.upsertPlotsInStoreNote(attachment, { ANN2: { label: "Repaired", updatedAt: 2 } }, [], { forceRepair: true });
    assert.equal(repaired.ok, true);
    assert.equal(saved.length, 1);
    const verified = P.extractStoreNoteEnvelope(storeNote.getNote());
    assert.equal(verified.checksumMismatch, false);
    assert.equal(verified.attachments.ATT1.ANN2.label, "Repaired");
  } finally {
    P.findStoreNoteForParent = origFind;
    P.getParentRegularItem = origParent;
  }
});

test("serializePlotPayload compacts defaults and hydratePlotPayload collects warnings", () => {
  const plot = {
    id: 1,
    label: "Compact",
    note: "",
    pageIndex: 0,
    rectPdf: [0, 0, 100, 100],
    calibration: {
      xAxis: { p1: [0, 0], p2: [100, 0], v1: 0, v2: 10, unit: "", mode: "linear" }
    },
    series: [{ id: 1, name: "S1", color: "#2ea8e5" }],
    activeSeriesId: 1,
    measurements: []
  };
  const payload = P.serializePlotPayload(plot);
  assert.equal("note" in payload, false);
  assert.equal("unit" in payload.cal.xAxis, false);
  assert.equal("mode" in payload.cal.xAxis, false);
  const emptyPlot = { ...plot, calibration: {} };
  assert.equal("cal" in P.serializePlotPayload(emptyPlot), false);

  const warnings = [];
  const hydrated = P.hydratePlotPayload({
    pageIndex: 0,
    rectPdf: [0, 0, 100, 100],
    label: "WarnPlot",
    cal: { xAxis: { p1: [0, 0], p2: [100, 0], v1: NaN, v2: 10 } },
    m: [{ id: 1, t: "line", pts: [[1, 2]] }]
  }, { config: CFG, warnings });
  assert.ok(hydrated);
  assert.equal(warnings.length, 2);
  assert.ok(warnings[0].includes("xAxis"));
  assert.ok(warnings[1].includes("line"));
});

test("handleItemNotifierEvent removes deleted plots and marks trashed plots recoverable", async () => {
  const removeCalls = [];
  const removedKeys = [];
  const session = {
    reader: { id: "r1" },
    plots: [
      { id: 1, label: "P1", pageIndex: 0, savedAreaKey: "K_DEL", recoveredStoreKey: null, dirty: false },
      { id: 4, label: "P4", pageIndex: 0, savedAreaKey: "K_DEL2", recoveredStoreKey: null, dirty: false },
      { id: 2, label: "P2", pageIndex: 0, savedAreaKey: "K_TRASH", recoveredStoreKey: null, dirty: false },
      { id: 3, label: "P3", pageIndex: 0, savedAreaKey: "K_INT", recoveredStoreKey: null, dirty: false }
    ],
    activePlotId: 1
  };
  P.allSessions = new Set([session]);
  P._internalDeleteKeys = new Set(["K_INT"]);
  const origRemove = P.removePlotsFromStoreNote;
  const origRenderAll = P.renderAllOverlays;
  const origRenderPage = P.renderPageOverlay;
  const origHUD = P.updateHUD;
  const origPush = P.pushHistory;
  const historyCalls = [];
  const hudMessages = [];
  P.removePlotsFromStoreNote = async (_r, keys) => {
    removeCalls.push(keys.slice());
    removedKeys.push(...keys);
  };
  P.pushHistory = (_s, label, meta) => historyCalls.push({ label, meta });
  P.renderAllOverlays = () => {};
  P.renderPageOverlay = () => {};
  P.updateHUD = (_s, msg) => hudMessages.push(msg);
  try {
    await P.handleItemNotifierEvent("delete", "item", [10, 13, 11], {
      10: { old: { key: "K_DEL" } },
      13: { old: { key: "K_DEL2" } },
      11: { old: { key: "K_INT" } }
    });
    assert.equal(removeCalls.length, 1);
    assert.deepEqual(removedKeys, ["K_DEL", "K_DEL2"]);
    assert.equal(historyCalls.length, 1);
    assert.equal(historyCalls[0].label, "Delete Annotation");
    assert.deepEqual(JSON.parse(JSON.stringify(historyCalls[0].meta)), { deletedKeys: ["K_DEL", "K_DEL2"] });
    assert.match(hudMessages[0], /Undo or press Ctrl\+Z to restore/);
    assert.equal(session.plots.some((p) => p.savedAreaKey === "K_DEL"), false);
    assert.equal(session.plots.some((p) => p.savedAreaKey === "K_DEL2"), false);
    assert.equal(session.plots.some((p) => p.savedAreaKey === "K_INT"), true);
    assert.equal(session.activePlotId, 2);

    // Trash marks P2 recoverable instead of deleting
    const origZItems = P._testZotero.Items;
    P._testZotero.Items = {
      getAsync: async () => [
        { key: "K_TRASH", parentItemID: 99, libraryID: 1, isAnnotation: () => true }
      ]
    };
    try {
      await P.handleItemNotifierEvent("trash", "item", [12], null);
      const p2 = session.plots.find((p) => p.id === 2);
      assert.ok(p2);
      assert.equal(p2.savedAreaKey, null);
      assert.equal(p2.recoveredStoreKey, "K_TRASH");
      assert.equal(p2.dirty, true);
    } finally {
      P._testZotero.Items = origZItems;
    }
  } finally {
    P.removePlotsFromStoreNote = origRemove;
    P.renderAllOverlays = origRenderAll;
    P.renderPageOverlay = origRenderPage;
    P.updateHUD = origHUD;
    P.pushHistory = origPush;
    delete P.allSessions;
    delete P._internalDeleteKeys;
  }

  // Real undo round-trip: only deleted plots lose savedAreaKey and become dirty
  const sb = loadBootstrapSandbox(["modules/actions.js", "modules/storage.js"]);
  const AP = sb.ZotMeasurePlugin;
  const reader = { id: "undo-del" };
  const liveSession = {
    reader,
    active: true,
    tool: "line",
    draft: { tool: "line", points: [[0, 0]] },
    plots: [
      { id: 1, label: "P1", pageIndex: 0, savedAreaKey: "K_A", dirty: false, measurements: [] },
      { id: 2, label: "P2", pageIndex: 0, savedAreaKey: "K_B", dirty: false, measurements: [] }
    ],
    activePlotId: 1,
    nextPlotId: 3,
    undoStack: [],
    redoStack: [],
    hudPopoverEl: null
  };
  const toasts = [];
  AP.sessions.set(reader, liveSession);
  AP.allSessions = new Set([liveSession]);
  AP.removePlotsFromStoreNote = async () => {};
  AP.renderAllOverlays = () => {};
  AP.updateHUD = () => {};
  AP.showToast = (msg) => toasts.push(msg);
  await AP.handleItemNotifierEvent("delete", "item", [21], { 21: { old: { key: "K_A" } } });
  assert.equal(liveSession.plots.length, 1);
  assert.equal(liveSession.draft, null);
  assert.equal(liveSession.undoStack.length, 1);
  assert.equal(toasts.length, 1);
  assert.match(toasts[0], /Undo or press Ctrl\+Z to restore/);
  // Delete remaining plot -> resets tool to "area" and activePlotId to null
  await AP.handleItemNotifierEvent("delete", "item", [22], { 22: { old: { key: "K_B" } } });
  assert.equal(liveSession.plots.length, 0);
  assert.equal(liveSession.activePlotId, null);
  assert.equal(liveSession.tool, "area");
  AP.undoLast(reader);
  assert.equal(liveSession.plots.length, 1);
  AP.undoLast(reader);
  assert.equal(liveSession.plots.length, 2);
  const restoredA = liveSession.plots.find((p) => p.id === 1);
  const untouchedB = liveSession.plots.find((p) => p.id === 2);
  assert.equal(restoredA.savedAreaKey, null);
  assert.equal(restoredA.dirty, true);
  assert.equal(untouchedB.savedAreaKey, "K_B");
  assert.equal(untouchedB.dirty, false);
});

test("serializePlotPayload and hydratePlotPayload round-trip axisLinks and warn on invalid links", () => {
  const plot = {
    id: 1,
    label: "Linked",
    pageIndex: 0,
    rectPdf: [0, 0, 100, 100],
    calibration: {
      xAxis: { p1: [0, 0], p2: [100, 0], v1: 0, v2: 10, unit: "min", mode: "linear" }
    },
    axisLinks: {
      x: { groupId: "grp-1", mode: "data", transform: { type: "linear", a: 0.5, b: 2 } },
      y: { groupId: "grp-2", mode: "stacked", transform: { type: "identity" } }
    },
    series: [{ id: 1, name: "S1", color: "#2ea8e5" }],
    activeSeriesId: 1,
    measurements: []
  };
  const payload = P.serializePlotPayload(plot);
  assert.deepEqual(JSON.parse(JSON.stringify(payload.axisLinks.x)), { groupId: "grp-1", transform: { type: "linear", a: 0.5, b: 2 } });
  assert.deepEqual(JSON.parse(JSON.stringify(payload.axisLinks.y)), { groupId: "grp-2", mode: "stacked" });

  const warnings = [];
  const hydrated = P.hydratePlotPayload(payload, { config: CFG, warnings });
  assert.equal(warnings.length, 0);
  assert.equal(hydrated.axisLinks.x.groupId, "grp-1");
  assert.equal(hydrated.axisLinks.x.transform.a, 0.5);
  assert.equal(hydrated.axisLinks.y.mode, "stacked");

  const badWarnings = [];
  const badHydrated = P.hydratePlotPayload({
    pageIndex: 0,
    rectPdf: [0, 0, 100, 100],
    label: "BadLinks",
    axisLinks: { x: { groupId: "" }, y: { groupId: "g1", transform: { type: "linear", a: 0, b: 0 } } }
  }, { config: CFG, warnings: badWarnings });
  assert.equal(badHydrated.axisLinks, null);
  assert.equal(badWarnings.length, 2);
});

test("buildCSVExport adds AxisGroup only when linked and buildSyncedWideCSVExport aligns by shared X", () => {
  const p1 = {
    id: 1,
    label: "Top",
    note: "",
    pageIndex: 0,
    rectPdf: [0, 0, 100, 100],
    calibration: {
      xAxis: { p1: [0, 0], p2: [100, 0], v1: 0, v2: 100, unit: "s", mode: "linear" },
      yAxis: { p1: [0, 0], p2: [0, 100], v1: 0, v2: 50, unit: "V", mode: "linear" }
    },
    axisLinks: { x: { groupId: "grp-1", mode: "data" } },
    series: [{ id: 1, name: "S1", color: "#2ea8e5" }],
    measurements: [
      { id: 1, pageIndex: 0, type: "point", seriesId: 1, yAxis: "y1", points: [[30, 40]] },
      { id: 2, pageIndex: 0, type: "point", seriesId: 1, yAxis: "y1", points: [[60, 80]] }
    ]
  };
  const p2 = {
    id: 2,
    label: "Bottom",
    note: "",
    pageIndex: 0,
    rectPdf: [0, 120, 100, 220],
    calibration: {
      xAxis: { p1: [0, 120], p2: [100, 120], v1: 0, v2: 10, unit: "min", mode: "linear" },
      yAxis: { p1: [0, 120], p2: [0, 220], v1: 0, v2: 100, unit: "mA", mode: "linear" }
    },
    // v2 = (1/60)*v1 -> 30s = 0.5min (at x_pdf=5), 60s = 1.0min (at x_pdf=10)
    axisLinks: { x: { groupId: "grp-1", mode: "data", transform: { type: "linear", a: 1 / 60, b: 0 } } },
    series: [{ id: 1, name: "S1", color: "#2ea8e5" }],
    measurements: [
      { id: 1, pageIndex: 0, type: "point", seriesId: 1, yAxis: "y1", points: [[5, 170]] },
      { id: 2, pageIndex: 0, type: "point", seriesId: 1, yAxis: "y1", points: [[10, 220]] }
    ]
  };

  const csv = P.buildCSVExport([p1, p2], CFG);
  const header = csv.trim().split("\n")[0];
  assert.ok(header.includes(",AxisGroup,PlotNote,Calibration"));
  assert.ok(csv.includes("x:grp-1"));

  const wide = P.buildSyncedWideCSVExport([p1, p2], { ...CFG, decimalPlaces: 2 });
  assert.ok(wide.startsWith("\uFEFF"));
  const wLines = wide.trim().split("\n");
  assert.equal(wLines[0], "Group,SharedAxis (s),Top (V),Bottom (mA)");
  assert.equal(wLines[1], "grp-1,30,20,50");
  assert.equal(wLines[2], "grp-1,60,40,100");
});

function loadBootstrapSandbox(extraModules = []) {
  const sandbox = {
    Zotero: { debug() {}, logError() {}, getMainWindow: () => null },
    Components: {},
    Cu: {},
    ChromeUtils: {},
    Services: {},
    console,
    setTimeout,
    clearTimeout,
    WeakMap,
    Map,
    Set
  };
  for (const rel of ["bootstrap.js", ...extraModules]) {
    const src = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
    vm.runInNewContext(src, sandbox, { filename: rel });
  }
  return sandbox;
}

test("docStates share plots across duplicate PDF windows with independent activePlotId", () => {
  const sandbox = loadBootstrapSandbox();
  const P = sandbox.ZotMeasurePlugin;

  const docState = P.getOrCreateDocState(42);
  const docStateAgain = P.getOrCreateDocState(42);
  assert.equal(docState, docStateAgain);

  const renders = [];
  const hudUpdates = [];
  P.renderAllOverlays = (s) => {
    renders.push(s.label);
    P.syncSiblingSessions(s);
  };
  P.updateHUD = (s) => hudUpdates.push(s.label);

  const winA = { label: "A", itemID: 42, active: true, activePlotId: 1, draft: null, selectedTarget: null, viewerWin: { closed: false } };
  const winB = { label: "B", itemID: 42, active: true, activePlotId: 2, draft: { plotId: 2 }, selectedTarget: { plotId: 2 }, viewerWin: { closed: false } };
  P.bindSessionDocState(winA, docState);
  P.bindSessionDocState(winB, docState);
  P.allSessions.add(winA);
  P.allSessions.add(winB);

  winA.plots = [{ id: 1, label: "P1" }, { id: 2, label: "P2" }];
  assert.equal(winB.plots.length, 2);
  assert.equal(winA.activePlotId, 1);
  assert.equal(winB.activePlotId, 2);

  // Sync paints B without changing B's independent activePlotId
  P.renderAllOverlays(winA);
  assert.deepEqual(renders, ["A", "B"]);
  assert.deepEqual(hudUpdates, ["B"]);
  assert.equal(winB.activePlotId, 2);
  assert.ok(winB.draft);

  // Deleting P2 in A falls back B's activePlotId and clears stale draft/selectedTarget
  winA.plots = winA.plots.filter((p) => p.id !== 2);
  renders.length = 0;
  hudUpdates.length = 0;
  P.renderAllOverlays(winA);
  assert.equal(winB.activePlotId, 1);
  assert.equal(winB.draft, null);
  assert.equal(winB.selectedTarget, null);
  assert.deepEqual(renders, ["A", "B"]);
  assert.deepEqual(hudUpdates, ["B"]);

  // Single-page sync triggers renderPageOverlay with skipSiblings on sibling windows
  const pageRenders = [];
  winB.overlays = new Map([[0, {}]]);
  P.renderPageOverlay = (s, pageIndex, opts) => {
    pageRenders.push({ label: s.label, pageIndex, skipSiblings: Boolean(opts?.skipSiblings) });
  };
  hudUpdates.length = 0;
  P.syncSiblingSessions(winA, 0);
  assert.deepEqual(pageRenders, [{ label: "B", pageIndex: 0, skipSiblings: true }]);
  assert.deepEqual(hudUpdates, ["B"]);
});

test("TOOL_HOTKEYS assigns a to angle only and cycleDisplayMode rotates all 4 modes", () => {
  const sandbox = loadBootstrapSandbox(["modules/actions.js"]);

  assert.equal(sandbox.TOOL_HOTKEYS.area, undefined);
  assert.equal(sandbox.TOOL_HOTKEYS.angle, "a");

  const P = sandbox.ZotMeasurePlugin;
  const session = { overlays: new Map(), displayMode: "smart" };
  P.renderAllOverlays = () => {};
  P.updateHUD = () => {};

  const seen = [];
  for (let i = 0; i < 4; i++) {
    P.cycleDisplayMode(session);
    seen.push(session.displayMode);
  }
  assert.deepEqual(seen, ["all", "marks", "off", "smart"]);
});

test("cycleActivePlot wraps forward and backward across plots", () => {
  const sandbox = loadBootstrapSandbox(["modules/actions.js"]);

  const P = sandbox.ZotMeasurePlugin;
  const scrolled = [];
  P.renderAllOverlays = () => {};
  P.updateHUD = () => {};
  P.scrollToPlot = (_s, p) => scrolled.push(p.id);
  P.hasAnyCalibration = (cal) => Boolean(cal?.xAxis);

  const session = {
    plots: [
      { id: 1, label: "P1", calibration: { xAxis: {} } },
      { id: 2, label: "P2", calibration: {} },
      { id: 3, label: "P3", calibration: { xAxis: {} } }
    ],
    activePlotId: 1,
    tool: "area",
    draft: null
  };

  P.cycleActivePlot(session, 1);
  assert.equal(session.activePlotId, 2);
  assert.equal(session.tool, null);

  P.cycleActivePlot(session, 1);
  assert.equal(session.activePlotId, 3);

  P.cycleActivePlot(session, 1);
  assert.equal(session.activePlotId, 1);

  P.cycleActivePlot(session, -1);
  assert.equal(session.activePlotId, 3);

  assert.deepEqual(scrolled, [2, 3, 1, 3]);
});

test("getSortedPlots orders by page asc, Y top-to-bottom, and X right-to-left", () => {
  const sandbox = loadBootstrapSandbox(["modules/actions.js"]);
  const P = sandbox.ZotMeasurePlugin;
  const scrolled = [];
  P.renderAllOverlays = () => {};
  P.updateHUD = () => {};
  P.scrollToPlot = (_s, p) => scrolled.push(p.label);
  P.hasAnyCalibration = () => false;

  const session = {
    plots: [
      { id: 1, label: "P2", pageIndex: 1, rectPdf: [50, 500, 150, 600], calibration: {} },
      { id: 2, label: "TopLeft", pageIndex: 0, rectPdf: [40, 600, 140, 700], calibration: {} },
      { id: 3, label: "Bottom", pageIndex: 0, rectPdf: [200, 200, 300, 300], calibration: {} },
      { id: 4, label: "TopRight", pageIndex: 0, rectPdf: [300, 608, 400, 708], calibration: {} }
    ],
    activePlotId: null,
    tool: null,
    draft: null
  };

  assert.deepEqual(
    P.getSortedPlots(session).map((p) => p.label),
    ["TopRight", "TopLeft", "Bottom", "P2"]
  );

  P.cycleActivePlot(session, 1);
  P.cycleActivePlot(session, 1);
  P.cycleActivePlot(session, 1);
  P.cycleActivePlot(session, 1);
  assert.deepEqual(scrolled, ["TopRight", "TopLeft", "Bottom", "P2"]);

  scrolled.length = 0;
  P.cycleActivePlot(session, -1);
  P.cycleActivePlot(session, -1);
  assert.deepEqual(scrolled, ["Bottom", "TopLeft"]);
});

test("parseImportedJSONPlots supports export, fixture, store, single plot, and array formats", () => {
  // 1. zot-measure-export (1-based page -> 0-based pageIndex, calibration/measurements normalized)
  const samplePlot = {
    id: 1,
    label: "Exported Fig",
    note: "from export",
    pageIndex: 2,
    rectPdf: [10, 20, 210, 170],
    calibration: {
      xAxis: { p1: [10, 20], p2: [210, 20], v1: 0, v2: 100, unit: "s", mode: "linear" },
      yAxis: { p1: [10, 20], p2: [10, 170], v1: 0, v2: 50, unit: "V", mode: "linear" }
    },
    series: [{ id: 1, name: "S1", color: "#2ea8e5" }],
    activeSeriesId: 1,
    measurements: [
      { id: 1, pageIndex: 2, type: "point", seriesId: 1, yAxis: "y1", points: [[60, 95]] },
      { id: 2, pageIndex: 2, type: "polyline", closed: true, yAxis: "y1", points: [[20, 30], [50, 30], [50, 60]] }
    ]
  };
  const expJson = P.buildJSONExport([samplePlot], CFG, "Doc");
  const w1 = [];
  const r1 = P.parseImportedJSONPlots(expJson, { config: CFG, warnings: w1 });
  assert.equal(r1.format, "zot-measure-export");
  assert.equal(w1.length, 0);
  assert.equal(r1.plots.length, 1);
  assert.equal(r1.plots[0].pageIndex, 2);
  assert.equal(r1.plots[0].savedAreaKey, null);
  assert.ok(r1.plots[0].calibration.xAxis);
  assert.equal(r1.plots[0].measurements.length, 2);
  assert.equal(r1.plots[0].measurements[1].closed, true);

  // 2. zot-measure-export-fixture (all-calibrations-export-fixture.json)
  const fixturePath = path.join(baseDir, "tests", "fixtures", "all-calibrations-export-fixture.json");
  const fixture = JSON.parse(fs.readFileSync(fixturePath, "utf8"));
  const w2 = [];
  const r2 = P.parseImportedJSONPlots(fixture, { config: fixture.config, warnings: w2 });
  assert.equal(r2.format, "zot-measure-export-fixture");
  assert.equal(w2.length, 0);
  assert.equal(r2.plots.length, 8);
  for (const p of r2.plots) {
    assert.equal(p.savedAreaKey, null);
    assert.ok(p.measurements.length > 0);
  }
  assert.ok(r2.plots[0].calibration.scaleBar);
  assert.ok(r2.plots[7].calibration.ternary);

  // 3. zot-measure-store envelope (prefers matching attachmentKey, falls back to flattening)
  const storeEnv = {
    format: "zot-measure-store",
    schemaVersion: 1,
    attachments: {
      ATT_A: { ANN1: P.serializePlotPayload({ ...samplePlot, label: "From A" }) },
      ATT_B: { ANN2: P.serializePlotPayload({ ...samplePlot, label: "From B" }) }
    }
  };
  const r3Match = P.parseImportedJSONPlots(storeEnv, { attachmentKey: "ATT_B", config: CFG });
  assert.equal(r3Match.format, "zot-measure-store");
  assert.equal(r3Match.plots.length, 1);
  assert.equal(r3Match.plots[0].label, "From B");
  assert.equal(r3Match.plots[0].savedAreaKey, null);

  const r3Fallback = P.parseImportedJSONPlots(storeEnv, { attachmentKey: "ATT_OTHER", config: CFG });
  assert.equal(r3Fallback.plots.length, 2);
  assert.deepEqual(
    Array.from(r3Fallback.plots, (p) => p.label).sort(),
    ["From A", "From B"]
  );
  for (const p of r3Fallback.plots) assert.equal(p.savedAreaKey, null);

  // 4. Single plot payload & bare array
  const singlePayload = P.serializePlotPayload(samplePlot);
  const r4 = P.parseImportedJSONPlots(singlePayload, { config: CFG });
  assert.equal(r4.plots.length, 1);
  assert.equal(r4.plots[0].savedAreaKey, null);

  const r5 = P.parseImportedJSONPlots([samplePlot], { config: CFG });
  assert.equal(r5.format, "array");
  assert.equal(r5.plots.length, 1);
  assert.equal(r5.plots[0].savedAreaKey, null);
});

test("upsertPlotsInStoreNote merges new keys into existing single note without duplicating or overwriting", async () => {
  const existingNote = {
    _note: P.buildStoreNoteHTML({
      attachments: {
        ATT1: {
          ORIG_KEY: { label: "Original", pageIndex: 0, rectPdf: [0, 0, 10, 10], updatedAt: 100, m: [] }
        }
      }
    }),
    getNote() { return this._note; },
    setNote(h) { this._note = h; },
    hasTag(t) { return t === "zot-measure-store"; },
    addTag() {},
    saveCount: 0,
    async saveTx() { this.saveCount++; }
  };
  const parentItem = {
    id: 1,
    isAttachment: () => false,
    isNote: () => false,
    getNotes: () => [2]
  };
  const attachment = { key: "ATT1", libraryID: 1, parentItemID: 1, isPDFAttachment: () => true };

  const origFind = P.findStoreNoteForParent;
  const origParent = P.getParentRegularItem;
  P.getParentRegularItem = async () => parentItem;
  P.findStoreNoteForParent = async () => existingNote;
  try {
    const res = await P.upsertPlotsInStoreNote(
      attachment,
      { IMPORTED_KEY: { label: "Imported", pageIndex: 0, rectPdf: [20, 20, 40, 40], updatedAt: 200, m: [] } },
      []
    );
    assert.equal(res.ok, true);
    assert.equal(res.note, existingNote);
    assert.equal(existingNote.saveCount, 1);
    const verified = P.extractStoreNoteEnvelope(existingNote.getNote());
    assert.equal(verified.checksumMismatch, false);
    assert.equal(verified.attachments.ATT1.ORIG_KEY.label, "Original");
    assert.equal(verified.attachments.ATT1.IMPORTED_KEY.label, "Imported");
  } finally {
    P.findStoreNoteForParent = origFind;
    P.getParentRegularItem = origParent;
  }
});

test("toggleCursorMenu keeps calibrate and measure mutually exclusive", () => {
  const sandbox = loadBootstrapSandbox(["modules/hud.js"]);
  const P = sandbox.ZotMeasurePlugin;
  let rendered = 0;
  let hidBadge = 0;
  P.renderAllOverlays = () => { rendered++; };
  P.hideToolCursorBadge = () => { hidBadge++; };
  P.getCalibMenuItems = () => [];
  P.openActionMenu = (s, mode) => { s.cursorMenuMode = mode; };

  const session = {
    plots: [{ id: 1, label: "P1", calibration: {} }],
    activePlotId: 1,
    tool: "select",
    draft: { pts: [] },
    selectedTarget: { kind: "point" },
    cursorMenuMode: null
  };

  // Opening calibrate clears active measure tool ("select")
  P.toggleCursorMenu(session, "calibrate", null);
  assert.equal(session.cursorMenuMode, "calibrate");
  assert.equal(session.tool, null);
  assert.equal(session.draft, null);
  assert.equal(session.selectedTarget, null);
  assert.equal(rendered, 1);
  assert.equal(hidBadge, 1);

  // Opening measure clears active calibrate tool ("calibX") and defaults to "select"
  session.cursorMenuMode = null;
  session.tool = "calibX";
  session.draft = { pts: [] };
  P.toggleCursorMenu(session, "measure", null);
  assert.equal(session.cursorMenuMode, "measure");
  assert.equal(session.tool, "select");
  assert.equal(session.draft, null);
  assert.equal(rendered, 2);
});

test("undoLast and redoLast restore deleted point order, IDs, and refresh open points popover", () => {
  const sandbox = loadBootstrapSandbox(["modules/actions.js"]);
  const P = sandbox.ZotMeasurePlugin;
  const reader = { id: "r1" };
  let refreshCount = 0;
  P.renderAllOverlays = () => {};
  P.updateHUD = () => {};
  P.showToast = () => {};

  const session = {
    reader,
    plots: [
      {
        id: 1,
        label: "P1",
        pageIndex: 0,
        series: [{ id: 1, name: "S1", color: "#2ea8e5" }],
        activeSeriesId: 1,
        measurements: [
          { id: 1, type: "point", seriesId: 1, points: [[10, 10]] },
          { id: 2, type: "point", seriesId: 1, points: [[20, 20]] },
          { id: 3, type: "point", seriesId: 1, points: [[30, 30]] }
        ]
      }
    ],
    activePlotId: 1,
    nextPlotId: 2,
    undoStack: [],
    redoStack: [],
    selectedTarget: null,
    hoveredMeas: { plotId: 1, measIndex: 1, pageIndex: 0 },
    hudPopoverEl: { isConnected: true, _refreshPoints() { refreshCount++; } }
  };
  P.sessions.set(reader, session);

  // Delete #2 and renumber remaining points
  P.pushHistory(session, "Delete Point");
  session.plots[0].measurements.splice(1, 1);
  P.renumberSeriesPoints(session.plots[0], 1);
  assert.deepEqual(
    Array.from(session.plots[0].measurements, (m) => [m.id, m.points[0][0]]),
    [[1, 10], [2, 30]]
  );

  // Undo restores exact original order & IDs and refreshes popover
  P.undoLast(reader);
  assert.equal(session.hoveredMeas, null);
  assert.equal(refreshCount, 1);
  assert.deepEqual(
    Array.from(session.plots[0].measurements, (m) => [m.id, m.points[0][0]]),
    [[1, 10], [2, 20], [3, 30]]
  );

  // Redo re-applies delete + renumbering and refreshes popover
  P.redoLast(reader);
  assert.equal(refreshCount, 2);
  assert.deepEqual(
    Array.from(session.plots[0].measurements, (m) => [m.id, m.points[0][0]]),
    [[1, 10], [2, 30]]
  );
});

test("toggleLoupe cycles off -> pdf -> drawings -> off", () => {
  const sandbox = loadBootstrapSandbox(["modules/actions.js"]);
  const P = sandbox.ZotMeasurePlugin;
  const reader = { id: "r-loupe" };
  let shown = 0;
  let hidden = 0;
  const status = [];
  P.showLoupeAtLastCursor = () => { shown++; };
  P.hideLoupe = () => { hidden++; };
  P.updateHUD = (_s, msg) => status.push(msg);

  const session = { loupeMode: "off", loupeActive: false };
  P.sessions.set(reader, session);

  P.toggleLoupe(reader);
  assert.equal(session.loupeMode, "pdf");
  assert.equal(session.loupeActive, true);
  assert.equal(shown, 1);

  P.toggleLoupe(reader);
  assert.equal(session.loupeMode, "drawings");
  assert.equal(session.loupeActive, true);
  assert.equal(shown, 2);

  P.toggleLoupe(reader);
  assert.equal(session.loupeMode, "off");
  assert.equal(session.loupeActive, false);
  assert.equal(hidden, 1);
  assert.deepEqual(status, [
    "Magnifier Loupe: ON (PDF)",
    "Magnifier Loupe: ON (+ Drawings)",
    "Magnifier Loupe: OFF"
  ]);
});

test("serializePlotPayload and hydratePlotPayload round-trip baseline and reject invalid baseline", () => {
  const plot = {
    id: 1,
    label: "BasePlot",
    note: "",
    pageIndex: 0,
    rectPdf: [0, 0, 100, 100],
    calibration: {
      baseline: { points: [[10.123, 20.456], [50.789, 25.111], [90, 20]] }
    },
    series: [{ id: 1, name: "S1", color: "#2ea8e5" }],
    activeSeriesId: 1,
    measurements: []
  };
  const payload = P.serializePlotPayload(plot);
  assert.deepEqual(
    JSON.parse(JSON.stringify(payload.cal.baseline.points)),
    [[10.12, 20.46], [50.79, 25.11], [90, 20]]
  );
  const warnings = [];
  const hydrated = P.hydratePlotPayload(payload, { config: CFG, warnings });
  assert.equal(warnings.length, 0);
  assert.deepEqual(
    Array.from(hydrated.calibration.baseline.points, (p) => [p[0], p[1]]),
    [[10.12, 20.46], [50.79, 25.11], [90, 20]]
  );

  const badWarnings = [];
  const bad = P.hydratePlotPayload(
    {
      pageIndex: 0,
      rectPdf: [0, 0, 100, 100],
      label: "BadBase",
      cal: { baseline: { points: [[10, 20]] } },
      m: []
    },
    { config: CFG, warnings: badWarnings }
  );
  assert.equal(bad.calibration.baseline, undefined);
  assert.equal(badWarnings.length, 1);
  assert.ok(badWarnings[0].includes("baseline"));
});

test("upsertPlotsInStoreNote serializes concurrent delete (erase) then undo+save without corrupting note", async () => {
  const notes = new Map();
  let nextId = 500;
  let releaseErase;
  const eraseGate = new Promise((res) => { releaseErase = res; });
  const parent = {
    id: 77,
    isAttachment: () => false,
    isNote: () => false,
    getNotes: () => Array.from(notes.keys())
  };
  const attachment = { key: "ATT_LOCK", parentItemID: 77, libraryID: 1, library: { editable: true } };

  const initialStore = P.createEmptyStore();
  initialStore.attachments.ATT_LOCK = {
    K_OLD: { pageIndex: 0, rectPdf: [0, 0, 10, 10], label: "Old", updatedAt: 100 }
  };
  const existingNote = {
    id: 1,
    deleted: false,
    _html: P.buildStoreNoteHTML(initialStore),
    _tags: new Set([P.STORE_NOTE_TAG]),
    getNote() { return this._html; },
    setNote(h) { this._html = h; },
    hasTag(t) { return this._tags.has(t); },
    addTag(t) { this._tags.add(t); },
    async saveTx() { notes.set(this.id, this); },
    async eraseTx() {
      await eraseGate;
      this.deleted = true;
      this._html = "<p>corrupted mid-erase</p>";
    }
  };
  notes.set(existingNote.id, existingNote);

  const origItems = P._testZotero.Items;
  const origItemCtor = P._testZotero.Item;
  P._testZotero.Items = {
    getAsync: async (arg) => (Array.isArray(arg) ? arg.map((id) => notes.get(id)).filter(Boolean) : (arg === 77 ? parent : notes.get(arg)))
  };
  P._testZotero.Item = function (type) {
    this.type = type;
    this.id = nextId++;
    this.deleted = false;
    this._html = "";
    this._tags = new Set();
    this.getNote = () => this._html;
    this.setNote = (h) => { this._html = h; };
    this.hasTag = (t) => this._tags.has(t);
    this.addTag = (t) => { this._tags.add(t); };
    this.saveTx = async () => { notes.set(this.id, this); };
  };

  try {
    // Fire Delete (last plot -> async eraseTx) and immediately Undo+Save (new key K_NEW) without awaiting Delete
    const delPromise = P.upsertPlotsInStoreNote(attachment, {}, ["K_OLD"]);
    const savePromise = P.upsertPlotsInStoreNote(attachment, {
      K_NEW: { pageIndex: 0, rectPdf: [0, 0, 20, 20], label: "Restored", updatedAt: 200 }
    }, []);
    setTimeout(() => releaseErase(), 10);
    const [delRes, saveRes] = await Promise.all([delPromise, savePromise]);
    assert.equal(delRes.ok, true);
    assert.equal(saveRes.ok, true);
    assert.ok(saveRes.note);
    assert.notEqual(saveRes.note.id, existingNote.id);

    const inspection = await P.inspectStoreNoteForAttachment(attachment);
    assert.equal(inspection.status, "ok");
    assert.equal(inspection.plotMap.K_OLD, undefined);
    assert.equal(inspection.plotMap.K_NEW.label, "Restored");
  } finally {
    P._testZotero.Items = origItems;
    P._testZotero.Item = origItemCtor;
  }
});

test("savePlotObject clears dirty across clock ticks and preserves dirty on mid-save edits", async () => {
  const origAnn = P._testZotero.Annotations;
  const origThumb = P.renderAreaThumbnailDataURL;
  const origPageH = P.getPageHeightPt;
  const origEnsure = P.ensurePlotSeries;
  const origDeepClone = P.deepClone;
  const session = { overlays: new Map() };
  const attachment = { key: "ATT_SIG", libraryID: 1 };
  const config = { saveType: "area", bakeAreaOverlay: false, annotationTag: "" };
  const makePlot = (id, label) => ({
    id,
    label,
    note: "",
    pageIndex: 0,
    rectPdf: [0, 0, 100, 100],
    calibration: {},
    series: [{ id: 1, name: "S1", color: "#2ea8e5" }],
    activeSeriesId: 1,
    measurements: [],
    dirty: true,
    savedAreaKey: null
  });

  P.renderAreaThumbnailDataURL = () => null;
  P.getPageHeightPt = () => 792;
  P.ensurePlotSeries = () => {};
  P.deepClone = (v) => JSON.parse(JSON.stringify(v));
  try {
    // 1. No edit during async save (>= 5ms so updatedAt advances) -> dirty becomes false
    const cleanPlot = makePlot(1, "Clean");
    P._testZotero.Annotations = {
      saveFromJSON: async () => {
        await new Promise((r) => setTimeout(r, 8));
        return { key: "K_CLEAN" };
      }
    };
    await P.savePlotObject(session, attachment, cleanPlot, config, [], { embedData: false });
    assert.equal(cleanPlot.dirty, false);
    assert.equal(cleanPlot._syncedAnnState, "saved");
    assert.equal(cleanPlot.savedAreaKey, "K_CLEAN");

    // 2. Edit during async save -> dirty stays true
    const editedPlot = makePlot(2, "Edited");
    P._testZotero.Annotations = {
      saveFromJSON: async () => {
        await new Promise((r) => setTimeout(r, 5));
        editedPlot.measurements.push({ id: 1, type: "point", seriesId: 1, points: [[10, 20]] });
        return { key: "K_EDIT" };
      }
    };
    await P.savePlotObject(session, attachment, editedPlot, config, [], { embedData: false });
    assert.equal(editedPlot.dirty, true);
    assert.equal(editedPlot.savedAreaKey, "K_EDIT");
  } finally {
    P._testZotero.Annotations = origAnn;
    P.renderAreaThumbnailDataURL = origThumb;
    P.getPageHeightPt = origPageH;
    P.ensurePlotSeries = origEnsure;
    if (origDeepClone === undefined) delete P.deepClone;
    else P.deepClone = origDeepClone;
  }
});

test("extractStoreNoteEnvelope parses ProseMirror-normalized <pre> notes without false corruption", () => {
  const store = P.createEmptyStore();
  store.attachments.ATT_PRE = {
    K_PRE: { pageIndex: 0, rectPdf: [1, 2, 3, 4], label: "PrePlot", note: "a < b & c", updatedAt: 100 }
  };
  const html = P.buildStoreNoteHTML(store);
  const codeMatch = html.match(/<code[^>]*>([\s\S]*?)<\/code>/i);
  assert.ok(codeMatch);
  // Simulate Zotero ProseMirror stripping <code> and adding inline <span>/<br> inside <pre>
  const preOnlyHtml = `<h1>ZotMeasure Data</h1><pre><span>${codeMatch[1].slice(0, 20)}</span><br>${codeMatch[1].slice(20)}</pre>`;
  const parsed = P.extractStoreNoteEnvelope(preOnlyHtml);
  assert.ok(parsed);
  assert.equal(parsed.checksumMismatch, false);
  assert.equal(parsed.attachments.ATT_PRE.K_PRE.label, "PrePlot");
  assert.equal(parsed.attachments.ATT_PRE.K_PRE.note, "a < b & c");

  // Tampering a value inside <pre> still triggers checksumMismatch
  const tamperedHtml = preOnlyHtml.replace("PrePlot", "Hacked!");
  const tampered = P.extractStoreNoteEnvelope(tamperedHtml);
  assert.ok(tampered);
  assert.equal(tampered.checksumMismatch, true);
});

test("export format audit (Layers A-C): structural, numerical, and cross-format validity across all formats", () => {
  const parseCSV = (text) => {
    const s = text.startsWith("\uFEFF") ? text.slice(1) : text;
    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (inQuotes) {
        if (ch === '"' && s[i + 1] === '"') {
          field += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          field += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(field);
        field = "";
      } else if (ch === "\n") {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
      } else if (ch !== "\r") {
        field += ch;
      }
    }
    if (field.length || row.length) {
      row.push(field);
      rows.push(row);
    }
    return rows;
  };

  const cfg = {
    decimalPlaces: 2,
    lineColor: "#2ea8e5",
    lineWidth: 2,
    showLabels: true,
    showArea: true,
    showDeltaXY: true,
    showSlopeAngle: true,
    showStats: true,
    showPolarTernary: true
  };
  const edgePlot = {
    id: 1,
    label: "=CMD(1), \"A\" | <B> & C% _#$^~",
    note: "Note with ± 45° μm R²",
    pageIndex: 0,
    rectPdf: [0, 0, 200, 150],
    calibration: {
      xAxis: { p1: [0, 0], p2: [100, 0], v1: -10, v2: 10, unit: "μm", mode: "linear" },
      yAxis: { p1: [0, 0], p2: [0, 100], v1: -5, v2: 5, unit: "mV", mode: "linear" },
      baseline: { points: [[0, 50], [100, 50]] }
    },
    axisLinks: { x: { groupId: "grp-audit", mode: "data" } },
    series: [
      { id: 1, name: "S1, \"a|b\" <x> & #1", color: "#2ea8e5" },
      { id: 2, name: "S2_ref%", color: "#e56eee" }
    ],
    activeSeriesId: 1,
    measurements: [
      { id: 1, type: "line", points: [[34.3, 18.6], [80, 75]] },
      { id: 2, type: "polyline", closed: true, points: [[10, 10], [60, 10], [60, 60], [10, 60]] },
      { id: 3, type: "polyline", closed: false, points: [[0, 50], [50, 90], [100, 50]] },
      { id: 4, type: "point", seriesId: 1, points: [[25, 25]] },
      { id: 5, type: "point", seriesId: 1, points: [[75, 75]] },
      { id: 6, type: "point", seriesId: 2, points: [[50, 50]] },
      { id: 7, type: "angle", points: [[10, 10], [50, 10], [50, 50]] },
      { id: 8, type: "circle", points: [[20, 20], [50, 50], [80, 20]] }
    ]
  };
  const peerPlot = {
    id: 2,
    label: "Peer Plot",
    note: "",
    pageIndex: 0,
    rectPdf: [0, 200, 200, 350],
    calibration: {
      xAxis: { p1: [0, 200], p2: [100, 200], v1: -10, v2: 10, unit: "μm", mode: "linear" },
      yAxis: { p1: [0, 200], p2: [0, 300], v1: 0, v2: 10, unit: "nA", mode: "linear" }
    },
    axisLinks: { x: { groupId: "grp-audit", mode: "data" } },
    series: [{ id: 1, name: "Peer", color: "#5fb236" }],
    activeSeriesId: 1,
    measurements: [
      { id: 1, type: "point", seriesId: 1, points: [[25, 250]] },
      { id: 2, type: "point", seriesId: 1, points: [[75, 280]] }
    ]
  };

  // Layer A & B: CSV (RFC-4180, uniform columns, BOM, formula guard without breaking negative numbers)
  const csv = P.buildCSVExport([edgePlot], cfg);
  assert.ok(csv.startsWith("\uFEFF"));
  const csvRows = parseCSV(csv);
  const csvCols = csvRows[0].length;
  assert.ok(csvRows.length > 1);
  assert.ok(csvRows[0].includes("AxisGroup"));
  for (const r of csvRows) assert.equal(r.length, csvCols);
  assert.ok(csvRows[1][0].startsWith("'=CMD"), `Expected formula prefix, got: ${csvRows[1][0]}`);
  const xIdx = csvRows[0].indexOf("X");
  assert.equal(csvRows[1][xIdx], "-3.14", "Negative number must not be formula-prefixed");
  assert.ok(!csv.includes("NaN") && !csv.includes("Infinity") && !csv.includes("undefined"));

  // Unlinked plot omits AxisGroup column
  const unlinkedCsv = P.buildCSVExport([{ ...edgePlot, axisLinks: null }], cfg);
  assert.ok(!parseCSV(unlinkedCsv)[0].includes("AxisGroup"));

  // Points CSV & Synced Wide CSV
  const ptsCsv = P.buildPointsCSVExport([edgePlot], cfg);
  assert.ok(ptsCsv.startsWith("\uFEFF"));
  const ptsRows = parseCSV(ptsCsv);
  for (const r of ptsRows) assert.equal(r.length, ptsRows[0].length);
  assert.ok(!ptsCsv.includes("NaN") && !ptsCsv.includes("undefined"));

  const wideCsv = P.buildSyncedWideCSVExport([edgePlot, peerPlot], cfg);
  assert.ok(wideCsv.startsWith("\uFEFF"));
  const wideRows = parseCSV(wideCsv);
  for (const r of wideRows) assert.equal(r.length, wideRows[0].length);
  assert.ok(!wideCsv.includes("NaN") && !wideCsv.includes("undefined"));

  // TSV clipboard
  const tsv = P.buildClipboardExport(edgePlot, cfg, "tsv");
  const tsvLines = tsv.replace(/\n$/, "").split("\n").map((l) => l.split("\t"));
  for (const r of tsvLines) assert.equal(r.length, tsvLines[0].length);
  assert.ok(!tsv.includes("NaN") && !tsv.includes("undefined"));

  // Markdown clipboard & full Markdown export
  const mdClip = P.buildClipboardExport(edgePlot, cfg, "md");
  assert.ok(!mdClip.includes("NaN") && !mdClip.includes("undefined"));
  assert.ok(mdClip.includes("\\|"), "Pipe characters must be escaped in Markdown tables");
  const mdFull = P.buildMarkdownExport([edgePlot], cfg, "Audit");
  assert.ok(!mdFull.includes("NaN") && !mdFull.includes("undefined"));

  // LaTeX clipboard
  const tex = P.buildClipboardExport(edgePlot, cfg, "latex");
  assert.ok(tex.includes("\\begin{tabular}") && tex.includes("\\end{tabular}"));
  assert.ok(tex.includes("\\%") && tex.includes("\\_") && tex.includes("\\&") && tex.includes("\\#"));
  assert.ok(!tex.includes("NaN") && !tex.includes("undefined"));
  for (const rowLine of tex.split("\n").filter((l) => l.includes(" & "))) {
    assert.ok(rowLine.trim().endsWith("\\\\"));
  }

  // JSON export & round-trip through parseImportedJSONPlots
  const jsonOut = P.buildJSONExport([edgePlot], cfg, "Audit");
  const jsonText = JSON.stringify(jsonOut);
  assert.ok(!jsonText.includes("NaN") && !jsonText.includes("Infinity") && !jsonText.includes("undefined"));
  const parsed = P.parseImportedJSONPlots(JSON.parse(jsonText), { config: cfg });
  assert.equal(parsed.plots.length, 1);
  assert.equal(parsed.plots[0].measurements.length, edgePlot.measurements.length);

  // SVG plain & with background image
  const svgPlain = P.buildPlotSVG(edgePlot, cfg).trim();
  assert.ok(svgPlain.startsWith("<svg") && svgPlain.endsWith("</svg>"));
  assert.ok(!svgPlain.includes("NaN") && !svgPlain.includes("undefined"));
  assert.ok(!svgPlain.includes("<script"));
  const tinyPng = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
  const svgBg = P.buildPlotSVG(edgePlot, cfg, { backgroundDataUrl: tinyPng });
  assert.ok(svgBg.includes(tinyPng));
  assert.ok(!svgBg.includes("<script"));

  // Child Note summary HTML
  const noteHtml = P.buildSummaryNoteHTML([edgePlot], cfg, "Audit");
  assert.ok(noteHtml.includes("&lt;B&gt;") && noteHtml.includes("&amp;"));
  assert.ok(!noteHtml.includes("<B>") && !noteHtml.includes("<script"));
  assert.ok(!noteHtml.includes("NaN") && !noteHtml.includes("undefined"));

  // Layer C: Cross-format ID consistency (every measurement ID 1..8 appears in CSV, TSV, MD, LaTeX, JSON, HTML)
  const expectedIds = edgePlot.measurements.map((m) => String(m.id));
  const idIdx = csvRows[0].indexOf("ID");
  const csvIds = new Set(csvRows.slice(1).map((r) => r[idIdx]));
  const tsvIdIdx = tsvLines[0].indexOf("ID");
  const tsvIds = new Set(tsvLines.slice(1).map((r) => r[tsvIdIdx]));
  const jsonIds = new Set(jsonOut.plots[0].measurements.map((m) => String(m.id)));
  for (const id of expectedIds) {
    assert.ok(csvIds.has(id), `CSV missing ID ${id}`);
    assert.ok(tsvIds.has(id), `TSV missing ID ${id}`);
    assert.ok(jsonIds.has(id), `JSON missing ID ${id}`);
    assert.ok(mdClip.includes(`| ${id} |`), `MD missing ID ${id}`);
    assert.ok(noteHtml.includes(`<td>${id}</td>`), `HTML missing ID ${id}`);
  }
});

test("multi-select nudgeSelectedTarget and deleteSelectedMeasurement operate as atomic batch with undo", () => {
  const sb = loadBootstrapSandbox(["modules/math.js", "modules/actions.js", "modules/overlay-input.js"]);
  const P2 = sb.ZotMeasurePlugin;
  const reader = { id: "multi-sel" };
  const plot = {
    id: 1,
    label: "MPlot",
    pageIndex: 0,
    rectPdf: [0, 0, 200, 200],
    calibration: {},
    series: [{ id: 1, name: "S1", color: "#2ea8e5" }],
    activeSeriesId: 1,
    dirty: false,
    measurements: [
      { id: 1, type: "point", seriesId: 1, points: [[10, 20]] },
      { id: 2, type: "point", seriesId: 1, points: [[30, 40]] },
      { id: 3, type: "point", seriesId: 1, points: [[50, 60]] },
      { id: 4, type: "line", points: [[0, 0], [10, 10]] }
    ]
  };
  const session = {
    reader,
    tool: "select",
    plots: [plot],
    activePlotId: 1,
    nextPlotId: 2,
    selectedTarget: { plotId: 1, kind: "meas", measIndex: 3, pointIndex: 0, desc: "Line" },
    selectedTargets: [
      { plotId: 1, kind: "meas", measIndex: 0, pointIndex: 0, desc: "P1" },
      { plotId: 1, kind: "meas", measIndex: 3, pointIndex: 0, desc: "Line" }
    ],
    undoStack: [],
    redoStack: [],
    hudPopoverEl: null
  };
  P2.sessions.set(reader, session);
  P2.renderAllOverlays = () => {};
  P2.updateHUD = () => {};
  P2.showToast = () => {};

  // 1. Batch nudge shifts all selected measurements in 1 undo step
  P2.nudgeSelectedTarget(session, 5, -2);
  assert.equal(session.undoStack.length, 1);
  assert.equal(plot.dirty, true);
  assert.deepEqual(Array.from(plot.measurements[0].points[0]), [15, 18]);
  assert.deepEqual(Array.from(plot.measurements[1].points[0]), [30, 40]); // untouched
  assert.deepEqual(Array.from(plot.measurements[3].points[0]), [5, -2]);
  assert.deepEqual(Array.from(plot.measurements[3].points[1]), [15, 8]);

  // 2. Batch delete removes indices in descending order, renumbers remaining points, and clears selection
  P2.deleteSelectedMeasurement(reader);
  assert.equal(session.undoStack.length, 2);
  assert.equal(session.selectedTarget, null);
  assert.equal(session.selectedTargets.length, 0);
  assert.equal(session.plots[0].measurements.length, 2);
  assert.deepEqual(Array.from(session.plots[0].measurements, (m) => m.id), [1, 2]); // renumbered

  // 3. Single Undo restores both deleted measurements cleanly
  P2.undoLast(reader);
  assert.equal(session.plots[0].measurements.length, 4);
  assert.deepEqual(Array.from(session.plots[0].measurements[0].points[0]), [15, 18]);
  assert.deepEqual(Array.from(session.plots[0].measurements[3].points[1]), [15, 8]);
});
