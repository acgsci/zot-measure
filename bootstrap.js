/* global Zotero, Cu, Components, ChromeUtils, Services */

var PLUGIN_ID = "zot-measure@acgsci.github.io";
var PLUGIN_VERSION = "1.9.11";
var BUTTON_GROUP_ID = "zotero-zot-measure-group";
var BUTTON_ID = "zotero-zot-measure-btn";
var MENU_BTN_ID = "zotero-zot-measure-menu-btn";
var POPUP_ID = "zotero-zot-measure-popup";
var HUD_ID = "zotero-zot-measure-hud";
var OVERLAY_CLASS = "zotero-zot-measure-overlay";
var STYLE_ID = "zotero-zot-measure-style";
var ACTIVE_CLASS = "zotero-zot-measure-active";
var SVG_NS = "http://www.w3.org/2000/svg";

var TOOL_LABELS = {
  select: "Select",
  area: "+ Plot Area",
  scale: "Scale Bar",
  calibX: "Cal X",
  calibY: "Cal Y",
  calibY2: "Cal Y2",
  calibHomography: "4-Pt Warp",
  calibPolar: "Polar",
  calibTernary: "Tern",
  calibBaseline: "Baseline",
  line: "Line",
  polyline: "Polyline",
  point: "Point",
  angle: "Angle",
  circle: "Circle",
  linkAnchor: "Link Axis Anchor"
};

var TOOL_HOTKEYS = {
  select: "s",
  scale: "b",
  calibX: "x",
  calibY: "y",
  line: "l",
  polyline: "o",
  point: "p",
  angle: "a",
  circle: "c"
};

var TOOL_SHORT_LABELS = {
  scale: "Scale",
  calibX: "Cal X",
  calibY: "Cal Y",
  calibY2: "Y2",
  calibHomography: "Warp",
  calibPolar: "Polar",
  calibTernary: "Tern",
  calibBaseline: "Base",
  line: "Line",
  polyline: "Poly",
  point: "Point",
  angle: "Angle",
  circle: "Circle",
  select: "Select",
  linkAnchor: "Anchor"
};

var CALIB_TOOLS = ["scale", "calibX", "calibY", "calibY2", "calibHomography", "calibPolar", "calibTernary", "calibBaseline"];
var MEAS_TOOLS = ["select", "point", "line", "polyline", "angle", "circle"];

var SERIES_COLORS = [
  "#2ea8e5",
  "#2e9e4f",
  "#f59e0b",
  "#a855f7",
  "#06b6d4",
  "#ec4899",
  "#84cc16",
  "#f97316"
];

var CALIB_EXTRA_COLORS = {
  y2Axis: "#f59e0b",
  homography: "#a855f7",
  polar: "#06b6d4",
  ternary: "#ec4899",
  baseline: "#14b8a6"
};

var VIEWER_INPUT_EVENTS = [
  "pointerdown", "pointermove", "pointerup", "pointercancel",
  "mousedown", "mousemove", "mouseup", "click", "dblclick", "dragstart", "selectstart"
];

