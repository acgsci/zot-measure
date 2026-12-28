/* global Zotero, window, document */
(function () {
  const schema = window.ZotMeasureSchema || {};
  const PREF_BRANCH = schema.PREF_BRANCH || "extensions.zotMeasure.";
  const PREF_SCHEMA = schema.PREF_SCHEMA || {};
  const DEFAULTS = schema.getPrefDefaults ? schema.getPrefDefaults() : {};

  const PALETTE = [
    { value: "#2ea8e5", label: "Blue (#2ea8e5)" },
    { value: "#ff6666", label: "Red (#ff6666)" },
    { value: "#5fb236", label: "Green (#5fb236)" },
    { value: "#f19837", label: "Orange (#f19837)" },
    { value: "#a28ae5", label: "Purple (#a28ae5)" },
    { value: "#ffd400", label: "Yellow (#ffd400)" },
    { value: "#e56eee", label: "Magenta (#e56eee)" },
    { value: "#aaaaaa", label: "Gray (#aaaaaa)" }
  ];

  function getPref(key) {
    try {
      const val = Zotero.Prefs.get(PREF_BRANCH + key, true);
      if (val !== undefined && val !== null) return val;
    } catch (_) {
      // Fallback to default
    }
    return DEFAULTS[key];
  }

  function setPref(key, value) {
    try {
      Zotero.Prefs.set(PREF_BRANCH + key, value, true);
    } catch (err) {
      Zotero.debug(`[ZotMeasurePrefs] setPref(${key}) failed: ${err}`);
    }
  }

  function populatePalettes(root) {
    const selects = root.querySelectorAll('select[data-palette="1"]');
    for (const sel of selects) {
      if (sel.options.length > 0) continue;
      for (const item of PALETTE) {
        const opt = document.createElementNS(
          "http://www.w3.org/1999/xhtml",
          "option"
        );
        opt.value = item.value;
        opt.textContent = item.label;
        sel.appendChild(opt);
      }
    }
  }

  function syncUIFromPrefs(root) {
    const controls = root.querySelectorAll("[data-pref]");
    for (const el of controls) {
      const key = el.getAttribute("data-pref");
      const val = getPref(key);
      if (el.type === "checkbox") {
        el.checked = Boolean(val);
      } else {
        el.value = String(val);
      }
    }
  }

  function bindControls(root) {
    const controls = root.querySelectorAll("[data-pref]");
    for (const el of controls) {
      const key = el.getAttribute("data-pref");
      const spec = PREF_SCHEMA[key] || {};
      const handler = () => {
        if (el.type === "checkbox") {
          setPref(key, Boolean(el.checked));
        } else if (spec.type === "int" || spec.type === "float") {
          const n = spec.type === "int" ? parseInt(el.value, 10) : parseFloat(el.value);
          if (
            Number.isFinite(n) &&
            (spec.min === undefined || n >= spec.min) &&
            (spec.max === undefined || n <= spec.max)
          ) {
            setPref(key, spec.type === "float" ? String(n) : n);
          }
        } else {
          setPref(key, String(el.value));
        }
      };
      el.addEventListener("change", handler);
      if (el.type === "text" || el.type === "number") {
        el.addEventListener("input", handler);
      }
    }

    const resetBtn = root.querySelector("#zm-reset-btn");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        for (const [k, v] of Object.entries(DEFAULTS)) {
          setPref(k, v);
        }
        syncUIFromPrefs(root);
      });
    }
  }

  window.ZotMeasurePrefs = {
    _inited: false,
    init() {
      if (this._inited) return;
      const root = document.getElementById("zot-measure-prefs");
      if (!root) return;
      this._inited = true;
      populatePalettes(root);
      syncUIFromPrefs(root);
      bindControls(root);
    }
  };

  if (document.readyState === "complete" || document.readyState === "interactive") {
    window.ZotMeasurePrefs.init();
  } else {
    window.addEventListener("load", () => window.ZotMeasurePrefs.init());
  }
})();
