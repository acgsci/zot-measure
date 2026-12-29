/* global Zotero, ZotMeasurePlugin, PLUGIN_ID, PLUGIN_VERSION, BUTTON_GROUP_ID, BUTTON_ID, MENU_BTN_ID, POPUP_ID, HUD_ID, OVERLAY_CLASS, STYLE_ID, ACTIVE_CLASS, SVG_NS, TOOL_LABELS, TOOL_HOTKEYS, TOOL_SHORT_LABELS, SERIES_COLORS */
// Toolbar UI, floating HUD, unified menus, dialogs & selectors

Object.assign(ZotMeasurePlugin, {
  removeUIFromReader(reader) {
    const docs = [
      reader?._iframeWindow?.document,
      reader?._internalReader?._primaryView?._iframeWindow?.document
    ];
    for (const doc of docs) {
      if (!doc) continue;
      try {
        for (const id of [BUTTON_GROUP_ID, BUTTON_ID, MENU_BTN_ID, POPUP_ID, HUD_ID, STYLE_ID]) {
          const el = doc.getElementById(id);
          if (el) el.remove();
        }
        doc.documentElement?.classList?.remove(ACTIVE_CLASS);
        for (const ov of doc.querySelectorAll("." + OVERLAY_CLASS)) {
          ov.remove();
        }
      } catch (_) {
        // Ignore inaccessible frames
      }
    }
  },

  onRenderToolbar({ reader, doc, append }) {
    if (reader.type && reader.type !== "pdf") return;
    if (doc.getElementById(BUTTON_GROUP_ID) || doc.getElementById(BUTTON_ID)) return;

    const group = doc.createElement("div");
    group.id = BUTTON_GROUP_ID;
    group.style.cssText =
      "display:inline-flex;align-items:center;position:relative;gap:0;";

    const button = doc.createElement("button");
    button.id = BUTTON_ID;
    button.className = "toolbar-button";
    button.title =
      "ZotMeasure (Alt+Shift+M to toggle; right-click or use ▾ for options)";
    button.setAttribute("aria-label", "ZotMeasure");

    const svg = doc.createElementNS(SVG_NS, "svg");
    svg.setAttribute("width", "16");
    svg.setAttribute("height", "16");
    svg.setAttribute("viewBox", "0 0 16 16");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.4");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");

    const rect = doc.createElementNS(SVG_NS, "rect");
    rect.setAttribute("x", "1.5");
    rect.setAttribute("y", "4.5");
    rect.setAttribute("width", "13");
    rect.setAttribute("height", "7");
    rect.setAttribute("rx", "1");
    svg.appendChild(rect);

    for (const [x, y2] of [[4.5, 7.2], [7, 8.2], [9.5, 7.2], [12, 8.2]]) {
      const tick = doc.createElementNS(SVG_NS, "line");
      tick.setAttribute("x1", String(x));
      tick.setAttribute("y1", "4.5");
      tick.setAttribute("x2", String(x));
      tick.setAttribute("y2", String(y2));
      svg.appendChild(tick);
    }
    button.appendChild(svg);

    const menuBtn = doc.createElement("button");
    menuBtn.id = MENU_BTN_ID;
    menuBtn.className = "toolbar-button";
    menuBtn.title = "ZotMeasure Options";
    menuBtn.setAttribute("aria-label", "ZotMeasure Options");
    menuBtn.style.cssText =
      "padding-left:2px;padding-right:3px;min-width:16px;font-size:10px;";
    menuBtn.textContent = "▾";

    button.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.closeMenuPopup(doc);
      try {
        await this.toggleRulerMode(reader, doc, button);
      } catch (err) {
        Zotero.logError(err);
        this.showToast(`ZotMeasure error: ${err?.message || err}`, 5000);
      }
    });

    button.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.toggleMenuPopup(doc, group, reader, button);
    });

    menuBtn.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.toggleMenuPopup(doc, group, reader, button);
    });

    group.appendChild(button);
    group.appendChild(menuBtn);

    // Global reader shortcut: Alt+Shift+M opens/closes ZotMeasure mode even before first click
    const attachShortcutDoc = (targetDoc, boundReader = null, boundToolbarDoc = null, boundBtn = null) => {
      if (!targetDoc || this.toolbarShortcutListeners?.has(targetDoc)) return;
      const onShortcut = (ev) => {
        if (!ev.altKey || !ev.shiftKey || ev.ctrlKey || ev.metaKey) return;
        if (["INPUT", "TEXTAREA", "SELECT"].includes(ev.target?.tagName)) return;
        const kLower = String(ev.key || "").toLowerCase();
        if (kLower !== "m" && ev.code !== "KeyM") return;
        ev.preventDefault();
        ev.stopPropagation();
        this.handleGlobalToggleShortcut(ev, boundReader, boundToolbarDoc, boundBtn);
      };
      targetDoc._zmShortcutHandler = onShortcut;
      targetDoc.addEventListener("keydown", onShortcut, true);
      if (this.toolbarShortcutListeners) this.toolbarShortcutListeners.set(targetDoc, onShortcut);
    };
    attachShortcutDoc(doc, reader, doc, button);
    try {
      const innerDoc =
        reader?._iframeWindow?.document ||
        reader?._internalReader?._iframeWindow?.document ||
        null;
      if (innerDoc && innerDoc !== doc) attachShortcutDoc(innerDoc, reader, doc, button);
    } catch (_) {}
    try {
      const mainDoc = Zotero.getMainWindow?.()?.document || null;
      if (mainDoc && mainDoc !== doc) attachShortcutDoc(mainDoc, null, null, null);
    } catch (_) {}

    this.injectedElements.add(group);
    append(group);
  },

  handleGlobalToggleShortcut(ev, reader = null, toolbarDoc = null, toolbarBtn = null) {
    const now = Date.now();
    if (this._lastShortcutToggleMs && now - this._lastShortcutToggleMs < 150) return;
    this._lastShortcutToggleMs = now;
    let targetReader = reader;
    let targetDoc = toolbarDoc;
    let targetBtn = toolbarBtn;
    if (!targetReader) {
      try {
        const win = Zotero.getMainWindow?.();
        const tabID = win?.Zotero_Tabs?.selectedID;
        if (tabID && typeof Zotero.Reader?.getByTabID === "function") {
          targetReader = Zotero.Reader.getByTabID(tabID) || null;
        }
      } catch (_) {}
    }
    if (!targetReader) return;
    if (!targetDoc) {
      const existingSession = this.sessions.get(targetReader);
      targetDoc = existingSession?.toolbarDoc || null;
      targetBtn = existingSession?.toolbarBtn || null;
    }
    Promise.resolve(this.toggleRulerMode(targetReader, targetDoc, targetBtn)).catch((err) => {
      this.showToast(`ZotMeasure error: ${err?.message || err}`, 5000);
    });
  },

  closeMenuPopup(doc) {
    try {
      const existing = doc.getElementById(POPUP_ID);
      if (existing) existing.remove();
    } catch (_) {
      // Ignore
    }
  },

  toggleMenuPopup(doc, anchorEl, reader, mainBtn) {
    const existing = doc.getElementById(POPUP_ID);
    if (existing) {
      if (typeof existing._zmCleanup === "function") existing._zmCleanup();
      else {
        existing.remove();
        this.injectedElements.delete(existing);
      }
      return;
    }

    const popup = doc.createElement("div");
    popup.id = POPUP_ID;
    const rect = anchorEl.getBoundingClientRect();
    const viewW = doc.documentElement?.clientWidth || 800;
    const menuW = 264;
    const left = Math.max(8, Math.min(rect.left, viewW - menuW - 8));
    const top = Math.max(8, rect.bottom + 4);

    popup.style.cssText =
      `position:fixed;left:${left}px;top:${top}px;min-width:${menuW}px;` +
      "z-index:99999;background:var(--material-background, #ffffff);" +
      "color:var(--fill-primary, #1f2328);border:1px solid rgba(128,128,128,0.4);" +
      "border-radius:6px;box-shadow:0 6px 20px rgba(0,0,0,0.22);padding:4px 0;" +
      "font-size:12px;font-family:system-ui,-apple-system,sans-serif;";

    const addItem = (label, handler) => {
      const item = doc.createElement("button");
      item.type = "button";
      item.textContent = label;
      item.style.cssText =
        "display:block;width:100%;text-align:left;background:transparent;border:none;" +
        "padding:6px 12px;cursor:pointer;color:inherit;font-size:12px;";
      item.addEventListener("mouseenter", () => {
        item.style.background = "rgba(46, 168, 229, 0.16)";
      });
      item.addEventListener("mouseleave", () => {
        item.style.background = "transparent";
      });
      item.addEventListener("click", async (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        closePopup();
        try {
          await handler();
        } catch (err) {
          Zotero.logError(err);
          this.showToast(`ZotMeasure error: ${err?.message || err}`, 5000);
        }
      });
      popup.appendChild(item);
    };

    const addSep = () => {
      const sep = doc.createElement("div");
      sep.style.cssText =
        "height:1px;margin:4px 0;background:rgba(128,128,128,0.25);";
      popup.appendChild(sep);
    };

    const session = this.sessions.get(reader);
    const isActive = Boolean(session?.active);
    const activePlot = session ? this.getActivePlot(session) : null;
    const tool = (t) => () => this.activateTool(reader, doc, mainBtn, t);

    const menuEntries = [
      [isActive ? "Stop ZotMeasure Mode (Alt+Shift+M)" : "Start ZotMeasure Mode (Alt+Shift+M)", () => this.toggleRulerMode(reader, doc, mainBtn)],
      ...(isActive ? [[session.hudCollapsed ? "Expand HUD Toolbar (M)" : "Collapse HUD Toolbar (M)", () => this.toggleHudCollapsed(session)]] : []),
      "---",
      ["+ New Plot Area", tool("area")],
      [activePlot ? `Save ${activePlot.label}` : "Save Active Plot", () => this.saveActivePlotToZotero(reader)],
      ["Save All Unsaved Plots", () => this.saveAllPlotsToZotero(reader)],
      ["Import Saved Plots", () => this.importPlotsFromZotero(reader, { showToast: true })],
      ["Prune Deleted Plots", () => this.pruneOrphanedPlotsInStoreNote(reader)],
      "---",
      ["Clear Active Plot Measurements", () => this.clearActivePlotMeasurements(reader)],
      ...(activePlot && this.hasAnyCalibration(activePlot.calibration)
        ? [["Edit Active Plot Calibration…", () => this.openEditCalibrationMenu(session, null)]]
        : []),
      ["Reset Active Plot Calibration", () => this.resetActivePlotCalibration(reader)],
      ["Clear All Plots", () => this.clearAllPlots(reader)],
      "---",
      ["Batch Export Selected Items (CSV)…", () => this.exportBatchSelectedItemsCSV()],
      ["Settings…", () => this.openSettings()]
    ];
    for (const entry of menuEntries) {
      if (entry === "---") addSep();
      else addItem(entry[0], entry[1]);
    }

    let closed = false;
    const closePopup = () => {
      if (closed) return;
      closed = true;
      try { popup.remove(); } catch (_) {}
      try { doc.removeEventListener("mousedown", outsideClick, true); } catch (_) {}
      try { doc.removeEventListener("keydown", escKey, true); } catch (_) {}
      this.injectedElements.delete(popup);
    };
    const outsideClick = (ev) => {
      if (!popup.contains(ev.target) && !anchorEl.contains(ev.target)) {
        closePopup();
      }
    };
    const escKey = (ev) => {
      if (ev.key === "Escape") {
        closePopup();
      }
    };
    popup._zmCleanup = closePopup;
    doc.addEventListener("mousedown", outsideClick, true);
    doc.addEventListener("keydown", escKey, true);

    doc.body.appendChild(popup);
    this.injectedElements.add(popup);
  },

  async toggleRulerMode(reader, toolbarDoc, toolbarBtn) {
    const session = await this.ensureSession(reader, toolbarDoc, toolbarBtn);
    if (!session) return;
    const turningOn = !session.active;
    if (turningOn && !session.importedOnce) {
      session.importedOnce = true;
      try {
        await this.importPlotsFromZotero(reader, { showToast: true, silentIfNone: true });
      } catch (err) {
        Zotero.debug(`[ZotMeasure] Auto-import skipped: ${err?.message || err}`);
      }
    }
    if (turningOn && !this.getActivePlot(session)) {
      session.tool = "area";
    }
    this.setRulerActive(session, turningOn);
  },

  async activateTool(reader, toolbarDoc, toolbarBtn, tool) {
    const session = await this.ensureSession(reader, toolbarDoc, toolbarBtn);
    if (!session) return;
    if (tool !== "area" && !this.getActivePlot(session)) {
      session.tool = "area";
      session.draft = null;
      this.setRulerActive(session, true);
      this.showToast("Select a Plot Area first (click 2 opposite corners around a plot).", 3200);
      this.updateHUD(session, "Step 1: Click 2 corners to select a Plot Area");
      return;
    }
    session.tool = tool;
    session.draft = null;
    this.setRulerActive(session, true);
  },

  ensureActiveStyle(session) {
    const doc = session.viewerDoc;
    if (!doc || doc.getElementById(STYLE_ID)) return;
    const style = doc.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      .${ACTIVE_CLASS} #viewer,
      .${ACTIVE_CLASS} #viewer *,
      .${ACTIVE_CLASS} .${OVERLAY_CLASS},
      .${ACTIVE_CLASS} .${OVERLAY_CLASS} * {
        user-select: none !important;
        -moz-user-select: none !important;
      }
      .${ACTIVE_CLASS} #viewer .textLayer,
      .${ACTIVE_CLASS} #viewer .textLayer *,
      .${ACTIVE_CLASS} #viewer .annotationLayer,
      .${ACTIVE_CLASS} #viewer .annotationLayer *,
      .${ACTIVE_CLASS} #viewer .annotationEditorLayer,
      .${ACTIVE_CLASS} #viewer .annotationEditorLayer *,
      .${ACTIVE_CLASS} #viewer .selection-layer,
      .${ACTIVE_CLASS} #viewer .selection-layer *,
      .${ACTIVE_CLASS} #viewer .selectionLayer,
      .${ACTIVE_CLASS} #viewer .selectionLayer * {
        pointer-events: none !important;
      }
      #${HUD_ID}, .zm-popover, .zm-calib-pop, .zm-loupe-wrap, .zm-cursor-menu {
        --zm-bg: var(--material-toolbar, rgba(248, 250, 252, 0.96));
        --zm-bg-elevated: var(--material-background, #ffffff);
        --zm-fg: var(--fill-primary, #1e293b);
        --zm-fg-muted: var(--fill-secondary, #475569);
        --zm-border: var(--material-border-quaternary, rgba(15, 23, 42, 0.16));
        --zm-border-strong: rgba(15, 23, 42, 0.28);
        --zm-btn-bg: rgba(15, 23, 42, 0.05);
        --zm-btn-hover: rgba(15, 23, 42, 0.11);
        --zm-sep: rgba(15, 23, 42, 0.14);
        --zm-status-bg: rgba(15, 23, 42, 0.06);
        --zm-readout-bg: rgba(14, 165, 233, 0.12);
        --zm-readout-fg: #0369a1;
        --zm-danger-fg: #b91c1c;
        --zm-shadow: 0 6px 22px rgba(15, 23, 42, 0.18);
      }
      @media (prefers-color-scheme: dark) {
        #${HUD_ID}, .zm-popover, .zm-calib-pop, .zm-loupe-wrap, .zm-cursor-menu {
          --zm-bg: var(--material-toolbar, rgba(20, 24, 32, 0.96));
          --zm-bg-elevated: var(--material-background, #0f172a);
          --zm-fg: var(--fill-primary, #f3f6fa);
          --zm-fg-muted: var(--fill-secondary, #cbd5e1);
          --zm-border: var(--material-border-quaternary, rgba(255, 255, 255, 0.18));
          --zm-border-strong: rgba(255, 255, 255, 0.28);
          --zm-btn-bg: rgba(255, 255, 255, 0.08);
          --zm-btn-hover: rgba(255, 255, 255, 0.16);
          --zm-sep: rgba(255, 255, 255, 0.20);
          --zm-status-bg: rgba(255, 255, 255, 0.08);
          --zm-readout-bg: rgba(46, 168, 229, 0.18);
          --zm-readout-fg: #7dd3fc;
          --zm-danger-fg: #fca5a5;
          --zm-shadow: 0 6px 22px rgba(0, 0, 0, 0.42);
        }
      }
      #${HUD_ID} {
        position: fixed; top: 8px; left: 50%; transform: translateX(-50%);
        z-index: 99990; display: flex; flex-direction: column; gap: 4px;
        width: fit-content; max-width: calc(100vw - 24px); box-sizing: border-box;
        padding: 5px 7px; border-radius: 8px;
        background: var(--zm-bg); color: var(--zm-fg);
        border: 1px solid var(--zm-border);
        box-shadow: var(--zm-shadow);
        font-family: system-ui, -apple-system, sans-serif;
        font-size: 11px; user-select: none;
      }
      #${HUD_ID}.is-collapsed .zm-collapsible { display: none !important; }
      #${HUD_ID}.is-collapsed .zm-row2 { display: none !important; }
      #${HUD_ID} .zm-ctx-hidden { display: none !important; }
      #${HUD_ID} .zm-ctx-group { display: inline-flex; align-items: center; gap: 3px; flex-shrink: 0; }
      #${HUD_ID} .zm-btn u { text-decoration: underline; text-underline-offset: 2px; }
      #${HUD_ID} .zm-sep-always { width: 1px; height: 15px; background: var(--zm-sep); margin: 0 1px; flex-shrink: 0; }
      .zm-cursor-menu {
        position: fixed; z-index: 99995; display: flex; flex-direction: column; align-items: stretch; gap: 3px;
        min-width: 136px; padding: 6px; border-radius: 8px;
        background: var(--zm-bg); color: var(--zm-fg);
        border: 1px solid var(--zm-border); box-shadow: var(--zm-shadow);
        font-family: system-ui, -apple-system, sans-serif; font-size: 11.5px;
        pointer-events: auto;
      }
      .zm-cursor-menu .zm-btn {
        display: flex; align-items: center; justify-content: space-between; gap: 12px;
        border: 1px solid var(--zm-border-strong); background: var(--zm-btn-bg);
        color: var(--zm-fg); border-radius: 4px; padding: 3.5px 8px;
        cursor: pointer; font-size: 11.5px; line-height: 1.25; white-space: nowrap; text-align: left;
      }
      .zm-cursor-menu .zm-btn:hover, .zm-cursor-menu .zm-btn:focus-visible { background: var(--zm-btn-hover); outline: none; }
      .zm-cursor-menu .zm-btn.is-active { background: #2ea8e5; border-color: #0284c7; color: #ffffff; font-weight: 600; }
      .zm-cursor-menu .zm-btn u { text-decoration: underline; text-underline-offset: 2px; }
      .zm-cursor-menu .zm-hotkey-badge { font-family: ui-monospace, SFMono-Regular, monospace; font-size: 10px; opacity: 0.7; }
      .zm-cursor-menu .zm-btn.is-active .zm-hotkey-badge { opacity: 0.9; }
      .zm-cursor-menu .zm-menu-sep { height: 1px; background: var(--zm-sep); margin: 2px 2px; }
      .zm-cursor-menu .zm-menu-header { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: var(--zm-fg-muted); padding: 4px 8px 1px; }
      .zm-cursor-menu .zm-help-row { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 2px 8px; font-size: 11px; color: var(--zm-fg); white-space: nowrap; }
      .zm-cursor-menu .zm-help-row .zm-hotkey-badge { font-weight: 600; opacity: 0.9; padding: 1px 4px; border-radius: 3px; background: var(--zm-btn-bg); border: 1px solid var(--zm-border); }
      .zm-points-pop { max-height: 240px; overflow-y: auto; min-width: 230px; }
      .zm-pt-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 1px 2px; }
      .zm-pt-row .zm-popover-item { flex: 1 1 auto; font-family: ui-monospace, SFMono-Regular, monospace; font-size: 11px; padding: 3px 6px; }
      .zm-pt-del { border: none; background: transparent; color: var(--zm-danger-fg); cursor: pointer; font-size: 12px; padding: 2px 5px; border-radius: 3px; }
      .zm-pt-del:hover { background: rgba(239, 68, 68, 0.18); }
      #${HUD_ID} .zm-row1 {
        display: flex; align-items: center; gap: 4px;
        flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none;
      }
      #${HUD_ID} .zm-row2 {
        display: flex; align-items: center; justify-content: flex-start; gap: 4px;
        border-top: 1px solid var(--zm-sep); padding-top: 4px; min-height: 22px;
        flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none;
        width: 0; min-width: 100%; box-sizing: border-box;
      }
      #${HUD_ID} .zm-btn.is-handle {
        cursor: grab; width: 24px; padding: 2.5px 0; text-align: center;
        color: var(--zm-fg-muted); font-weight: 700; letter-spacing: -0.5px;
      }
      #${HUD_ID} .zm-btn.is-help { width: 24px; padding: 2.5px 0; text-align: center; }
      #${HUD_ID} .zm-btn.is-area-btn { min-width: 84px; }
      #${HUD_ID} .zm-btn.is-cal-menu { min-width: 112px; }
      #${HUD_ID} .zm-btn.is-meas-menu { min-width: 106px; }
      #${HUD_ID} .zm-btn {
        border: 1px solid var(--zm-border-strong); background: var(--zm-btn-bg);
        color: var(--zm-fg); border-radius: 4px; padding: 2.5px 6px;
        cursor: pointer; font-size: 11px; line-height: 1.25;
        white-space: nowrap; flex-shrink: 0; box-sizing: border-box; text-align: center;
      }
      #${HUD_ID} .zm-btn:hover:not(:disabled) { background: var(--zm-btn-hover); }
      #${HUD_ID} .zm-btn:disabled, #${HUD_ID} .zm-btn.is-disabled { opacity: 0.42; cursor: default; }
      #${HUD_ID} .zm-btn.is-active { background: #2ea8e5; border-color: #0284c7; color: #ffffff; font-weight: 600; }
      #${HUD_ID} .zm-btn.is-next-step { background: rgba(46, 168, 229, 0.22); border-color: #2ea8e5; box-shadow: 0 0 0 1px rgba(46, 168, 229, 0.45); font-weight: 600; }
      #${HUD_ID} .zm-btn.is-step-done { border-color: rgba(34, 197, 94, 0.55); }
      #${HUD_ID} .zm-btn.is-save { background: rgba(95, 178, 54, 0.22); border-color: rgba(95, 178, 54, 0.72); min-width: 96px; }
      #${HUD_ID} .zm-btn.is-save.is-dirty { background: rgba(245, 158, 11, 0.28); border-color: rgba(245, 158, 11, 0.85); font-weight: 600; }
      #${HUD_ID} .zm-btn.is-save.is-saved-flash { background: rgba(34, 197, 94, 0.45); border-color: #22c55e; box-shadow: 0 0 0 2px rgba(34, 197, 94, 0.35); }
      #${HUD_ID} .zm-btn.is-danger { border-color: rgba(239, 68, 68, 0.45); color: var(--zm-danger-fg); }
      #${HUD_ID} .zm-btn.is-danger:hover:not(:disabled) { background: rgba(239, 68, 68, 0.24); border-color: rgba(239, 68, 68, 0.8); color: #ffffff; }
      #${HUD_ID} .zm-btn.is-danger.is-confirm-delete { background: #dc2626; border-color: #991b1b; color: #ffffff; font-weight: 600; }
      #${HUD_ID} .zm-btn.is-close-loop { background: rgba(34, 197, 94, 0.24); border-color: rgba(34, 197, 94, 0.85); min-width: 76px; }
      #${HUD_ID} .zm-btn.is-display { min-width: 78px; }
      #${HUD_ID} .zm-btn.is-display-marks { background: rgba(241, 152, 55, 0.26); border-color: rgba(241, 152, 55, 0.75); }
      #${HUD_ID} .zm-btn.is-display-off { background: rgba(148, 163, 184, 0.28); border-color: rgba(148, 163, 184, 0.75); }
      #${HUD_ID} .zm-btn.is-toggled-sky { background: rgba(56, 189, 248, 0.30); border-color: #38bdf8; }
      #${HUD_ID} .zm-btn.is-toggled-purple { background: rgba(168, 85, 247, 0.30); border-color: #a855f7; }
      #${HUD_ID} .zm-btn.is-toggled-green { background: rgba(34, 197, 94, 0.28); border-color: #22c55e; }
      #${HUD_ID} .zm-btn.is-toggled-amber { background: rgba(245, 158, 11, 0.30); border-color: #f59e0b; }
      #${HUD_ID} .zm-btn.is-store-warn { background: rgba(245, 158, 11, 0.30); border-color: #f59e0b; font-weight: 600; }
      #${HUD_ID} .zm-btn.is-store-error { background: rgba(239, 68, 68, 0.32); border-color: #dc2626; color: var(--zm-danger-fg); font-weight: 700; }
      #${HUD_ID} .zm-btn.is-yaxis { min-width: 30px; }
      #${HUD_ID} .zm-select {
        background: var(--zm-bg-elevated); color: var(--zm-fg); border: 1px solid var(--zm-border-strong);
        border-radius: 4px; padding: 2px 4px; font-size: 11px; cursor: pointer; flex-shrink: 0;
      }
      #${HUD_ID} .zm-select.is-plot { border-color: rgba(14, 165, 233, 0.5); width: 146px; }
      #${HUD_ID} .zm-select.is-series { width: auto; max-width: 116px; }
      #${HUD_ID} .zm-swatch {
        display: inline-block; width: 13px; height: 13px; border-radius: 50%; padding: 0;
        background: #2ea8e5; border: 1.5px solid var(--zm-border-strong); flex-shrink: 0;
        cursor: pointer; transition: transform 0.1s ease, box-shadow 0.1s ease;
      }
      #${HUD_ID} .zm-swatch:hover:not(:disabled) { transform: scale(1.15); box-shadow: 0 0 0 2px rgba(46, 168, 229, 0.35); }
      #${HUD_ID} .zm-swatch:disabled { opacity: 0.45; cursor: default; }
      .zm-color-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; padding: 4px 2px 6px; }
      .zm-color-chip {
        width: 22px; height: 22px; border-radius: 50%; padding: 0; cursor: pointer;
        border: 2px solid transparent; box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.2);
      }
      .zm-color-chip:hover { transform: scale(1.12); }
      .zm-color-chip.is-selected { border-color: var(--zm-fg); box-shadow: 0 0 0 1.5px var(--zm-bg); }
      .zm-color-hex-row { display: flex; align-items: center; gap: 4px; padding-top: 4px; border-top: 1px solid var(--zm-sep); }
      .zm-color-hex-row input {
        width: 78px; font-family: ui-monospace, SFMono-Regular, monospace; font-size: 11px;
        background: var(--zm-bg-elevated); color: var(--zm-fg);
        border: 1px solid var(--zm-border-strong); border-radius: 4px; padding: 2px 5px;
      }
      #${HUD_ID} .zm-sep {
        width: 1px; height: 15px; background: var(--zm-sep); margin: 0 1px; flex-shrink: 0;
      }
      #${HUD_ID} .zm-status {
        padding: 2px 6px; border-radius: 4px; background: var(--zm-status-bg);
        color: var(--zm-fg-muted); font-family: ui-monospace, SFMono-Regular, monospace; font-size: 10.5px;
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 150px; flex: 0 1 auto; min-width: 0;
      }
      #${HUD_ID} .zm-status.is-editable { cursor: pointer; }
      #${HUD_ID} .zm-status.is-editable:hover { background: var(--zm-btn-hover); color: var(--zm-fg); }
      #${HUD_ID} .zm-readout {
        padding: 2px 6px; border-radius: 4px; background: var(--zm-readout-bg);
        color: var(--zm-readout-fg); font-family: ui-monospace, SFMono-Regular, monospace; font-size: 10.5px;
        font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden;
        text-overflow: ellipsis; flex: 1 1 0; text-align: right; min-width: 90px;
      }
      .zm-popover {
        position: fixed; z-index: 99996; min-width: 165px; padding: 4px;
        border-radius: 7px; background: var(--zm-bg); color: var(--zm-fg);
        border: 1px solid var(--zm-border); box-shadow: var(--zm-shadow);
        font-family: system-ui, -apple-system, sans-serif; font-size: 12px;
        display: flex; flex-direction: column; gap: 2px;
      }
      .zm-popover-item {
        border: none; background: transparent; color: var(--zm-fg); text-align: left;
        padding: 5px 8px; border-radius: 4px; cursor: pointer; font-size: 11.5px;
      }
      .zm-popover-item:hover { background: rgba(46, 168, 229, 0.22); }
      .zm-popover-item.is-active { background: rgba(46, 168, 229, 0.36); font-weight: 600; }
      .zm-popover-sep { height: 1px; background: var(--zm-sep); margin: 3px 2px; }
      .zm-calib-pop {
        position: fixed; z-index: 99997; padding: 10px 12px; border-radius: 8px;
        background: var(--zm-bg); color: var(--zm-fg);
        border: 1px solid rgba(14, 165, 233, 0.5); box-shadow: var(--zm-shadow);
        font-family: system-ui, -apple-system, sans-serif; font-size: 12px; min-width: 260px;
      }
      .zm-calib-pop h4 { margin: 0 0 8px 0; font-size: 12.5px; color: var(--zm-readout-fg); }
      .zm-calib-grid { display: grid; grid-template-columns: auto 1fr; gap: 6px 8px; align-items: center; }
      .zm-calib-pop input, .zm-calib-pop select {
        background: var(--zm-bg-elevated); color: var(--zm-fg); border: 1px solid var(--zm-border-strong);
        border-radius: 4px; padding: 4px 6px; font-size: 12px; width: 100%; box-sizing: border-box;
      }
      .zm-calib-actions { display: flex; justify-content: flex-end; gap: 6px; margin-top: 10px; }
      .zm-loupe-wrap {
        position: fixed; z-index: 999998; pointer-events: none;
        display: none; flex-direction: column; align-items: center; gap: 4px;
      }
      .zm-loupe-lens {
        border-radius: 50%; overflow: hidden; border: 2px solid #38bdf8;
        box-shadow: var(--zm-shadow); background: var(--zm-bg-elevated);
      }
      .zm-loupe-readout {
        padding: 2px 6px; border-radius: 4px; background: var(--zm-bg);
        border: 1px solid rgba(56, 189, 248, 0.65); color: var(--zm-readout-fg);
        font-family: ui-monospace, SFMono-Regular, monospace; font-size: 10.5px;
        font-variant-numeric: tabular-nums; white-space: nowrap;
      }
      .zm-cursor-tag {
        position: fixed; z-index: 999997; pointer-events: none; display: none;
        padding: 1px 5px; border-radius: 4px;
        background: rgba(15, 23, 42, 0.86); color: #f8fafc;
        border: 1px solid rgba(56, 189, 248, 0.65);
        font-family: system-ui, -apple-system, sans-serif; font-size: 10px; font-weight: 600;
        white-space: nowrap; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25);
      }
    `;
    (doc.head || doc.documentElement).appendChild(style);
  },

  clearViewerSelection(session) {
    try {
      session.viewerWin?.getSelection?.()?.removeAllRanges?.();
    } catch (_) {
      // Ignore
    }
    try {
      const pv = this.getRawPdfView?.(session);
      if (pv) {
        if (typeof pv.clearSelection === "function") {
          pv.clearSelection();
        } else if (typeof pv._setSelectionRanges === "function") {
          pv._setSelectionRanges();
        }
        pv._render?.();
      }
    } catch (_) {
      // Ignore
    }
  },

  setRulerActive(session, active) {
    session.active = Boolean(active);
    session.draft = null;
    session.cKeyHeld = false;

    this.ensureActiveStyle(session);

    if (session.toolbarBtn) {
      session.toolbarBtn.style.outline = session.active
        ? "2px solid #2ea8e5"
        : "";
      session.toolbarBtn.style.backgroundColor = session.active
        ? "rgba(46, 168, 229, 0.16)"
        : "";
    }

    if (session.active) {
      if (this.shouldBlockPdfTextSelection(session)) this.clearViewerSelection(session);
      this.ensureHUD(session);
      session.hudEl.style.display = "flex";
      this.applyHudPosition(session);
      const win = session.viewerWin || Zotero.getMainWindow?.();
      if (typeof win?.requestAnimationFrame === "function") {
        win.requestAnimationFrame(() => this.applyHudPosition(session));
      }
    } else {
      this.closeHudPopover(session);
      this.closeCursorMenu(session);
      this.closeCalibrationPopover(session);
      this.hideLoupe(session);
      this.hideToolCursorBadge?.(session);
      if (session.hudEl) session.hudEl.style.display = "none";
    }

    this.syncPageOverlays(session, { forceRender: true });
    this.updateHUD(session);
  },

  closeHudPopover(session) {
    if (session?.hudPopoverAnchor) {
      session.hudPopoverAnchor.setAttribute("aria-expanded", "false");
      session.hudPopoverAnchor = null;
    }
    if (session?.hudPopoverEl) {
      try { session.hudPopoverEl.remove(); } catch (_) {}
      this.injectedElements.delete(session.hudPopoverEl);
      session.hudPopoverEl = null;
    }
    if (session?.hudPopoverDismiss) {
      try { session.viewerDoc?.removeEventListener("pointerdown", session.hudPopoverDismiss, true); } catch (_) {}
      session.hudPopoverDismiss = null;
    }
    if (session?.hoveredMeas) {
      const pIdx = session.hoveredMeas.pageIndex;
      session.hoveredMeas = null;
      if (pIdx != null) this.renderPageOverlay(session, pIdx, { draftOnly: true });
    }
    this.syncInteractionState(session);
  },

  ensureHUD(session) {
    if (session.hudEl && session.hudEl.isConnected) return;

    const doc = session.viewerDoc;
    const hud = doc.createElement("div");
    hud.id = HUD_ID;
    if (session.hudCollapsed !== false) {
      session.hudCollapsed = true;
      hud.classList.add("is-collapsed");
    }

    const row1 = doc.createElement("div");
    row1.className = "zm-row1";
    const row2 = doc.createElement("div");
    row2.className = "zm-row2";

    const mkBtn = (label, title, onClick, extraClass = "") => {
      const b = doc.createElement("button");
      b.type = "button";
      b.className = "zm-btn" + (extraClass ? " " + extraClass : "");
      b.textContent = label;
      b.title = title;
      b.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        try { b.blur(); session.viewerWin?.focus?.(); } catch (_) {}
        onClick(b);
      });
      return b;
    };

    const mkSep = () => {
      const s = doc.createElement("span");
      s.className = "zm-sep zm-collapsible";
      return s;
    };

    const collapseBtn = doc.createElement("button");
    collapseBtn.type = "button";
    collapseBtn.className = "zm-btn is-handle";
    collapseBtn.textContent = session.hudCollapsed ? "⋮▸" : "⋮▾";
    collapseBtn.title = "Click to collapse/expand (M) • Drag to move • Right-click or Shift+click to recenter";
    collapseBtn.setAttribute("aria-label", "Collapse, expand, or drag ZotMeasure toolbar");
    collapseBtn.setAttribute("aria-expanded", String(!session.hudCollapsed));
    const toggleCollapse = () => this.toggleHudCollapsed(session);
    this.makeHudDraggable(hud, collapseBtn, doc, session, toggleCollapse);
    row1.appendChild(collapseBtn);

    const cfgKeys = this.getConfig();
    const closeKey = String(cfgKeys.hotkeyClose || "e").toUpperCase();
    const displayKey = String(cfgKeys.hotkeyDisplay || "h").toUpperCase();

    const hints = {
      select: "Select/Edit (S): Drag vertices, calibration handles, or plot corners; Arrow keys nudge; Del removes",
      area: "Step 1 (A): Click 2 opposite corners around a plot to create a new Plot Area",
      scale: "Step 2 (B): Click 2 points of a known length to calibrate a Scale Bar",
      calibX: "Step 2 (X): Click 2 known ticks on the X-axis (Linear / Log10 / ln)",
      calibY: "Step 2 (Y): Click 2 known ticks on the Y-axis (Linear / Log10 / ln)",
      line: "Line (L): Measure distance, ΔX, ΔY, and angle (Hold Shift to snap angle)",
      polyline: `Polyline (O): Multi-point curve/polygon; click start dot or hold ${closeKey} for area; Enter/dbl-click for open`,
      point: "Point (P): Read calibrated point coordinates (adds to active series)",
      angle: "Angle (N): Click 3 points (P1 → Vertex → P2) to measure interior angle",
      circle: "Circle (C): Click 3 points along a circle to fit center, radius, circumference & area"
    };

    const mkAlwaysSep = () => {
      const s = doc.createElement("span");
      s.className = "zm-sep-always";
      return s;
    };

    // Row 1 — Unified Workflow & I/O (identical order & width in collapsed & extended views)
    const plotAreaBtn = mkBtn("Plot Area [1]", `${hints.area} (1 or A)`, () => {
      this.selectTool(session, "area");
    }, "is-area-btn");
    row1.appendChild(plotAreaBtn);

    const plotSelect = doc.createElement("select");
    plotSelect.className = "zm-select is-plot";
    plotSelect.title = "Active Plot (double-click to rename)";
    plotSelect.setAttribute("aria-label", "Active Plot");
    let lastPlotSelectDown = 0;
    const triggerInlineRename = () => {
      const activePlot = this.getActivePlot(session);
      if (!activePlot) return false;
      this.openInlinePlotRename(session, activePlot, plotSelect);
      return true;
    };
    plotSelect.addEventListener("pointerdown", (ev) => {
      if (ev.button !== 0) return;
      const now = Date.now();
      if (now - lastPlotSelectDown <= 400 && triggerInlineRename()) {
        lastPlotSelectDown = 0;
        ev.preventDefault();
        ev.stopPropagation();
        return;
      }
      lastPlotSelectDown = now;
    });
    plotSelect.addEventListener("dblclick", (ev) => {
      if (triggerInlineRename()) {
        ev.preventDefault();
        ev.stopPropagation();
      }
    });
    plotSelect.addEventListener("change", () => {
      const val = plotSelect.value;
      if (val === "__empty__" || val === "__none__") return;
      if (val === "__new__") {
        this.selectTool(session, "area");
        return;
      }
      const id = parseInt(val, 10);
      const found = session.plots.find((p) => p.id === id);
      if (found) {
        session.activePlotId = found.id;
        session.draft = null;
        if (session.tool === "area") {
          const nextPlot = this.getActivePlot(session);
          session.tool = this.hasAnyCalibration(nextPlot?.calibration) ? "line" : null;
        }
        this.renderAllOverlays(session);
        this.updateHUD(session, `Switched to ${found.label}`);
        this.scrollToPlot(session, found);
      }
    });
    row1.appendChild(plotSelect);
    row1.appendChild(mkAlwaysSep());

    const ensurePlotForMenu = () => {
      if (session.tool === "area") {
        session.tool = null;
        session.draft = null;
      }
      let active = this.getActivePlot(session);
      if (!active && session.plots.length === 1) {
        session.activePlotId = session.plots[0].id;
        active = session.plots[0];
        this.renderAllOverlays(session);
      }
      if (!active) {
        this.updateHUD(
          session,
          session.plots.length
            ? "Select a plot from the dropdown or click inside one first"
            : "Select a Plot Area first (click 2 corners)"
        );
        return false;
      }
      return true;
    };

    const calBtn = mkBtn("Calibrate [2]", "Show calibration options (2)", (btn) => {
      if (!ensurePlotForMenu()) return;
      this.toggleCursorMenu(session, "calibrate", btn);
    }, "is-cal-menu");
    calBtn.setAttribute("aria-haspopup", "menu");
    calBtn.setAttribute("aria-expanded", "false");
    row1.appendChild(calBtn);

    const measBtn = mkBtn("Measure [3]", "Show measurement tools (3)", (btn) => {
      if (!ensurePlotForMenu()) return;
      this.toggleCursorMenu(session, "measure", btn);
    }, "is-meas-menu");
    measBtn.setAttribute("aria-haspopup", "menu");
    measBtn.setAttribute("aria-expanded", "false");
    row1.appendChild(measBtn);

    row1.appendChild(mkAlwaysSep());

    const savePlotBtn = mkBtn("Save [4]", "Save active plot to Zotero (4)", () => this.saveActivePlotToZotero(session.reader), "is-save");
    row1.appendChild(savePlotBtn);

    const importBtn = mkBtn("Import [5]", "Import saved plots from Zotero (5)", () => this.importPlotsFromZotero(session.reader, { showToast: true }));
    row1.appendChild(importBtn);

    const exportMenuBtn = mkBtn("Export [6]", "Copy & Export Measurements: TSV, CSV, Markdown, JSON, SVG, PNG, Batch (6)", (btn) => {
      this.toggleCursorMenu(session, "export", btn, { anchorMode: "anchor" });
    });
    exportMenuBtn.setAttribute("aria-haspopup", "menu");
    exportMenuBtn.setAttribute("aria-expanded", "false");
    row1.appendChild(exportMenuBtn);

    row1.appendChild(mkAlwaysSep());

    const delPlotBtn = mkBtn("Delete Plot", "Click twice to delete active plot (Ctrl+Z to undo)", () => {
      const plot = this.getActivePlot(session);
      if (!plot) {
        this.showToast("No active plot to delete.", 2000);
        return;
      }
      if (session._delConfirmPlotId === plot.id) {
        this.resetDeletePlotConfirm(session);
        this.deleteActivePlot(session.reader);
        return;
      }
      this.armDeletePlotConfirm(session, plot);
    }, "is-danger");
    row1.appendChild(delPlotBtn);

    const exitBtn = mkBtn("×", "Exit ZotMeasure Mode (Alt+Shift+M, or Esc when no tool selected)", () => this.setRulerActive(session, false));
    exitBtn.setAttribute("aria-label", "Exit ZotMeasure Mode");
    row1.appendChild(exitBtn);

    // Row 2 — Actions, View Menu, Contextual Controls & Compact Readout (extended view only)
    const helpBtn = mkBtn("?", "Keyboard shortcuts (?)", () => this.toggleShortcutsHelpMenu(session), "is-help");
    helpBtn.setAttribute("aria-label", "Keyboard shortcuts");
    row2.appendChild(helpBtn);
    row2.appendChild(mkSep());

    row2.appendChild(mkBtn("Undo", "Undo (Ctrl+Z)", () => this.undoLast(session.reader)));
    row2.appendChild(mkBtn("Redo", "Redo (Ctrl+Y)", () => this.redoLast(session.reader)));
    row2.appendChild(mkSep());

    const displayBtn = mkBtn("Show: Smart", `Cycle display: Smart → All → Marks → Off (${displayKey})`, () => this.cycleDisplayMode(session.reader), "is-display");
    this.setBtnHotkeyLabel(doc, displayBtn, "Show: Smart", displayKey);
    row2.appendChild(displayBtn);

    const viewMenuBtn = mkBtn("View ▾", "Loupe (Z), Guides (G), Curve Snap (F), Regression (R), and reset position", (btn) => {
      this.toggleViewMenu(session, btn);
    });
    viewMenuBtn.setAttribute("aria-haspopup", "menu");
    viewMenuBtn.setAttribute("aria-expanded", "false");
    row2.appendChild(viewMenuBtn);

    // Contextual: Point Series cluster (shown when Point tool active, points exist, or >1 series)
    const seriesGroup = doc.createElement("span");
    seriesGroup.className = "zm-ctx-group zm-ctx-hidden";
    const seriesSep = mkSep();
    seriesGroup.appendChild(seriesSep);

    const seriesSwatch = doc.createElement("button");
    seriesSwatch.type = "button";
    seriesSwatch.className = "zm-swatch";
    seriesSwatch.title = "Click to change active series color";
    seriesSwatch.setAttribute("aria-label", "Change active point series color");
    seriesSwatch.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      this.openSeriesColorPicker(session, seriesSwatch);
    });
    seriesGroup.appendChild(seriesSwatch);

    const seriesSelect = doc.createElement("select");
    seriesSelect.className = "zm-select is-series";
    seriesSelect.title = "Active Point Series (double-click to rename)";
    seriesSelect.setAttribute("aria-label", "Active Point Series");
    let lastSeriesSelectDown = 0;
    const triggerSeriesRename = () => {
      const plot = this.getActivePlot(session);
      if (!plot) return false;
      const series = this.getActiveSeries(plot, this.getConfig());
      if (!series) return false;
      this.openInlineSeriesRename(session, plot, series, seriesSelect);
      return true;
    };
    seriesSelect.addEventListener("pointerdown", (ev) => {
      if (ev.button !== 0) return;
      const now = Date.now();
      if (now - lastSeriesSelectDown <= 400 && triggerSeriesRename()) {
        lastSeriesSelectDown = 0;
        ev.preventDefault();
        ev.stopPropagation();
        return;
      }
      lastSeriesSelectDown = now;
    });
    seriesSelect.addEventListener("dblclick", (ev) => {
      if (triggerSeriesRename()) {
        ev.preventDefault();
        ev.stopPropagation();
      }
    });
    seriesSelect.addEventListener("change", () => {
      const plot = this.getActivePlot(session);
      if (!plot) return;
      const val = seriesSelect.value;
      if (val === "__new_series__") {
        this.createNewPointSeries(session.reader);
        return;
      }
      const sid = parseInt(val, 10);
      this.ensurePlotSeries(plot);
      const found = plot.series.find((s) => s.id === sid);
      if (found) {
        plot.activeSeriesId = found.id;
        session.tool = "point";
        session.draft = null;
        this.renderAllOverlays(session);
        this.updateHUD(session, `Series: ${found.name} (Point tool)`);
      }
    });
    seriesGroup.appendChild(seriesSelect);

    const pointsBtn = mkBtn("Pts ▾", "View, select, clear, or delete points in active series", (btn) => {
      this.openPointsPopover(session, btn);
    });
    pointsBtn.setAttribute("aria-haspopup", "menu");
    pointsBtn.setAttribute("aria-expanded", "false");
    pointsBtn.setAttribute("aria-label", "Active series point list");
    seriesGroup.appendChild(pointsBtn);
    row2.appendChild(seriesGroup);

    // Contextual: Y1/Y2 toggle (shown only when y2Axis is calibrated)
    const yAxisBtn = mkBtn("Y1", "Toggle active binding between Y1 and Secondary Y2 axis", () => this.toggleActiveYAxis(session.reader), "is-yaxis zm-ctx-hidden");
    row2.appendChild(yAxisBtn);

    // Contextual: Close Loop button (shown only during polyline draft with >=3 pts)
    const closeLoopBtn = mkBtn(
      "Close Loop",
      `Close active polyline into a loop and compute area (hold ${closeKey} + click)`,
      () => this.finishPolylineDraft(session, true),
      "is-close-loop zm-ctx-hidden"
    );
    this.setBtnHotkeyLabel(doc, closeLoopBtn, "Close Loop", closeKey);
    row2.appendChild(closeLoopBtn);

    // Contextual: Sync Sample active indicator
    const syncBadgeBtn = mkBtn("Sync ON", "Sync Sample is active — click to turn OFF", () => {
      this.toggleSyncSample(session.reader);
    }, "is-toggled-sky zm-ctx-hidden");
    row2.appendChild(syncBadgeBtn);

    // Contextual: Store health warning/repair button
    const storeHealthBtn = mkBtn("Store !", "Data note health warning — click to inspect or repair", (btn) => {
      this.openStoreHealthMenu(session, btn);
    }, "zm-ctx-hidden");
    storeHealthBtn.setAttribute("aria-haspopup", "menu");
    storeHealthBtn.setAttribute("aria-expanded", "false");
    row2.appendChild(storeHealthBtn);

    // Compact status & live readout
    const statusPill = doc.createElement("span");
    statusPill.className = "zm-status";
    statusPill.textContent = "Step 1: Select a Plot Area";
    statusPill.addEventListener("click", (ev) => {
      const activePlot = this.getActivePlot(session);
      if (!activePlot || (!this.hasAnyCalibration(activePlot.calibration) && !activePlot.axisLinks)) return;
      ev.preventDefault();
      ev.stopPropagation();
      this.openEditCalibrationMenu(session, statusPill);
    });
    row2.appendChild(statusPill);

    const readoutPill = doc.createElement("span");
    readoutPill.className = "zm-readout";
    readoutPill.textContent = "Click 2 corners around a plot";
    row2.appendChild(readoutPill);

    hud.appendChild(row1);
    hud.appendChild(row2);
    doc.body.appendChild(hud);
    session.hudEl = hud;
    session._toolHints = hints;
    try {
      const br = this.PREF_BRANCH || "extensions.zotMeasure.";
      const rawLeft = Zotero.Prefs.get(br + "hudLeft", true);
      const rawTop = Zotero.Prefs.get(br + "hudTop", true);
      session.hudPos = this.parseSavedHudPos(rawLeft, rawTop);
    } catch (_) {
      session.hudPos = null;
    }
    this.applyHudPosition(session);
    this.attachHudResizeHandlers(session);
    session.hudRefs = {
      collapseBtn,
      plotSelect,
      plotAreaBtn,
      calBtn,
      measBtn,
      savePlotBtn,
      importBtn,
      exportMenuBtn,
      delPlotBtn,
      displayBtn,
      viewMenuBtn,
      helpBtn,
      seriesGroup,
      seriesSwatch,
      seriesSelect,
      pointsBtn,
      yAxisBtn,
      closeLoopBtn,
      syncBadgeBtn,
      storeHealthBtn,
      statusPill,
      readoutPill
    };
    this.injectedElements.add(hud);
  },

  parseSavedHudPos(rawLeft, rawTop) {
    const ls = String(rawLeft ?? "").trim();
    const ts = String(rawTop ?? "").trim();
    if (!ls || !ts) return null;
    const clamp01 = (v) => Math.max(0, Math.min(1, v));
    if (ls.startsWith("r:") && ts.startsWith("r:")) {
      const relX = parseFloat(ls.slice(2));
      const relY = parseFloat(ts.slice(2));
      if (Number.isFinite(relX) && Number.isFinite(relY)) {
        return { mode: "rel", relX: clamp01(relX), relY: clamp01(relY) };
      }
      return null;
    }
    const left = parseFloat(ls);
    const top = parseFloat(ts);
    if (Number.isFinite(left) && Number.isFinite(top)) {
      return { mode: "px", left, top };
    }
    return null;
  },

  applyHudPosition(session) {
    const hud = session?.hudEl;
    const doc = session?.viewerDoc;
    if (!hud || !doc) return;
    const margin = 4;
    const vw = doc.documentElement.clientWidth || 1000;
    const vh = doc.documentElement.clientHeight || 800;
    const hudW = hud.offsetWidth || 0;
    const hudH = hud.offsetHeight || 0;
    const maxLeft = Math.max(margin, vw - hudW - margin);
    const maxTop = Math.max(margin, vh - hudH - margin);

    if (!session.hudPos) {
      hud.style.left = "50%";
      hud.style.transform = "translateX(-50%)";
      hud.style.top = `${Math.max(margin, Math.min(maxTop, 8))}px`;
      return;
    }

    let rawLeft;
    let rawTop;
    if (session.hudPos.mode === "rel") {
      rawLeft = margin + session.hudPos.relX * Math.max(0, vw - hudW - margin * 2);
      rawTop = margin + session.hudPos.relY * Math.max(0, vh - hudH - margin * 2);
    } else {
      rawLeft = Number(session.hudPos.left) || 0;
      rawTop = Number(session.hudPos.top) || 0;
    }
    const left = Math.max(margin, Math.min(maxLeft, Math.round(rawLeft)));
    const top = Math.max(margin, Math.min(maxTop, Math.round(rawTop)));
    hud.style.transform = "none";
    hud.style.left = `${left}px`;
    hud.style.top = `${top}px`;
  },

  resetHudPosition(session) {
    if (!session) return;
    session.hudPos = null;
    try {
      const br = this.PREF_BRANCH || "extensions.zotMeasure.";
      Zotero.Prefs.set(br + "hudLeft", "", true);
      Zotero.Prefs.set(br + "hudTop", "", true);
    } catch (_) {}
    this.applyHudPosition(session);
    if (session.cursorMenuEl) this.repositionOpenCursorMenu(session);
    this.updateHUD(session, "Toolbar recentered");
  },

  attachHudResizeHandlers(session) {
    if (session._hudResizeCleanup) {
      try { session._hudResizeCleanup(); } catch (_) {}
      session._hudResizeCleanup = null;
    }
    const doc = session?.viewerDoc;
    const win = session?.viewerWin;
    const hud = session?.hudEl;
    if (!doc || !hud) return;

    const onResize = () => {
      if (!session.hudEl?.isConnected) return;
      this.applyHudPosition(session);
      if (session.cursorMenuEl) this.repositionOpenCursorMenu(session);
    };
    win?.addEventListener?.("resize", onResize);
    win?.visualViewport?.addEventListener?.("resize", onResize);

    let ro = null;
    const RO = Zotero.getMainWindow?.()?.ResizeObserver || win?.ResizeObserver;
    if (typeof RO === "function") {
      try {
        const roWin = Zotero.getMainWindow?.()?.ResizeObserver ? Zotero.getMainWindow() : win;
        const cb = roWin === Zotero.getMainWindow?.()
          ? onResize
          : this.exportCallbackForObject(onResize, RO, roWin);
        ro = new RO(cb);
        ro.observe(doc.documentElement);
        ro.observe(hud);
      } catch (_) {
        ro = null;
      }
    }

    session._hudResizeCleanup = () => {
      try { win?.removeEventListener?.("resize", onResize); } catch (_) {}
      try { win?.visualViewport?.removeEventListener?.("resize", onResize); } catch (_) {}
      try { ro?.disconnect?.(); } catch (_) {}
    };
  },

  makeHudDraggable(hud, handle, doc, session, onToggleCollapse = null) {
    let suppressClick = false;
    handle.addEventListener("contextmenu", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      this.resetHudPosition(session);
    });
    handle.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      try { handle.blur(); session.viewerWin?.focus?.(); } catch (_) {}
      if (suppressClick) {
        suppressClick = false;
        return;
      }
      if (ev.shiftKey) {
        this.resetHudPosition(session);
        return;
      }
      if (typeof onToggleCollapse === "function") onToggleCollapse();
    });
    handle.addEventListener("pointerdown", (ev) => {
      if (ev.button !== 0) return;
      ev.preventDefault();
      const pointerId = ev.pointerId;
      try { handle.setPointerCapture?.(pointerId); } catch (_) {}
      const rect = hud.getBoundingClientRect();
      const startX = ev.clientX;
      const startY = ev.clientY;
      const origLeft = rect.left;
      const origTop = rect.top;
      let dragging = false;
      let ended = false;
      const margin = 4;

      const onMove = (mev) => {
        if (ended) return;
        const dx = mev.clientX - startX;
        const dy = mev.clientY - startY;
        if (!dragging) {
          if (Math.hypot(dx, dy) < 4) return;
          dragging = true;
          suppressClick = true;
          handle.style.cursor = "grabbing";
          hud.style.transform = "none";
        }
        const vw = doc.documentElement.clientWidth || 1000;
        const vh = doc.documentElement.clientHeight || 800;
        const hudW = hud.offsetWidth || rect.width;
        const hudH = hud.offsetHeight || rect.height;
        const maxLeft = Math.max(margin, vw - hudW - margin);
        const maxTop = Math.max(margin, vh - hudH - margin);
        const nx = Math.max(margin, Math.min(maxLeft, Math.round(origLeft + dx)));
        const ny = Math.max(margin, Math.min(maxTop, Math.round(origTop + dy)));
        hud.style.left = `${nx}px`;
        hud.style.top = `${ny}px`;
        if (session.cursorMenuEl) this.repositionOpenCursorMenu(session);
      };
      const onUp = () => {
        if (ended) return;
        ended = true;
        try { handle.releasePointerCapture?.(pointerId); } catch (_) {}
        handle.style.cursor = "grab";
        if (dragging) {
          const r = hud.getBoundingClientRect();
          const vw = doc.documentElement.clientWidth || 1000;
          const vh = doc.documentElement.clientHeight || 800;
          const travelX = Math.max(1, vw - (hud.offsetWidth || r.width) - margin * 2);
          const travelY = Math.max(1, vh - (hud.offsetHeight || r.height) - margin * 2);
          const relX = Math.max(0, Math.min(1, (r.left - margin) / travelX));
          const relY = Math.max(0, Math.min(1, (r.top - margin) / travelY));
          session.hudPos = { mode: "rel", relX, relY };
          try {
            const br = this.PREF_BRANCH || "extensions.zotMeasure.";
            Zotero.Prefs.set(br + "hudLeft", `r:${relX.toFixed(4)}`, true);
            Zotero.Prefs.set(br + "hudTop", `r:${relY.toFixed(4)}`, true);
          } catch (_) {}
        }
        handle.removeEventListener("pointermove", onMove, true);
        handle.removeEventListener("pointerup", onUp, true);
        handle.removeEventListener("pointercancel", onUp, true);
        doc.removeEventListener("pointermove", onMove, true);
        doc.removeEventListener("pointerup", onUp, true);
        doc.removeEventListener("pointercancel", onUp, true);
        session.viewerWin?.removeEventListener?.("blur", onUp, true);
      };
      handle.addEventListener("pointermove", onMove, true);
      handle.addEventListener("pointerup", onUp, true);
      handle.addEventListener("pointercancel", onUp, true);
      doc.addEventListener("pointermove", onMove, true);
      doc.addEventListener("pointerup", onUp, true);
      doc.addEventListener("pointercancel", onUp, true);
      session.viewerWin?.addEventListener?.("blur", onUp, true);
    });
  },

  syncSelectOptions(sel, doc, sig, options) {
    if (sel._zmSig === sig) return;
    while (sel.firstChild) sel.removeChild(sel.firstChild);
    for (const [value, text] of options) {
      const opt = doc.createElement("option");
      opt.value = value;
      opt.textContent = text;
      sel.appendChild(opt);
    }
    sel._zmSig = sig;
  },

  syncPlotSelector(session) {
    const sel = session?.hudRefs?.plotSelect;
    if (!sel) return;
    const doc = session.viewerDoc;

    if (!session.plots.length) {
      this.syncSelectOptions(sel, doc, "__empty__", [
        ["__empty__", "undefined"],
        ["__new__", "+ New Plot Area…"]
      ]);
      sel.value = "__empty__";
      return;
    }

    const hasActive = session.activePlotId != null && session.plots.some((p) => p.id === session.activePlotId);
    const sig =
      `${hasActive ? 1 : 0}\u001f` +
      session.plots
        .map((p) => `${p.id}\u001f${p.label}\u001f${p.pageIndex}\u001f${p.measurements.length}\u001f${p.dirty ? 1 : 0}`)
        .join("\n");
    const options = [
      ...(hasActive ? [] : [["__none__", "unselected"]]),
      ...session.plots.map((p) => [
        String(p.id),
        `${p.label} (p.${p.pageIndex + 1}, ${p.measurements.length}m)${p.dirty ? "*" : ""}`
      ]),
      ["__new__", "+ New Plot Area…"]
    ];
    this.syncSelectOptions(sel, doc, sig, options);
    sel.value = hasActive ? String(session.activePlotId) : "__none__";
  },

  syncSeriesSelector(session) {
    const sel = session?.hudRefs?.seriesSelect;
    const swatch = session?.hudRefs?.seriesSwatch;
    if (!sel) return;
    const doc = session.viewerDoc;

    const plot = this.getActivePlot(session);
    if (!plot) {
      this.syncSelectOptions(sel, doc, "__none__", [["", "No series"]]);
      sel.disabled = true;
      sel.style.opacity = "0.45";
      if (swatch) {
        swatch.style.background = "#64748b";
        swatch.disabled = true;
      }
      return;
    }

    const config = this.getConfig();
    this.ensurePlotSeries(plot, config);
    sel.disabled = false;
    sel.style.opacity = "1";
    if (swatch) swatch.disabled = false;

    const defaultSid = plot.series[0].id;
    const ptCounts = new Map();
    for (const m of plot.measurements) {
      if (m.type === "point") {
        const sid = Number(m.seriesId) || defaultSid;
        ptCounts.set(sid, (ptCounts.get(sid) || 0) + 1);
      }
    }

    const sig =
      `${plot.id}\n` +
      plot.series.map((s) => `${s.id}\u001f${s.name}\u001f${ptCounts.get(s.id) || 0}`).join("\n");
    const options = [
      ...plot.series.map((s) => {
        const ptCount = ptCounts.get(s.id) || 0;
        return [String(s.id), `${s.name} (${ptCount} pt${ptCount === 1 ? "" : "s"})`];
      }),
      ["__new_series__", "+ New Point Series…"]
    ];
    this.syncSelectOptions(sel, doc, sig, options);

    const activeSeries = this.getActiveSeries(plot, config);
    sel.value = String(activeSeries.id);
    if (swatch) swatch.style.background = activeSeries.color;
  },

  setReadout(session, text) {
    if (text == null) return;
    if (session?.hudRefs?.readoutPill) session.hudRefs.readoutPill.textContent = text;
  },

  setBtnHotkeyLabel(doc, btn, label, keyChar) {
    if (!doc || !btn) return;
    while (btn.firstChild) btn.removeChild(btn.firstChild);
    const k = String(keyChar || "").trim();
    if (!k) {
      btn.textContent = label;
      return;
    }
    const idx = label.toLowerCase().indexOf(k.toLowerCase());
    if (idx === -1) {
      btn.textContent = `${label} [${k.toUpperCase()}]`;
      return;
    }
    if (idx > 0) btn.appendChild(doc.createTextNode(label.slice(0, idx)));
    const u = doc.createElement("u");
    u.textContent = label.slice(idx, idx + k.length);
    btn.appendChild(u);
    if (idx + k.length < label.length) btn.appendChild(doc.createTextNode(label.slice(idx + k.length)));
  },

  closeCursorMenu(session) {
    if (session?._cursorMenuAnchor) {
      try { session._cursorMenuAnchor.setAttribute?.("aria-expanded", "false"); } catch (_) {}
      session._cursorMenuAnchor = null;
    }
    if (session?._cursorMenuDismiss) {
      try { session._cursorMenuDismiss(); } catch (_) {}
      session._cursorMenuDismiss = null;
    }
    if (session?.cursorMenuEl) {
      try { session.cursorMenuEl.remove(); } catch (_) {}
      this.injectedElements.delete(session.cursorMenuEl);
      session.cursorMenuEl = null;
    }
    session.cursorMenuMode = null;
    session._cursorMenuHotkeys = null;
    session._cursorMenuAnchorMode = null;
  },

  repositionOpenCursorMenu(session) {
    if (!session?.cursorMenuEl) return;
    const anchorMode = session._cursorMenuAnchorMode || "plot";
    const anchorBtn = session._cursorMenuAnchor;
    const plotRect = anchorMode === "plot" ? this.getPlotViewportRect(session, this.getActivePlot(session)) : null;
    if (anchorMode === "center") {
      this.positionCursorMenu(session, 0, 0, null, "center");
    } else if (plotRect) {
      this.positionCursorMenu(session, 0, 0, plotRect, "plot");
    } else if (anchorBtn?.getBoundingClientRect) {
      const r = anchorBtn.getBoundingClientRect();
      this.positionCursorMenu(session, r.left, r.bottom + 6, null, "anchor");
    } else {
      this.positionCursorMenu(session, 0, 0, null, "center");
    }
  },

  getPlotViewportRect(session, plot) {
    const doc = session?.viewerDoc;
    if (!doc || !plot || !Array.isArray(plot.rectPdf) || plot.rectPdf.length < 4) return null;
    const pageNumber = (Number(plot.pageIndex) || 0) + 1;
    const pageEl = doc.querySelector(`#viewer .page[data-page-number="${pageNumber}"]`);
    if (!pageEl?.getBoundingClientRect) return null;
    const pageRect = pageEl.getBoundingClientRect();
    if (!pageRect.width || !pageRect.height) return null;
    const metrics = this.getPageMetrics(session, plot.pageIndex, pageEl);
    const toLocal = (pdfPt) => {
      if (metrics?.viewport && typeof metrics.viewport.convertToViewportPoint === "function") {
        const vp = metrics.viewport.convertToViewportPoint(pdfPt[0], pdfPt[1]);
        if (vp && Number.isFinite(vp[0]) && Number.isFinite(vp[1])) {
          const sx = pageEl.offsetWidth ? pageRect.width / pageEl.offsetWidth : 1;
          const sy = pageEl.offsetHeight ? pageRect.height / pageEl.offsetHeight : 1;
          return [pageRect.left + vp[0] * sx, pageRect.top + vp[1] * sy];
        }
      }
      if (metrics?.pageWidth && metrics?.pageHeight) {
        const sp = this.pdfToSvgPoint(session, plot.pageIndex, pageEl, pdfPt);
        return [
          pageRect.left + sp[0] * (pageRect.width / metrics.pageWidth),
          pageRect.top + sp[1] * (pageRect.height / metrics.pageHeight)
        ];
      }
      return null;
    };
    const p1 = toLocal([plot.rectPdf[0], plot.rectPdf[1]]);
    const p2 = toLocal([plot.rectPdf[2], plot.rectPdf[3]]);
    if (!p1 || !p2) return null;
    return {
      left: Math.min(p1[0], p2[0]),
      top: Math.min(p1[1], p2[1]),
      right: Math.max(p1[0], p2[0]),
      bottom: Math.max(p1[1], p2[1])
    };
  },

  positionCursorMenu(session, clientX, clientY, plotRect = null, anchorMode = "plot") {
    const pop = session?.cursorMenuEl;
    const doc = session?.viewerDoc;
    if (!pop || !doc) return;
    const popW = pop.offsetWidth || 148;
    const popH = pop.offsetHeight || 180;
    const vw = doc.documentElement.clientWidth || 1000;
    const vh = doc.documentElement.clientHeight || 800;
    const gap = 10;
    const hudRect = session.hudEl?.getBoundingClientRect?.();
    const minTop = hudRect ? Math.max(8, Math.round(hudRect.bottom + 8)) : 8;

    let left;
    let top;
    if (anchorMode === "center") {
      left = Math.max(8, Math.round((vw - popW) / 2));
      top = Math.max(8, Math.min(vh - popH - 8, minTop));
    } else if (plotRect && anchorMode === "plot") {
      if (plotRect.right + gap + popW <= vw - 8) {
        left = Math.round(plotRect.right + gap);
      } else if (plotRect.left - gap - popW >= 8) {
        left = Math.round(plotRect.left - gap - popW);
      } else {
        left = Math.max(8, vw - popW - 8);
      }
      top = Math.max(minTop, Math.min(vh - popH - 8, Math.round(plotRect.top)));
    } else {
      left = Math.max(8, Math.min(vw - popW - 8, Math.round(clientX)));
      top = Math.max(8, Math.min(vh - popH - 8, Math.round(clientY)));
    }
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
  },

  flashSaveButton(session) {
    const btn = session?.hudRefs?.savePlotBtn;
    if (!btn) return;
    btn.classList.add("is-saved-flash");
    const win = session.viewerWin || Zotero.getMainWindow();
    if (typeof win?.setTimeout === "function") {
      win.setTimeout(() => btn.classList.remove("is-saved-flash"), 900);
    }
  },

  openCursorMenuByShortcut(session, mode) {
    if (!session) return;
    if (mode === "calibrate" || mode === "measure") {
      if (session.tool === "area") {
        session.tool = null;
        session.draft = null;
      }
      if (!this.getActivePlot(session)) {
        if (session.plots.length === 1) {
          session.activePlotId = session.plots[0].id;
          this.renderAllOverlays(session);
        } else {
          this.updateHUD(
            session,
            session.plots.length
              ? "Select a plot from the dropdown or click inside one first"
              : "Select a Plot Area first (click 2 corners)"
          );
          return;
        }
      }
    }
    const anchor = mode === "export"
      ? session.hudRefs?.exportMenuBtn
      : mode === "calibrate"
        ? session.hudRefs?.calBtn
        : session.hudRefs?.measBtn;
    this.toggleCursorMenu(session, mode, anchor || session.hudEl, { anchorMode: "plot" });
  },

  openActionMenu(session, mode, anchorBtn, items, { anchorMode = "plot" } = {}) {
    const doc = session?.viewerDoc;
    if (!doc) return;
    if (session.cursorMenuMode === mode) {
      this.closeCursorMenu(session);
      this.updateHUD(session);
      return;
    }
    this.closeAllMenus(session);

    const pop = doc.createElement("div");
    pop.className = "zm-cursor-menu";
    pop.setAttribute("role", mode === "help" ? "dialog" : "menu");
    const menuBtns = [];
    const scopedHotkeys = new Map();

    for (const item of items || []) {
      if (item === "---") {
        const sep = doc.createElement("div");
        sep.className = "zm-menu-sep";
        pop.appendChild(sep);
        continue;
      }
      if (item.header) {
        const hdr = doc.createElement("div");
        hdr.className = "zm-menu-header";
        hdr.textContent = item.header;
        pop.appendChild(hdr);
        continue;
      }
      if (item.helpLabel != null) {
        const row = doc.createElement("div");
        row.className = "zm-help-row";
        const lbl = doc.createElement("span");
        lbl.textContent = item.helpLabel;
        row.appendChild(lbl);
        if (item.key) {
          const badge = doc.createElement("span");
          badge.className = "zm-hotkey-badge";
          badge.textContent = String(item.key).toUpperCase();
          row.appendChild(badge);
        }
        pop.appendChild(row);
        continue;
      }
      const keyStr = item.key ? String(item.key) : "";
      const kLower = keyStr.toLowerCase();
      const b = doc.createElement("button");
      b.type = "button";
      b.className = "zm-btn" + (item.active ? " is-active" : "");
      b.setAttribute("role", "menuitem");
      const lblSpan = doc.createElement("span");
      const idx = kLower ? String(item.label || "").toLowerCase().indexOf(kLower) : -1;
      if (idx !== -1) this.setBtnHotkeyLabel(doc, lblSpan, item.label, keyStr);
      else lblSpan.textContent = item.label;
      b.appendChild(lblSpan);
      if (keyStr) {
        const badge = doc.createElement("span");
        badge.className = "zm-hotkey-badge";
        badge.textContent = keyStr.toUpperCase();
        b.appendChild(badge);
      }
      if (item.title) b.title = item.title;
      const run = () => {
        this.closeCursorMenu(session);
        item.onClick?.();
      };
      b.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        run();
      });
      if (item.menuScoped && kLower && !["1", "2", "3", "4", "5", "6"].includes(kLower)) {
        scopedHotkeys.set(kLower, run);
      }
      menuBtns.push(b);
      pop.appendChild(b);
    }

    pop.addEventListener("keydown", (ev) => {
      if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
        if (!menuBtns.length) return;
        ev.preventDefault();
        ev.stopPropagation();
        const idx = menuBtns.indexOf(doc.activeElement);
        const nextIdx = ev.key === "ArrowDown"
          ? (idx < 0 ? 0 : (idx + 1) % menuBtns.length)
          : (idx <= 0 ? menuBtns.length - 1 : idx - 1);
        menuBtns[nextIdx]?.focus();
      } else if (ev.key === "Enter" && menuBtns.includes(doc.activeElement)) {
        ev.preventDefault();
        ev.stopPropagation();
        doc.activeElement.click();
      } else if (ev.key === "Escape") {
        ev.preventDefault();
        ev.stopPropagation();
        this.closeCursorMenu(session);
        this.updateHUD(session, "Menu closed");
      }
    });

    doc.body.appendChild(pop);
    session.cursorMenuEl = pop;
    session.cursorMenuMode = mode;
    session._cursorMenuHotkeys = scopedHotkeys.size ? scopedHotkeys : null;
    session._cursorMenuAnchor = anchorBtn?.setAttribute ? anchorBtn : null;
    session._cursorMenuAnchorMode = anchorMode;
    session._cursorMenuAnchor?.setAttribute?.("aria-expanded", "true");
    this.injectedElements.add(pop);

    this.repositionOpenCursorMenu(session);
    if (menuBtns[0]) menuBtns[0].focus();

    const onOutside = (ev) => {
      if (!pop.contains(ev.target) && !anchorBtn?.contains?.(ev.target)) {
        this.closeCursorMenu(session);
        this.updateHUD(session);
      }
    };
    doc.addEventListener("pointerdown", onOutside, true);
    session._cursorMenuDismiss = () => doc.removeEventListener("pointerdown", onOutside, true);
    this.updateHUD(session);
  },

  toggleCursorMenu(session, mode, anchorBtn, { anchorMode = "plot" } = {}) {
    if (mode === "calibrate") {
      this.openActionMenu(
        session,
        "calibrate",
        anchorBtn,
        this.getCalibMenuItems(session, anchorBtn, { includeCommon: true, includeEdit: true }),
        { anchorMode: "plot" }
      );
      return;
    }
    if (mode === "export") {
      this.openActionMenu(
        session,
        "export",
        anchorBtn,
        [
          { label: "Copy TSV (Excel/Sheets)", key: "t", menuScoped: true, onClick: () => this.copyToClipboard(session.reader, "tsv") },
          { label: "Copy Markdown Table", key: "d", menuScoped: true, onClick: () => this.copyToClipboard(session.reader, "md") },
          { label: "Copy LaTeX Table", key: "k", menuScoped: true, onClick: () => this.copyToClipboard(session.reader, "latex") },
          "---",
          { label: "Export CSV…", key: "v", menuScoped: true, onClick: () => this.exportMeasurementsFile(session.reader, "csv") },
          { label: "Export Points CSV (Tidy)…", key: "i", menuScoped: true, onClick: () => this.exportMeasurementsFile(session.reader, "points-csv") },
          ...(session.plots.some((p) => p?.axisLinks && (p.axisLinks.x || p.axisLinks.y))
            ? [{ label: "Export Synced Wide CSV…", key: "s", menuScoped: true, onClick: () => this.exportMeasurementsFile(session.reader, "synced-csv") }]
            : []),
          { label: "Export Markdown…", key: "w", menuScoped: true, onClick: () => this.exportMeasurementsFile(session.reader, "md") },
          { label: "Export JSON…", key: "j", menuScoped: true, onClick: () => this.exportMeasurementsFile(session.reader, "json") },
          { label: "Export Active Plot SVG…", key: "u", menuScoped: true, onClick: () => this.exportMeasurementsFile(session.reader, "svg") },
          { label: "Export Active Plot PNG (with PDF)…", key: "p", menuScoped: true, onClick: () => this.exportMeasurementsFile(session.reader, "png") },
          { label: "Export Active Plot SVG (with PDF)…", key: "g", menuScoped: true, onClick: () => this.exportMeasurementsFile(session.reader, "svg-pdf") },
          { label: "Create Child Note", key: "h", menuScoped: true, onClick: () => this.exportToChildNote(session.reader) },
          { label: "Batch Export Selected Items (CSV)…", key: "b", menuScoped: true, onClick: () => this.exportBatchSelectedItemsCSV() }
        ],
        { anchorMode }
      );
      return;
    }
    const hints = session._toolHints || {};
    const measItems = ["line", "polyline", "point", "angle", "circle", "select"].map((tKey) => ({
      label: TOOL_LABELS[tKey],
      key: TOOL_HOTKEYS[tKey],
      active: session.tool === tKey,
      title: hints[tKey] || "",
      onClick: () => this.selectTool(session, tKey)
    }));
    this.openActionMenu(session, "measure", anchorBtn, measItems, { anchorMode: "plot" });
  },

  openStoreHealthMenu(session, anchorBtn) {
    const h = session?.storeHealth;
    if (!h) return;
    const items = [
      { header: h.message || "ZotMeasure Data Health" },
      ...(Array.isArray(h.warnings) && h.warnings.length
        ? h.warnings.slice(0, 4).map((w) => ({ helpLabel: w }))
        : []),
      ...(Array.isArray(h.warnings) && h.warnings.length ? ["---"] : []),
      { label: "Repair Store from Loaded Plots", onClick: () => this.repairStoreNoteFromSession(session.reader) },
      { label: "Re-import from Zotero", onClick: () => this.importPlotsFromZotero(session.reader, { showToast: true }) },
      "---",
      { label: "Dismiss Warning", onClick: () => { session.storeHealth = null; this.updateHUD(session); } }
    ];
    this.openActionMenu(session, "store-health", anchorBtn, items, { anchorMode: "anchor" });
  },

  toggleViewMenu(session, anchorBtn) {
    const cfg = this.getConfig();
    const loupeKey = String(cfg.hotkeyLoupe || "z").toLowerCase();
    const snapKey = String(cfg.hotkeyCurveSnap || "f").toLowerCase();
    const dispKey = String(cfg.hotkeyDisplay || "h").toLowerCase();
    this.openActionMenu(
      session,
      "view",
      anchorBtn,
      [
        { label: "Magnifier Loupe", key: loupeKey, menuScoped: true, active: Boolean(session.loupeActive), onClick: () => this.toggleLoupe(session.reader) },
        { label: "Guides (Crosshairs)", key: "g", menuScoped: true, active: Boolean(session.axisGuidesActive), onClick: () => this.toggleAxisGuides(session.reader) },
        { label: "Linked Guides", key: "l", menuScoped: true, active: Boolean(session.linkedGuidesActive !== false), onClick: () => this.toggleLinkedGuides(session.reader) },
        { label: "Sync Sample", key: "s", menuScoped: true, active: Boolean(session.syncSampleActive), onClick: () => this.toggleSyncSample(session.reader) },
        { label: "Curve Snap", key: snapKey, menuScoped: true, active: Boolean(session.curveSnapActive), onClick: () => this.toggleCurveSnap(session.reader) },
        { label: "Regression Line", key: "r", menuScoped: true, active: Boolean(session.regressionActive), onClick: () => this.toggleRegression(session.reader) },
        "---",
        { label: "Cycle Display Mode", key: dispKey, menuScoped: true, onClick: () => this.cycleDisplayMode(session.reader) },
        "---",
        { label: "Reset Toolbar Position", onClick: () => this.resetHudPosition(session) }
      ],
      { anchorMode: "anchor" }
    );
  },

  toggleShortcutsHelpMenu(session) {
    const cfg = this.getConfig();
    const items = [
      { header: "Workflow & I/O" },
      { helpLabel: "Plot Area", key: "1 / A" },
      { helpLabel: "Calibrate Menu", key: "2" },
      { helpLabel: "Measure Menu", key: "3" },
      { helpLabel: "Save Active Plot", key: "4" },
      { helpLabel: "Import from Zotero", key: "5" },
      { helpLabel: "Export Menu", key: "6" },
      "---",
      { header: "Direct Tools" },
      { helpLabel: "Select / Scale / Cal X / Cal Y", key: "S B X Y" },
      { helpLabel: "Line / Poly / Point / Angle / Circle", key: "L O P N C" },
      "---",
      { header: "Navigation & View" },
      { helpLabel: "Prev / Next Plot", key: "[ / ]" },
      { helpLabel: "Prev / Next Series", key: ", / ." },
      { helpLabel: "Collapse / Expand HUD", key: "M" },
      { helpLabel: "Display / Loupe / Snap / Close", key: `${cfg.hotkeyDisplay || "H"} ${cfg.hotkeyLoupe || "Z"} ${cfg.hotkeyCurveSnap || "F"} ${cfg.hotkeyClose || "E"}`.toUpperCase() },
      { helpLabel: "Guides / Regression", key: "G / R" },
      { helpLabel: "This Help (or Esc to close)", key: "?" }
    ];
    this.openActionMenu(session, "help", session.hudRefs?.helpBtn || session.hudEl, items, { anchorMode: "center" });
  },

  toggleHudCollapsed(session) {
    if (!session?.hudEl) return;
    session.hudCollapsed = !session.hudCollapsed;
    session.hudEl.classList.toggle("is-collapsed", session.hudCollapsed);
    if (session.hudRefs?.collapseBtn) {
      session.hudRefs.collapseBtn.textContent = session.hudCollapsed ? "⋮▸" : "⋮▾";
      session.hudRefs.collapseBtn.setAttribute("aria-expanded", String(!session.hudCollapsed));
    }
    try {
      const br = this.PREF_BRANCH || "extensions.zotMeasure.";
      Zotero.Prefs.set(br + "hudCollapsed", Boolean(session.hudCollapsed), true);
    } catch (_) {}
    this.closeAllMenus(session);
    this.updateHUD(session);
    this.applyHudPosition(session);
  },

  openEditCalibrationMenu(session, anchorEl) {
    const plot = this.getActivePlot(session);
    const cal = plot?.calibration;
    if (!plot || !cal) {
      this.showToast("No calibration placed on the active plot yet.", 2500);
      return;
    }
    const labels = [
      ["scaleBar", `Edit Scale Bar (${cal.scaleBar?.knownLength ?? ""}${cal.scaleBar?.unit ? " " + cal.scaleBar.unit : ""})`],
      ["xAxis", `Edit X-Axis (${cal.xAxis?.v1}→${cal.xAxis?.v2}${cal.xAxis?.unit ? " " + cal.xAxis.unit : ""})`],
      ["yAxis", `Edit Y-Axis (${cal.yAxis?.v1}→${cal.yAxis?.v2}${cal.yAxis?.unit ? " " + cal.yAxis.unit : ""})`],
      ["y2Axis", `Edit Y2-Axis (${cal.y2Axis?.v1}→${cal.y2Axis?.v2}${cal.y2Axis?.unit ? " " + cal.y2Axis.unit : ""})`],
      ["homography", "Edit 4-Pt Perspective Warp"],
      ["polar", `Edit Polar (rMax=${cal.polar?.rMax})`],
      ["ternary", `Edit Ternary (${(cal.ternary?.labels || []).join("/")})`]
    ];
    const present = labels.filter(([k]) => Boolean(cal?.[k]));
    const linkSummary = typeof this.formatPlotLinkSummary === "function" ? this.formatPlotLinkSummary(session, plot) : "";
    if (!present.length && !linkSummary) {
      this.showToast("No calibration placed on the active plot yet.", 2500);
      return;
    }
    const resolvedAnchor = anchorEl || session.hudEl || null;
    if (present.length === 1 && !linkSummary || !resolvedAnchor) {
      if (present.length) this.editCalibrationByKey(session, plot, present[0][0]);
      else if (linkSummary) this.unlinkPlotAxes(session, plot);
      return;
    }
    this.openActionMenu(
      session,
      "edit-calib",
      resolvedAnchor,
      [
        ...present.map(([key, label]) => ({
          label,
          onClick: () => this.editCalibrationByKey(session, plot, key)
        })),
        ...(linkSummary
          ? ["---", { label: `Unlink Axes (${linkSummary})`, onClick: () => this.unlinkPlotAxes(session, plot) }]
          : []),
        ...(present.length
          ? ["---", { label: "Reset Calibration", onClick: () => this.resetActivePlotCalibration(session.reader) }]
          : [])
      ],
      { anchorMode: "anchor" }
    );
  },

  hasAnyCalibration(cal) {
    return Boolean(
      cal?.scaleBar || cal?.xAxis || cal?.yAxis || cal?.y2Axis ||
      cal?.homography || cal?.polar || cal?.ternary
    );
  },

  getCalibMenuItems(session, anchorBtn, { includeCommon = true, includeEdit = true } = {}) {
    const hints = session._toolHints || {};
    const items = [];
    if (includeCommon) {
      for (const tKey of ["scale", "calibX", "calibY"]) {
        items.push({
          label: TOOL_LABELS[tKey],
          key: TOOL_HOTKEYS[tKey],
          active: session.tool === tKey,
          title: hints[tKey] || "",
          onClick: () => this.selectTool(session, tKey)
        });
      }
      items.push("---");
    }
    items.push(
      { label: "Y2", key: "d", menuScoped: true, active: session.tool === "calibY2", title: "Secondary Y2-Axis (2 ticks)", onClick: () => this.selectTool(session, "calibY2") },
      { label: "4-Pt Warp", key: "w", menuScoped: true, active: session.tool === "calibHomography", title: "4-Point Perspective Warp", onClick: () => this.selectTool(session, "calibHomography") },
      { label: "Polar", key: "q", menuScoped: true, active: session.tool === "calibPolar", title: "Polar (Center + Ref)", onClick: () => this.selectTool(session, "calibPolar") },
      { label: "Ternary", key: "t", menuScoped: true, active: session.tool === "calibTernary", title: "Ternary (3 Vertices)", onClick: () => this.selectTool(session, "calibTernary") }
    );
    if (includeEdit && this.hasAnyCalibration(this.getActivePlot(session)?.calibration)) {
      items.push("---", { label: "Edit…", key: "u", menuScoped: true, title: "Edit placed calibration values", onClick: () => this.openEditCalibrationMenu(session, anchorBtn) });
    }
    if (session.plots.length >= 2) {
      items.push("---", {
        label: "Link Axis to Plot…",
        key: "k",
        menuScoped: true,
        title: "Link X or Y axis with another plot (stacked, offset, or transformed)",
        onClick: () => this.openLinkAxisDialog(session)
      });
    }
    return items;
  },

  openLinkAxisDialog(session) {
    const activePlot = this.getActivePlot(session);
    if (!activePlot) {
      this.showToast("Select a target Plot Area first.", 2500);
      return;
    }
    const eligible = session.plots.filter((p) => {
      if (p.id === activePlot.id) return false;
      const c = p.calibration;
      return Boolean(c?.xAxis || c?.yAxis || c?.y2Axis || c?.homography?.H);
    });
    if (!eligible.length) {
      this.showToast("Calibrate another plot's X or Y axis first before linking.", 3500);
      return;
    }
    this.openCalibrationPopover(session, {
      title: `Link Axis (${activePlot.label})`,
      fields: [
        {
          name: "sourcePlotId",
          label: "Source Plot",
          type: "select",
          value: String(eligible[0].id),
          options: eligible.map((p) => [String(p.id), `${p.label} (p.${p.pageIndex + 1})`])
        },
        {
          name: "linkType",
          label: "Axis Link",
          type: "select",
          value: "x-x",
          options: [
            ["x-x", "X → X"],
            ["y-y", "Y → Y"],
            ["xy-xy", "Both X & Y"],
            ["x-y", "X → Y (Cross)"],
            ["y-x", "Y → X (Cross)"]
          ]
        },
        {
          name: "alignMode",
          label: "Alignment",
          type: "select",
          value: "data",
          options: [
            ["stacked", "Stacked / Same Line"],
            ["offset", "Offset (1 Anchor Click)"],
            ["data", "Use Own Calibration"]
          ]
        },
        {
          name: "transformType",
          label: "Transform",
          type: "select",
          value: "identity",
          options: [
            ["identity", "Identity (1:1)"],
            ["linear", "Linear (v2 = a*v1 + b)"],
            ["reciprocal", "Reciprocal (v2 = c / v1)"]
          ]
        },
        { name: "paramA", label: "Scale a / c", value: "1", placeholder: "1" },
        { name: "paramB", label: "Offset b", value: "0", placeholder: "0" }
      ],
      onSubmit: ({ sourcePlotId, linkType, alignMode, transformType, paramA, paramB }) => {
        const srcPlot = session.plots.find((p) => p.id === parseInt(sourcePlotId, 10));
        if (!srcPlot) return false;
        let transform = { type: "identity" };
        if (transformType === "linear") {
          transform = this.normalizeAxisTransform({ type: "linear", a: parseFloat(paramA), b: parseFloat(paramB) });
        } else if (transformType === "reciprocal") {
          transform = this.normalizeAxisTransform({ type: "reciprocal", c: parseFloat(paramA) });
        }
        if (!transform) {
          this.showToast("Enter valid non-zero transform parameters.", 3500);
          return false;
        }
        const pairs = linkType === "xy-xy"
          ? [["x", "x"], ["y", "y"]]
          : [linkType.split("-")];
        if (alignMode === "offset" && pairs.length > 1) {
          this.showToast("Choose a single axis (X → X or Y → Y) for Offset anchor alignment.", 3500);
          return false;
        }
        const makeGroupId = (axis) => {
          const existing = srcPlot.axisLinks?.[axis]?.groupId;
          if (existing) return existing;
          let idx = 1;
          const used = new Set(
            session.plots.flatMap((p) => [p.axisLinks?.x?.groupId, p.axisLinks?.y?.groupId]).filter(Boolean)
          );
          while (used.has(`grp-${idx}`)) idx++;
          return `grp-${idx}`;
        };

        if (alignMode === "offset") {
          const [srcAxis, dstAxis] = pairs[0];
          const srcCalKey = srcAxis === "x" ? "xAxis" : "yAxis";
          if (!srcPlot.calibration?.[srcCalKey]) {
            this.showToast(`Source plot needs a calibrated ${srcAxis.toUpperCase()} axis for Offset mode.`, 3500);
            return false;
          }
          session._pendingAxisLink = {
            sourcePlotId: srcPlot.id,
            targetPlotId: activePlot.id,
            srcAxis,
            dstAxis,
            groupId: makeGroupId(srcAxis),
            transform
          };
          session.tool = "linkAnchor";
          this.updateHUD(session, `Click anchor point on ${activePlot.label} for ${dstAxis.toUpperCase()} axis`);
          return true;
        }

        const hasAxisCal = (p, ax) => {
          const c = p?.calibration;
          return ax === "x"
            ? Boolean(c?.xAxis || c?.homography?.H)
            : Boolean(c?.yAxis || c?.y2Axis || c?.homography?.H);
        };
        for (const [srcAxis, dstAxis] of pairs) {
          if (!hasAxisCal(srcPlot, srcAxis)) {
            this.showToast(`Source plot is missing a calibrated ${srcAxis.toUpperCase()} axis.`, 3500);
            return false;
          }
          if (alignMode === "data" && !hasAxisCal(activePlot, dstAxis)) {
            this.showToast(`${activePlot.label} needs a calibrated ${dstAxis.toUpperCase()} axis for "Use Own Calibration" mode.`, 3800);
            return false;
          }
        }

        this.pushHistory(session, "Link Axis");
        if (!srcPlot.axisLinks) srcPlot.axisLinks = {};
        if (!activePlot.axisLinks) activePlot.axisLinks = {};
        for (const [srcAxis, dstAxis] of pairs) {
          const gid = makeGroupId(srcAxis);
          if (alignMode === "stacked") {
            const srcCalKey = srcAxis === "x" ? "xAxis" : "yAxis";
            const dstCalKey = dstAxis === "x" ? "xAxis" : "yAxis";
            const srcObj = srcPlot.calibration[srcCalKey];
            if (srcObj) {
              activePlot.calibration[dstCalKey] = {
                p1: [srcObj.p1[0], srcObj.p1[1]],
                p2: [srcObj.p2[0], srcObj.p2[1]],
                v1: srcObj.v1,
                v2: srcObj.v2,
                unit: srcObj.unit || "",
                mode: srcObj.mode || "linear"
              };
            }
          }
          if (!srcPlot.axisLinks[srcAxis]) {
            srcPlot.axisLinks[srcAxis] = { groupId: gid, mode: "data" };
            srcPlot.dirty = true;
          }
          activePlot.axisLinks[dstAxis] = {
            groupId: gid,
            mode: alignMode,
            ...(transform.type !== "identity" ? { transform } : {})
          };
        }
        activePlot.dirty = true;
        this.renderAllOverlays(session);
        this.updateHUD(session, `Linked ${activePlot.label} to ${srcPlot.label}`);
        return true;
      }
    });
  },

  trapDialogTab(doc, pop, ev) {
    if (ev.key !== "Tab") return false;
    const focusables = Array.from(pop.querySelectorAll("input:not(:disabled), select:not(:disabled), button:not(:disabled)"));
    if (!focusables.length) return false;
    ev.preventDefault();
    ev.stopPropagation();
    const idx = focusables.indexOf(doc.activeElement);
    const nextIdx = ev.shiftKey
      ? (idx <= 0 ? focusables.length - 1 : idx - 1)
      : (idx === -1 || idx >= focusables.length - 1 ? 0 : idx + 1);
    const target = focusables[nextIdx];
    target.focus();
    if (target.tagName === "INPUT" && typeof target.select === "function") target.select();
    return true;
  },

  scrollToPlot(session, plot) {
    if (!session || !plot) return;
    const pageNumber = (Number(plot.pageIndex) || 0) + 1;
    let navigatedToAnn = false;
    if (plot.savedAreaKey) {
      const key = plot.savedAreaKey;
      const navFn = typeof session.reader?.navigate === "function"
        ? (arg) => session.reader.navigate(arg)
        : typeof session.reader?._internalReader?.navigate === "function"
          ? (arg) => session.reader._internalReader.navigate(arg)
          : null;
      if (navFn) {
        try {
          navFn({ annotationKey: key });
          navigatedToAnn = true;
        } catch (_) {}
      }
      const trySelect = [
        () => session.reader?.selectAnnotations?.([key]),
        () => session.reader?._internalReader?.selectAnnotations?.([key]),
        () => session.reader?._internalReader?._selectAnnotations?.([key]),
        () => session.reader?._internalReader?.setSelectedAnnotationIDs?.([key])
      ];
      for (const fn of trySelect) {
        try { fn(); } catch (_) {}
      }
    }
    if (!navigatedToAnn) {
      try {
        const pdfViewer = session.pdfApp?.pdfViewer;
        if (pdfViewer?.currentPageNumber !== pageNumber) {
          if (typeof pdfViewer?.scrollPageIntoView === "function") {
            pdfViewer.scrollPageIntoView({ pageNumber });
          } else if (session.pdfApp) {
            session.pdfApp.page = pageNumber;
          } else if (typeof session.reader?.navigate === "function") {
            session.reader.navigate({ pageIndex: plot.pageIndex });
          }
        }
      } catch (_) {}
    }

    let landed = false;
    const centerOnPlot = () => {
      if (landed) return;
      try {
        const doc = session.viewerDoc;
        if (!doc) return;
        const container = doc.getElementById("viewerContainer") || doc.querySelector("#viewer")?.parentElement;
        const pageEl = doc.querySelector(`#viewer .page[data-page-number="${pageNumber}"]`);
        if (!container || !pageEl) return;

        let cx = (pageEl.offsetWidth || 0) / 2;
        let cy = (pageEl.offsetHeight || 0) / 2;
        if (Array.isArray(plot.rectPdf) && plot.rectPdf.length >= 4) {
          const midPdf = [(plot.rectPdf[0] + plot.rectPdf[2]) / 2, (plot.rectPdf[1] + plot.rectPdf[3]) / 2];
          const metrics = this.getPageMetrics(session, plot.pageIndex, pageEl);
          const vp = metrics?.viewport;
          if (vp && typeof vp.convertToViewportPoint === "function") {
            const vpPt = vp.convertToViewportPoint(midPdf[0], midPdf[1]);
            if (vpPt && Number.isFinite(vpPt[0]) && Number.isFinite(vpPt[1])) {
              cx = vpPt[0];
              cy = vpPt[1];
            }
          } else if (metrics?.pageWidth && metrics?.pageHeight) {
            const svgPt = this.pdfToSvgPoint(session, plot.pageIndex, pageEl, midPdf);
            cx = svgPt[0] * ((pageEl.offsetWidth || metrics.pageWidth) / metrics.pageWidth);
            cy = svgPt[1] * ((pageEl.offsetHeight || metrics.pageHeight) / metrics.pageHeight);
          }
        }

        const cRect = container.getBoundingClientRect();
        const pRect = pageEl.getBoundingClientRect();
        const plotScreenX = pRect.left + cx;
        const plotScreenY = pRect.top + cy;
        const pad = 40;
        const alreadyVisible =
          cRect.width > pad * 2 &&
          cRect.height > pad * 2 &&
          plotScreenX >= cRect.left + pad &&
          plotScreenX <= cRect.right - pad &&
          plotScreenY >= cRect.top + pad &&
          plotScreenY <= cRect.bottom - pad;
        if (alreadyVisible) {
          landed = true;
          return;
        }
        const targetTop = Math.max(0, container.scrollTop + (plotScreenY - cRect.top) - cRect.height / 2);
        const targetLeft = Math.max(0, container.scrollLeft + (plotScreenX - cRect.left) - cRect.width / 2);
        if (typeof container.scrollTo === "function") {
          container.scrollTo({ top: targetTop, left: targetLeft, behavior: "smooth" });
        } else {
          container.scrollTop = targetTop;
          container.scrollLeft = targetLeft;
        }
      } catch (_) {}
    };

    const win = session.viewerWin || Zotero.getMainWindow();
    if (typeof win?.requestAnimationFrame === "function") {
      win.requestAnimationFrame(centerOnPlot);
    } else {
      centerOnPlot();
    }
    if (typeof win?.setTimeout === "function") {
      win.setTimeout(centerOnPlot, 120);
      win.setTimeout(centerOnPlot, 320);
    }
  },

  updateHUD(session, liveText = null) {
    this.syncInteractionState(session);
    if (!session?.hudRefs) return;
    const {
      plotAreaBtn, calBtn, measBtn,
      savePlotBtn, exportMenuBtn, delPlotBtn,
      displayBtn, viewMenuBtn,
      seriesGroup, pointsBtn, yAxisBtn, closeLoopBtn,
      syncBadgeBtn,
      storeHealthBtn,
      statusPill, readoutPill
    } = session.hudRefs;
    const activePlot = this.getActivePlot(session);
    const hasPlot = Boolean(activePlot);
    const config = this.getConfig();

    this.syncPlotSelector(session);
    this.syncSeriesSelector(session);

    const commonCalibTools = ["scale", "calibX", "calibY"];
    const advCalibTools = ["calibY2", "calibHomography", "calibPolar", "calibTernary"];
    const allCalibTools = [...commonCalibTools, ...advCalibTools];
    const measTools = ["line", "polyline", "point", "angle", "circle", "select"];
    const isCalibrated = this.hasAnyCalibration(activePlot?.calibration);
    const hasMeas = Boolean(activePlot?.measurements?.length);

    // Progressive workflow highlights & active sub-tool labels (shared across collapsed & expanded)
    if (plotAreaBtn) {
      plotAreaBtn.classList.toggle("is-active", session.tool === "area");
      plotAreaBtn.classList.toggle("is-next-step", !hasPlot && session.tool !== "area");
    }
    if (calBtn) {
      const inCalTool = allCalibTools.includes(session.tool);
      const calActive = session.cursorMenuMode === "calibrate" || inCalTool;
      const suggestCalib = hasPlot && !isCalibrated && !calActive && !session.draft;
      calBtn.classList.toggle("is-active", calActive);
      calBtn.classList.toggle("is-disabled", !hasPlot);
      calBtn.classList.toggle("is-next-step", suggestCalib);
      calBtn.classList.toggle("is-step-done", hasPlot && isCalibrated && !calActive);
      calBtn.setAttribute("aria-expanded", String(session.cursorMenuMode === "calibrate"));
      calBtn.textContent = inCalTool
        ? `Cal: ${TOOL_SHORT_LABELS[session.tool] || TOOL_LABELS[session.tool]} [2]`
        : "Calibrate [2]";
    }
    if (measBtn) {
      const inMeasTool = measTools.includes(session.tool);
      const measActive = session.cursorMenuMode === "measure" || inMeasTool;
      const suggestMeas = hasPlot && isCalibrated && !hasMeas && !measActive && !session.tool && !session.draft;
      measBtn.classList.toggle("is-active", measActive);
      measBtn.classList.toggle("is-disabled", !hasPlot);
      measBtn.classList.toggle("is-next-step", suggestMeas);
      measBtn.setAttribute("aria-expanded", String(session.cursorMenuMode === "measure"));
      measBtn.textContent = inMeasTool
        ? `Meas: ${TOOL_SHORT_LABELS[session.tool] || TOOL_LABELS[session.tool]} [3]`
        : "Measure [3]";
    }
    if (exportMenuBtn) {
      const expActive = session.cursorMenuMode === "export";
      exportMenuBtn.classList.toggle("is-active", expActive);
      exportMenuBtn.setAttribute("aria-expanded", String(expActive));
    }

    if (displayBtn) {
      const dm = session.displayMode || "smart";
      const labels = { smart: "Show: Smart", all: "Show: All", marks: "Show: Marks", off: "Show: Off" };
      const dispKey = String(config.hotkeyDisplay || "h").toUpperCase();
      this.setBtnHotkeyLabel(session.viewerDoc, displayBtn, labels[dm] || "Show: Smart", dispKey);
      displayBtn.title = `Cycle display: Smart → All → Marks → Off (${dispKey})`;
      displayBtn.classList.toggle("is-display-marks", dm === "marks");
      displayBtn.classList.toggle("is-display-off", dm === "off");
    }
    if (viewMenuBtn) {
      const anyAid = Boolean(
        session.loupeActive ||
        session.axisGuidesActive ||
        session.syncSampleActive ||
        session.curveSnapActive ||
        session.regressionActive
      );
      const viewOpen = session.cursorMenuMode === "view";
      viewMenuBtn.classList.toggle("is-active", viewOpen);
      viewMenuBtn.classList.toggle("is-toggled-sky", anyAid && !viewOpen);
      viewMenuBtn.setAttribute("aria-expanded", String(viewOpen));
      viewMenuBtn.textContent = anyAid ? "View • ▾" : "View ▾";
    }

    // Contextual Row 2 controls
    if (seriesGroup) {
      const showSeries = hasPlot && (
        session.tool === "point" ||
        activePlot.measurements.some((m) => m.type === "point") ||
        (activePlot.series?.length || 0) > 1
      );
      seriesGroup.classList.toggle("zm-ctx-hidden", !showSeries);
    }
    if (pointsBtn) {
      pointsBtn.classList.toggle("is-disabled", !hasPlot);
    }
    if (yAxisBtn) {
      const hasY2 = Boolean(activePlot?.calibration?.y2Axis);
      const useY2 = session.activeYAxis === "y2" && hasY2;
      yAxisBtn.classList.toggle("zm-ctx-hidden", !hasY2);
      yAxisBtn.textContent = useY2 ? "Y2" : "Y1";
      yAxisBtn.classList.toggle("is-toggled-amber", useY2);
      yAxisBtn.setAttribute("aria-pressed", String(useY2));
    }
    if (closeLoopBtn) {
      const ck = String(config.hotkeyClose || "e").toUpperCase();
      const canClose = Boolean(
        session.draft && session.draft.tool === "polyline" && session.draft.points.length >= 3
      );
      closeLoopBtn.classList.toggle("zm-ctx-hidden", !canClose);
      closeLoopBtn.disabled = !canClose;
      this.setBtnHotkeyLabel(session.viewerDoc, closeLoopBtn, "Close Loop", ck);
      closeLoopBtn.title = `Close active polyline into a loop and compute area (hold ${ck} + click)`;
    }

    if (delPlotBtn) {
      delPlotBtn.classList.toggle("is-disabled", !hasPlot);
      if (session._delConfirmPlotId != null && (!activePlot || session._delConfirmPlotId !== activePlot.id)) {
        this.resetDeletePlotConfirm(session);
      }
    }
    savePlotBtn.classList.toggle("is-disabled", !hasPlot);
    savePlotBtn.classList.toggle("is-dirty", Boolean(activePlot?.dirty));
    const dirtyCount = session.plots.filter((p) => p.dirty).length;
    savePlotBtn.textContent = !activePlot
      ? "Save [4]"
      : activePlot.dirty
        ? (dirtyCount > 1 ? `Save* (${dirtyCount}) [4]` : "Save* [4]")
        : (dirtyCount > 0 ? `Saved ✓ (${dirtyCount}*) [4]` : "Saved ✓ [4]");
    if (activePlot?.savedAreaKey && activePlot.dirty && activePlot._syncedAnnState !== "dirty") {
      activePlot._syncedAnnState = "dirty";
      Promise.resolve(this.syncPlotAnnotationColor?.(session.reader, activePlot, "#f19837")).catch(() => {});
    }

    if (syncBadgeBtn) {
      syncBadgeBtn.classList.toggle("zm-ctx-hidden", !session.syncSampleActive);
    }

    if (storeHealthBtn) {
      const sh = session.storeHealth;
      storeHealthBtn.classList.toggle("zm-ctx-hidden", !sh);
      storeHealthBtn.classList.toggle("is-store-error", sh?.status === "corrupt");
      storeHealthBtn.classList.toggle("is-store-warn", sh?.status === "checksum_mismatch" || sh?.status === "warnings");
      storeHealthBtn.textContent =
        sh?.status === "warnings" && sh.warnings?.length
          ? `Store (${sh.warnings.length})`
          : "Store !";
      storeHealthBtn.title = sh ? `${sh.message} (click to repair or dismiss)` : "";
      storeHealthBtn.setAttribute("aria-expanded", String(session.cursorMenuMode === "store-health"));
    }

    const linkSummary = activePlot && typeof this.formatPlotLinkSummary === "function"
      ? this.formatPlotLinkSummary(session, activePlot)
      : "";
    statusPill.textContent = activePlot
      ? `${activePlot.label}: ${this.formatCalibrationSummary(activePlot.calibration)}${linkSummary ? " | " + linkSummary : ""}`
      : "Step 1: Select a Plot Area";
    statusPill.classList.toggle("is-editable", isCalibrated || Boolean(linkSummary));
    statusPill.title = isCalibrated
      ? "Click to edit calibration values (or use Select to drag handles)"
      : "";

    if (liveText !== null) {
      readoutPill.textContent = liveText;
    } else if (session.draft) {
      if (session.draft.tool === "area") {
        readoutPill.textContent = "Plot Area: click opposite corner";
      } else if (session.draft.tool === "polyline") {
        readoutPill.textContent =
          session.draft.points.length >= 3
            ? `Polyline: ${session.draft.points.length} pts — click start dot, hold Close key, or Close Loop; Enter/dbl-click for open`
            : `Polyline: ${session.draft.points.length} pt(s) — click 3+ pts to close loop; Enter/dbl-click to finish`;
      } else {
        readoutPill.textContent = `${TOOL_LABELS[session.draft.tool] || session.draft.tool}: click next point (Shift=snap)`;
      }
    } else if (!hasPlot) {
      readoutPill.textContent = "Click 2 corners around a plot";
    } else {
      const n = activePlot.measurements.length;
      const stats = this.computeSeriesStats(activePlot, activePlot.activeSeriesId, config);
      if (stats && stats.n >= 2) {
        const dp = config.decimalPlaces;
        const r2Str = Number.isFinite(stats.r2) ? ` R²=${this.fmtNum(stats.r2, 3)}` : "";
        const aucStr = Number.isFinite(stats.auc) ? ` AUC=${this.fmtNum(stats.auc, dp)}` : "";
        if (session.regressionActive) {
          const sign = stats.intercept >= 0 ? "+" : "-";
          readoutPill.textContent = `${stats.seriesName}(n=${stats.n}): y=${this.fmtNum(stats.slope, dp)}x ${sign} ${this.fmtNum(Math.abs(stats.intercept), dp)}${r2Str}${aucStr}`;
        } else {
          readoutPill.textContent = `${stats.seriesName}(n=${stats.n}): m=${this.fmtNum(stats.slope, dp)}${r2Str}${aucStr}`;
        }
      } else {
        readoutPill.textContent = n
          ? `${activePlot.label}: ${n} measurement(s)`
          : isCalibrated
            ? `${activePlot.label} — ready to measure`
            : `${activePlot.label} — Step 2: calibrate (Scale Bar, Cal X, or Cal Y)`;
      }
    }
  },

  openPointsPopover(session, anchorEl) {
    const doc = session.viewerDoc;
    const plot = this.getActivePlot(session);
    if (!doc || !plot) {
      this.showToast("Select a Plot Area first.", 2200);
      return;
    }
    if (session.hudPopoverEl && session.hudPopoverEl.dataset.popKey === "points") {
      this.closeHudPopover(session);
      return;
    }
    this.closeHudPopover(session);
    const config = this.getConfig();
    this.ensurePlotSeries(plot, config);
    const series = this.getActiveSeries(plot, config);
    const defaultSid = plot.series[0].id;
    const pop = doc.createElement("div");
    pop.className = "zm-popover zm-points-pop";
    pop.dataset.popKey = "points";

    const renderRows = () => {
      while (pop.firstChild) pop.removeChild(pop.firstChild);
      const entries = [];
      for (let i = 0; i < plot.measurements.length; i++) {
        const m = plot.measurements[i];
        if (m.type === "point" && (Number(m.seriesId) || defaultSid) === series.id) {
          entries.push({ m, measIndex: i });
        }
      }
      if (!entries.length) {
        const empty = doc.createElement("div");
        empty.style.cssText = "padding:6px 8px;opacity:0.75;font-size:11px;";
        empty.textContent = `No points in "${series.name}" yet.`;
        pop.appendChild(empty);
      } else {
        for (const { m, measIndex } of entries) {
          const row = doc.createElement("div");
          row.className = "zm-pt-row";
          row.addEventListener("pointerenter", () => {
            session.hoveredMeas = { plotId: plot.id, measIndex, pageIndex: plot.pageIndex };
            this.renderPageOverlay(session, plot.pageIndex, { draftOnly: true });
          });
          row.addEventListener("pointerleave", () => {
            if (session.hoveredMeas?.plotId === plot.id && session.hoveredMeas?.measIndex === measIndex) {
              session.hoveredMeas = null;
              this.renderPageOverlay(session, plot.pageIndex, { draftOnly: true });
            }
          });
          const btn = doc.createElement("button");
          btn.type = "button";
          btn.className = "zm-popover-item";
          const coord = this.formatCursorReadout(m.points[0], plot.calibration, config, m.yAxis || "y1");
          btn.textContent = `#${m.id}  ${coord}`;
          btn.title = "Highlight and select this point";
          btn.addEventListener("click", (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            session.tool = "select";
            session.selectedTarget = {
              plotId: plot.id,
              kind: "meas",
              measIndex,
              pointIndex: 0,
              desc: `${plot.label} #${m.id}`
            };
            this.renderAllOverlays(session);
            this.updateHUD(session, `Selected #${m.id} ${coord}`);
          });
          const del = doc.createElement("button");
          del.type = "button";
          del.className = "zm-pt-del";
          del.textContent = "×";
          del.title = `Delete point #${m.id}`;
          del.setAttribute("aria-label", `Delete point ${m.id}`);
          del.addEventListener("click", (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            this.pushHistory(session, "Delete Point");
            plot.measurements.splice(measIndex, 1);
            if (typeof this.renumberSeriesPoints === "function") {
              this.renumberSeriesPoints(plot, series.id);
            }
            plot.dirty = true;
            session.selectedTarget = null;
            session.hoveredMeas = null;
            this.renderPageOverlay(session, plot.pageIndex);
            const msg = `Deleted point #${m.id} (renumbered) — Ctrl+Z to undo`;
            this.updateHUD(session, msg);
            this.showToast(msg, 2500);
            renderRows();
          });
          row.appendChild(btn);
          row.appendChild(del);
          pop.appendChild(row);
        }
      }
      if (entries.length || plot.series.length > 1) {
        const sep = doc.createElement("div");
        sep.className = "zm-popover-sep";
        pop.appendChild(sep);
        if (entries.length) {
          const clrBtn = doc.createElement("button");
          clrBtn.type = "button";
          clrBtn.className = "zm-popover-item";
          clrBtn.textContent = `Clear "${series.name}" Points`;
          clrBtn.addEventListener("click", (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            this.closeHudPopover(session);
            this.clearActiveSeriesPoints(session.reader);
          });
          pop.appendChild(clrBtn);
        }
        if (plot.series.length > 1) {
          const delSerBtn = doc.createElement("button");
          delSerBtn.type = "button";
          delSerBtn.className = "zm-popover-item";
          delSerBtn.style.color = "var(--zm-danger-fg)";
          delSerBtn.textContent = `Delete Series "${series.name}"`;
          delSerBtn.addEventListener("click", (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            this.closeHudPopover(session);
            this.deleteActiveSeries(session.reader);
          });
          pop.appendChild(delSerBtn);
        }
      }
    };

    renderRows();
    doc.body.appendChild(pop);
    const r = anchorEl.getBoundingClientRect();
    const popW = pop.offsetWidth || 235;
    pop.style.left = `${Math.max(8, Math.min(doc.documentElement.clientWidth - popW - 8, r.left))}px`;
    pop.style.top = `${Math.max(8, Math.min(doc.documentElement.clientHeight - 250, r.bottom + 5))}px`;
    const dismiss = (ev) => {
      if (!pop.contains(ev.target) && !anchorEl?.contains?.(ev.target)) this.closeHudPopover(session);
    };
    doc.addEventListener("pointerdown", dismiss, true);
    session.hudPopoverEl = pop;
    session.hudPopoverAnchor = anchorEl;
    anchorEl.setAttribute("aria-expanded", "true");
    session.hudPopoverDismiss = dismiss;
    this.injectedElements.add(pop);
    this.syncInteractionState(session);
  },

  closeCalibrationPopover(session) {
    if (session?._calibPopCleanup) {
      try { session._calibPopCleanup(); } catch (_) {}
      session._calibPopCleanup = null;
    }
    if (session?.calibPopoverEl) {
      try { session.calibPopoverEl.remove(); } catch (_) {}
      this.injectedElements.delete(session.calibPopoverEl);
      session.calibPopoverEl = null;
    }
    this.syncInteractionState(session);
  },

  openInlineSeriesRename(session, plot, series, anchorEl) {
    const doc = session?.viewerDoc;
    if (!doc || !plot || !series) return false;
    this.closeAllMenus(session);
    this.closeCalibrationPopover(session);

    const pop = doc.createElement("div");
    pop.className = "zm-calib-pop";
    pop.style.minWidth = "210px";

    const form = doc.createElement("form");
    const input = doc.createElement("input");
    input.type = "text";
    input.value = series.name || "";
    input.setAttribute("aria-label", "Rename point series");
    input.placeholder = "Series name";
    form.appendChild(input);

    const actions = doc.createElement("div");
    actions.className = "zm-calib-actions";
    const cancelBtn = doc.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "zm-btn";
    cancelBtn.textContent = "Cancel";
    const okBtn = doc.createElement("button");
    okBtn.type = "submit";
    okBtn.className = "zm-btn is-active";
    okBtn.textContent = "Rename";
    actions.appendChild(cancelBtn);
    actions.appendChild(okBtn);
    form.appendChild(actions);
    pop.appendChild(form);

    const close = () => this.closeCalibrationPopover(session);
    cancelBtn.addEventListener("click", (ev) => {
      ev.preventDefault();
      close();
    });
    pop.addEventListener("keydown", (ev) => {
      ev.stopPropagation();
      if (this.trapDialogTab(doc, pop, ev)) return;
      if (ev.key === "Escape") {
        ev.preventDefault();
        close();
      }
    });
    form.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const next = input.value.trim();
      close();
      if (next && next !== series.name) {
        this.pushHistory(session, "Rename Series");
        series.name = next;
        plot.dirty = true;
        this.renderPageOverlay(session, plot.pageIndex);
        this.updateHUD(session, `Renamed series to "${next}"`);
      }
    });

    doc.body.appendChild(pop);
    const r = anchorEl?.getBoundingClientRect?.();
    const popW = pop.offsetWidth || 210;
    const left = r
      ? Math.max(8, Math.min(doc.documentElement.clientWidth - popW - 8, Math.round(r.left)))
      : Math.max(8, Math.round((doc.documentElement.clientWidth - popW) / 2));
    const top = r
      ? Math.max(8, Math.min(doc.documentElement.clientHeight - 100, Math.round(r.bottom + 6)))
      : 84;
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;

    const dismiss = (ev) => {
      if (!pop.contains(ev.target)) close();
    };
    doc.addEventListener("pointerdown", dismiss, true);
    session._calibPopCleanup = () => doc.removeEventListener("pointerdown", dismiss, true);
    session.calibPopoverEl = pop;
    this.injectedElements.add(pop);
    this.syncInteractionState(session);
    input.focus();
    input.select?.();
    return true;
  },

  openSeriesColorPicker(session, anchorEl) {
    const doc = session?.viewerDoc;
    const plot = this.getActivePlot(session);
    if (!doc || !plot) return false;
    const series = this.getActiveSeries(plot, this.getConfig());
    if (!series) return false;
    if (session.cursorMenuMode === "series-color") {
      this.closeCursorMenu(session);
      return false;
    }
    this.closeAllMenus(session);
    this.closeCalibrationPopover(session);

    const zoteroColors = [
      ["Yellow", "#ffd400"],
      ["Red", "#ff6666"],
      ["Green", "#5fb236"],
      ["Blue", "#2ea8e5"],
      ["Purple", "#a28ae5"],
      ["Magenta", "#e56eee"],
      ["Orange", "#f19837"],
      ["Gray", "#aaaaaa"]
    ];
    const originalColor = series.color || "#2ea8e5";
    let applied = false;
    const applyColor = (hex) => {
      const clean = String(hex || "").trim();
      if (!/^#[0-9a-fA-F]{3,8}$/.test(clean)) {
        this.showToast("Enter a valid hex color (e.g., #2ea8e5).", 2500);
        return false;
      }
      applied = true;
      if (clean.toLowerCase() !== String(series.color || "").toLowerCase()) {
        this.pushHistory(session, "Change Series Color");
        series.color = clean;
        plot.dirty = true;
        this.renderPageOverlay(session, plot.pageIndex);
      }
      this.closeCursorMenu(session);
      this.updateHUD(session, `Color for "${series.name}" set to ${clean}`);
      return true;
    };

    const pop = doc.createElement("div");
    pop.className = "zm-cursor-menu";
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", "Pick series color");

    const hdr = doc.createElement("div");
    hdr.className = "zm-menu-header";
    hdr.textContent = "Pick Point Series Color";
    pop.appendChild(hdr);

    const grid = doc.createElement("div");
    grid.className = "zm-color-grid";
    const curLower = String(series.color || "").toLowerCase();
    for (const [name, hex] of zoteroColors) {
      const chip = doc.createElement("button");
      chip.type = "button";
      chip.className = "zm-color-chip" + (hex.toLowerCase() === curLower ? " is-selected" : "");
      chip.style.background = hex;
      chip.title = `${name} (${hex})`;
      chip.setAttribute("aria-label", `${name} ${hex}`);
      chip.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        applyColor(hex);
      });
      grid.appendChild(chip);
    }
    pop.appendChild(grid);

    const hexRow = doc.createElement("form");
    hexRow.className = "zm-color-hex-row";
    const hexInput = doc.createElement("input");
    hexInput.type = "text";
    hexInput.value = series.color || "#2ea8e5";
    hexInput.placeholder = "#2ea8e5";
    hexInput.setAttribute("aria-label", "Hex color code");
    hexInput.addEventListener("input", () => {
      const val = hexInput.value.trim();
      if (/^#[0-9a-fA-F]{3,8}$/.test(val)) {
        if (anchorEl?.style) anchorEl.style.background = val;
        hexInput.style.borderColor = val;
      } else {
        hexInput.style.borderColor = "";
      }
    });
    const okBtn = doc.createElement("button");
    okBtn.type = "submit";
    okBtn.className = "zm-btn is-active";
    okBtn.textContent = "Apply";
    hexRow.appendChild(hexInput);
    hexRow.appendChild(okBtn);
    hexRow.addEventListener("submit", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      applyColor(hexInput.value);
    });
    pop.appendChild(hexRow);

    pop.addEventListener("keydown", (ev) => {
      ev.stopPropagation();
      if (ev.key === "Escape") {
        ev.preventDefault();
        this.closeCursorMenu(session);
        this.updateHUD(session);
      }
    });

    doc.body.appendChild(pop);
    session.cursorMenuEl = pop;
    session.cursorMenuMode = "series-color";
    session._cursorMenuAnchor = anchorEl;
    session._cursorMenuAnchorMode = "anchor";
    this.injectedElements.add(pop);
    this.repositionOpenCursorMenu(session);

    const onOutside = (ev) => {
      if (!pop.contains(ev.target) && !anchorEl?.contains?.(ev.target)) {
        this.closeCursorMenu(session);
        this.updateHUD(session);
      }
    };
    doc.addEventListener("pointerdown", onOutside, true);
    session._cursorMenuDismiss = () => {
      doc.removeEventListener("pointerdown", onOutside, true);
      if (!applied && anchorEl?.isConnected && anchorEl.style) {
        anchorEl.style.background = originalColor;
      }
    };
    return true;
  },

  openInlinePlotRename(session, plot, anchorEl) {
    const doc = session?.viewerDoc;
    if (!doc || !plot) return false;
    this.closeCalibrationPopover(session);
    this.closeHudPopover(session);

    const pop = doc.createElement("div");
    pop.className = "zm-calib-pop";
    pop.style.minWidth = "220px";

    const form = doc.createElement("form");
    const input = doc.createElement("input");
    input.type = "text";
    input.value = plot.label || "";
    input.setAttribute("aria-label", "Rename plot");
    input.placeholder = "Plot name";
    form.appendChild(input);

    const actions = doc.createElement("div");
    actions.className = "zm-calib-actions";
    const cancelBtn = doc.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "zm-btn";
    cancelBtn.textContent = "Cancel";
    const okBtn = doc.createElement("button");
    okBtn.type = "submit";
    okBtn.className = "zm-btn is-active";
    okBtn.textContent = "Rename";
    actions.appendChild(cancelBtn);
    actions.appendChild(okBtn);
    form.appendChild(actions);
    pop.appendChild(form);

    const close = () => this.closeCalibrationPopover(session);
    cancelBtn.addEventListener("click", (ev) => {
      ev.preventDefault();
      close();
    });
    pop.addEventListener("keydown", (ev) => {
      ev.stopPropagation();
      if (this.trapDialogTab(doc, pop, ev)) return;
      if (ev.key === "Escape") {
        ev.preventDefault();
        close();
      }
    });
    form.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const next = input.value.trim();
      close();
      if (next && next !== plot.label) {
        this.pushHistory(session, "Rename Plot");
        plot.label = next;
        plot.dirty = true;
        this.renderPageOverlay(session, plot.pageIndex);
        this.updateHUD(session, `Renamed to ${plot.label}`);
      }
    });

    doc.body.appendChild(pop);
    const win = session.viewerWin || doc.defaultView;
    const rect = anchorEl?.getBoundingClientRect?.();
    const popW = pop.offsetWidth || 230;
    const popH = pop.offsetHeight || 82;
    const vw = win?.innerWidth || doc.documentElement.clientWidth || 1000;
    const vh = win?.innerHeight || doc.documentElement.clientHeight || 800;
    const left = Math.max(8, Math.min(vw - popW - 8, Math.round(rect ? rect.left : (vw - popW) / 2)));
    const top = Math.max(8, Math.min(vh - popH - 8, Math.round(rect ? rect.bottom + 6 : 84)));
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;

    const onOutside = (ev) => {
      if (!pop.contains(ev.target)) close();
    };
    doc.addEventListener("pointerdown", onOutside, true);
    session._calibPopCleanup = () => doc.removeEventListener("pointerdown", onOutside, true);
    session.calibPopoverEl = pop;
    this.injectedElements.add(pop);
    this.syncInteractionState(session);

    input.focus();
    input.select();
    return true;
  },

  openCalibrationPopover(session, { title, fields, onSubmit, onCancel }) {
    const doc = session.viewerDoc;
    if (!doc) return false;
    this.closeCalibrationPopover(session);

    const pop = doc.createElement("div");
    pop.className = "zm-calib-pop";
    const h = doc.createElement("h4");
    h.textContent = title;
    pop.appendChild(h);

    const form = doc.createElement("form");
    const grid = doc.createElement("div");
    grid.className = "zm-calib-grid";
    const inputs = {};

    for (const f of fields) {
      const lbl = doc.createElement("label");
      lbl.textContent = f.label;
      grid.appendChild(lbl);
      let el;
      if (f.type === "select") {
        el = doc.createElement("select");
        for (const [val, text] of f.options) {
          const opt = doc.createElement("option");
          opt.value = val;
          opt.textContent = text;
          el.appendChild(opt);
        }
        el.value = f.value ?? f.options[0][0];
      } else {
        el = doc.createElement("input");
        el.type = f.type || "text";
        el.value = f.value ?? "";
        if (f.placeholder) el.placeholder = f.placeholder;
      }
      inputs[f.name] = el;
      grid.appendChild(el);
    }
    form.appendChild(grid);

    const actions = doc.createElement("div");
    actions.className = "zm-calib-actions";
    const cancelBtn = doc.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "zm-btn";
    cancelBtn.textContent = "Cancel";
    const okBtn = doc.createElement("button");
    okBtn.type = "submit";
    okBtn.className = "zm-btn is-active";
    okBtn.textContent = "Apply";
    actions.appendChild(cancelBtn);
    actions.appendChild(okBtn);
    form.appendChild(actions);
    pop.appendChild(form);

    const finishCancel = () => {
      this.closeCalibrationPopover(session);
      if (onCancel) onCancel();
    };
    cancelBtn.addEventListener("click", (ev) => {
      ev.preventDefault();
      finishCancel();
    });
    pop.addEventListener("keydown", (ev) => {
      ev.stopPropagation();
      if (this.trapDialogTab(doc, pop, ev)) return;
      if (ev.key === "Escape") {
        ev.preventDefault();
        finishCancel();
      }
    });
    form.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const vals = {};
      for (const [k, el] of Object.entries(inputs)) vals[k] = el.value;
      if (onSubmit(vals) !== false) {
        this.closeCalibrationPopover(session);
      }
    });

    doc.body.appendChild(pop);
    const hudRect = session.hudEl?.getBoundingClientRect?.();
    const popW = pop.offsetWidth || 270;
    const left = Math.max(12, Math.round((doc.documentElement.clientWidth - popW) / 2));
    const top = hudRect ? Math.min(doc.documentElement.clientHeight - 200, hudRect.bottom + 10) : 84;
    pop.style.left = `${left}px`;
    pop.style.top = `${Math.max(12, top)}px`;

    session.calibPopoverEl = pop;
    this.injectedElements.add(pop);
    this.syncInteractionState(session);
    const firstInput = Object.values(inputs)[0];
    if (firstInput) {
      firstInput.focus();
      if (firstInput.select) firstInput.select();
    }
    return true;
  }
});
