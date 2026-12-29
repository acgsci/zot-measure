/* global window */
(function (root) {
  const PREF_BRANCH = "extensions.zotMeasure.";

  const PREF_SCHEMA = {
    lineColor:         { def: "#2ea8e5", type: "str" },
    calibXColor:       { def: "#ff6666", type: "str" },
    calibYColor:       { def: "#5fb236", type: "str" },
    scaleBarColor:     { def: "#f19837", type: "str" },
    lineWidth:         { def: 2, type: "int", min: 1, max: 8 },
    decimalPlaces:     { def: 3, type: "int", min: 0, max: 6 },
    showDeltaXY:       { def: true, type: "bool" },
    showAngle:         { def: true, type: "bool" },
    showPdfPoints:     { def: false, type: "bool" },
    snapShiftAngle:    { def: true, type: "bool" },
    showCalibLines:    { def: true, type: "bool" },
    annotationTag:     { def: "zot-measurement", type: "trim" },
    saveType:          { def: "area", type: "enum", values: ["area", "area+ink", "ink", "note"] },
    commentFormat:     { def: "csv", type: "enum", values: ["csv", "tsv", "prose"] },
    saveColor:         { def: "#2ea8e5", type: "str" },
    bakeAreaOverlay:   { def: true, type: "bool" },
    closeSnapPx:       { def: 5.5, type: "float", min: 2, max: 30 },
    loupeEnabled:      { def: false, type: "bool" },
    loupeZoom:         { def: 5, type: "int", min: 2, max: 12 },
    loupeSize:         { def: 130, type: "int", min: 80, max: 260 },
    curveSnapEnabled:  { def: false, type: "bool" },
    curveSnapRadiusPx: { def: 8, type: "int", min: 2, max: 25 },
    aucBaseline:       { def: 0, type: "float" },
    hotkeyClose:       { def: "e", type: "key" },
    hotkeyDisplay:     { def: "h", type: "key" },
    hotkeyLoupe:       { def: "z", type: "key" },
    hotkeyCurveSnap:   { def: "f", type: "key" },
    hudCollapsed:      { def: true, type: "bool" },
    hudLeft:           { def: "", type: "str" },
    hudTop:            { def: "", type: "str" }
  };

  function getPrefDefaults() {
    const defaults = {};
    for (const [key, spec] of Object.entries(PREF_SCHEMA)) {
      defaults[key] = spec.type === "float" ? String(spec.def) : spec.def;
    }
    return defaults;
  }

  if (root) {
    root.PREF_BRANCH = PREF_BRANCH;
    root.PREF_SCHEMA = PREF_SCHEMA;
    root.getPrefDefaults = getPrefDefaults;
  }
  if (typeof ZotMeasurePlugin !== "undefined") {
    ZotMeasurePlugin.PREF_BRANCH = PREF_BRANCH;
    ZotMeasurePlugin.PREF_SCHEMA = PREF_SCHEMA;
    ZotMeasurePlugin.getPrefDefaults = getPrefDefaults;
  }
  if (typeof window !== "undefined") {
    window.ZotMeasureSchema = { PREF_BRANCH, PREF_SCHEMA, getPrefDefaults };
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
