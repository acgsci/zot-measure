/* global Zotero, ZotMeasurePlugin, PLUGIN_ID, PLUGIN_VERSION, BUTTON_GROUP_ID, BUTTON_ID, MENU_BTN_ID, POPUP_ID, HUD_ID, OVERLAY_CLASS, STYLE_ID, ACTIVE_CLASS, SVG_NS, TOOL_LABELS, TOOL_HOTKEYS, TOOL_SHORT_LABELS, CALIB_TOOLS, MEAS_TOOLS, SERIES_COLORS */
// Toolbar UI, floating HUD, unified menus, dialogs & selectors

Object.assign(ZotMeasurePlugin, {
  removeUIFromReader(reader) {
    const docs = [
      reader?._iframeWindow?.document,
      reader?._internalReader?._primaryView?._iframeWindow?.document,
      reader?._internalReader?._secondaryView?._iframeWindow?.document
    ];
    for (const doc of docs) {
      if (!doc) continue;
      try {
        for (const id of [BUTTON_GROUP_ID, BUTTON_ID, MENU_BTN_ID, POPUP_ID, HUD_ID, STYLE_ID]) {
          const el = doc.getElementById(id);
          if (el) el.remove();
        }
        doc.documentElement?.classList?.remove(ACTIVE_CLASS);
        doc.documentElement?.classList?.remove("zotero-zot-measure-crosshair");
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
    try {
      this.readerToolbarRefs?.set(reader, { toolbarDoc: doc, toolbarBtn: button });
    } catch (_) {}
    this.attachReaderShortcutTargets(reader, doc, button);
    Promise.resolve()
      .then(async () => {
        const wait = (p) =>
          p ? Promise.race([p, new Promise((r) => setTimeout(r, 5000))]) : null;
        try { await wait(reader?._initPromise); } catch (_) {}
        try { await wait(reader?._internalReader?._primaryView?.initializedPromise); } catch (_) {}
        this.attachReaderShortcutTargets(reader, doc, button);
      })
      .catch(() => {});

    this.injectedElements.add(group);
    append(group);
  },

  attachShortcutToDocument(targetDoc, boundReader = null, boundToolbarDoc = null, boundBtn = null) {
    if (!targetDoc || this.toolbarShortcutListeners?.has(targetDoc)) return;
    const onShortcut = (ev) => {
      if (!ev.altKey || !ev.shiftKey || ev.ctrlKey || ev.metaKey) return;
      const tEl = ev.target?.nodeType === 3 ? ev.target.parentElement : ev.target;
      const tag = String(tEl?.tagName || "").toUpperCase();
      if (["INPUT", "TEXTAREA", "SELECT"].includes(tag) || tEl?.isContentEditable) return;
      const kLower = String(ev.key || "").toLowerCase();
      if (kLower !== "m" && ev.code !== "KeyM") return;
      ev.preventDefault();
      ev.stopPropagation();
      ev.stopImmediatePropagation?.();
      this.handleGlobalToggleShortcut(ev, boundReader, boundToolbarDoc, boundBtn);
    };
    targetDoc._zmShortcutHandler = onShortcut;
    targetDoc.addEventListener("keydown", onShortcut, true);
    if (this.toolbarShortcutListeners) this.toolbarShortcutListeners.set(targetDoc, onShortcut);
  },

  attachAnnClickToDocument(targetDoc, reader, toolbarDoc, toolbarBtn) {
    if (!targetDoc || this.readerAnnClickListeners?.has(targetDoc)) return;
    const onClick = (ev) => {
      try {
        const t = ev.target;
        const el = t?.nodeType === 3 ? t.parentElement : t;
        if (el?.closest?.(`#${HUD_ID}, .zm-popover, .zm-calib-pop, .zm-cursor-menu`)) return;
        const annEl = el?.closest?.(
          "[data-sidebar-annotation-id], [data-annotation-id], [data-annotation-key], .annotation, .annotationLayer"
        );
        const inViewerPage = Boolean(el?.closest?.("#viewer .page[data-page-number], #viewer"));
        if (!annEl && !inViewerPage) return;
        let rawKey =
          annEl?.getAttribute?.("data-sidebar-annotation-id") ||
          annEl?.getAttribute?.("data-annotation-id") ||
          annEl?.getAttribute?.("data-annotation-key") ||
          annEl?.dataset?.sidebarAnnotationId ||
          annEl?.dataset?.annotationId ||
          annEl?.dataset?.annotationKey ||
          "";
        if (rawKey.startsWith("annotation-")) rawKey = rawKey.slice("annotation-".length);
        const win = targetDoc.defaultView || Zotero.getMainWindow?.();
        const schedule = typeof win?.setTimeout === "function" ? win.setTimeout.bind(win) : setTimeout;
        const tryActivate = (allowRetry) => {
          let key = rawKey;
          if (!key) {
            try {
              const ir = reader?._internalReader;
              key = ir?._state?.selectedAnnotationIDs?.[0] || ir?._selectedAnnotationIDs?.[0] || "";
            } catch (_) {}
          }
          if (key) {
            Promise.resolve(
              this.activateFromZotMeasureAnnotation(reader, toolbarDoc, toolbarBtn, key)
            ).catch(() => {});
          } else if (allowRetry) {
            schedule(() => tryActivate(false), 120);
          }
        };
        schedule(() => tryActivate(true), 45);
      } catch (_) {}
    };
    targetDoc.addEventListener("click", onClick, true);
    this.readerAnnClickListeners?.set(targetDoc, onClick);
  },

  async activateFromZotMeasureAnnotation(reader, toolbarDoc, toolbarBtn, annKey) {
    if (!reader || !annKey) return;
    const existing = this.sessions.get(reader);
    if (existing?.active) {
      await this.syncActivePlotFromAnnotation(existing, annKey);
      return;
    }

    let isZotMeasure = Boolean(
      existing?.plots?.some((p) => p.savedAreaKey === annKey || p.recoveredStoreKey === annKey)
    );
    if (!isZotMeasure) {
      try {
        const itemID = this.getReaderItemID?.(reader);
        const attachment = itemID && Zotero.Items?.getAsync ? await Zotero.Items.getAsync(itemID) : null;
        if (!attachment) return;
        const anns = attachment.getAnnotations?.() || [];
        const ann = anns.find((a) => a.key === annKey);
        if (!ann) return;
        const tag = this.getConfig?.()?.annotationTag || "zot-measurement";
        const hasTag = Boolean(
          ann.hasTag?.(tag) || (ann.getTags?.() || []).some((t) => t.tag === tag)
        );
        const hasEmbedded = String(ann.annotationComment || "").includes("[zot-measure-data:");
        isZotMeasure = hasTag || hasEmbedded;
        if (!isZotMeasure && typeof this.loadAttachmentPlotsFromStoreNote === "function") {
          const storeMap = await this.loadAttachmentPlotsFromStoreNote(attachment);
          isZotMeasure = Boolean(storeMap?.[annKey]);
        }
      } catch (_) {
        return;
      }
    }
    if (!isZotMeasure) return;

    const ref = this.readerToolbarRefs?.get(reader);
    const tbDoc = toolbarDoc || ref?.toolbarDoc || reader?._iframeWindow?.document || null;
    const tbBtn = toolbarBtn || ref?.toolbarBtn || (tbDoc ? tbDoc.getElementById(BUTTON_ID) : null) || null;
    const session = await this.ensureSession(reader, tbDoc, tbBtn);
    if (!session) return;
    this.setRulerActive(session, true);
    if (!session.importedOnce) {
      session.importedOnce = true;
      try {
        await this.importPlotsFromZotero(reader, { showToast: false, silentIfNone: true });
      } catch (_) {}
    }
    await this.syncActivePlotFromAnnotation(session, annKey);
  },

  attachReaderShortcutTargets(reader, toolbarDoc, toolbarBtn) {
    const readerDocs = new Set();
    const addDoc = (d) => {
      if (d && typeof d.addEventListener === "function") readerDocs.add(d);
    };
    addDoc(toolbarDoc);
    try { addDoc(reader?._iframeWindow?.document); } catch (_) {}
    try { addDoc(reader?._internalReader?._iframeWindow?.document); } catch (_) {}
    try { addDoc(reader?._internalReader?._primaryView?._iframeWindow?.document); } catch (_) {}
    try { addDoc(reader?._internalReader?._secondaryView?._iframeWindow?.document); } catch (_) {}
    try {
      for (const frame of toolbarDoc?.querySelectorAll?.("iframe") || []) {
        try { addDoc(frame.contentDocument); } catch (_) {}
      }
    } catch (_) {}
    try {
      for (const frame of reader?._iframeWindow?.document?.querySelectorAll?.("iframe") || []) {
        try { addDoc(frame.contentDocument); } catch (_) {}
      }
    } catch (_) {}
    for (const d of readerDocs) {
      this.attachShortcutToDocument(d, reader, toolbarDoc, toolbarBtn);
      this.attachAnnClickToDocument(d, reader, toolbarDoc, toolbarBtn);
    }
    try {
      const topWin = toolbarDoc?.defaultView?.top;
      const topDoc = topWin?.document;
      if (topDoc && !readerDocs.has(topDoc)) {
        if (topWin?.Zotero_Tabs) {
          this.attachShortcutToDocument(topDoc, null, null, null);
        } else {
          this.attachShortcutToDocument(topDoc, reader, toolbarDoc, toolbarBtn);
        }
      }
    } catch (_) {}
    try {
      const mainDoc = Zotero.getMainWindow?.()?.document || null;
      if (mainDoc && !readerDocs.has(mainDoc)) {
        this.attachShortcutToDocument(mainDoc, null, null, null);
      }
    } catch (_) {}
  },

  handleGlobalToggleShortcut(ev, reader = null, toolbarDoc = null, toolbarBtn = null) {
    const now = Date.now();
    if (this._lastShortcutToggleMs && now - this._lastShortcutToggleMs < 150) return;
    this._lastShortcutToggleMs = now;
    let targetReader = reader;
    let targetDoc = toolbarDoc;
    let targetBtn = toolbarBtn;
    if (!targetReader) {
      const win = ev?.view?.top || Zotero.getMainWindow?.();
      try {
        const tabID = win?.Zotero_Tabs?.selectedID;
        if (tabID && typeof Zotero.Reader?.getByTabID === "function") {
          targetReader = Zotero.Reader.getByTabID(tabID) || null;
        }
      } catch (_) {}
      if (!targetReader && win) {
        try {
          for (const r of this.getOpenReaders?.() || []) {
            if (
              r?._iframeWindow?.top === win ||
              r?._internalReader?._primaryView?._iframeWindow?.top === win
            ) {
              targetReader = r;
              break;
            }
          }
        } catch (_) {}
      }
    }
    if (!targetReader) return;
    if (!targetDoc || !targetBtn) {
      const existingSession = this.sessions.get(targetReader);
      const ref = this.readerToolbarRefs?.get(targetReader);
      targetDoc = targetDoc || existingSession?.toolbarDoc || ref?.toolbarDoc || targetReader?._iframeWindow?.document || null;
      targetBtn = targetBtn || existingSession?.toolbarBtn || ref?.toolbarBtn || (targetDoc ? targetDoc.getElementById(BUTTON_ID) : null) || null;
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
    if (turningOn && !this.getActivePlot(session)) {
      session.tool = session.plots.length ? null : "area";
    }
    this.setRulerActive(session, turningOn);
    if (turningOn && !session.importedOnce) {
      session.importedOnce = true;
      Promise.resolve(
        this.importPlotsFromZotero(reader, { showToast: true, silentIfNone: true })
      ).catch((err) => {
        Zotero.debug(`[ZotMeasure] Auto-import skipped: ${err?.message || err}`);
      });
    }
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

  ensureActiveStyle(session, docOverride = null) {
    const doc = docOverride || session.viewerDoc;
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
      .${ACTIVE_CLASS}.zotero-zot-measure-crosshair #viewerContainer,
      .${ACTIVE_CLASS}.zotero-zot-measure-crosshair #viewer,
      .${ACTIVE_CLASS}.zotero-zot-measure-crosshair #viewer .page,
      .${ACTIVE_CLASS}.zotero-zot-measure-crosshair .${OVERLAY_CLASS} {
        cursor: crosshair !important;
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
      #${HUD_ID}, .zm-popover, .zm-calib-pop, .zm-loupe-wrap, .zm-cursor-menu, .zm-stats-card {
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
        #${HUD_ID}, .zm-popover, .zm-calib-pop, .zm-loupe-wrap, .zm-cursor-menu, .zm-stats-card {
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
        position: fixed; top: 8px; left: 0;
        z-index: 99990; display: flex; flex-direction: column; gap: 4px;
        width: fit-content; max-width: none; box-sizing: border-box;
        --zm-sx: 1;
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
        flex-wrap: nowrap;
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
      #${HUD_ID} .zm-btn.has-badge {
        display: inline-flex; align-items: center; justify-content: center; gap: 5px;
      }
      #${HUD_ID} .zm-btn.has-badge .zm-btn-lbl {
        overflow: hidden; text-overflow: ellipsis;
      }
      #${HUD_ID} .zm-btn .zm-hotkey-badge {
        font-family: ui-monospace, SFMono-Regular, monospace; font-size: 9.5px;
        opacity: 0.72; line-height: 1; flex-shrink: 0;
        padding: 1px 3.5px; border-radius: 3px;
        background: var(--zm-btn-bg); border: 1px solid var(--zm-border);
      }
      #${HUD_ID} .zm-btn.is-active .zm-hotkey-badge {
        opacity: 0.95; background: rgba(255, 255, 255, 0.22); border-color: rgba(255, 255, 255, 0.45);
      }
      #${HUD_ID} .zm-btn:hover:not(:disabled) { background: var(--zm-btn-hover); }
      #${HUD_ID} .zm-btn:disabled, #${HUD_ID} .zm-btn.is-disabled { opacity: 0.42; cursor: default; }
      #${HUD_ID} .zm-btn.is-active { background: #2ea8e5; border-color: #0284c7; color: #ffffff; font-weight: 600; }
      #${HUD_ID} .zm-btn.is-step-done { border-color: rgba(34, 197, 94, 0.55); }
      #${HUD_ID} .zm-btn.is-save { position: relative; overflow: hidden; background: rgba(95, 178, 54, 0.22); border-color: rgba(95, 178, 54, 0.72); min-width: 96px; }
      #${HUD_ID} .zm-btn.is-save > * { position: relative; z-index: 1; }
      #${HUD_ID} .zm-btn.is-save::before {
        content: ""; position: absolute; inset: 0;
        background: rgba(34, 197, 94, 0.45);
        transform-origin: left center; transform: scaleX(0);
        pointer-events: none; z-index: 0;
      }
      #${HUD_ID} .zm-btn.is-save.is-holding::before {
        transform: scaleX(1); transition: transform 500ms linear;
      }
      #${HUD_ID} .zm-btn.is-save.is-saving, #${HUD_ID} .zm-btn.is-save.is-saving:disabled { opacity: 0.55; cursor: progress; }
      #${HUD_ID} .zm-btn.is-save.is-dirty { background: rgba(245, 158, 11, 0.28); border-color: rgba(245, 158, 11, 0.85); font-weight: 600; }
      #${HUD_ID} .zm-btn.is-cal-menu.is-uncalibrated { background: rgba(245, 158, 11, 0.28); border-color: rgba(245, 158, 11, 0.85); font-weight: 600; }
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
      #${HUD_ID}.is-narrow {
        padding: 5px calc(7px * var(--zm-sx, 1));
      }
      #${HUD_ID}.is-narrow .zm-row1 {
        gap: calc(4px * var(--zm-sx, 1));
        overflow: hidden;
      }
      #${HUD_ID}.is-narrow .zm-btn {
        padding: 2.5px calc(6px * var(--zm-sx, 1));
        flex: 0 1 auto;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      #${HUD_ID}.is-narrow .zm-btn.has-badge {
        gap: calc(5px * var(--zm-sx, 1));
      }
      #${HUD_ID}.is-narrow .zm-btn.is-handle,
      #${HUD_ID}.is-narrow .zm-btn.is-help {
        width: calc(24px * var(--zm-sx, 1));
        min-width: 18px;
        padding: 2.5px 0;
      }
      #${HUD_ID}.is-narrow .zm-btn.is-area-btn { flex-basis: calc(84px * var(--zm-sx, 1)); min-width: 0; }
      #${HUD_ID}.is-narrow .zm-btn.is-cal-menu { flex-basis: calc(112px * var(--zm-sx, 1)); min-width: 0; }
      #${HUD_ID}.is-narrow .zm-btn.is-meas-menu { flex-basis: calc(106px * var(--zm-sx, 1)); min-width: 0; }
      #${HUD_ID}.is-narrow .zm-btn.is-save { flex-basis: calc(96px * var(--zm-sx, 1)); min-width: 0; }
      #${HUD_ID}.is-narrow .zm-btn.is-close-loop { flex-basis: calc(76px * var(--zm-sx, 1)); min-width: 0; }
      #${HUD_ID}.is-narrow .zm-btn.is-display { flex-basis: calc(78px * var(--zm-sx, 1)); min-width: 0; }
      #${HUD_ID}.is-narrow .zm-btn.is-yaxis { flex-basis: calc(30px * var(--zm-sx, 1)); min-width: 0; }
      #${HUD_ID}.is-narrow .zm-select {
        padding: 2px calc(4px * var(--zm-sx, 1));
        flex: 0 1 auto;
        min-width: 0;
      }
      #${HUD_ID}.is-narrow .zm-select.is-plot {
        width: calc(146px * var(--zm-sx, 1));
        min-width: 0;
      }
      #${HUD_ID}.is-narrow .zm-select.is-series {
        max-width: calc(116px * var(--zm-sx, 1));
        min-width: 0;
      }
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
        position: fixed; z-index: 99997; padding: 7px 9px; border-radius: 7px;
        background: var(--zm-bg); color: var(--zm-fg);
        border: 1px solid rgba(14, 165, 233, 0.5); box-shadow: var(--zm-shadow);
        font-family: system-ui, -apple-system, sans-serif; font-size: 11px;
        min-width: 175px; max-width: 225px; box-sizing: border-box;
      }
      .zm-calib-pop h4 { margin: 0 0 5px 0; font-size: 11.5px; color: var(--zm-readout-fg); }
      .zm-calib-grid { display: grid; grid-template-columns: 1fr; gap: 4px; align-items: center; }
      .zm-calib-pop input, .zm-calib-pop select {
        background: var(--zm-bg-elevated); color: var(--zm-fg); border: 1px solid var(--zm-border-strong);
        border-radius: 4px; padding: 3px 6px; font-size: 11px; width: 100%; box-sizing: border-box;
      }
      .zm-calib-pop input, .zm-calib-pop textarea,
      .zm-cursor-menu input, .zm-cursor-menu textarea,
      .zm-popover input, .zm-popover textarea {
        user-select: text !important;
        -moz-user-select: text !important;
        caret-color: var(--zm-fg);
      }
      .zm-calib-pop input::selection, .zm-calib-pop textarea::selection,
      .zm-cursor-menu input::selection, .zm-cursor-menu textarea::selection,
      .zm-popover input::selection, .zm-popover textarea::selection {
        background: #2ea8e5 !important;
        color: #ffffff !important;
      }
      .zm-calib-pop input::-moz-selection, .zm-calib-pop textarea::-moz-selection,
      .zm-cursor-menu input::-moz-selection, .zm-cursor-menu textarea::-moz-selection,
      .zm-popover input::-moz-selection, .zm-popover textarea::-moz-selection {
        background: #2ea8e5 !important;
        color: #ffffff !important;
      }
      .zm-calib-actions { display: flex; justify-content: flex-end; gap: 4px; margin-top: 6px; }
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
      .zm-stats-card {
        position: fixed; z-index: 99994; display: flex; flex-direction: column; gap: 5px;
        min-width: 215px; max-width: 295px; padding: 8px 10px; border-radius: 8px;
        background: var(--zm-bg); color: var(--zm-fg);
        border: 1px solid var(--zm-border); box-shadow: var(--zm-shadow);
        backdrop-filter: blur(8px);
        font-family: system-ui, -apple-system, sans-serif; font-size: 11px;
        pointer-events: auto; user-select: none; -moz-user-select: none;
      }
      .zm-stats-hdr {
        display: flex; align-items: center; gap: 6px; font-weight: 600; font-size: 11.5px;
        padding-bottom: 5px; border-bottom: 1px solid var(--zm-sep);
      }
      .zm-stats-swatch {
        width: 9px; height: 9px; border-radius: 50%; flex-shrink: 0;
        border: 1px solid rgba(255, 255, 255, 0.6);
      }
      .zm-stats-n { margin-left: auto; font-size: 10px; color: var(--zm-fg-muted); font-family: ui-monospace, SFMono-Regular, monospace; }
      .zm-stats-grid { display: flex; flex-direction: column; gap: 1px; }
      .zm-stats-row {
        display: flex; justify-content: space-between; align-items: baseline; gap: 12px;
        padding: 2.5px 4px; border-radius: 4px;
        font-size: 11px; font-variant-numeric: tabular-nums;
      }
      .zm-stats-row:nth-child(even) { background: rgba(128, 128, 128, 0.08); }
      .zm-stats-k { color: var(--zm-fg-muted); font-weight: 500; flex-shrink: 0; }
      .zm-stats-v { font-family: ui-monospace, SFMono-Regular, monospace; font-weight: 500; text-align: right; white-space: nowrap; }
      .zm-stats-toggles {
        display: flex; align-items: center; gap: 4px;
        padding-top: 5px; border-top: 1px solid var(--zm-sep);
      }
      .zm-stats-toggle {
        flex: 1 1 0; border: 1px solid var(--zm-border-strong); background: var(--zm-btn-bg);
        color: var(--zm-fg); border-radius: 4px; padding: 3.5px 8px;
        cursor: pointer; font-size: 11px; font-weight: 600; line-height: 1.25;
      }
      .zm-stats-toggle:hover { background: var(--zm-btn-hover); }
      .zm-stats-toggle.is-on { background: #2ea8e5; border-color: #0284c7; color: #ffffff; }
    `;
    (doc.head || doc.documentElement).appendChild(style);
  },

  clearViewerSelection(session) {
    const activeEl = session?.viewerDoc?.activeElement;
    const activeTag = String(activeEl?.tagName || "").toUpperCase();
    if (
      activeTag === "INPUT" ||
      activeTag === "TEXTAREA" ||
      activeEl?.isContentEditable ||
      activeEl?.closest?.(".zm-calib-pop, .zm-cursor-menu, .zm-popover")
    ) {
      return;
    }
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
      session.hudPos = null;
      this.ensureHUD(session);
      session.hudEl.style.display = "flex";
      this.applyHudPosition(session);
      const win = session.viewerWin || Zotero.getMainWindow?.();
      if (typeof win?.requestAnimationFrame === "function") {
        win.requestAnimationFrame(() => this.applyHudPosition(session));
      }
      try {
        session.toolbarBtn?.blur?.();
        (this.getActiveViewPane?.(session)?.viewerWin || session.viewerWin)?.focus?.();
      } catch (_) {}
    } else {
      this.closeHudPopover(session);
      this.closeCursorMenu(session);
      this.closeCalibrationPopover(session);
      this.hideSeriesStatsCard(session);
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
    let hadFocus = false;
    let popDoc = null;
    if (session?.hudPopoverEl) {
      popDoc = session.hudPopoverEl.ownerDocument || session.viewerDoc;
      try {
        hadFocus = Boolean(session.hudPopoverEl.contains?.(popDoc?.activeElement));
      } catch (_) {}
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
    if (hadFocus) {
      this.restoreViewerFocusAfterDialog?.(session, popDoc);
    }
  },

  bindSelectRightClickRename(el, triggerRename) {
    el.addEventListener("contextmenu", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      ev.stopImmediatePropagation?.();
      triggerRename();
    }, true);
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
      area: "Step 1 (1): Click 2 opposite corners around a plot to create a new Plot Area",
      scale: "Step 2 (B): Click 2 points of a known length to calibrate a Scale Bar",
      calibX: "Step 2 (X): Click 2 known ticks on the X-axis (Linear / Log10 / ln)",
      calibY: "Step 2 (Y): Click 2 known ticks on the Y-axis (Linear / Log10 / ln)",
      line: "Line (L): Measure distance, ΔX, ΔY, and angle (Hold Shift to snap angle)",
      polyline: `Polyline (O): Multi-point curve/polygon; click start dot or hold ${closeKey} for area; Enter/dbl-click for open`,
      point: "Point (P): Read calibrated point coordinates (adds to active series)",
      angle: "Angle (A): Click 3 points (P1 → Vertex → P2) to measure interior angle",
      circle: "Circle (C): Click 3 points along a circle to fit center, radius, circumference & area"
    };

    const mkAlwaysSep = () => {
      const s = doc.createElement("span");
      s.className = "zm-sep-always";
      return s;
    };

    // Row 1 — Unified Workflow & I/O (identical order & width in collapsed & extended views)
    const plotAreaBtn = mkBtn("Plot Area", hints.area, () => {
      this.selectTool(session, "area");
    }, "is-area-btn has-badge");
    this.setWorkflowBtnLabel(doc, plotAreaBtn, "Plot Area", "1");
    row1.appendChild(plotAreaBtn);

    const plotSelect = doc.createElement("select");
    plotSelect.className = "zm-select is-plot";
    plotSelect.title = "Active Plot (right-click to rename)";
    plotSelect.setAttribute("aria-label", "Active Plot");
    this.bindSelectRightClickRename(plotSelect, () => {
      const activePlot = this.getActivePlot(session);
      if (!activePlot) return false;
      this.openInlinePlotRename(session, activePlot, plotSelect);
      return true;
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
          session.tool = this.hasAnyCalibration(nextPlot?.calibration) ? "select" : null;
        }
        this.renderAllOverlays(session);
        this.updateHUD(session, `Switched to ${found.label}`);
        try { plotSelect.blur(); } catch (_) {}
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

    const calBtn = mkBtn("Calibrate", "Show calibration options (2)", (btn) => {
      if (!ensurePlotForMenu()) return;
      this.toggleCursorMenu(session, "calibrate", btn);
    }, "is-cal-menu has-badge");
    this.setWorkflowBtnLabel(doc, calBtn, "Calibrate", "2");
    calBtn.setAttribute("aria-haspopup", "menu");
    calBtn.setAttribute("aria-expanded", "false");
    row1.appendChild(calBtn);

    const measBtn = mkBtn("Measure", "Show measurement tools (3)", (btn) => {
      if (!ensurePlotForMenu()) return;
      this.toggleCursorMenu(session, "measure", btn);
    }, "is-meas-menu has-badge");
    this.setWorkflowBtnLabel(doc, measBtn, "Measure", "3");
    measBtn.setAttribute("aria-haspopup", "menu");
    measBtn.setAttribute("aria-expanded", "false");
    row1.appendChild(measBtn);

    row1.appendChild(mkAlwaysSep());

    const savePlotBtn = mkBtn(
      "Save",
      "Save active plot (4) — hold to Save All",
      () => {
        if (session._suppressSaveClickUntil && Date.now() < session._suppressSaveClickUntil) return;
        this.saveActivePlotToZotero(session.reader);
      },
      "is-save has-badge"
    );
    this.setWorkflowBtnLabel(doc, savePlotBtn, "Save", "4");
    savePlotBtn.addEventListener("pointerdown", (ev) => {
      if (ev.button !== 0) return;
      this.startSaveHold(session, "btn");
    });
    savePlotBtn.addEventListener("pointerup", () => {
      if (session._saveHold?.source === "btn") {
        session._suppressSaveClickUntil = Date.now() + 400;
        this.endSaveHold(session, { triggerShortSave: true });
      }
    });
    savePlotBtn.addEventListener("pointerleave", () => {
      if (session._saveHold?.source === "btn") {
        session._suppressSaveClickUntil = Date.now() + 400;
        this.cancelSaveHold(session);
      }
    });
    savePlotBtn.addEventListener("pointercancel", () => {
      if (session._saveHold?.source === "btn") {
        session._suppressSaveClickUntil = Date.now() + 400;
        this.cancelSaveHold(session);
      }
    });
    row1.appendChild(savePlotBtn);

    const importBtn = mkBtn("Import", "Import plots from Zotero or a JSON file (5)", (btn) => {
      this.toggleCursorMenu(session, "import", btn, { anchorMode: "anchor" });
    }, "has-badge");
    this.setWorkflowBtnLabel(doc, importBtn, "Import", "5");
    importBtn.setAttribute("aria-haspopup", "menu");
    importBtn.setAttribute("aria-expanded", "false");
    row1.appendChild(importBtn);

    const exportMenuBtn = mkBtn("Export", "Copy & Export Measurements: TSV, CSV, Markdown, JSON, SVG, PNG, Batch (6)", (btn) => {
      this.toggleCursorMenu(session, "export", btn, { anchorMode: "anchor" });
    }, "has-badge");
    this.setWorkflowBtnLabel(doc, exportMenuBtn, "Export", "6");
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

    const displayBtn = mkBtn("Show: Smart", `Cycle display: Smart → All → Marks → Off (${displayKey})`, () => this.cycleDisplayMode(session), "is-display");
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
    seriesSelect.title = "Active Point Series (right-click to rename)";
    seriesSelect.setAttribute("aria-label", "Active Point Series");
    this.bindSelectRightClickRename(seriesSelect, () => {
      const plot = this.getActivePlot(session);
      if (!plot) return false;
      const series = this.getActiveSeries(plot, this.getConfig());
      if (!series) return false;
      this.openInlineSeriesRename(session, plot, series, seriesSelect);
      return true;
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
      if (!activePlot || (!this.hasAnyCalibration(activePlot.calibration) && !(activePlot.calibration?.baseline?.points?.length >= 2) && !activePlot.axisLinks)) return;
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
    session.hudPos = null;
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

  applyHudPosition(session) {
    const hud = session?.hudEl;
    const doc = session?.viewerDoc;
    if (!hud || !doc) return;
    const margin = 4;
    const vw = doc.documentElement.clientWidth || 1000;
    const vh = doc.documentElement.clientHeight || 800;
    const availW = Math.max(120, vw - margin * 2);
    hud.classList.remove("is-narrow");
    hud.style.width = "";
    hud.style.transform = "none";
    hud.style.setProperty("--zm-sx", "1");
    const naturalW = hud.offsetWidth || 0;
    if (naturalW > availW) {
      const sx = Math.max(0.35, availW / naturalW);
      hud.classList.add("is-narrow");
      hud.style.width = `${availW}px`;
      hud.style.setProperty("--zm-sx", sx.toFixed(4));
    }
    const hudW = hud.offsetWidth || 0;
    const hudH = hud.offsetHeight || 0;
    const maxLeft = Math.max(margin, vw - hudW - margin);
    const maxTop = Math.max(margin, vh - hudH - margin);

    if (!session.hudPos) {
      const left = Math.max(margin, Math.round((vw - hudW) / 2));
      const top = Math.max(margin, Math.min(maxTop, 8));
      hud.style.left = `${left}px`;
      hud.style.top = `${top}px`;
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
    hud.style.left = `${left}px`;
    hud.style.top = `${top}px`;
  },

  resetHudPosition(session) {
    if (!session) return;
    session.hudPos = null;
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
        }
        const vw = doc.documentElement.clientWidth || 1000;
        const vh = doc.documentElement.clientHeight || 800;
        const curRect = hud.getBoundingClientRect();
        const hudW = curRect.width || rect.width;
        const hudH = curRect.height || rect.height;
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
          const travelX = Math.max(1, vw - r.width - margin * 2);
          const travelY = Math.max(1, vh - r.height - margin * 2);
          const relX = Math.max(0, Math.min(1, (r.left - margin) / travelX));
          const relY = Math.max(0, Math.min(1, (r.top - margin) / travelY));
          session.hudPos = { mode: "rel", relX, relY };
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

    const sortedPlots = this.getSortedPlots ? this.getSortedPlots(session) : session.plots;
    const hasActive = session.activePlotId != null && sortedPlots.some((p) => p.id === session.activePlotId);
    const sig =
      `${hasActive ? 1 : 0}\u001f` +
      sortedPlots
        .map((p) => `${p.id}\u001f${p.label}\u001f${p.pageIndex}\u001f${p.measurements.length}\u001f${p.dirty ? 1 : 0}`)
        .join("\n");
    const options = [
      ...(hasActive ? [] : [["__none__", "unselected"]]),
      ...sortedPlots.map((p) => [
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

  setWorkflowBtnLabel(doc, btn, label, keyChar) {
    if (!doc || !btn) return;
    btn.textContent = "";
    const lblSpan = doc.createElement("span");
    lblSpan.className = "zm-btn-lbl";
    lblSpan.textContent = label;
    btn.appendChild(lblSpan);
    if (keyChar) {
      const badge = doc.createElement("span");
      badge.className = "zm-hotkey-badge";
      badge.textContent = String(keyChar).toUpperCase();
      btn.appendChild(badge);
    }
  },

  setBtnHotkeyLabel(doc, btn, label, keyChar) {
    if (!doc || !btn) return;
    btn.textContent = "";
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
    session._cursorMenuPane = null;
  },

  resolveCursorMenuPane(session, mode, anchorMode) {
    if (anchorMode !== "plot") return session;
    const activePane = this.getActiveViewPane?.(session) || session;
    const activePlot = this.getActivePlot(session);
    if (!activePlot) return activePane;
    const isPlotVisibleInPane = (pane) => {
      const doc = pane?.viewerDoc;
      if (!doc) return false;
      const vw = doc.documentElement?.clientWidth || 0;
      const vh = doc.documentElement?.clientHeight || 0;
      if (!vw || !vh) return false;
      const rect = this.getPlotViewportRect(session, activePlot, pane);
      return Boolean(rect && rect.right > 0 && rect.left < vw && rect.bottom > 0 && rect.top < vh);
    };
    if (isPlotVisibleInPane(activePane)) return activePane;
    for (const p of this.getAllPanes?.(session) || [session]) {
      if (p !== activePane && isPlotVisibleInPane(p)) return p;
    }
    return activePane;
  },

  repositionOpenCursorMenu(session) {
    if (!session?.cursorMenuEl) return;
    const pane = session._cursorMenuPane || session;
    const anchorMode = session._cursorMenuAnchorMode || "plot";
    const anchorBtn = session._cursorMenuAnchor;
    const plotRect = anchorMode === "plot" ? this.getPlotViewportRect(session, this.getActivePlot(session), pane) : null;
    if (anchorMode === "center") {
      this.positionCursorMenu(session, 0, 0, null, "center", pane);
    } else if (plotRect) {
      this.positionCursorMenu(session, 0, 0, plotRect, "plot", pane);
    } else if (!pane.isSecondary && anchorBtn?.getBoundingClientRect) {
      const r = anchorBtn.getBoundingClientRect();
      this.positionCursorMenu(session, r.left, r.bottom + 6, null, "anchor", pane);
    } else {
      this.positionCursorMenu(session, 0, 0, null, "center", pane);
    }
  },

  getPlotViewportRect(session, plot, pane = null) {
    const p = pane || session;
    const doc = p?.viewerDoc;
    if (!doc || !plot || !Array.isArray(plot.rectPdf) || plot.rectPdf.length < 4) return null;
    const pageNumber = (Number(plot.pageIndex) || 0) + 1;
    const pageEl = doc.querySelector(`#viewer .page[data-page-number="${pageNumber}"]`);
    if (!pageEl?.getBoundingClientRect) return null;
    const pageRect = pageEl.getBoundingClientRect();
    if (!pageRect.width || !pageRect.height) return null;
    const toLocal = (pdfPt) => {
      const rel = this.pdfToPageViewportPoint(session, plot.pageIndex, pageEl, pdfPt, p);
      return rel ? [pageRect.left + rel[0], pageRect.top + rel[1]] : null;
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

  positionCursorMenu(session, clientX, clientY, plotRect = null, anchorMode = "plot", pane = null) {
    const pop = session?.cursorMenuEl;
    const p = pane || session._cursorMenuPane || session;
    const doc = p?.viewerDoc;
    if (!pop || !doc) return;
    const popW = pop.offsetWidth || 148;
    const popH = pop.offsetHeight || 180;
    const vw = doc.documentElement.clientWidth || 1000;
    const vh = doc.documentElement.clientHeight || 800;
    const gap = 10;
    const hudRect = !p.isSecondary ? session.hudEl?.getBoundingClientRect?.() : null;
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

  hideSeriesStatsCard(session) {
    if (!session) return;
    if (session._statsCardHideTimer) {
      const win = session._statsCardPane?.viewerWin || session.viewerWin || Zotero.getMainWindow?.();
      try { win?.clearTimeout?.(session._statsCardHideTimer); } catch (_) {}
      session._statsCardHideTimer = null;
    }
    if (session.statsCardEl) {
      try { session.statsCardEl.remove(); } catch (_) {}
      this.injectedElements.delete(session.statsCardEl);
      session.statsCardEl = null;
    }
    session._statsCardPane = null;
    session._statsCardHovering = false;
    session._statsCardTarget = null;
  },

  scheduleHideSeriesStatsCard(session, delayMs = 200) {
    if (!session || !session.statsCardEl || session._statsCardHovering) return;
    if (session._statsCardHideTimer) return;
    const win = session._statsCardPane?.viewerWin || session.viewerWin || Zotero.getMainWindow?.();
    const schedule = typeof win?.setTimeout === "function" ? win.setTimeout.bind(win) : setTimeout;
    session._statsCardHideTimer = schedule(() => {
      session._statsCardHideTimer = null;
      if (!session._statsCardHovering) this.hideSeriesStatsCard(session);
    }, delayMs);
  },

  syncSeriesStatsCard(session, pane = null) {
    if (!session) return;
    if (
      !session.active ||
      session.draft ||
      session.dragState ||
      session.cursorMenuMode ||
      session.calibPopoverEl ||
      (session.displayMode || "smart") === "off"
    ) {
      this.hideSeriesStatsCard(session);
      return;
    }
    const hm = session.hoveredMeas;
    if (!hm) {
      this.scheduleHideSeriesStatsCard(session);
      return;
    }
    const plot = session.plots.find((p) => p.id === hm.plotId && p.pageIndex === hm.pageIndex);
    const m = plot?.measurements?.[hm.measIndex];
    if (!plot || !m || m.type !== "point") {
      this.scheduleHideSeriesStatsCard(session);
      return;
    }
    const config = this.getConfig();
    const seriesId = Number(m.seriesId) || plot.series?.[0]?.id || 1;
    const stats = this.computeSeriesStats(plot, seriesId, config);
    if (!stats || stats.n < 2) {
      this.scheduleHideSeriesStatsCard(session);
      return;
    }

    if (session._statsCardHideTimer) {
      const tw = session._statsCardPane?.viewerWin || session.viewerWin || Zotero.getMainWindow?.();
      try { tw?.clearTimeout?.(session._statsCardHideTimer); } catch (_) {}
      session._statsCardHideTimer = null;
    }

    const targetPane = pane || this.getActiveViewPane?.(session) || session;
    const doc = targetPane?.viewerDoc;
    if (!doc?.body) return;
    this.ensureActiveStyle(session, doc);

    let card = session.statsCardEl;
    if (!card || !card.isConnected || card.ownerDocument !== doc) {
      this.hideSeriesStatsCard(session);
      card = doc.createElement("div");
      card.className = "zm-stats-card";
      card.setAttribute("role", "region");
      card.setAttribute("aria-label", "Point series statistics");
      card.addEventListener("pointerenter", () => {
        session._statsCardHovering = true;
        if (session._statsCardHideTimer) {
          const tw = session._statsCardPane?.viewerWin || session.viewerWin || Zotero.getMainWindow?.();
          try { tw?.clearTimeout?.(session._statsCardHideTimer); } catch (_) {}
          session._statsCardHideTimer = null;
        }
      });
      card.addEventListener("pointerleave", () => {
        session._statsCardHovering = false;
        this.scheduleHideSeriesStatsCard(session);
      });
      doc.body.appendChild(card);
      session.statsCardEl = card;
      session._statsCardPane = targetPane;
      this.injectedElements.add(card);
    }

    session._statsCardTarget = { plotId: plot.id, seriesId, pageIndex: plot.pageIndex };
    const seriesObj = this.getSeriesById(plot, seriesId, config);
    const dp = config.decimalPlaces;
    const fmt = (n) => this.fmtNum(n, dp);
    const xU = stats.xUnit ? ` ${stats.xUnit}` : "";
    const yU = stats.yUnit ? ` ${stats.yUnit}` : "";

    while (card.firstChild) card.removeChild(card.firstChild);
    const hdr = doc.createElement("div");
    hdr.className = "zm-stats-hdr";
    const sw = doc.createElement("span");
    sw.className = "zm-stats-swatch";
    sw.style.background = seriesObj?.color || "#2ea8e5";
    const nameEl = doc.createElement("span");
    nameEl.textContent = stats.seriesName;
    const nEl = doc.createElement("span");
    nEl.className = "zm-stats-n";
    nEl.textContent = `n=${stats.n}`;
    hdr.appendChild(sw);
    hdr.appendChild(nameEl);
    hdr.appendChild(nEl);
    card.appendChild(hdr);

    const grid = doc.createElement("div");
    grid.className = "zm-stats-grid";
    const addRow = (k, v) => {
      const row = doc.createElement("div");
      row.className = "zm-stats-row";
      const kEl = doc.createElement("span");
      kEl.className = "zm-stats-k";
      kEl.textContent = k;
      const vEl = doc.createElement("span");
      vEl.className = "zm-stats-v";
      vEl.textContent = v;
      row.appendChild(kEl);
      row.appendChild(vEl);
      grid.appendChild(row);
    };
    addRow("X range", `[${fmt(stats.minX)}, ${fmt(stats.maxX)}]${xU}`);
    addRow("Y range", `[${fmt(stats.minY)}, ${fmt(stats.maxY)}]${yU}`);
    addRow("Mean", `(${fmt(stats.meanX)}, ${fmt(stats.meanY)})`);
    addRow("Median", `(${fmt(stats.medianX)}, ${fmt(stats.medianY)})`);
    if (Number.isFinite(stats.avgDist)) {
      addRow("Avg Δ", `${fmt(stats.avgDist)}${stats.avgDistUnit ? " " + stats.avgDistUnit : ""}`);
    }
    const sign = stats.intercept >= 0 ? "+" : "-";
    addRow("Linear Fit", `y = ${fmt(stats.slope)}x ${sign} ${fmt(Math.abs(stats.intercept))}`);
    if (Number.isFinite(stats.r2)) {
      addRow("R²", this.fmtNum(stats.r2, 3));
    }
    if (Number.isFinite(stats.auc)) {
      addRow("AUC", `${fmt(stats.auc)}${stats.aucUnit ? " " + stats.aucUnit : ""}`);
    }
    if (session.statsShowISI) {
      const rateTxt = Number.isFinite(stats.isiRateHz) ? ` (${this.fmtNum(stats.isiRateHz, 2)} Hz)` : "";
      addRow("ISI", `${fmt(stats.meanDx)} ± ${fmt(stats.sdDx)}${xU}${rateTxt}`);
    }
    if (session.statsShowFWHM) {
      addRow("FWHM", Number.isFinite(stats.fwhm) ? `${fmt(stats.fwhm)}${xU}` : "n/a (no peak)");
    }
    card.appendChild(grid);

    const toggles = doc.createElement("div");
    toggles.className = "zm-stats-toggles";
    const mkToggle = (label, isOn, title, onClick) => {
      const b = doc.createElement("button");
      b.type = "button";
      b.className = "zm-stats-toggle" + (isOn ? " is-on" : "");
      b.textContent = label;
      b.title = title;
      b.setAttribute("aria-label", title);
      b.setAttribute("aria-pressed", String(Boolean(isOn)));
      b.addEventListener("pointerdown", (ev) => { ev.stopPropagation(); });
      b.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        onClick();
        const t = session._statsCardTarget;
        if (t) {
          const prev = session.hoveredMeas;
          const pMatch = session.plots.find((pl) => pl.id === t.plotId && pl.pageIndex === t.pageIndex);
          const idx = pMatch?.measurements?.findIndex(
            (mm) => mm.type === "point" && (Number(mm.seriesId) || pMatch.series?.[0]?.id || 1) === t.seriesId
          );
          if (!prev && idx >= 0) {
            session.hoveredMeas = { plotId: t.plotId, measIndex: idx, pageIndex: t.pageIndex };
          }
          this.syncSeriesStatsCard(session, targetPane);
          session.hoveredMeas = prev;
        }
      });
      return b;
    };
    toggles.appendChild(mkToggle(
      "ISI",
      Boolean(session.statsShowISI),
      "Toggle Interspike Interval — mean ± SD X-spacing between consecutive points (with frequency in Hz for s/ms/μs)",
      () => { session.statsShowISI = !session.statsShowISI; }
    ));
    toggles.appendChild(mkToggle(
      "FWHM",
      Boolean(session.statsShowFWHM),
      "Toggle Full Width at Half Maximum — peak width at 50% height above baseline (or series min Y); needs ≥3 points with an interior peak",
      () => { session.statsShowFWHM = !session.statsShowFWHM; }
    ));
    card.appendChild(toggles);

    const plotRect = this.getPlotViewportRect(session, plot, targetPane);
    const vw = doc.documentElement?.clientWidth || 1000;
    const vh = doc.documentElement?.clientHeight || 800;
    const popW = card.offsetWidth || 200;
    const popH = card.offsetHeight || 160;
    const gap = 10;
    const hudRect = !targetPane.isSecondary ? session.hudEl?.getBoundingClientRect?.() : null;
    const minTop = hudRect ? Math.max(8, Math.round(hudRect.bottom + 8)) : 8;
    if (plotRect) {
      let left;
      if (plotRect.right + gap + popW <= vw - 8) left = Math.round(plotRect.right + gap);
      else if (plotRect.left - gap - popW >= 8) left = Math.round(plotRect.left - gap - popW);
      else left = Math.max(8, vw - popW - 8);
      const top = Math.max(minTop, Math.min(vh - popH - 8, Math.round(plotRect.top)));
      card.style.left = `${left}px`;
      card.style.top = `${top}px`;
    }
  },

  cancelSaveHold(session) {
    const hold = session?._saveHold;
    const btn = session?.hudRefs?.savePlotBtn;
    if (hold?.timer != null) {
      const win = session.viewerWin || Zotero.getMainWindow?.();
      try { (win?.clearTimeout || clearTimeout)(hold.timer); } catch (_) {}
    }
    if (btn) btn.classList.remove("is-holding");
    if (session) session._saveHold = null;
  },

  startSaveHold(session, source) {
    if (!session || session._isSaving || session._saveHold) return;
    const btn = session.hudRefs?.savePlotBtn;
    if (btn) {
      btn.classList.remove("is-holding");
      void btn.offsetWidth;
      btn.classList.add("is-holding");
    }
    const hold = { source, fired: false, timer: null };
    session._saveHold = hold;
    hold.timer = (this.scheduleInSession || ((_s, fn, ms) => setTimeout(fn, ms)))(session, () => {
      if (session._saveHold !== hold) return;
      hold.fired = true;
      if (source === "btn") session._suppressSaveClickUntil = Date.now() + 400;
      this.cancelSaveHold(session);
      this.saveAllPlotsToZotero(session.reader);
    }, 500);
  },

  endSaveHold(session, { triggerShortSave = false } = {}) {
    const hold = session?._saveHold;
    if (!hold) return false;
    const fired = Boolean(hold.fired);
    this.cancelSaveHold(session);
    if (!fired && triggerShortSave) {
      this.saveActivePlotToZotero(session.reader);
    }
    return true;
  },

  flashSaveButton(session) {
    const btn = session?.hudRefs?.savePlotBtn;
    if (!btn) return;
    btn.classList.add("is-saved-flash");
    (this.scheduleInSession || ((_s, fn, ms) => setTimeout(fn, ms)))(session, () => btn.classList.remove("is-saved-flash"), 900);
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
      : mode === "import"
        ? session.hudRefs?.importBtn
        : mode === "calibrate"
          ? session.hudRefs?.calBtn
          : session.hudRefs?.measBtn;
    this.toggleCursorMenu(session, mode, anchor || session.hudEl, { anchorMode: "plot" });
  },

  openActionMenu(session, mode, anchorBtn, items, { anchorMode = "plot" } = {}) {
    const targetPane = this.resolveCursorMenuPane(session, mode, anchorMode) || session;
    const doc = targetPane?.viewerDoc;
    if (!doc) return;
    if (session.cursorMenuMode === mode) {
      this.closeCursorMenu(session);
      this.updateHUD(session);
      return;
    }
    this.closeAllMenus(session);
    this.hideToolCursorBadge?.(session);
    this.ensureActiveStyle(session, doc);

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
    session._cursorMenuPane = targetPane;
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
    const dismissDocs = [];
    for (const p of this.getAllPanes?.(session) || [targetPane]) {
      const pd = p?.viewerDoc;
      if (pd && !dismissDocs.includes(pd)) dismissDocs.push(pd);
    }
    for (const pd of dismissDocs) {
      try { pd.addEventListener("pointerdown", onOutside, true); } catch (_) {}
    }
    session._cursorMenuDismiss = () => {
      for (const pd of dismissDocs) {
        try { pd.removeEventListener("pointerdown", onOutside, true); } catch (_) {}
      }
    };
    this.updateHUD(session);
  },

  toggleCursorMenu(session, mode, anchorBtn, { anchorMode = "plot" } = {}) {
    if (mode === "calibrate") {
      if (session.cursorMenuMode !== "calibrate" && session.tool && !CALIB_TOOLS.includes(session.tool)) {
        session.tool = null;
        session.draft = null;
        session.selectedTarget = null;
        this.hideToolCursorBadge?.(session);
        this.renderAllOverlays(session);
      }
      this.openActionMenu(
        session,
        "calibrate",
        anchorBtn,
        this.getCalibMenuItems(session, anchorBtn, { includeCommon: true, includeEdit: true }),
        { anchorMode: "plot" }
      );
      return;
    }
    if (mode === "import") {
      this.openActionMenu(
        session,
        "import",
        anchorBtn,
        [
          { label: "From Zotero", key: "z", menuScoped: true, title: "Import saved ZotMeasure plots from this PDF's Zotero annotations and data note", onClick: () => this.importPlotsFromZotero(session.reader, { showToast: true }) },
          { label: "From JSON File…", key: "j", menuScoped: true, title: "Load plots from a ZotMeasure JSON file, create PDF annotations, and save to the data note", onClick: () => this.importPlotsFromJSONFile(session.reader) }
        ],
        { anchorMode }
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
    if (session.cursorMenuMode !== "measure" && !MEAS_TOOLS.includes(session.tool)) {
      session.tool = "select";
      session.draft = null;
      this.renderAllOverlays(session);
    }
    const hints = session._toolHints || {};
    const measItems = MEAS_TOOLS.map((tKey) => ({
      label: TOOL_LABELS[tKey],
      key: TOOL_HOTKEYS[tKey],
      active: session.tool === tKey,
      title: hints[tKey] || "",
      onClick: () => this.selectTool(session, tKey)
    }));
    this.openActionMenu(session, "measure", anchorBtn, measItems, { anchorMode: "plot" });
  },

  toggleViewMenu(session, anchorBtn) {
    const cfg = this.getConfig();
    const loupeKey = String(cfg.hotkeyLoupe || "z").toLowerCase();
    const snapKey = String(cfg.hotkeyCurveSnap || "f").toLowerCase();
    const dispKey = String(cfg.hotkeyDisplay || "h").toLowerCase();
    const modeNames = { smart: "Smart", all: "All", marks: "Marks", off: "Off" };
    const loupeMode = session.loupeMode || (session.loupeActive ? "pdf" : "off");
    const loupeLabels = { off: "Magnifier Loupe: Off", pdf: "Magnifier Loupe: PDF", drawings: "Magnifier Loupe: + Drawings" };
    this.openActionMenu(
      session,
      "view",
      anchorBtn,
      [
        { label: loupeLabels[loupeMode] || loupeLabels.off, key: loupeKey, menuScoped: true, active: loupeMode !== "off", onClick: () => this.toggleLoupe(session.reader) },
        { label: "Guides (Crosshairs)", key: "g", menuScoped: true, active: Boolean(session.axisGuidesActive), onClick: () => this.toggleAxisGuides(session.reader) },
        { label: "Linked Guides", key: "Shift+G", active: Boolean(session.linkedGuidesActive), onClick: () => this.toggleLinkedGuides(session.reader) },
        { label: "Sync Sample", key: "Shift+S", active: Boolean(session.syncSampleActive), onClick: () => this.toggleSyncSample(session.reader) },
        { label: "Curve Snap", key: snapKey, menuScoped: true, active: Boolean(session.curveSnapActive), onClick: () => this.toggleCurveSnap(session.reader) },
        { label: "Regression Line", key: "r", menuScoped: true, active: Boolean(session.regressionActive), onClick: () => this.toggleRegression(session.reader) },
        "---",
        { label: `Display: ${modeNames[session.displayMode || "smart"]} (Cycle)`, key: dispKey, menuScoped: true, onClick: () => this.cycleDisplayMode(session) },
        "---",
        { label: "Reset Toolbar Position", onClick: () => this.resetHudPosition(session) }
      ],
      { anchorMode: "anchor" }
    );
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
      { label: "Ternary", key: "t", menuScoped: true, active: session.tool === "calibTernary", title: "Ternary (3 Vertices)", onClick: () => this.selectTool(session, "calibTernary") },
      { label: "Baseline", key: "n", menuScoped: true, active: session.tool === "calibBaseline", title: "Draw AUC Baseline polyline (2+ pts; Enter/dbl-click to finish)", onClick: () => this.selectTool(session, "calibBaseline") }
    );
    const activeCal = this.getActivePlot(session)?.calibration;
    if (includeEdit && (this.hasAnyCalibration(activeCal) || activeCal?.baseline?.points?.length >= 2)) {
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

  activatePlotAnnotation(session, plot, targetPane, ir, readerWin, cloneArg, syncReaderActiveView, schedule) {
    const key = plot.savedAreaKey;
    if (!key) return;
    try {
      if (typeof ir?.navigate === "function") {
        ir.navigate(cloneArg({ annotationID: key, annotationKey: key }, ir, readerWin));
      } else if (typeof session.reader?.navigate === "function") {
        session.reader.navigate(cloneArg({ annotationID: key, annotationKey: key }, session.reader, readerWin));
      }
    } catch (_) {}
    if (targetPane.isSecondary && typeof targetPane.pdfView?.navigate === "function") {
      try {
        targetPane.pdfView.navigate(
          cloneArg({ annotationID: key, annotationKey: key, pageIndex: plot.pageIndex }, targetPane.pdfView, targetPane.viewerWin)
        );
      } catch (_) {}
    }

    const trySelect = [
      () => ir?._selectAnnotations?.(cloneArg([key], ir, readerWin)),
      () => ir?.selectAnnotations?.(cloneArg([key], ir, readerWin)),
      () => ir?._onSelectAnnotations?.(cloneArg([key], ir, readerWin)),
      () => ir?.setSelectedAnnotationIDs?.(cloneArg([key], ir, readerWin)),
      () => session.reader?.selectAnnotations?.(cloneArg([key], session.reader, readerWin)),
      () => targetPane.pdfView?.selectAnnotations?.(cloneArg([key], targetPane.pdfView, targetPane.viewerWin))
    ];
    for (const fn of trySelect) {
      try { fn(); } catch (_) {}
    }

    try {
      const sidebarDocs = [];
      for (const d of [session.toolbarDoc, session.reader?._iframeWindow?.document, ir?._iframeWindow?.document]) {
        if (d && !sidebarDocs.includes(d)) sidebarDocs.push(d);
      }
      const matchPrefix = `annotation-${key}`;
      let sidebarEl = null;
      let sidebarDoc = null;
      for (const d of sidebarDocs) {
        const candidates = d.querySelectorAll?.("[data-sidebar-annotation-id], [data-annotation-id], [data-annotation-key]") || [];
        for (const el of candidates) {
          const attrs = [
            el.getAttribute?.("data-sidebar-annotation-id"),
            el.getAttribute?.("data-annotation-id"),
            el.getAttribute?.("data-annotation-key")
          ];
          if (attrs.some((v) => v === key || v === matchPrefix)) {
            sidebarEl = el;
            sidebarDoc = d;
            break;
          }
        }
        if (sidebarEl) break;
      }
      if (!sidebarEl) return;
      sidebarEl.scrollIntoView?.({ block: "nearest" });
      const alreadySelected = Boolean(
        sidebarEl.classList?.contains("selected") ||
        ir?._state?.selectedAnnotationIDs?.includes?.(key)
      );
      if (!alreadySelected) {
        syncReaderActiveView();
        const ME = sidebarDoc?.defaultView?.MouseEvent || (typeof MouseEvent === "function" ? MouseEvent : null);
        if (ME) {
          for (const type of ["mousedown", "mouseup", "click"]) {
            sidebarEl.dispatchEvent(new ME(type, { bubbles: true, cancelable: true, button: 0 }));
          }
        } else {
          sidebarEl.click?.();
        }
        schedule(() => { try { targetPane.viewerWin?.focus?.(); } catch (_) {} }, 0);
      }
    } catch (_) {}
  },

  scrollToPlot(session, plot) {
    if (!session || !plot) return;
    const targetPane = this.getActiveViewPane?.(session) || session;
    const pageNumber = (Number(plot.pageIndex) || 0) + 1;
    const ir = session.reader?._internalReader || null;
    const readerWin = session.reader?._iframeWindow || session.toolbarDoc?.defaultView || null;
    const cloneArg = (val, targetObj, fallbackWin) =>
      typeof this.cloneForObject === "function" ? this.cloneForObject(val, targetObj, fallbackWin) : val;
    const syncReaderActiveView = () => {
      try {
        if (ir && targetPane.pdfView) {
          for (const prop of ["_lastActiveView", "_activeView", "_focusedView"]) {
            if (prop in ir) ir[prop] = targetPane.pdfView;
          }
        }
      } catch (_) {}
      try { targetPane.viewerWin?.focus?.(); } catch (_) {}
    };

    syncReaderActiveView();
    const win = targetPane.viewerWin || Zotero.getMainWindow();
    const schedule = typeof win?.setTimeout === "function" ? win.setTimeout.bind(win) : setTimeout;

    if (plot.savedAreaKey) {
      this.activatePlotAnnotation(session, plot, targetPane, ir, readerWin, cloneArg, syncReaderActiveView, schedule);
    }
    if (!plot.savedAreaKey || targetPane.isSecondary) {
      const loc = { pageIndex: Number(plot.pageIndex) || 0 };
      if (Array.isArray(plot.rectPdf) && plot.rectPdf.length >= 4) {
        loc.position = { pageIndex: loc.pageIndex, rects: [plot.rectPdf.slice(0, 4)] };
      }
      try {
        if (typeof targetPane.pdfView?.navigate === "function") {
          targetPane.pdfView.navigate(cloneArg(loc, targetPane.pdfView, targetPane.viewerWin));
        } else if (!targetPane.isSecondary && typeof ir?.navigate === "function") {
          ir.navigate(cloneArg(loc, ir, readerWin));
        } else if (!targetPane.isSecondary && typeof session.reader?.navigate === "function") {
          session.reader.navigate(cloneArg(loc, session.reader, readerWin));
        }
      } catch (_) {}
    }

    let landed = false;
    let attempts = 0;
    const centerOnPlot = () => {
      if (landed) return;
      attempts++;
      try {
        const doc = targetPane.viewerDoc;
        if (!doc) return;
        const container = doc.getElementById("viewerContainer") || doc.querySelector("#viewer")?.parentElement;
        const pageEl = doc.querySelector(`#viewer .page[data-page-number="${pageNumber}"]`);
        if (!container || !pageEl || !pageEl.offsetWidth) {
          if (attempts < 8) schedule(centerOnPlot, 80);
          return;
        }

        let cx = (pageEl.offsetWidth || 0) / 2;
        let cy = (pageEl.offsetHeight || 0) / 2;
        if (Array.isArray(plot.rectPdf) && plot.rectPdf.length >= 4) {
          const midPdf = [(plot.rectPdf[0] + plot.rectPdf[2]) / 2, (plot.rectPdf[1] + plot.rectPdf[3]) / 2];
          const rel = this.pdfToPageViewportPoint(session, plot.pageIndex, pageEl, midPdf, targetPane);
          if (rel) {
            cx = rel[0];
            cy = rel[1];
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
        landed = true;
      } catch (_) {}
    };

    const ensurePaneAtPlot = () => {
      try {
        const pdfViewer = targetPane.pdfApp?.pdfViewer;
        if (pdfViewer?.currentPageNumber !== pageNumber) {
          if (typeof pdfViewer?.scrollPageIntoView === "function") {
            pdfViewer.scrollPageIntoView(cloneArg({ pageNumber }, pdfViewer, targetPane.viewerWin));
          } else if (targetPane.pdfApp) {
            targetPane.pdfApp.page = pageNumber;
          } else if (!targetPane.isSecondary && typeof session.reader?.navigate === "function") {
            session.reader.navigate(cloneArg({ pageIndex: plot.pageIndex }, session.reader, readerWin));
          }
        }
      } catch (_) {}
      if (typeof win?.requestAnimationFrame === "function") {
        win.requestAnimationFrame(centerOnPlot);
      } else {
        centerOnPlot();
      }
    };

    if (plot.savedAreaKey) {
      schedule(ensurePaneAtPlot, 140);
    } else {
      ensurePaneAtPlot();
    }
  },

  updateHUD(session, liveText = null) {
    this.syncInteractionState(session);
    if (!session?.hudRefs) return;
    const {
      plotAreaBtn, calBtn, measBtn,
      savePlotBtn, importBtn, exportMenuBtn, delPlotBtn,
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

    const isCalibrated = this.hasAnyCalibration(activePlot?.calibration);
    const hasMeas = Boolean(activePlot?.measurements?.length);

    // Progressive workflow highlights & active sub-tool labels (shared across collapsed & expanded)
    if (plotAreaBtn) {
      plotAreaBtn.classList.toggle("is-active", session.tool === "area");
    }
    if (calBtn) {
      const inCalTool = CALIB_TOOLS.includes(session.tool);
      const calActive = session.cursorMenuMode === "calibrate" || (session.cursorMenuMode !== "measure" && inCalTool);
      calBtn.classList.toggle("is-active", calActive);
      calBtn.classList.toggle("is-disabled", !hasPlot);
      calBtn.classList.toggle("is-uncalibrated", hasPlot && !isCalibrated && !calActive);
      calBtn.classList.toggle("is-step-done", hasPlot && isCalibrated && !calActive);
      calBtn.setAttribute("aria-expanded", String(session.cursorMenuMode === "calibrate"));
      this.setWorkflowBtnLabel(
        calBtn.ownerDocument || session.viewerDoc,
        calBtn,
        inCalTool
          ? `Cal: ${TOOL_SHORT_LABELS[session.tool] || TOOL_LABELS[session.tool]}`
          : "Calibrate",
        "2"
      );
    }
    if (measBtn) {
      const inMeasTool = MEAS_TOOLS.includes(session.tool);
      const measActive = session.cursorMenuMode === "measure" || (session.cursorMenuMode !== "calibrate" && inMeasTool);
      measBtn.classList.toggle("is-active", measActive);
      measBtn.classList.toggle("is-disabled", !hasPlot);
      measBtn.setAttribute("aria-expanded", String(session.cursorMenuMode === "measure"));
      this.setWorkflowBtnLabel(
        measBtn.ownerDocument || session.viewerDoc,
        measBtn,
        inMeasTool
          ? `Meas: ${TOOL_SHORT_LABELS[session.tool] || TOOL_LABELS[session.tool]}`
          : "Measure",
        "3"
      );
    }
    if (importBtn) {
      const impActive = session.cursorMenuMode === "import";
      importBtn.classList.toggle("is-active", impActive);
      importBtn.setAttribute("aria-expanded", String(impActive));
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
      this.setBtnHotkeyLabel(displayBtn.ownerDocument || session.viewerDoc, displayBtn, labels[dm] || "Show: Smart", dispKey);
      displayBtn.title = `Cycle display: Smart → All → Marks → Off (${dispKey})`;
      displayBtn.classList.toggle("is-display-marks", dm === "marks");
      displayBtn.classList.toggle("is-display-off", dm === "off");
    }
    if (viewMenuBtn) {
      const anyAid = Boolean(
        session.loupeActive ||
        session.axisGuidesActive ||
        session.linkedGuidesActive ||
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
    const dirtyCount = session.plots.filter((p) => p.dirty).length;
    const isSaving = Boolean(session._isSaving);
    savePlotBtn.disabled = isSaving;
    savePlotBtn.classList.toggle("is-disabled", isSaving || (!hasPlot && !dirtyCount));
    savePlotBtn.classList.toggle("is-dirty", !isSaving && Boolean(activePlot?.dirty));
    savePlotBtn.classList.toggle("is-saving", isSaving);
    const saveLbl = isSaving
      ? "Saving…"
      : !activePlot
        ? (dirtyCount > 0 ? `Save (${dirtyCount}*)` : "Save")
        : activePlot.dirty
          ? (dirtyCount > 1 ? `Save* (${dirtyCount})` : "Save*")
          : (dirtyCount > 0 ? `Saved ✓ (${dirtyCount}*)` : "Saved ✓");
    this.setWorkflowBtnLabel(savePlotBtn.ownerDocument || session.viewerDoc, savePlotBtn, saveLbl, "4");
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
    const hasBaseline = Boolean(activePlot?.calibration?.baseline?.points?.length >= 2);
    statusPill.classList.toggle("is-editable", isCalibrated || hasBaseline || Boolean(linkSummary));
    statusPill.title = isCalibrated || hasBaseline
      ? "Click to edit calibration values (or use Select to drag handles)"
      : "";

    if (liveText !== null) {
      readoutPill.textContent = liveText;
    } else if (session.draft) {
      if (session.draft.tool === "area") {
        readoutPill.textContent = "Plot Area: click opposite corner";
      } else if (session.draft.tool === "calibBaseline") {
        readoutPill.textContent = `Baseline: ${session.draft.points.length} pt(s) — Enter/dbl-click to finish`;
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
  }
});