var ZotMeasurePlugin = {
  pluginID: null,
  rootURI: null,
  prefPaneID: null,
  toolbarListener: null,
  prefObserverSymbol: null,
  _cachedConfig: null,
  _modulesLoaded: false,
  injectedElements: new Set(),
  toolbarShortcutListeners: new Map(),
  readerAnnClickListeners: new Map(),
  readerToolbarRefs: new WeakMap(),
  sessions: new WeakMap(),
  allSessions: new Set(),
  docStates: new Map(),
  _syncingSiblings: false,


  init({ id, rootURI }) {
    this.pluginID = id || PLUGIN_ID;
    this.rootURI = rootURI;
    this.loadModules();
  },

  loadModules() {
    if (this._modulesLoaded || !this.rootURI) return;
    const loader =
      (typeof Services !== "undefined" && Services.scriptloader) ||
      Components.classes["@mozilla.org/moz/jssubscript-loader;1"].getService(
        Components.interfaces.mozIJSSubScriptLoader
      );
    const modules = [
      "modules/prefs-schema.js",
      "modules/math.js",
      "modules/hud.js",
      "modules/hud-dialogs.js",
      "modules/actions.js",
      "modules/overlay.js",
      "modules/overlay-input.js",
      "modules/storage.js",
      "modules/storage-export.js"
    ];
    const baseURI = String(this.rootURI).endsWith("/")
      ? String(this.rootURI)
      : String(this.rootURI) + "/";
    if (!/^(?:(?:chrome|resource|file):\/\/|jar:file:\/\/)/i.test(baseURI)) {
      throw new Error(`[ZotMeasure] Refusing to load modules from disallowed URI scheme: ${baseURI}`);
    }
    for (const rel of modules) {
      const url = baseURI + rel;
      try {
        if (typeof loader.loadSubScriptWithOptions === "function") {
          loader.loadSubScriptWithOptions(url, {
            target: this,
            charset: "UTF-8",
            ignoreCache: true
          });
        } else {
          loader.loadSubScript(url, this);
        }
      } catch (err) {
        Zotero.logError(err);
        throw new Error(`[ZotMeasure] Failed to load ${rel}: ${err?.message || err}`);
      }
    }
    this._modulesLoaded = true;
  },

  deepClone(value) {
    if (typeof structuredClone === "function") {
      try {
        return structuredClone(value);
      } catch (_) {
        // Fallback to JSON round-trip for non-cloneable wrappers
      }
    }
    return JSON.parse(JSON.stringify(value));
  },

  clearSelection(session) {
    if (!session) return;
    session.selectedTarget = null;
    session.selectedTargets = [];
  },

  getSelectedTargets(session) {
    if (!session) return [];
    if (Array.isArray(session.selectedTargets) && session.selectedTargets.length) {
      return session.selectedTargets;
    }
    return session.selectedTarget ? [session.selectedTarget] : [];
  },

  scheduleInSession(session, fn, ms = 0) {
    const win = session?.viewerWin || Zotero.getMainWindow?.();
    const sched = typeof win?.setTimeout === "function" ? win.setTimeout.bind(win) : setTimeout;
    return sched(fn, ms);
  },

  cloneSessionSnapshot(session) {
    return {
      plots: this.deepClone(session.plots),
      activePlotId: session.activePlotId,
      nextPlotId: session.nextPlotId
    };
  },

  startup() {
    this.registerPreferencePane();
    this._cachedConfig = null;
    try {
      if (Zotero.Prefs?.registerObserver) {
        this.prefObserverSymbol = Zotero.Prefs.registerObserver(
          this.PREF_BRANCH || "extensions.zotMeasure.",
          () => {
            this._cachedConfig = null;
            for (const s of this.allSessions) {
              if (s.active) {
                this.renderAllOverlays(s);
                this.updateHUD(s);
              }
            }
          },
          true
        );
      }
    } catch (err) {
      Zotero.debug(`[ZotMeasure] registerObserver skipped: ${err}`);
    }
    this.itemNotifierID = null;
    this._internalDeleteKeys = new Set();
    try {
      if (Zotero.Notifier?.registerObserver) {
        this.itemNotifierID = Zotero.Notifier.registerObserver(
          {
            notify: (event, type, ids, extraData) => {
              Promise.resolve(
                this.handleItemNotifierEvent?.(event, type, ids, extraData)
              ).catch((err) => Zotero.debug(`[ZotMeasure] notifier error: ${err}`));
            }
          },
          ["item"],
          "zotMeasure"
        );
      }
    } catch (err) {
      Zotero.debug(`[ZotMeasure] Notifier registerObserver skipped: ${err}`);
    }
    this.toolbarListener = (event) => this.onRenderToolbar(event);
    Zotero.Reader.registerEventListener(
      "renderToolbar",
      this.toolbarListener,
      this.pluginID
    );
    this.injectIntoExistingReaders();
  },

  getOpenReaders() {
    const readers = [];
    const seen = new Set();
    try {
      for (const win of Zotero.getMainWindows?.() || []) {
        const tabs = win.Zotero_Tabs?._tabs || [];
        for (const tab of tabs) {
          const reader = Zotero.Reader.getByTabID?.(tab.id);
          if (reader && !seen.has(reader)) {
            seen.add(reader);
            readers.push(reader);
          }
        }
      }
    } catch (_) {
      // Ignore unavailable windows
    }
    for (const reader of Zotero.Reader?._readers || []) {
      if (reader && !seen.has(reader)) {
        seen.add(reader);
        readers.push(reader);
      }
    }
    return readers;
  },

  injectIntoExistingReaders() {
    for (const reader of this.getOpenReaders()) {
      Promise.resolve()
        .then(async () => {
          if (!reader._iframeWindow?.document && reader._initPromise) {
            await Promise.race([
              reader._initPromise,
              new Promise((resolve) => setTimeout(resolve, 2000))
            ]);
          }
          const doc = reader._iframeWindow?.document;
          if (!doc) return;
          const container =
            doc.querySelector(".toolbar .end .custom-sections") ||
            doc.querySelector(".custom-sections") ||
            doc.querySelector("#toolbarViewerRight") ||
            doc.querySelector(".toolbar .end");
          if (!container) return;
          this.onRenderToolbar({
            reader,
            doc,
            append: (el) => container.appendChild(el)
          });
        })
        .catch(() => {
          // Ignore unavailable or closed readers
        });
    }
  },

  shutdown() {
    if (this.prefObserverSymbol && Zotero.Prefs?.unregisterObserver) {
      try {
        Zotero.Prefs.unregisterObserver(this.prefObserverSymbol);
      } catch (_) {
        // Ignore
      }
      this.prefObserverSymbol = null;
    }
    if (this.itemNotifierID != null && Zotero.Notifier?.unregisterObserver) {
      try {
        Zotero.Notifier.unregisterObserver(this.itemNotifierID);
      } catch (_) {
        // Ignore
      }
      this.itemNotifierID = null;
    }
    try { this._internalDeleteKeys?.clear?.(); } catch (_) {}
    this._cachedConfig = null;

    if (this.toolbarListener) {
      Zotero.Reader.unregisterEventListener(
        "renderToolbar",
        this.toolbarListener
      );
      this.toolbarListener = null;
    }

    if (this.prefPaneID && Zotero.PreferencePanes?.unregister) {
      try {
        Zotero.PreferencePanes.unregister(this.prefPaneID);
      } catch (err) {
        Zotero.debug(`[ZotMeasure] unregister prefPane error: ${err}`);
      }
      this.prefPaneID = null;
    }

    for (const [doc, handler] of this.toolbarShortcutListeners.entries()) {
      try {
        doc.removeEventListener("keydown", handler, true);
        delete doc._zmShortcutHandler;
      } catch (_) {}
    }
    this.toolbarShortcutListeners.clear();
    for (const [doc, handler] of this.readerAnnClickListeners.entries()) {
      try {
        doc.removeEventListener("click", handler, true);
      } catch (_) {}
    }
    this.readerAnnClickListeners.clear();

    for (const session of Array.from(this.allSessions)) {
      this.destroySession(session);
    }
    this.allSessions.clear();
    this.docStates.clear();

    for (const el of this.injectedElements) {
      try {
        el.remove();
      } catch (_) {
        // Ignore already-closed frames
      }
    }
    this.injectedElements.clear();

    if (typeof this.removeUIFromReader === "function") {
      for (const reader of this.getOpenReaders()) {
        this.removeUIFromReader(reader);
      }
    }
  },

  registerPreferencePane() {
    if (!this.rootURI || !Zotero.PreferencePanes?.register) return;
    try {
      this.prefPaneID = Zotero.PreferencePanes.register({
        pluginID: this.pluginID,
        src: this.rootURI + "preferences.xhtml",
        scripts: [
          this.rootURI + "modules/prefs-schema.js",
          this.rootURI + "preferences.js"
        ],
        label: "ZotMeasure"
      });
    } catch (err) {
      Zotero.debug(`[ZotMeasure] registerPreferencePane failed: ${err}`);
    }
  },

  openSettings() {
    try {
      if (Zotero.Utilities?.Internal?.openPreferences) {
        Zotero.Utilities.Internal.openPreferences(this.prefPaneID || undefined);
        return;
      }
      const mainWin = Zotero.getMainWindow();
      if (mainWin?.openPreferences) {
        mainWin.openPreferences(this.prefPaneID || undefined);
        return;
      }
      this.showToast("Open Zotero Settings -> ZotMeasure.", 3500);
    } catch (err) {
      Zotero.debug(`[ZotMeasure] openSettings error: ${err}`);
      this.showToast("Open Zotero Settings -> ZotMeasure.", 3500);
    }
  },

  getPref(key) {
    try {
      const val = Zotero.Prefs.get((this.PREF_BRANCH || "extensions.zotMeasure.") + key, true);
      if (val !== undefined && val !== null) return val;
    } catch (_) {
      // Fallback
    }
    return this.PREF_SCHEMA?.[key]?.def;
  },

  getConfig() {
    if (this._cachedConfig) return this._cachedConfig;
    const cfg = {};
    for (const [key, spec] of Object.entries(this.PREF_SCHEMA || {})) {
      const raw = this.getPref(key);
      if (spec.type === "bool") {
        cfg[key] = Boolean(raw);
      } else if (spec.type === "int" || spec.type === "float") {
        const n = spec.type === "int" ? parseInt(raw, 10) : parseFloat(raw);
        const ok =
          Number.isFinite(n) &&
          (spec.min === undefined || n >= spec.min) &&
          (spec.max === undefined || n <= spec.max);
        cfg[key] = ok ? n : spec.def;
      } else if (spec.type === "enum") {
        const s = String(raw || spec.def);
        cfg[key] = spec.values.includes(s) ? s : spec.def;
      } else if (spec.type === "key") {
        const s = String(raw || "").trim().toLowerCase();
        cfg[key] = s.length === 1 ? s : spec.def;
      } else if (spec.type === "trim") {
        cfg[key] = String(raw ?? spec.def).trim();
      } else {
        cfg[key] = String(raw || spec.def);
      }
    }
    this._cachedConfig = cfg;
    return cfg;
  },

  probeViewerContext(reader, toolbarDoc) {
    const candidateWins = [
      reader?._internalReader?._primaryView?._iframeWindow,
      reader?._iframeWindow,
      toolbarDoc?.defaultView
    ];
    try {
      for (const frame of toolbarDoc?.querySelectorAll?.("iframe") || []) {
        if (frame.contentWindow) candidateWins.push(frame.contentWindow);
      }
    } catch (_) {
      // Ignore
    }
    try {
      for (const frame of reader?._iframeWindow?.document?.querySelectorAll?.("iframe") || []) {
        if (frame.contentWindow) candidateWins.push(frame.contentWindow);
      }
    } catch (_) {
      // Ignore
    }

    const internal = reader?._internalReader;
    const candidateViews = [internal?._primaryView, internal?._secondaryView].filter(Boolean);
    for (const win of candidateWins) {
      if (!win?.document) continue;
      if (win.PDFViewerApplication || win.document.getElementById("viewer")) {
        return {
          viewerWin: win,
          viewerDoc: win.document,
          pdfApp: win.PDFViewerApplication || null,
          pdfView: candidateViews.find((v) => v?._iframeWindow === win) || internal?._primaryView || null
        };
      }
    }
    return null;
  },

  async findViewerContext(reader, toolbarDoc) {
    const immediate = this.probeViewerContext(reader, toolbarDoc);
    if (immediate) return immediate;

    const primaryView = reader?._internalReader?._primaryView;
    if (primaryView?.initializedPromise) {
      try {
        await Promise.race([
          primaryView.initializedPromise,
          new Promise((resolve) => setTimeout(resolve, 5000))
        ]);
      } catch (_) {
        // Continue
      }
    }

    return this.probeViewerContext(reader, toolbarDoc);
  },

  async ensureSession(reader, toolbarDoc, toolbarBtn) {
    let session = this.sessions.get(reader);
    if (session && session.viewerDoc?.defaultView && !session.viewerDoc.defaultView.closed) {
      if (toolbarBtn) session.toolbarBtn = toolbarBtn;
      return session;
    }

    const ctx = await this.findViewerContext(reader, toolbarDoc);
    if (!ctx) {
      this.showToast("PDF viewer is not ready yet. Scroll a page and try again.", 3500);
      return null;
    }

    const itemID = this.getReaderItemID(reader);
    const docState = this.getOrCreateDocState(itemID);

    session = {
      reader,
      itemID,
      toolbarDoc,
      toolbarBtn: toolbarBtn || toolbarDoc?.getElementById(BUTTON_ID) || null,
      viewerWin: ctx.viewerWin,
      viewerDoc: ctx.viewerDoc,
      pdfApp: ctx.pdfApp,
      pdfView: ctx.pdfView || null,
      _pdfViewGuard: null,
      _wasBlocking: false,
      _suppressUntilUp: false,
      active: false,
      tool: "area", // Step 1: select a plot area first
      displayMode: "smart", // "smart" (last + hover) | "all" | "marks" | "off"
      axisGuidesActive: false,
      linkedGuidesActive: false,
      syncSampleActive: false,
      _pendingAxisLink: null,
      hoveredMeas: null,
      hoverPt: null,
      hoverPageIndex: null,
      activePlotId: null,
      draft: null, // { pageIndex, plotId, tool, points: [[x,y],...], hoverPt: [x,y] | null }
      overlays: new Map(), // pageIndex -> { pageEl, svg, pageWidth, pageHeight }
      hudEl: null,
      hudRefs: null,
      hudCollapsed: (() => {
        try {
          const v = Zotero.Prefs.get((this.PREF_BRANCH || "extensions.zotMeasure.") + "hudCollapsed", true);
          return v === undefined || v === null ? true : Boolean(v);
        } catch (_) { return true; }
      })(),
      observer: null,
      eventListeners: [],
      cKeyHeld: false,
      loupeActive: Boolean(this.getConfig().loupeEnabled),
      loupeMode: this.getConfig().loupeEnabled ? "pdf" : "off",
      curveSnapActive: Boolean(this.getConfig().curveSnapEnabled),
      regressionActive: false,
      activeYAxis: "y1",
      selectedTarget: null,
      selectedTargets: [],
      dragState: null,
      loupeEl: null,
      loupeCanvas: null,
      hudPos: null,
      secondaryPane: null,
      _splitViewObserver: null,
      keyHandler: null,
      keyPressHandler: null,
      keyUpHandler: null,
      blurHandler: null,
      viewerInputHandler: null,
      viewerInputTarget: null,
      selectionChangeHandler: null
    };

    this.bindSessionDocState(session, docState);
    this.attachViewerObservers(session);
    this.sessions.set(reader, session);
    this.allSessions.add(session);
    return session;
  },

  getReaderItemID(reader) {
    return reader?.itemID ?? reader?._itemID ?? reader?._internalReader?._itemID ?? null;
  },

  getOrCreateDocState(itemID) {
    const createState = (id) => ({
      itemID: id,
      plots: [],
      nextPlotId: 1,
      axisGroups: Object.create(null),
      importedOnce: false,
      undoStack: [],
      redoStack: [],
      storeHealth: null
    });
    if (itemID == null) return createState(null);
    let state = this.docStates.get(itemID);
    if (!state) {
      state = createState(itemID);
      this.docStates.set(itemID, state);
    }
    return state;
  },

  bindSessionDocState(session, docState) {
    session._docState = docState;
    const sharedKeys = [
      "plots",
      "nextPlotId",
      "axisGroups",
      "importedOnce",
      "undoStack",
      "redoStack",
      "storeHealth"
    ];
    const props = {};
    for (const k of sharedKeys) {
      props[k] = {
        enumerable: true,
        configurable: true,
        get() {
          return this._docState[k];
        },
        set(v) {
          this._docState[k] = v;
        }
      };
    }
    Object.defineProperties(session, props);
  },

  getSiblingSessions(session) {
    if (!session || session.itemID == null) return [];
    const out = [];
    for (const s of this.allSessions) {
      if (s !== session && s.itemID === session.itemID && s.viewerWin && !s.viewerWin.closed) {
        out.push(s);
      }
    }
    return out;
  },

  syncSiblingSessions(sourceSession, pageIndex = null) {
    if (!sourceSession || this._syncingSiblings) return;
    const siblings = this.getSiblingSessions(sourceSession);
    if (!siblings.length) return;
    this._syncingSiblings = true;
    try {
      for (const sib of siblings) {
        if (sib.activePlotId != null && !sib.plots.some((p) => p.id === sib.activePlotId)) {
          sib.activePlotId = sib.plots.length ? sib.plots[sib.plots.length - 1].id : null;
          this.clearSelection(sib);
        }
        if (sib.draft && sib.draft.plotId != null && !sib.plots.some((p) => p.id === sib.draft.plotId)) {
          sib.draft = null;
        }
        if (sib.active) {
          if (pageIndex != null) {
            const panes = this.getAllPanes?.(sib) || [sib];
            const hasOverlay = panes.some((p) => p?.overlays?.has?.(pageIndex));
            if (hasOverlay) {
              this.renderPageOverlay?.(sib, pageIndex, { skipSiblings: true });
            } else if (sib.viewerDoc?.querySelector?.(`#viewer .page[data-page-number="${pageIndex + 1}"]`)) {
              this.syncPageOverlays?.(sib, { forceRender: true });
            }
          } else {
            this.renderAllOverlays?.(sib);
          }
          this.updateHUD?.(sib);
        }
      }
    } finally {
      this._syncingSiblings = false;
    }
  },

  safeCall(fn) {
    try {
      fn();
    } catch (_) {
      // Ignore cleanup errors on already-closed frames
    }
  },

  destroySession(session) {
    if (!session) return;
    session.active = false;
    session.draft = null;
    if (session._moveRafId != null) {
      this.safeCall(() => {
        const rafWin = Zotero.getMainWindow?.() || session.viewerWin;
        rafWin?.cancelAnimationFrame?.(session._moveRafId);
      });
      session._moveRafId = null;
    }
    session._pendingMove = null;
    session._snapCache = null;
    if (session._curveCache) {
      session._curveCache.clear();
      session._curveCache = null;
    }

    if (session.observer) {
      this.safeCall(() => session.observer.disconnect());
      session.observer = null;
    }

    session.cKeyHeld = false;
    if (session.keyHandler) {
      this.safeCall(() => {
        session.viewerWin?.removeEventListener("keydown", session.keyHandler, true);
        session.viewerDoc?.removeEventListener("keydown", session.keyHandler, true);
        session.toolbarDoc?.defaultView?.removeEventListener?.("keydown", session.keyHandler, true);
        session.toolbarDoc?.removeEventListener("keydown", session.keyHandler, true);
      });
      session.keyHandler = null;
    }
    if (session.keyPressHandler) {
      this.safeCall(() => {
        session.viewerWin?.removeEventListener("keypress", session.keyPressHandler, true);
        session.viewerDoc?.removeEventListener("keypress", session.keyPressHandler, true);
        session.toolbarDoc?.defaultView?.removeEventListener?.("keypress", session.keyPressHandler, true);
        session.toolbarDoc?.removeEventListener("keypress", session.keyPressHandler, true);
      });
      session.keyPressHandler = null;
    }
    if (session.keyUpHandler) {
      this.safeCall(() => {
        session.viewerWin?.removeEventListener("keyup", session.keyUpHandler, true);
        session.viewerDoc?.removeEventListener("keyup", session.keyUpHandler, true);
        session.toolbarDoc?.defaultView?.removeEventListener?.("keyup", session.keyUpHandler, true);
        session.toolbarDoc?.removeEventListener("keyup", session.keyUpHandler, true);
      });
      session.keyUpHandler = null;
    }
    if (session._topKeyHandler && session._topKeyWin) {
      this.safeCall(() => {
        session._topKeyWin.removeEventListener("keydown", session._topKeyHandler, true);
      });
      session._topKeyHandler = null;
    }
    if (session._topKeyPressHandler && session._topKeyWin) {
      this.safeCall(() => {
        session._topKeyWin.removeEventListener("keypress", session._topKeyPressHandler, true);
      });
      session._topKeyPressHandler = null;
    }
    if (session._topKeyUpHandler && session._topKeyWin) {
      this.safeCall(() => {
        session._topKeyWin.removeEventListener("keyup", session._topKeyUpHandler, true);
      });
      session._topKeyUpHandler = null;
    }
    session._topKeyWin = null;
    if (session._pointerLeaveCleanup) {
      this.safeCall(() => session._pointerLeaveCleanup());
      session._pointerLeaveCleanup = null;
    }
    if (session.blurHandler) {
      this.safeCall(() => session.viewerWin?.removeEventListener("blur", session.blurHandler, true));
      session.blurHandler = null;
    }
    if (session.viewerInputHandler && session.viewerInputTarget) {
      this.safeCall(() => {
        for (const evName of VIEWER_INPUT_EVENTS) {
          session.viewerInputTarget.removeEventListener(evName, session.viewerInputHandler, true);
        }
      });
      session.viewerInputHandler = null;
      session.viewerInputTarget = null;
    }
    if (session.selectionChangeHandler) {
      this.safeCall(() => session.viewerDoc?.removeEventListener("selectionchange", session.selectionChangeHandler));
      session.selectionChangeHandler = null;
    }
    this.removePdfViewInputGuard?.(session);
    session._wasBlocking = false;
    session._suppressUntilUp = false;
    this.safeCall(() => {
      session.viewerDoc?.documentElement?.classList?.remove(ACTIVE_CLASS);
      session.viewerDoc?.documentElement?.classList?.remove("zotero-zot-measure-crosshair");
    });

    this.safeCall(() => {
      const eb = session.pdfApp?.eventBus;
      if (eb && typeof eb.off === "function") {
        for (const [evName, fn] of session.eventListeners) {
          this.safeCall(() => eb.off(evName, fn));
        }
      }
    });
    session.eventListeners = [];

    this.closeCursorMenu?.(session);
    this.closeHudPopover?.(session);
    this.closeCalibrationPopover?.(session);
    if (session._hudResizeCleanup) {
      this.safeCall(() => session._hudResizeCleanup());
      session._hudResizeCleanup = null;
    }
    if (session._annSelectCleanup) {
      this.safeCall(() => session._annSelectCleanup());
      session._annSelectCleanup = null;
    }
    if (session._splitViewObserver) {
      this.safeCall(() => session._splitViewObserver.disconnect());
      session._splitViewObserver = null;
    }
    this.detachSecondaryPane?.(session);
    if (session.toolCursorEl) {
      this.safeCall(() => session.toolCursorEl.remove());
      this.injectedElements.delete(session.toolCursorEl);
      session.toolCursorEl = null;
    }
    if (session.loupeEl) {
      this.safeCall(() => session.loupeEl.remove());
      this.injectedElements.delete(session.loupeEl);
      session.loupeEl = null;
      session.loupeLens = null;
      session.loupeCanvas = null;
      session.loupeReadout = null;
    }
    if (session.hudEl) {
      this.safeCall(() => session.hudEl.remove());
      this.injectedElements.delete(session.hudEl);
      session.hudEl = null;
      session.hudRefs = null;
    }

    for (const ov of session.overlays.values()) {
      this.safeCall(() => ov.svg.remove());
    }
    session.overlays.clear();

    if (session.toolbarBtn) {
      this.safeCall(() => {
        session.toolbarBtn.style.outline = "";
        session.toolbarBtn.style.backgroundColor = "";
      });
    }
    this.allSessions.delete(session);
    if (session.itemID != null) {
      let hasRemaining = false;
      for (const s of this.allSessions) {
        if (s.itemID === session.itemID) {
          hasRemaining = true;
          break;
        }
      }
      if (!hasRemaining) this.docStates.delete(session.itemID);
    }
  },

  getActivePlot(session) {
    if (!session || session.activePlotId == null) return null;
    return session.plots.find((p) => p.id === session.activePlotId) || null;
  },

  getPlotsOnPage(session, pageIndex) {
    if (!session) return [];
    return session.plots.filter((p) => p.pageIndex === pageIndex);
  },

  getSortedPlots(session) {
    if (!session?.plots?.length) return [];
    const getCenter = (p) => {
      const r = Array.isArray(p?.rectPdf) && p.rectPdf.length >= 4 ? p.rectPdf : [0, 0, 0, 0];
      return [(Number(r[0]) + Number(r[2])) / 2, (Number(r[1]) + Number(r[3])) / 2];
    };
    return session.plots.slice().sort((a, b) => {
      const pageDiff = (Number(a.pageIndex) || 0) - (Number(b.pageIndex) || 0);
      if (pageDiff !== 0) return pageDiff;
      const [ax, ay] = getCenter(a);
      const [bx, by] = getCenter(b);
      if (Math.abs(ay - by) > 24) return by - ay;
      if (Math.abs(ax - bx) > 1e-6) return bx - ax;
      if (Math.abs(ay - by) > 1e-6) return by - ay;
      return (Number(a.id) || 0) - (Number(b.id) || 0);
    });
  },

  ensurePlotSeries(plot, config = null) {
    if (!plot) return null;
    const defaultColor = (config || this.getConfig()).lineColor || "#2ea8e5";
    if (!Array.isArray(plot.series) || !plot.series.length) {
      plot.series = [
        {
          id: 1,
          name: "Series 1",
          color: defaultColor
        }
      ];
    } else {
      plot.series = plot.series.map((s, idx) => ({
        id: Number.isInteger(Number(s.id)) && Number(s.id) > 0 ? Number(s.id) : idx + 1,
        name: String(s.name || `Series ${idx + 1}`).trim() || `Series ${idx + 1}`,
        color: /^#[0-9a-fA-F]{3,8}$/.test(String(s.color || "").trim())
          ? String(s.color).trim()
          : idx === 0
            ? defaultColor
            : SERIES_COLORS[(idx - 1) % SERIES_COLORS.length]
      }));
    }
    if (!plot.series.some((s) => s.id === plot.activeSeriesId)) {
      plot.activeSeriesId = plot.series[0].id;
    }
    return plot.series;
  },

  getActiveSeries(plot, config = null) {
    if (!plot) return null;
    this.ensurePlotSeries(plot, config);
    return (
      plot.series.find((s) => s.id === plot.activeSeriesId) ||
      plot.series[0] ||
      null
    );
  },

  getSeriesById(plot, seriesId, config = null) {
    if (!plot) return null;
    this.ensurePlotSeries(plot, config);
    const sid = Number(seriesId);
    if (Number.isInteger(sid) && sid > 0) {
      const found = plot.series.find((s) => s.id === sid);
      if (found) return found;
    }
    return plot.series[0] || null;
  },

  getNextSeriesColor(plot, config = null) {
    const used = new Set(
      (plot?.series || []).map((s) => String(s.color || "").toLowerCase())
    );
    const lineCol = String((config || this.getConfig()).lineColor || "").toLowerCase();
    for (const c of SERIES_COLORS) {
      if (!used.has(c.toLowerCase()) && c.toLowerCase() !== lineCol) {
        return c;
      }
    }
    for (const c of SERIES_COLORS) {
      if (!used.has(c.toLowerCase())) return c;
    }
    return SERIES_COLORS[(plot?.series?.length || 0) % SERIES_COLORS.length];
  },

  getNextMeasurementId(plot, type = null, seriesId = null) {
    if (!plot || !Array.isArray(plot.measurements) || !plot.measurements.length) {
      return 1;
    }
    let maxId = 0;
    const defaultSid = plot.series?.[0]?.id || 1;
    for (const m of plot.measurements) {
      if (type === "point") {
        if (m.type !== "point") continue;
        const mSid = Number(m.seriesId) || defaultSid;
        const targetSid = Number(seriesId) || defaultSid;
        if (mSid !== targetSid) continue;
      } else if (type && type !== "point") {
        if (m.type === "point") continue;
      }
      const id = Number(m.id) || 0;
      if (id > maxId) maxId = id;
    }
    return maxId + 1;
  },

  renumberSeriesPoints(plot, seriesId) {
    if (!plot || !Array.isArray(plot.measurements)) return;
    const defaultSid = plot.series?.[0]?.id || 1;
    const targetSid = Number(seriesId) || defaultSid;
    let seq = 1;
    for (const m of plot.measurements) {
      if (m.type !== "point") continue;
      if ((Number(m.seriesId) || defaultSid) !== targetSid) continue;
      m.id = seq++;
    }
  },

  normalizePlotMeasurementIds(measurements, plotId, defaultSeriesId = 1) {
    const usedByBucket = new Map();
    const nextByBucket = new Map();
    return (measurements || []).map((m) => {
      const isPt = m.type === "point";
      const sid = isPt ? Number(m.seriesId) || defaultSeriesId : null;
      const bucket = isPt ? `pt:${sid}` : "nonpt";
      if (!usedByBucket.has(bucket)) {
        usedByBucket.set(bucket, new Set());
        nextByBucket.set(bucket, 1);
      }
      const used = usedByBucket.get(bucket);
      let nextId = nextByBucket.get(bucket);
      let mid = Number(m.id);
      if (!Number.isInteger(mid) || mid <= 0 || used.has(mid)) {
        while (used.has(nextId)) nextId++;
        mid = nextId++;
      }
      used.add(mid);
      if (mid >= nextId) nextId = mid + 1;
      nextByBucket.set(bucket, nextId);
      const out = {
        ...m,
        id: mid,
        plotId
      };
      if (isPt) out.seriesId = sid;
      return out;
    });
  },

  pointInRect(pt, rectPdf, tol = 2) {
    if (!pt || !rectPdf) return false;
    return (
      pt[0] >= rectPdf[0] - tol &&
      pt[0] <= rectPdf[2] + tol &&
      pt[1] >= rectPdf[1] - tol &&
      pt[1] <= rectPdf[3] + tol
    );
  },

  findPlotAtPoint(session, pageIndex, pt) {
    const active = this.getActivePlot(session);
    if (active && active.pageIndex === pageIndex && this.pointInRect(pt, active.rectPdf, 3)) {
      return active;
    }
    const pagePlots = this.getPlotsOnPage(session, pageIndex);
    for (let i = pagePlots.length - 1; i >= 0; i--) {
      if (this.pointInRect(pt, pagePlots[i].rectPdf, 3)) {
        return pagePlots[i];
      }
    }
    return null;
  },

  cloneForObject(obj, targetObj, fallbackWin = null) {
    const jsonStr = JSON.stringify(obj);
    const utils =
      typeof Cu !== "undefined"
        ? Cu
        : typeof Components !== "undefined"
          ? Components.utils
          : null;

    const candidates = [];
    if (targetObj && utils?.getGlobalForObject) {
      try {
        const owningGlobal = utils.getGlobalForObject(targetObj);
        if (owningGlobal) candidates.push(owningGlobal);
      } catch (_) {
        // Ignore wrapper lookup errors
      }
    }
    if (fallbackWin && !candidates.includes(fallbackWin)) {
      candidates.push(fallbackWin);
    }

    const parsed = JSON.parse(jsonStr);
    for (const win of candidates) {
      if (utils?.cloneInto) {
        try {
          return utils.cloneInto(parsed, win);
        } catch (_) {
          // Try win.JSON.parse fallback next
        }
      }
      try {
        if (win?.JSON?.parse) {
          return win.JSON.parse(jsonStr);
        }
      } catch (_) {
        // Try next candidate
      }
    }

    return parsed;
  },

  exportCallbackForObject(fn, targetObj, fallbackWin = null) {
    const utils =
      typeof Cu !== "undefined"
        ? Cu
        : typeof Components !== "undefined"
          ? Components.utils
          : null;
    if (!utils?.exportFunction) return fn;

    let targetGlobal = null;
    if (targetObj && utils.getGlobalForObject) {
      try {
        targetGlobal = utils.getGlobalForObject(targetObj);
      } catch (_) {
        // Ignore
      }
    }
    if (!targetGlobal) targetGlobal = fallbackWin;
    if (!targetGlobal) return fn;

    try {
      return utils.exportFunction(fn, targetGlobal);
    } catch (_) {
      return fn;
    }
  },

  showToast(message, durationMs = 3000) {
    const mainWin = Zotero.getMainWindow();
    const options = { closeOnClick: true };
    if (mainWin && !mainWin.closed) options.window = mainWin;
    const win = new Zotero.ProgressWindow(options);
    win.changeHeadline("ZotMeasure");
    win.addDescription(message);
    const isMinimized =
      mainWin && mainWin.windowState === mainWin.STATE_MINIMIZED;
    if (!isMinimized) win.show();
    win.startCloseTimer(durationMs);
  },

  onMainWindowLoad(win) {
    this.safeCall(() => {
      if (win?.document) this.attachShortcutToDocument?.(win.document);
    });
  },

  onMainWindowUnload(win) {
    this.safeCall(() => {
      const doc = win?.document;
      if (!doc || !this.toolbarShortcutListeners) return;
      const fn = this.toolbarShortcutListeners.get(doc);
      if (fn) {
        doc.removeEventListener("keydown", fn, true);
        this.toolbarShortcutListeners.delete(doc);
      }
    });
  }
};

function install() {}

function startup({ id, rootURI }) {
  ZotMeasurePlugin.init({ id, rootURI });
  ZotMeasurePlugin.startup();
}

function onMainWindowLoad({ window }) {
  ZotMeasurePlugin.onMainWindowLoad?.(window);
}

function onMainWindowUnload({ window }) {
  ZotMeasurePlugin.onMainWindowUnload?.(window);
}

function shutdown() {
  ZotMeasurePlugin.shutdown();
}

function uninstall() {}
