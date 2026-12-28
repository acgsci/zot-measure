/* global Zotero, ZotMeasurePlugin, PLUGIN_ID, PLUGIN_VERSION, BUTTON_GROUP_ID, BUTTON_ID, MENU_BTN_ID, POPUP_ID, HUD_ID, OVERLAY_CLASS, STYLE_ID, ACTIVE_CLASS, SVG_NS, TOOL_LABELS, SERIES_COLORS */
// Toolbar UI, floating HUD, popovers, selectors, plot/series actions & undo/redo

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
      "ZotMeasure (Click to toggle interactive measurer; right-click or use ▾ for options)";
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

    this.injectedElements.add(group);
    append(group);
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
      [isActive ? "Stop ZotMeasure Mode" : "Start ZotMeasure Mode", () => this.toggleRulerMode(reader, doc, mainBtn)],
      "---",
      ["1. Select New Plot Area (Box)", tool("area")],
      ["2a. Calibrate Scale Bar (Active Plot)", tool("scale")],
      ["2b. Calibrate X-Axis (Linear / Log10 / ln)", tool("calibX")],
      ["2c. Calibrate Y-Axis (Linear / Log10 / ln)", tool("calibY")],
      ["3a. Draw & Measure Line (2 pts)", tool("line")],
      ["3b. Draw & Measure Polyline / Path", tool("polyline")],
      ["3c. Pick Plot Coordinates (Point)", tool("point")],
      ["3d. Measure 3-Point Angle (Protractor)", tool("angle")],
      ["3e. Fit 3-Point Circle (r, d, C, Area)", tool("circle")],
      ["3f. Select / Edit / Drag Vertices", tool("select")],
      "---",
      ["Advanced Cal: Secondary Y2-Axis", tool("calibY2")],
      ["Advanced Cal: 4-Point Homography (Skewed Plot)", tool("calibHomography")],
      ["Advanced Cal: Polar Coordinates (r, θ)", tool("calibPolar")],
      ["Advanced Cal: Ternary Diagram (A, B, C)", tool("calibTernary")],
      ["Toggle Active Y-Axis Binding (Y1 / Y2)", () => this.toggleActiveYAxis(reader)],
      ["Toggle Magnifier Loupe (L)", () => this.toggleLoupe(reader)],
      ["Toggle Curve Contrast Snap (S)", () => this.toggleCurveSnap(reader)],
      "---",
      [activePlot ? `Save Active Plot (${activePlot.label}) to Zotero` : "Save Active Plot to Zotero", () => this.saveActivePlotToZotero(reader)],
      ["Save All Unsaved Plots to Zotero", () => this.saveAllPlotsToZotero(reader)],
      ["Import Existing Plot Comments from Zotero", () => this.importPlotsFromZotero(reader, { showToast: true })],
      ["Prune Deleted Plots from Data Note", () => this.pruneOrphanedPlotsInStoreNote(reader)],
      ["Rename / Add Note to Active Plot…", () => this.renameActivePlot(reader)],
      "---",
      ["New Point Series…", () => this.createNewPointSeries(reader)],
      ["Rename / Recolor Active Series…", () => this.renameActiveSeries(reader)],
      ["Clear Active Point Series", () => this.clearActiveSeriesPoints(reader)],
      ["Delete Active Point Series", () => this.deleteActiveSeries(reader)],
      "---",
      ["Cycle Measurement Display: All / Marks / Off (H)", () => this.cycleDisplayMode(reader)],
      ["Undo (Ctrl+Z)", () => this.undoLast(reader)],
      ["Redo (Ctrl+Y)", () => this.redoLast(reader)],
      ["Delete Selected Measurement", () => this.deleteSelectedMeasurement(reader)],
      ["Reset Calibration (Active Plot)", () => this.resetActivePlotCalibration(reader)],
      ["Clear Measurements (Active Plot)", () => this.clearActivePlotMeasurements(reader)],
      ["Delete Active Plot", () => this.deleteActivePlot(reader)],
      ["Clear All Plots", () => this.clearAllPlots(reader)],
      "---",
      ["Copy Active Plot as TSV (Excel/Python)", () => this.copyToClipboard(reader, "tsv")],
      ["Copy Active Plot as Markdown Table", () => this.copyToClipboard(reader, "md")],
      ["Copy Active Plot as LaTeX Table", () => this.copyToClipboard(reader, "latex")],
      ["Summarize All Plots to Child Note", () => this.exportToChildNote(reader)],
      ["Export All Plots to CSV…", () => this.exportMeasurementsFile(reader, "csv")],
      ["Export All Plots to Markdown…", () => this.exportMeasurementsFile(reader, "md")],
      ["Export All Plots to JSON…", () => this.exportMeasurementsFile(reader, "json")],
      ["Export Active Plot Overlay to SVG…", () => this.exportMeasurementsFile(reader, "svg")],
      ["Batch Export Selected Zotero Items to CSV…", () => this.exportBatchSelectedItemsCSV()],
      "---",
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
      #${HUD_ID}, .zm-popover, .zm-calib-pop, .zm-loupe-wrap {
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
        #${HUD_ID}, .zm-popover, .zm-calib-pop, .zm-loupe-wrap {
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
        z-index: 99990; display: flex; flex-direction: column; gap: 5px;
        width: fit-content; max-width: calc(100vw - 24px); box-sizing: border-box;
        padding: 6px 9px; border-radius: 8px;
        background: var(--zm-bg); color: var(--zm-fg);
        border: 1px solid var(--zm-border);
        box-shadow: var(--zm-shadow);
        font-family: system-ui, -apple-system, sans-serif;
        font-size: 11.5px; user-select: none;
      }
      #${HUD_ID}.is-collapsed .zm-collapsible { display: none !important; }
      #${HUD_ID}.is-collapsed .zm-row2 { display: none !important; }
      #${HUD_ID} .zm-compact-only { display: none; }
      #${HUD_ID}.is-collapsed .zm-compact-only { display: inline-flex; align-items: center; }
      #${HUD_ID} .zm-compact-readout { max-width: 260px; flex: 0 1 auto; }
      .zm-points-pop { max-height: 240px; overflow-y: auto; min-width: 230px; }
      .zm-pt-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 1px 2px; }
      .zm-pt-row .zm-popover-item { flex: 1 1 auto; font-family: ui-monospace, SFMono-Regular, monospace; font-size: 11px; padding: 3px 6px; }
      .zm-pt-del { border: none; background: transparent; color: var(--zm-danger-fg); cursor: pointer; font-size: 12px; padding: 2px 5px; border-radius: 3px; }
      .zm-pt-del:hover { background: rgba(239, 68, 68, 0.18); }
      #${HUD_ID} .zm-row1 {
        display: flex; align-items: center; gap: 4px;
        flex-wrap: wrap; overflow: visible;
      }
      #${HUD_ID} .zm-row2 {
        display: flex; align-items: center; justify-content: space-between; gap: 8px;
        border-top: 1px solid var(--zm-sep); padding-top: 4px; min-height: 22px;
        width: 0; min-width: 100%; box-sizing: border-box;
      }
      #${HUD_ID} .zm-drag {
        cursor: grab; padding: 2px 4px; color: var(--zm-fg-muted); font-weight: 700; flex-shrink: 0;
      }
      #${HUD_ID} .zm-btn {
        border: 1px solid var(--zm-border-strong); background: var(--zm-btn-bg);
        color: var(--zm-fg); border-radius: 4px; padding: 3px 6.5px;
        cursor: pointer; font-size: 11.5px; line-height: 1.25;
        white-space: nowrap; flex-shrink: 0; box-sizing: border-box; text-align: center;
      }
      #${HUD_ID} .zm-btn:hover:not(:disabled) { background: var(--zm-btn-hover); }
      #${HUD_ID} .zm-btn:disabled, #${HUD_ID} .zm-btn.is-disabled { opacity: 0.42; cursor: default; }
      #${HUD_ID} .zm-btn.is-active { background: #2ea8e5; border-color: #0284c7; color: #ffffff; font-weight: 600; }
      #${HUD_ID} .zm-btn.is-save { background: rgba(95, 178, 54, 0.22); border-color: rgba(95, 178, 54, 0.72); min-width: 74px; }
      #${HUD_ID} .zm-btn.is-danger { border-color: rgba(239, 68, 68, 0.45); color: var(--zm-danger-fg); }
      #${HUD_ID} .zm-btn.is-danger:hover:not(:disabled) { background: rgba(239, 68, 68, 0.24); border-color: rgba(239, 68, 68, 0.8); color: #ffffff; }
      #${HUD_ID} .zm-btn.is-close-loop { background: rgba(34, 197, 94, 0.24); border-color: rgba(34, 197, 94, 0.85); min-width: 76px; }
      #${HUD_ID} .zm-btn.is-display { min-width: 78px; }
      #${HUD_ID} .zm-btn.is-display-marks { background: rgba(241, 152, 55, 0.26); border-color: rgba(241, 152, 55, 0.75); }
      #${HUD_ID} .zm-btn.is-display-off { background: rgba(148, 163, 184, 0.28); border-color: rgba(148, 163, 184, 0.75); }
      #${HUD_ID} .zm-btn.is-toggled-sky { background: rgba(56, 189, 248, 0.30); border-color: #38bdf8; }
      #${HUD_ID} .zm-btn.is-toggled-purple { background: rgba(168, 85, 247, 0.30); border-color: #a855f7; }
      #${HUD_ID} .zm-btn.is-toggled-green { background: rgba(34, 197, 94, 0.28); border-color: #22c55e; }
      #${HUD_ID} .zm-btn.is-toggled-amber { background: rgba(245, 158, 11, 0.30); border-color: #f59e0b; }
      #${HUD_ID} .zm-btn.is-yaxis { min-width: 30px; }
      #${HUD_ID} .zm-select {
        background: var(--zm-bg-elevated); color: var(--zm-fg); border: 1px solid var(--zm-border-strong);
        border-radius: 4px; padding: 2.5px 5px; font-size: 11.5px; cursor: pointer; flex-shrink: 0;
      }
      #${HUD_ID} .zm-select.is-plot { border-color: rgba(14, 165, 233, 0.5); width: 142px; }
      #${HUD_ID} .zm-select.is-series { width: 112px; }
      #${HUD_ID} .zm-swatch {
        display: inline-block; width: 9px; height: 9px; border-radius: 50%;
        background: #2ea8e5; border: 1px solid var(--zm-border-strong); flex-shrink: 0;
      }
      #${HUD_ID} .zm-sep {
        width: 1px; height: 15px; background: var(--zm-sep); margin: 0 1px; flex-shrink: 0;
      }
      #${HUD_ID} .zm-status {
        padding: 2px 7px; border-radius: 4px; background: var(--zm-status-bg);
        color: var(--zm-fg-muted); font-family: ui-monospace, SFMono-Regular, monospace; font-size: 11px;
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 42%; flex: 0 1 auto; min-width: 0;
      }
      #${HUD_ID} .zm-readout {
        padding: 2px 7px; border-radius: 4px; background: var(--zm-readout-bg);
        color: var(--zm-readout-fg); font-family: ui-monospace, SFMono-Regular, monospace; font-size: 11px;
        font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden;
        text-overflow: ellipsis; flex: 1 1 0; text-align: right; min-width: 0;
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
    } else {
      this.closeHudPopover(session);
      this.closeCalibrationPopover(session);
      this.hideLoupe(session);
      if (session.hudEl) session.hudEl.style.display = "none";
    }

    this.syncPageOverlays(session, { forceRender: true });
    this.updateHUD(session);
  },

  cycleDisplayMode(reader) {
    const session = this.sessions.get(reader);
    if (!session) return;
    const order = ["smart", "all", "marks", "off"];
    const idx = order.indexOf(session.displayMode || "smart");
    session.displayMode = order[(idx + 1) % order.length];
    const modeNames = {
      smart: "Display: Smart (latest + hover labels, #n index)",
      all: "Display: All (markers + all labels)",
      marks: "Display: Marks only (hover to inspect)",
      off: "Display: Off (clean underlying plot)"
    };
    this.renderAllOverlays(session);
    this.updateHUD(session, modeNames[session.displayMode]);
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
    this.syncInteractionState(session);
  },

  toggleHudPopover(session, anchorEl, key, items) {
    const doc = session.viewerDoc;
    if (!doc) return;
    if (session.hudPopoverEl && session.hudPopoverEl.dataset.popKey === key) {
      this.closeHudPopover(session);
      return;
    }
    this.closeHudPopover(session);
    const pop = doc.createElement("div");
    pop.className = "zm-popover";
    pop.dataset.popKey = key;
    for (const item of items) {
      if (item === "---") {
        const sep = doc.createElement("div");
        sep.className = "zm-popover-sep";
        pop.appendChild(sep);
        continue;
      }
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.className = "zm-popover-item" + (item.active ? " is-active" : "");
      btn.textContent = item.label;
      if (item.title) btn.title = item.title;
      btn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        this.closeHudPopover(session);
        item.onClick();
      });
      pop.appendChild(btn);
    }
    doc.body.appendChild(pop);
    const r = anchorEl.getBoundingClientRect();
    const popW = pop.offsetWidth || 170;
    const left = Math.max(8, Math.min(doc.documentElement.clientWidth - popW - 8, r.left));
    const top = Math.min(doc.documentElement.clientHeight - (pop.offsetHeight || 180) - 8, r.bottom + 5);
    pop.style.left = `${left}px`;
    pop.style.top = `${Math.max(8, top)}px`;

    const dismiss = (ev) => {
      if (!pop.contains(ev.target) && ev.target !== anchorEl) {
        this.closeHudPopover(session);
      }
    };
    doc.addEventListener("pointerdown", dismiss, true);
    session.hudPopoverEl = pop;
    session.hudPopoverAnchor = anchorEl;
    anchorEl?.setAttribute?.("aria-expanded", "true");
    session.hudPopoverDismiss = dismiss;
    this.injectedElements.add(pop);
    this.syncInteractionState(session);
  },

  ensureHUD(session) {
    if (session.hudEl && session.hudEl.isConnected) return;

    const doc = session.viewerDoc;
    const hud = doc.createElement("div");
    hud.id = HUD_ID;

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

    const dragHandle = doc.createElement("span");
    dragHandle.className = "zm-drag";
    dragHandle.textContent = "⋮⋮";
    dragHandle.title = "Drag HUD to reposition";
    const toggleCollapse = () => {
      session.hudCollapsed = !session.hudCollapsed;
      collapseBtn.textContent = session.hudCollapsed ? "▸" : "▾";
      hud.classList.toggle("is-collapsed", session.hudCollapsed);
      this.closeHudPopover(session);
      this.updateHUD(session);
    };
    this.makeHudDraggable(hud, dragHandle, doc, session, toggleCollapse);
    row1.appendChild(dragHandle);

    const collapseBtn = mkBtn("▾", "Collapse / Expand HUD toolbar (double-click ⋮⋮)", toggleCollapse);
    collapseBtn.setAttribute("aria-label", "Collapse or expand ZotMeasure HUD");
    row1.appendChild(collapseBtn);

    // Plot selector
    const plotSelect = doc.createElement("select");
    plotSelect.className = "zm-select is-plot zm-collapsible";
    plotSelect.title = "Active Plot (calibration & measurements belong to this plot)";
    plotSelect.setAttribute("aria-label", "Active Plot");
    plotSelect.addEventListener("change", () => {
      const val = plotSelect.value;
      if (val === "__new__") {
        session.tool = "area";
        session.draft = null;
        this.renderAllOverlays(session);
        this.updateHUD(session, "Click 2 corners to add a new Plot Area");
        return;
      }
      const id = parseInt(val, 10);
      const found = session.plots.find((p) => p.id === id);
      if (found) {
        session.activePlotId = found.id;
        session.draft = null;
        if (session.tool === "area") session.tool = "line";
        try {
          if (session.pdfApp && session.pdfApp.page !== found.pageIndex + 1) {
            session.pdfApp.page = found.pageIndex + 1;
          }
        } catch (_) {}
        this.renderAllOverlays(session);
        this.updateHUD(session, `Switched to ${found.label}`);
      }
    });
    row1.appendChild(plotSelect);

    const renameBtn = mkBtn("Label", "Rename active plot or add a note", () => this.renameActivePlot(session.reader), "zm-collapsible");
    row1.appendChild(renameBtn);
    const delPlotBtn = mkBtn("Del Plot", "Delete active plot", () => this.deleteActivePlot(session.reader), "zm-collapsible is-danger");
    row1.appendChild(delPlotBtn);
    row1.appendChild(mkSep());

    // Series selector
    const seriesSwatch = doc.createElement("span");
    seriesSwatch.className = "zm-swatch zm-collapsible";
    row1.appendChild(seriesSwatch);

    const seriesSelect = doc.createElement("select");
    seriesSelect.className = "zm-select is-series zm-collapsible";
    seriesSelect.title = "Active Point Series";
    seriesSelect.setAttribute("aria-label", "Active Point Series");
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
    row1.appendChild(seriesSelect);

    const seriesEditBtn = mkBtn("✎", "Rename or recolor active point series", () => this.renameActiveSeries(session.reader), "zm-collapsible");
    seriesEditBtn.setAttribute("aria-label", "Rename or recolor active point series");
    row1.appendChild(seriesEditBtn);

    const pointsBtn = mkBtn("Pts ▾", "View or delete points in active series", (btn) => {
      this.openPointsPopover(session, btn);
    }, "zm-collapsible");
    pointsBtn.setAttribute("aria-haspopup", "menu");
    pointsBtn.setAttribute("aria-expanded", "false");
    pointsBtn.setAttribute("aria-label", "Active series point list");
    row1.appendChild(pointsBtn);
    row1.appendChild(mkSep());

    const selectTool = (key) => {
      if (key !== "area" && !this.getActivePlot(session)) {
        session.tool = "area";
        session.draft = null;
        this.updateHUD(session, "Select a Plot Area first (click 2 corners)");
        return;
      }
      if (session.tool === key) {
        session.tool = null;
        session.draft = null;
        session.selectedTarget = null;
        this.renderAllOverlays(session);
        this.updateHUD(session, `${TOOL_LABELS[key] || key} deselected`);
        return;
      }
      session.tool = key;
      session.draft = null;
      if (key !== "select") session.selectedTarget = null;
      this.renderAllOverlays(session);
      this.updateHUD(session);
    };

    const toolButtons = {};
    const hints = {
      select: "Select/Edit: Drag vertices, calibration handles, or plot corners; Arrow keys nudge; Del removes",
      area: "Step 1: Click 2 opposite corners around a plot to create a new Plot Area",
      line: "Measure distance, ΔX, ΔY, and angle (Hold Shift to snap)",
      polyline: "Multi-point curve/polygon: click start dot or hold Close hotkey for area; Enter/dbl-click for open",
      point: "Read calibrated point coordinates (adds to active series)",
      angle: "Click 3 points (P1 → Vertex → P2) to measure interior angle",
      circle: "Click 3 points along a circle to fit center, radius, circumference & area"
    };

    for (const key of ["select", "area"]) {
      const btn = mkBtn(TOOL_LABELS[key], hints[key], () => selectTool(key), "zm-collapsible");
      toolButtons[key] = btn;
      row1.appendChild(btn);
    }

    const calibMenuBtn = mkBtn("Calibrate ▾", "Calibration tools (Scale, X, Y, Y2, 4-Pt Warp, Polar, Ternary)", (btn) => {
      const calibKeys = [
        ["scale", "Scale Bar (2 pts)"],
        ["calibX", "X-Axis (2 ticks)"],
        ["calibY", "Y-Axis (2 ticks)"],
        ["calibY2", "Secondary Y2-Axis (2 ticks)"],
        "---",
        ["calibHomography", "4-Pt Perspective Warp"],
        ["calibPolar", "Polar (Center + Ref)"],
        ["calibTernary", "Ternary (3 Vertices)"]
      ];
      this.toggleHudPopover(
        session,
        btn,
        "calibrate",
        calibKeys.map((entry) =>
          entry === "---"
            ? "---"
            : {
                label: entry[1],
                active: session.tool === entry[0],
                onClick: () => selectTool(entry[0])
              }
        )
      );
    }, "zm-collapsible");
    calibMenuBtn.setAttribute("aria-haspopup", "menu");
    calibMenuBtn.setAttribute("aria-expanded", "false");
    row1.appendChild(calibMenuBtn);

    for (const key of ["line", "polyline", "point", "angle", "circle"]) {
      const btn = mkBtn(TOOL_LABELS[key], hints[key], () => selectTool(key), "zm-collapsible");
      toolButtons[key] = btn;
      row1.appendChild(btn);
    }

    row1.appendChild(mkSep());

    const displayBtn = mkBtn("Show: Smart", "Cycle display: Smart → All → Marks → Off [H]", () => this.cycleDisplayMode(session.reader), "zm-collapsible is-display");
    row1.appendChild(displayBtn);

    const guidesBtn = mkBtn("Axes", "Toggle Axis Projection Crosshairs [G]", () => this.toggleAxisGuides(session.reader), "zm-collapsible");
    row1.appendChild(guidesBtn);

    const loupeBtn = mkBtn("Loupe", "Toggle Magnifier Loupe [L]", () => this.toggleLoupe(session.reader), "zm-collapsible");
    row1.appendChild(loupeBtn);

    const snapBtn = mkBtn("Snap", "Toggle Curve Contrast Snapping [S]", () => this.toggleCurveSnap(session.reader), "zm-collapsible");
    row1.appendChild(snapBtn);

    const regBtn = mkBtn("Reg", "Toggle Live Regression Line & Stats [R]", () => this.toggleRegression(session.reader), "zm-collapsible");
    row1.appendChild(regBtn);

    const yAxisBtn = mkBtn("Y1", "Toggle Y1 / Secondary Y2 axis", () => this.toggleActiveYAxis(session.reader), "zm-collapsible is-yaxis");
    row1.appendChild(yAxisBtn);

    row1.appendChild(mkSep());

    const compactToolBtn = mkBtn("Area ▾", "Active tool (click to switch or deselect)", (btn) => {
      const quickKeys = ["select", "area", "line", "polyline", "point", "angle", "circle"];
      this.toggleHudPopover(session, btn, "compact-tool", [
        { label: "None (Zotero text select)", active: !session.tool, onClick: () => { session.tool = null; session.draft = null; session.selectedTarget = null; this.renderAllOverlays(session); this.updateHUD(session, "Tool deselected"); } },
        "---",
        ...quickKeys.map((k) => ({ label: TOOL_LABELS[k], active: session.tool === k, onClick: () => selectTool(k) }))
      ]);
    }, "zm-compact-only");
    compactToolBtn.setAttribute("aria-haspopup", "menu");
    compactToolBtn.setAttribute("aria-expanded", "false");
    row1.appendChild(compactToolBtn);

    const compactReadout = doc.createElement("span");
    compactReadout.className = "zm-readout zm-compact-only zm-compact-readout";
    compactReadout.textContent = "Click 2 corners around a plot";
    row1.appendChild(compactReadout);

    row1.appendChild(mkBtn("Undo", "Undo (Ctrl+Z)", () => this.undoLast(session.reader)));
    row1.appendChild(mkBtn("Redo", "Redo (Ctrl+Y)", () => this.redoLast(session.reader), "zm-collapsible"));

    const savePlotBtn = mkBtn("Save Plot", "Save active plot to Zotero", () => this.saveActivePlotToZotero(session.reader), "is-save");
    row1.appendChild(savePlotBtn);

    const importBtn = mkBtn("Import", "Import existing plot comments from Zotero", () => this.importPlotsFromZotero(session.reader, { showToast: true }), "zm-collapsible");
    row1.appendChild(importBtn);

    const exportMenuBtn = mkBtn("Export ▾", "Copy & Export Measurements", (btn) => {
      this.toggleHudPopover(session, btn, "export", [
        { label: "Copy TSV (Excel/Sheets)", onClick: () => this.copyToClipboard(session.reader, "tsv") },
        { label: "Copy Markdown Table", onClick: () => this.copyToClipboard(session.reader, "md") },
        { label: "Copy LaTeX Table", onClick: () => this.copyToClipboard(session.reader, "latex") },
        "---",
        { label: "Export CSV…", onClick: () => this.exportMeasurementsFile(session.reader, "csv") },
        { label: "Export Markdown…", onClick: () => this.exportMeasurementsFile(session.reader, "md") },
        { label: "Export JSON…", onClick: () => this.exportMeasurementsFile(session.reader, "json") },
        { label: "Export Active Plot SVG…", onClick: () => this.exportMeasurementsFile(session.reader, "svg") },
        { label: "Create Child Note", onClick: () => this.exportToChildNote(session.reader) }
      ]);
    }, "zm-collapsible");
    exportMenuBtn.setAttribute("aria-haspopup", "menu");
    exportMenuBtn.setAttribute("aria-expanded", "false");
    row1.appendChild(exportMenuBtn);

    const exitBtn = mkBtn("×", "Exit ZotMeasure Mode (Esc when no tool selected)", () => this.setRulerActive(session, false));
    exitBtn.setAttribute("aria-label", "Exit ZotMeasure Mode");
    row1.appendChild(exitBtn);

    // Row 2: dedicated stable status & live readout bar
    const statusPill = doc.createElement("span");
    statusPill.className = "zm-status";
    statusPill.textContent = "Step 1: Select a Plot Area";
    row2.appendChild(statusPill);

    const closeLoopBtn = mkBtn(
      "Close Loop",
      "Close active polyline into a loop and compute area (or hold Close hotkey + click)",
      () => this.finishPolylineDraft(session, true),
      "is-close-loop"
    );
    closeLoopBtn.disabled = true;
    row2.appendChild(closeLoopBtn);

    const readoutPill = doc.createElement("span");
    readoutPill.className = "zm-readout";
    readoutPill.textContent = "Click 2 corners around a plot";
    row2.appendChild(readoutPill);

    hud.appendChild(row1);
    hud.appendChild(row2);
    doc.body.appendChild(hud);
    session.hudEl = hud;
    session.hudRefs = {
      plotSelect,
      renameBtn,
      delPlotBtn,
      seriesSwatch,
      seriesSelect,
      seriesEditBtn,
      pointsBtn,
      calibMenuBtn,
      displayBtn,
      guidesBtn,
      compactToolBtn,
      compactReadout,
      closeLoopBtn,
      loupeBtn,
      snapBtn,
      regBtn,
      yAxisBtn,
      savePlotBtn,
      toolButtons,
      statusPill,
      readoutPill
    };
    this.injectedElements.add(hud);
  },

  makeHudDraggable(hud, handle, doc, session, onToggleCollapse = null) {
    if (typeof onToggleCollapse === "function") {
      handle.addEventListener("dblclick", (ev) => {
        ev.preventDefault();
        onToggleCollapse();
      });
    }
    handle.addEventListener("pointerdown", (ev) => {
      ev.preventDefault();
      const rect = hud.getBoundingClientRect();
      const startX = ev.clientX, startY = ev.clientY;
      const origLeft = rect.left, origTop = rect.top;
      hud.style.transform = "none";
      hud.style.left = `${origLeft}px`;
      hud.style.top = `${origTop}px`;
      handle.style.cursor = "grabbing";
      const onMove = (mev) => {
        const nx = Math.max(4, Math.min(doc.documentElement.clientWidth - 80, origLeft + (mev.clientX - startX)));
        const ny = Math.max(4, Math.min(doc.documentElement.clientHeight - 40, origTop + (mev.clientY - startY)));
        hud.style.left = `${nx}px`;
        hud.style.top = `${ny}px`;
        session.hudPos = { left: nx, top: ny };
      };
      const onUp = () => {
        handle.style.cursor = "grab";
        doc.removeEventListener("pointermove", onMove, true);
        doc.removeEventListener("pointerup", onUp, true);
      };
      doc.addEventListener("pointermove", onMove, true);
      doc.addEventListener("pointerup", onUp, true);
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
      this.syncSelectOptions(sel, doc, "__empty__", [["__new__", "No plot yet — select area"]]);
      sel.value = "__new__";
      return;
    }

    const sig = session.plots
      .map((p) => `${p.id}${p.label}${p.pageIndex}${p.measurements.length}${p.dirty ? 1 : 0}`)
      .join("\n");
    const options = [
      ...session.plots.map((p) => [
        String(p.id),
        `${p.label} (p.${p.pageIndex + 1}, ${p.measurements.length}m)${p.dirty ? "*" : ""}`
      ]),
      ["__new__", "+ New Plot Area…"]
    ];
    this.syncSelectOptions(sel, doc, sig, options);

    if (session.activePlotId != null && session.plots.some((p) => p.id === session.activePlotId)) {
      sel.value = String(session.activePlotId);
    } else {
      sel.value = "__new__";
    }
  },

  syncSeriesSelector(session) {
    const sel = session?.hudRefs?.seriesSelect;
    const swatch = session?.hudRefs?.seriesSwatch;
    const editBtn = session?.hudRefs?.seriesEditBtn;
    if (!sel) return;
    const doc = session.viewerDoc;

    const plot = this.getActivePlot(session);
    if (!plot) {
      this.syncSelectOptions(sel, doc, "__none__", [["", "No series"]]);
      sel.disabled = true;
      sel.style.opacity = "0.45";
      if (swatch) swatch.style.background = "#64748b";
      if (editBtn) editBtn.style.opacity = "0.45";
      return;
    }

    const config = this.getConfig();
    this.ensurePlotSeries(plot, config);
    sel.disabled = false;
    sel.style.opacity = "1";
    if (editBtn) editBtn.style.opacity = "1";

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
      plot.series.map((s) => `${s.id}${s.name}${ptCounts.get(s.id) || 0}`).join("\n");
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
    if (session?.hudRefs?.compactReadout) session.hudRefs.compactReadout.textContent = text;
  },

  updateHUD(session, liveText = null) {
    this.syncInteractionState(session);
    if (!session?.hudRefs) return;
    const {
      toolButtons, statusPill, readoutPill, compactReadout, compactToolBtn, renameBtn, delPlotBtn,
      pointsBtn, displayBtn, guidesBtn, closeLoopBtn, savePlotBtn, calibMenuBtn, loupeBtn, snapBtn, regBtn, yAxisBtn
    } = session.hudRefs;
    const activePlot = this.getActivePlot(session);
    const hasPlot = Boolean(activePlot);
    const config = this.getConfig();

    this.syncPlotSelector(session);
    this.syncSeriesSelector(session);

    for (const [key, btn] of Object.entries(toolButtons)) {
      const selected = session.tool === key;
      const disabled = key !== "area" && !hasPlot;
      btn.classList.toggle("is-active", selected);
      btn.classList.toggle("is-disabled", disabled);
      btn.setAttribute("aria-pressed", String(selected));
    }

    const calibTools = ["scale", "calibX", "calibY", "calibY2", "calibHomography", "calibPolar", "calibTernary"];
    if (calibMenuBtn) {
      const isCalib = calibTools.includes(session.tool);
      calibMenuBtn.classList.toggle("is-active", isCalib);
      calibMenuBtn.classList.toggle("is-disabled", !hasPlot);
      calibMenuBtn.textContent = isCalib ? `${TOOL_LABELS[session.tool]} ▾` : "Calibrate ▾";
    }

    if (displayBtn) {
      const dm = session.displayMode || "smart";
      const labels = { smart: "Show: Smart", all: "Show: All", marks: "Show: Marks", off: "Show: Off" };
      displayBtn.textContent = labels[dm] || "Show: Smart";
      displayBtn.classList.toggle("is-display-marks", dm === "marks");
      displayBtn.classList.toggle("is-display-off", dm === "off");
    }
    if (guidesBtn) {
      guidesBtn.classList.toggle("is-toggled-sky", Boolean(session.axisGuidesActive));
      guidesBtn.setAttribute("aria-pressed", String(Boolean(session.axisGuidesActive)));
    }
    if (compactToolBtn) {
      compactToolBtn.textContent = `${session.tool ? (TOOL_LABELS[session.tool] || session.tool) : "No Tool"} ▾`;
      compactToolBtn.classList.toggle("is-active", Boolean(session.tool));
    }
    if (pointsBtn) {
      pointsBtn.classList.toggle("is-disabled", !hasPlot);
    }

    if (closeLoopBtn) {
      const canClose = Boolean(
        session.draft && session.draft.tool === "polyline" && session.draft.points.length >= 3
      );
      closeLoopBtn.disabled = !canClose;
    }
    if (loupeBtn) {
      loupeBtn.classList.toggle("is-toggled-sky", Boolean(session.loupeActive));
      loupeBtn.setAttribute("aria-pressed", String(Boolean(session.loupeActive)));
    }
    if (snapBtn) {
      snapBtn.classList.toggle("is-toggled-purple", Boolean(session.curveSnapActive));
      snapBtn.setAttribute("aria-pressed", String(Boolean(session.curveSnapActive)));
    }
    if (regBtn) {
      regBtn.classList.toggle("is-toggled-green", Boolean(session.regressionActive));
      regBtn.setAttribute("aria-pressed", String(Boolean(session.regressionActive)));
    }
    if (yAxisBtn) {
      const hasY2 = Boolean(activePlot?.calibration?.y2Axis);
      const useY2 = session.activeYAxis === "y2" && hasY2;
      yAxisBtn.textContent = useY2 ? "Y2" : "Y1";
      yAxisBtn.classList.toggle("is-disabled", !hasY2);
      yAxisBtn.classList.toggle("is-toggled-amber", useY2);
      yAxisBtn.setAttribute("aria-pressed", String(useY2));
    }

    renameBtn.classList.toggle("is-disabled", !hasPlot);
    if (delPlotBtn) delPlotBtn.classList.toggle("is-disabled", !hasPlot);
    savePlotBtn.classList.toggle("is-disabled", !hasPlot);
    savePlotBtn.textContent = activePlot ? (activePlot.dirty ? "Save Plot*" : "Saved ✓") : "Save Plot";

    statusPill.textContent = activePlot
      ? `${activePlot.label}: ${this.formatCalibrationSummary(activePlot.calibration)}`
      : "Step 1: Select a Plot Area";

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
          : `${activePlot.label} — calibrate or measure`;
      }
    }
    if (compactReadout) compactReadout.textContent = readoutPill.textContent;
  },

  toggleAxisGuides(reader) {
    const session = this.sessions.get(reader);
    if (!session) return;
    session.axisGuidesActive = !session.axisGuidesActive;
    if (session.hoverPageIndex != null) {
      this.renderPageOverlay(session, session.hoverPageIndex, { draftOnly: true });
    }
    this.updateHUD(session, `Axis projection crosshairs: ${session.axisGuidesActive ? "ON" : "OFF"}`);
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
        return;
      }
      for (const { m, measIndex } of entries) {
        const row = doc.createElement("div");
        row.className = "zm-pt-row";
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
          plot.dirty = true;
          session.selectedTarget = null;
          session.hoveredMeas = null;
          this.renderPageOverlay(session, plot.pageIndex);
          this.updateHUD(session, `Deleted point #${m.id} (Ctrl+Z to undo)`);
          renderRows();
        });
        row.appendChild(btn);
        row.appendChild(del);
        pop.appendChild(row);
      }
    };

    renderRows();
    doc.body.appendChild(pop);
    const r = anchorEl.getBoundingClientRect();
    const popW = pop.offsetWidth || 235;
    pop.style.left = `${Math.max(8, Math.min(doc.documentElement.clientWidth - popW - 8, r.left))}px`;
    pop.style.top = `${Math.max(8, Math.min(doc.documentElement.clientHeight - 250, r.bottom + 5))}px`;
    const dismiss = (ev) => {
      if (!pop.contains(ev.target) && ev.target !== anchorEl) this.closeHudPopover(session);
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
    if (session?.calibPopoverEl) {
      try { session.calibPopoverEl.remove(); } catch (_) {}
      this.injectedElements.delete(session.calibPopoverEl);
      session.calibPopoverEl = null;
    }
    this.syncInteractionState(session);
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
  },

  toggleLoupe(reader) {
    const session = this.sessions.get(reader);
    if (!session) return;
    session.loupeActive = !session.loupeActive;
    if (!session.loupeActive) this.hideLoupe(session);
    this.updateHUD(session, `Magnifier Loupe: ${session.loupeActive ? "ON" : "OFF"}`);
  },

  toggleCurveSnap(reader) {
    const session = this.sessions.get(reader);
    if (!session) return;
    session.curveSnapActive = !session.curveSnapActive;
    this.updateHUD(session, `Curve Contrast Snap: ${session.curveSnapActive ? "ON" : "OFF"}`);
  },

  toggleActiveYAxis(reader) {
    const session = this.sessions.get(reader);
    const plot = this.getActivePlot(session);
    if (!session || !plot) return;
    if (!plot.calibration?.y2Axis) {
      this.showToast("Calibrate Secondary Y2-Axis first from the toolbar menu.", 3000);
      return;
    }
    session.activeYAxis = session.activeYAxis === "y2" ? "y1" : "y2";
    this.updateHUD(session, `Active Y-Axis: ${session.activeYAxis.toUpperCase()}`);
  },

  renameActivePlot(reader) {
    const session = this.sessions.get(reader);
    const plot = this.getActivePlot(session);
    if (!plot) {
      this.showToast("No active plot selected.", 2500);
      return;
    }

    const newLabel = this.promptText(
      "Plot Title",
      "Enter a title/label for this plot (e.g., 'Fig. 2a — Stress-Strain'):",
      plot.label
    );
    if (newLabel === null) return;
    this.pushHistory(session, "Rename Plot");
    if (newLabel.trim()) plot.label = newLabel.trim();

    const newNote = this.promptText(
      `Plot Comment Note (${plot.label})`,
      "Optional custom note to include in this plot's saved Zotero comment (leave blank for none):",
      plot.note || ""
    );
    if (newNote !== null) {
      plot.note = newNote.trim();
    }

    plot.dirty = true;
    this.renderPageOverlay(session, plot.pageIndex);
    this.updateHUD(session, `Updated ${plot.label}`);
  },

  createNewPointSeries(reader) {
    const session = this.sessions.get(reader);
    const plot = this.getActivePlot(session);
    if (!plot) {
      this.showToast("Select a Plot Area first.", 2500);
      return;
    }
    const config = this.getConfig();
    this.ensurePlotSeries(plot, config);

    let maxSid = 0;
    for (const s of plot.series) {
      if (s.id > maxSid) maxSid = s.id;
    }
    const nextId = maxSid + 1;
    const defaultName = `Series ${nextId}`;

    const name = this.promptText(
      `New Point Series (${plot.label})`,
      "Enter a name for the new point series (e.g., 'Control', 'Treated', 'Run 2'):",
      defaultName
    );
    if (name === null) {
      this.syncSeriesSelector(session);
      return;
    }

    const cleanName = name.trim() || defaultName;
    const color = this.getNextSeriesColor(plot, config);
    const newSeries = { id: nextId, name: cleanName, color };
    plot.series.push(newSeries);
    plot.activeSeriesId = newSeries.id;
    plot.dirty = true;
    session.tool = "point";
    session.draft = null;
    this.renderAllOverlays(session);
    this.updateHUD(session, `Created ${cleanName} (${plot.label}) — Point tool active`);
  },

  renameActiveSeries(reader) {
    const session = this.sessions.get(reader);
    const plot = this.getActivePlot(session);
    if (!plot) {
      this.showToast("No active plot selected.", 2500);
      return;
    }
    const config = this.getConfig();
    const series = this.getActiveSeries(plot, config);
    if (!series) return;

    const newName = this.promptText(
      `Rename Point Series (${plot.label})`,
      "Enter a new name for this point series:",
      series.name
    );
    if (newName === null) return;
    this.pushHistory(session, "Rename Series");
    if (newName.trim()) series.name = newName.trim();

    const newColor = this.promptText(
      `Series Color (${series.name})`,
      "Optional hex color for this series (e.g., #2ea8e5, #2e9e4f, #f59e0b):",
      series.color
    );
    if (newColor !== null && /^#[0-9a-fA-F]{3,8}$/.test(newColor.trim())) {
      series.color = newColor.trim();
    }

    plot.dirty = true;
    this.renderPageOverlay(session, plot.pageIndex);
    this.updateHUD(session, `Updated series "${series.name}"`);
  },

  clearActiveSeriesPoints(reader) {
    const session = this.sessions.get(reader);
    const plot = this.getActivePlot(session);
    if (!plot) {
      this.showToast("No active plot selected.", 2000);
      return;
    }
    const config = this.getConfig();
    const series = this.getActiveSeries(plot, config);
    if (!series) return;
    const defaultSid = plot.series[0].id;
    const isSeriesPt = (m) => m.type === "point" && (Number(m.seriesId) || defaultSid) === series.id;
    if (!plot.measurements.some(isSeriesPt)) {
      this.showToast(`No points in "${series.name}" to clear.`, 2000);
      return;
    }
    this.pushHistory(session, "Clear Series Points");
    const before = plot.measurements.length;
    plot.measurements = plot.measurements.filter((m) => !isSeriesPt(m));
    const removed = before - plot.measurements.length;
    plot.dirty = true;
    this.renderPageOverlay(session, plot.pageIndex);
    this.updateHUD(session, `Cleared ${removed} point(s) in "${series.name}"`);
  },

  deleteActiveSeries(reader) {
    const session = this.sessions.get(reader);
    const plot = this.getActivePlot(session);
    if (!plot) {
      this.showToast("No active plot selected.", 2000);
      return;
    }
    const config = this.getConfig();
    this.ensurePlotSeries(plot, config);
    const series = this.getActiveSeries(plot, config);
    if (!series) return;

    if (plot.series.length <= 1) {
      this.clearActiveSeriesPoints(reader);
      return;
    }

    this.pushHistory(session, "Delete Series");
    const defaultSid = plot.series[0].id;
    const name = series.name;
    plot.measurements = plot.measurements.filter(
      (m) => !(m.type === "point" && (Number(m.seriesId) || defaultSid) === series.id)
    );
    plot.series = plot.series.filter((s) => s.id !== series.id);
    plot.activeSeriesId = plot.series[0].id;
    plot.dirty = true;
    this.renderPageOverlay(session, plot.pageIndex);
    this.updateHUD(session, `Deleted series "${name}"`);
  },

  pushHistory(session, label = "Action") {
    if (!session) return;
    try {
      const snap = this.cloneSessionSnapshot(session);
      session.undoStack.push({ label, snap });
      if (session.undoStack.length > 50) session.undoStack.shift();
      session.redoStack = [];
    } catch (_) {
      // Ignore serialization error
    }
  },

  stepHistory(session, fromStack, toStack, verb) {
    const curSnap = this.cloneSessionSnapshot(session);
    const entry = fromStack.pop();
    toStack.push({ label: entry.label, snap: curSnap });
    const restored = this.deepClone(entry.snap);
    if (verb === "Undid" && (entry.label === "Delete Plot" || entry.label === "Clear All Plots")) {
      for (const p of restored.plots) p.dirty = true;
    }
    session.plots = restored.plots;
    session.activePlotId = restored.activePlotId;
    session.nextPlotId = restored.nextPlotId;
    session.selectedTarget = null;
    this.renderAllOverlays(session);
    this.updateHUD(session, `${verb}: ${entry.label}`);
  },

  undoLast(reader) {
    const session = this.sessions.get(reader);
    if (!session) return;
    if (session.draft) {
      const draftPage = session.draft.pageIndex;
      session.draft = null;
      this.renderPageOverlay(session, draftPage, { draftOnly: true });
      this.updateHUD(session);
      return;
    }
    if (session.undoStack?.length) {
      this.stepHistory(session, session.undoStack, session.redoStack, "Undid");
      return;
    }
    const plot = this.getActivePlot(session);
    if (!plot || !plot.measurements.length) {
      this.showToast("Nothing to undo.", 2000);
      return;
    }
    const removed = plot.measurements.pop();
    plot.dirty = true;
    this.renderPageOverlay(session, plot.pageIndex);
    this.updateHUD(session, `Undid #${removed.id} in ${plot.label}`);
  },

  redoLast(reader) {
    const session = this.sessions.get(reader);
    if (!session?.redoStack?.length) {
      this.showToast("Nothing to redo.", 2000);
      return;
    }
    this.stepHistory(session, session.redoStack, session.undoStack, "Redid");
  },

  clearActivePlotMeasurements(reader) {
    const session = this.sessions.get(reader);
    const plot = this.getActivePlot(session);
    if (!plot) {
      this.showToast("No active plot selected.", 2000);
      return;
    }
    this.pushHistory(session, "Clear Measurements");
    session.draft = null;
    plot.measurements = [];
    plot.dirty = true;
    this.renderPageOverlay(session, plot.pageIndex);
    this.updateHUD(session, `Cleared measurements in ${plot.label}`);
  },

  resetActivePlotCalibration(reader) {
    const session = this.sessions.get(reader);
    const plot = this.getActivePlot(session);
    if (!plot) {
      this.showToast("No active plot selected.", 2000);
      return;
    }
    this.pushHistory(session, "Reset Calibration");
    plot.calibration = {};
    plot.dirty = true;
    this.renderPageOverlay(session, plot.pageIndex);
    this.updateHUD(session, `Reset calibration for ${plot.label}`);
  },

  deleteActivePlot(reader) {
    const session = this.sessions.get(reader);
    const plot = this.getActivePlot(session);
    if (!plot) {
      this.showToast("No active plot to delete.", 2000);
      return;
    }
    this.pushHistory(session, "Delete Plot");
    const pageIndex = plot.pageIndex;
    const label = plot.label;
    const removeKeys = [plot.savedAreaKey, plot.recoveredStoreKey].filter(Boolean);
    session.draft = null;
    session.plots = session.plots.filter((p) => p.id !== plot.id);
    if (removeKeys.length) this.removePlotsFromStoreNote(reader, removeKeys);
    if (session.plots.length) {
      const samePage = session.plots.find((p) => p.pageIndex === pageIndex);
      session.activePlotId = (samePage || session.plots[session.plots.length - 1]).id;
    } else {
      session.activePlotId = null;
      session.tool = "area";
    }
    this.renderAllOverlays(session);
    this.updateHUD(session, `Deleted ${label} (Ctrl+Z to undo)`);
  },

  clearAllPlots(reader) {
    const session = this.sessions.get(reader);
    if (!session) return;
    if (session.plots.length) this.pushHistory(session, "Clear All Plots");
    const removeKeys = session.plots
      .flatMap((p) => [p.savedAreaKey, p.recoveredStoreKey])
      .filter(Boolean);
    session.draft = null;
    session.plots = [];
    if (removeKeys.length) this.removePlotsFromStoreNote(reader, removeKeys);
    session.activePlotId = null;
    session.tool = "area";
    this.renderAllOverlays(session);
    this.updateHUD(session, "Cleared all plots (Ctrl+Z to undo)");
  },

  toggleRegression(reader) {
    const session = this.sessions.get(reader);
    if (!session) return;
    session.regressionActive = !session.regressionActive;
    this.renderAllOverlays(session);
    const activePlot = this.getActivePlot(session);
    const stats = activePlot ? this.computeSeriesStats(activePlot, activePlot.activeSeriesId, this.getConfig()) : null;
    const msg = session.regressionActive
      ? stats && stats.n >= 2
        ? `Regression ON (${stats.seriesName}, n=${stats.n})`
        : "Regression ON (add 2+ points in a series to display)"
      : "Regression overlay OFF";
    this.updateHUD(session, msg);
  }
});
