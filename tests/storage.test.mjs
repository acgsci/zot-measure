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
    PLUGIN_VERSION: "1.0.0",
    SERIES_COLORS: ["#2ea8e5", "#2e9e4f", "#f59e0b"],
    SVG_NS: "http://www.w3.org/2000/svg",
    Zotero: { debug() {} },
    Components: {},
    Services: {},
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
  assert.equal(payload.pluginVersion, "1.0.0");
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
  assert.equal(parsed.pluginVersion, "1.0.0");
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
    PLUGIN_VERSION: "1.0.0",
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
  assert.ok(csvOut.includes("x, y\n1, 20\n3, 60"));
  assert.ok(csvOut.includes("OLS: y=20x+0, R²=1"));
  assert.ok(csvOut.includes("[Lines] (dX: s, dY: V, angle: deg)"));
  assert.ok(!csvOut.includes("[zot-measure-data:"));

  const tsvOut = P.buildPlotComment(plot, { ...CFG, commentFormat: "tsv", showDeltaXY: true, showAngle: true }, { embedData: false });
  assert.ok(tsvOut.includes("x\ty\n1\t20\n3\t60"));

  const proseOut = P.buildPlotComment(plot, { ...CFG, commentFormat: "prose", showDeltaXY: true, showAngle: true }, { embedData: true });
  assert.ok(proseOut.includes("Stats [Control]:"));
  assert.ok(proseOut.includes("[zot-measure-data:"));
});
