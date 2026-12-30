/* global Zotero, ZotMeasurePlugin, HUD_ID, OVERLAY_CLASS, ACTIVE_CLASS, SVG_NS, CALIB_EXTRA_COLORS, VIEWER_INPUT_EVENTS, TOOL_HOTKEYS */
// Page overlay SVG rendering, viewer observers, pointer/keyboard events, loupe & curve snap

Object.assign(ZotMeasurePlugin, {
  shouldBlockPdfTextSelection(session) {
    return Boolean(
      session?.active &&
      (session.tool || session.draft || session.dragState || session.calibPopoverEl || session.hudPopoverEl || session._suppressUntilUp)
    );
  },

  getAllPanes(session) {
    if (!session) return [];
    return session.secondaryPane ? [session, session.secondaryPane] : [session];
  },

  getActiveViewPane(session) {
    if (!session) return null;
    const sec = this.syncSecondaryPane?.(session) || session.secondaryPane;
    if (sec && sec.viewerWin && !sec.viewerWin.closed) {
      if (session._lastActivePane === sec) return sec;
      try {
        const ir = session.reader?._internalReader;
        const lastView = ir?._lastActiveView || ir?._activeView || null;
        if (lastView && lastView === sec.pdfView && session._lastActivePane !== session) {
          return sec;
        }
      } catch (_) {}
    }
    return session;
  },

  getRawPdfView(session, pane = null) {
    const p = pane || session;
    if (!p) return null;
    let pv = p.pdfView || null;
    if (!pv && !p.isSecondary) {
      const internal = session.reader?._internalReader;
      const views = [internal?._primaryView, internal?._secondaryView].filter(Boolean);
      pv = views.find((v) => v?._iframeWindow === p.viewerWin) || internal?._primaryView || null;
    }
    if (!pv) return null;
    return pv.wrappedJSObject || pv;
  },

  resetPdfViewPointerState(session, pane = null) {
    const pv = this.getRawPdfView(session, pane);
    if (!pv) return;
    try {
      if (typeof pv._clearPointerAction === "function") {
        pv._clearPointerAction();
      } else {
        pv.action = null;
        pv.pointerDownPosition = null;
        pv._pointerDownTriggered = false;
        pv._pointerDownTap = null;
        pv._autoScroll?.disable?.();
      }
    } catch (_) {
      // Ignore cross-compartment or destroyed-view errors
    }
  },

  installPdfViewInputGuard(session, pane = null) {
    const p = pane || session;
    const pv = this.getRawPdfView(session, p);
    if (!pv || typeof pv.pointerEventToPosition !== "function") return;
    if (p._pdfViewGuard?.pv === pv) return;
    if (p._pdfViewGuard) this.removePdfViewInputGuard(session, p);
    try {
      const hasOwn = Object.prototype.hasOwnProperty.call(pv, "pointerEventToPosition");
      const origFn = pv.pointerEventToPosition;
      const wrapped = (event) => {
        const rawTarget = event?.target;
        const targetEl = rawTarget?.nodeType === 3 ? rawTarget.parentElement : rawTarget;
        if (event?.button !== 2 && event?.type !== "contextmenu") {
          const isHudTarget = Boolean(targetEl?.closest?.(`#${HUD_ID}, .zm-popover, .zm-calib-pop, .zm-cursor-menu`));
          const isBadgeTarget = Boolean(session.active && targetEl?.closest?.("[data-plot-badge-id]"));
          if ((this.shouldBlockPdfTextSelection(session) && !isHudTarget) || isBadgeTarget) {
            this.resetPdfViewPointerState(session, p);
            return null;
          }
        }
        return origFn.call(pv, event);
      };
      const exported = this.exportCallbackForObject(
        wrapped,
        pv,
        p.viewerWin || session.reader?._iframeWindow
      );
      pv.pointerEventToPosition = exported;
      p._pdfViewGuard = { pv, hasOwn, origFn, exported };
    } catch (err) {
      Zotero.debug(
        `[ZotMeasure] PDFView input guard failed (non-fatal): ${err?.message || err}`
      );
    }
  },

  removePdfViewInputGuard(session, pane = null) {
    const p = pane || session;
    const guard = p?._pdfViewGuard;
    if (!guard) return;
    try {
      if (guard.pv.pointerEventToPosition === guard.exported) {
        if (guard.hasOwn) {
          guard.pv.pointerEventToPosition = guard.origFn;
        } else {
          delete guard.pv.pointerEventToPosition;
        }
      }
    } catch (_) {
      // Ignore already-closed view errors
    }
    p._pdfViewGuard = null;
  },

  detachSecondaryPane(session) {
    const sec = session?.secondaryPane;
    if (!sec) return;
    session.secondaryPane = null;
    if (session._lastActivePane === sec) session._lastActivePane = null;
    if (session._cursorMenuPane === sec) this.closeCursorMenu?.(session);
    if (session._calibPopPane === sec) this.closeCalibrationPopover?.(session);
    if (session._statsCardPane === sec) this.hideSeriesStatsCard?.(session);
    if (sec.observer) {
      try { sec.observer.disconnect(); } catch (_) {}
      sec.observer = null;
    }
    if (sec.keyHandler) {
      try { sec.viewerWin?.removeEventListener("keydown", sec.keyHandler, true); } catch (_) {}
      try { sec.viewerDoc?.removeEventListener("keydown", sec.keyHandler, true); } catch (_) {}
      sec.keyHandler = null;
    }
    if (sec.keyUpHandler) {
      try { sec.viewerWin?.removeEventListener("keyup", sec.keyUpHandler, true); } catch (_) {}
      try { sec.viewerDoc?.removeEventListener("keyup", sec.keyUpHandler, true); } catch (_) {}
      sec.keyUpHandler = null;
    }
    if (sec.keyPressHandler) {
      try { sec.viewerWin?.removeEventListener("keypress", sec.keyPressHandler, true); } catch (_) {}
      try { sec.viewerDoc?.removeEventListener("keypress", sec.keyPressHandler, true); } catch (_) {}
      sec.keyPressHandler = null;
    }
    if (sec.blurHandler) {
      try { sec.viewerWin?.removeEventListener("blur", sec.blurHandler, true); } catch (_) {}
      sec.blurHandler = null;
    }
    if (sec.viewerInputHandler && sec.viewerInputTarget) {
      for (const evName of VIEWER_INPUT_EVENTS) {
        try { sec.viewerInputTarget.removeEventListener(evName, sec.viewerInputHandler, true); } catch (_) {}
      }
      sec.viewerInputHandler = null;
      sec.viewerInputTarget = null;
    }
    if (sec.selectionChangeHandler) {
      try { sec.viewerDoc?.removeEventListener("selectionchange", sec.selectionChangeHandler); } catch (_) {}
      sec.selectionChangeHandler = null;
    }
    if (sec._annSelectCleanup) {
      try { sec._annSelectCleanup(); } catch (_) {}
      sec._annSelectCleanup = null;
    }
    if (sec._pointerLeaveCleanup) {
      try { sec._pointerLeaveCleanup(); } catch (_) {}
      sec._pointerLeaveCleanup = null;
    }
    try {
      const eb = sec.pdfApp?.eventBus;
      if (eb && typeof eb.off === "function") {
        for (const [evName, fn] of sec.eventListeners || []) {
          try { eb.off(evName, fn); } catch (_) {}
        }
      }
    } catch (_) {}
    sec.eventListeners = [];
    this.removePdfViewInputGuard(session, sec);
    try {
      sec.viewerDoc?.documentElement?.classList?.remove(ACTIVE_CLASS);
      sec.viewerDoc?.documentElement?.classList?.remove("zotero-zot-measure-crosshair");
      sec.viewerDoc?.getElementById(STYLE_ID)?.remove?.();
      for (const entry of sec.overlays.values()) {
        try { entry.svg.remove(); } catch (_) {}
      }
    } catch (_) {}
    sec.overlays.clear();
  },

  syncSecondaryPane(session) {
    if (!session) return null;
    let secView = null;
    let secWin = null;
    let secDoc = null;
    let valid = false;
    try {
      secView = session.reader?._internalReader?._secondaryView || null;
      secWin = secView?._iframeWindow || null;
      secDoc = secWin?.document || null;
      valid = Boolean(
        secWin &&
        secDoc &&
        !secWin.closed &&
        secWin !== session.viewerWin &&
        (secWin.PDFViewerApplication || secDoc.getElementById("viewer"))
      );
    } catch (_) {
      valid = false;
    }
    if (valid && session.secondaryPane?.viewerWin === secWin) {
      return session.secondaryPane;
    }
    if (session.secondaryPane) {
      this.detachSecondaryPane(session);
    }
    if (!valid) return null;
    const sec = {
      isSecondary: true,
      viewerWin: secWin,
      viewerDoc: secDoc,
      pdfApp: secWin.PDFViewerApplication || null,
      pdfView: secView,
      overlays: new Map(),
      observer: null,
      eventListeners: [],
      _pdfViewGuard: null,
      keyHandler: null,
      keyUpHandler: null,
      keyPressHandler: null,
      blurHandler: null,
      viewerInputHandler: null,
      viewerInputTarget: null,
      selectionChangeHandler: null,
      _annSelectCleanup: null
    };
    session.secondaryPane = sec;
    try {
      this.ensureActiveStyle(session, secDoc);
      this.attachPaneObservers(session, sec);
    } catch (err) {
      Zotero.debug(`[ZotMeasure] secondary pane attach skipped: ${err?.message || err}`);
    }
    return sec;
  },

  syncInteractionState(session) {
    if (!session) return;
    const blocking = this.shouldBlockPdfTextSelection(session);
    const prevBlocking = Boolean(session._wasBlocking);
    session._wasBlocking = blocking;
    const wantCrosshair = Boolean(blocking && session.tool && session.tool !== "select");
    const cursor = wantCrosshair ? "crosshair" : "default";
    for (const p of this.getAllPanes(session)) {
      this.installPdfViewInputGuard(session, p);
      if (blocking && !prevBlocking) {
        this.resetPdfViewPointerState(session, p);
        if (!p.isSecondary) this.clearViewerSelection(session);
      } else if (!blocking && prevBlocking) {
        this.resetPdfViewPointerState(session, p);
      }
      try {
        p.viewerDoc?.documentElement?.classList?.toggle(ACTIVE_CLASS, blocking);
        p.viewerDoc?.documentElement?.classList?.toggle("zotero-zot-measure-crosshair", wantCrosshair);
      } catch (_) {}
      for (const entry of p.overlays.values()) {
        entry.svg.style.pointerEvents = blocking ? "auto" : "none";
        entry.svg.style.cursor = cursor;
      }
    }
  },

  getCurrentPageIndex(session) {
    const p =
      session?.pdfApp?.page ||
      session?.pdfApp?.pdfViewer?.currentPageNumber ||
      1;
    return Math.max(0, Number(p) - 1);
  },

  getPageMetrics(session, pageIndex, pageEl, pane = null) {
    const p = pane || session;
    const pageView = p.pdfApp?.pdfViewer?.getPageView?.(pageIndex);
    const vp = pageView?.viewport || null;
    const viewBox = vp?.viewBox || pageView?.pdfPage?.view || null;
    let pageWidth = 612;
    let pageHeight = 792;
    if (viewBox && viewBox.length >= 4) {
      pageWidth = Math.abs(Number(viewBox[2]) - Number(viewBox[0])) || 612;
      pageHeight = Math.abs(Number(viewBox[3]) - Number(viewBox[1])) || 792;
    } else if (vp && vp.width && vp.height && vp.scale) {
      pageWidth = vp.width / vp.scale;
      pageHeight = vp.height / vp.scale;
    } else if (pageEl) {
      const r = pageEl.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        pageWidth = r.width;
        pageHeight = r.height;
      }
    }
    const scale =
      vp?.scale ||
      (pageEl ? pageEl.getBoundingClientRect().width / pageWidth : 1) ||
      1;
    return { pageView, viewport: vp, pageWidth, pageHeight, scale };
  },

  getCloseSnapTolerance(session, pageIndex, pageEl) {
    const el = pageEl || session?.overlays?.get(pageIndex)?.pageEl || null;
    const { scale } = this.getPageMetrics(session, pageIndex, el);
    const snapPx = this.getConfig().closeSnapPx || 5.5;
    return Math.max(2.0, snapPx / Math.max(0.35, scale));
  },

  refreshPolylineClosePreview(session) {
    const d = session?.draft;
    if (!d || d.tool !== "polyline") return;
    const config = this.getConfig();
    const rawPt = d.rawHoverPt || d.hoverPt || d.points[d.points.length - 1];
    d.snappingToClose = false;
    if (d.points.length >= 3) {
      const firstPt = d.points[0];
      const closeTol = this.getCloseSnapTolerance(session, d.pageIndex, null);
      if (
        session.cKeyHeld ||
        (rawPt && Math.hypot(rawPt[0] - firstPt[0], rawPt[1] - firstPt[1]) <= closeTol)
      ) {
        d.hoverPt = [firstPt[0], firstPt[1]];
        d.snappingToClose = true;
      } else {
        d.hoverPt = rawPt;
      }
    } else {
      d.hoverPt = rawPt;
    }
    this.renderPageOverlay(session, d.pageIndex, { draftOnly: true });
    this.setReadout(session, this.formatLiveDraftReadout(session, config));
  },

  clientToPdfPoint(session, pageIndex, pageEl, clientX, clientY, preCanvas = null, preRect = null, pane = null) {
    const pdfCanvas = preCanvas || pageEl?.querySelector?.("canvas");
    const rect = preRect || (pdfCanvas || pageEl).getBoundingClientRect();
    const cssX = clientX - rect.left;
    const cssY = clientY - rect.top;
    const { viewport, pageWidth, pageHeight } = this.getPageMetrics(
      session,
      pageIndex,
      pageEl,
      pane
    );

    if (viewport && typeof viewport.convertToPdfPoint === "function") {
      try {
        const vpX = viewport.width && rect.width ? (cssX / rect.width) * viewport.width : cssX;
        const vpY = viewport.height && rect.height ? (cssY / rect.height) * viewport.height : cssY;
        const pt = viewport.convertToPdfPoint(vpX, vpY);
        if (pt && Number.isFinite(pt[0]) && Number.isFinite(pt[1])) {
          return [Number(pt[0]), Number(pt[1])];
        }
      } catch (_) {
        // Fallback below
      }
    }

    const x = (cssX / Math.max(1, rect.width)) * pageWidth;
    const y = pageHeight - (cssY / Math.max(1, rect.height)) * pageHeight;
    return [x, y];
  },

  pdfToSvgPoint(session, pageIndex, pageEl, pt, pane = null) {
    const { viewport, pageHeight } = this.getPageMetrics(
      session,
      pageIndex,
      pageEl,
      pane
    );
    if (viewport && typeof viewport.convertToViewportPoint === "function") {
      try {
        const vpPt = viewport.convertToViewportPoint(pt[0], pt[1]);
        const scale = viewport.scale || 1;
        if (vpPt && Number.isFinite(vpPt[0]) && Number.isFinite(vpPt[1])) {
          return [vpPt[0] / scale, vpPt[1] / scale];
        }
      } catch (_) {
        // Fallback
      }
    }
    return [pt[0], pageHeight - pt[1]];
  },

  pdfToPageViewportPoint(session, pageIndex, pageEl, pdfPt, pane = null) {
    if (!session || !pageEl || !Array.isArray(pdfPt) || pdfPt.length < 2) return null;
    const pageRect = pageEl.getBoundingClientRect?.();
    if (!pageRect?.width || !pageRect?.height) return null;
    const metrics = this.getPageMetrics(session, pageIndex, pageEl, pane);
    if (metrics?.viewport && typeof metrics.viewport.convertToViewportPoint === "function") {
      try {
        const vp = metrics.viewport.convertToViewportPoint(pdfPt[0], pdfPt[1]);
        if (vp && Number.isFinite(vp[0]) && Number.isFinite(vp[1])) {
          const sx = pageEl.offsetWidth ? pageRect.width / pageEl.offsetWidth : 1;
          const sy = pageEl.offsetHeight ? pageRect.height / pageEl.offsetHeight : 1;
          return [vp[0] * sx, vp[1] * sy];
        }
      } catch (_) {}
    }
    if (metrics?.pageWidth && metrics?.pageHeight) {
      const sp = this.pdfToSvgPoint(session, pageIndex, pageEl, pdfPt);
      return [
        sp[0] * (pageRect.width / metrics.pageWidth),
        sp[1] * (pageRect.height / metrics.pageHeight)
      ];
    }
    return null;
  },

  snapPointIfShift(originPt, targetPt, shiftKey, config) {
    if (!shiftKey || !config.snapShiftAngle || !originPt) return targetPt;
    const dx = targetPt[0] - originPt[0];
    const dy = targetPt[1] - originPt[1];
    const dist = Math.hypot(dx, dy);
    if (dist < 1e-6) return targetPt;
    const angle = Math.atan2(dy, dx);
    const snapped = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
    return [
      originPt[0] + dist * Math.cos(snapped),
      originPt[1] + dist * Math.sin(snapped)
    ];
  },

  handleViewerKeyDown(session, ev) {
    if (ev._zmHandled) return;
    const tEl = ev.target?.nodeType === 3 ? ev.target.parentElement : ev.target;
    const tag = String(tEl?.tagName || "").toUpperCase();
    const activeDialog = this.getActiveDialogEl?.(session) || null;
    if (activeDialog && (ev.key === "Tab" || ev.code === "Tab")) {
      if (this.trapDialogTab?.(activeDialog.ownerDocument || session.viewerDoc, activeDialog, ev)) {
        ev._zmHandled = true;
        return;
      }
    }
    if (["INPUT", "TEXTAREA", "SELECT"].includes(tag) || tEl?.isContentEditable) return;
    if (session.calibPopoverEl?.contains?.(tEl)) return;

    const kLower = String(ev.key || "").toLowerCase();
    const stopEv = () => {
      ev._zmHandled = true;
      ev.preventDefault();
      ev.stopPropagation();
      ev.stopImmediatePropagation?.();
    };
    // Alt+Shift+M opens/closes ZotMeasure mode from anywhere in the PDF reader
    if (ev.altKey && ev.shiftKey && !ev.ctrlKey && !ev.metaKey && (kLower === "m" || ev.code === "KeyM")) {
      stopEv();
      if (typeof this.handleGlobalToggleShortcut === "function") {
        this.handleGlobalToggleShortcut(ev, session.reader, session.toolbarDoc, session.toolbarBtn);
      } else {
        this.toggleRulerMode(session.reader, session.toolbarDoc, session.toolbarBtn);
      }
      return;
    }

    if (!session.active) return;

    if (ev.key === "Escape") {
      stopEv();
      session._swallowEscUntil = Date.now() + 300;
      if (session._delConfirmPlotId != null && typeof this.resetDeletePlotConfirm === "function") {
        this.resetDeletePlotConfirm(session);
        this.updateHUD(session, "Delete canceled");
        return;
      }
      if (session.cursorMenuMode) {
        this.closeCursorMenu(session);
        this.updateHUD(session, "Menu closed");
      } else if (session.hudPopoverEl) {
        this.closeHudPopover(session);
        this.updateHUD(session, "Menu closed");
      } else if (session.draft) {
        const draftPage = session.draft.pageIndex;
        session.draft = null;
        this.renderPageOverlay(session, draftPage, { draftOnly: true });
        this.updateHUD(session);
      } else if (session.tool) {
        session.tool = null;
        this.clearSelection?.(session);
        this.hideToolCursorBadge?.(session);
        this.syncInteractionState(session);
        this.renderAllOverlays(session);
        this.updateHUD(session, "Tool deselected — pick a tool or press Esc again to exit");
      } else {
        this.setRulerActive(session, false);
      }
      return;
    }

    const inCursorMenu = Boolean(session.cursorMenuEl?.contains?.(tEl));
    if (!inCursorMenu && tag === "BUTTON" && (ev.key === "Enter" || ev.key === " ")) return;

    if (ev.key === "Enter" && session.draft?.tool === "polyline") {
      stopEv();
      this.finishPolylineDraft(session, Boolean(session.cKeyHeld));
      return;
    }
    if (ev.key === "Enter" && session.draft?.tool === "calibBaseline") {
      stopEv();
      this.finishBaselineDraft(session);
      return;
    }

    const hasMod = ev.ctrlKey || ev.metaKey;

    if (hasMod && (kLower === "y" || (kLower === "z" && ev.shiftKey))) {
      stopEv();
      this.redoLast(session.reader);
      return;
    }

    if (ev.key === "Backspace" || (hasMod && kLower === "z")) {
      stopEv();
      if (session.draft && session.draft.points.length > 1) {
        const draftPage = session.draft.pageIndex;
        session.draft.points.pop();
        this.renderPageOverlay(session, draftPage, { draftOnly: true });
        this.updateHUD(session);
      } else if (session.draft) {
        const draftPage = session.draft.pageIndex;
        session.draft = null;
        this.renderPageOverlay(session, draftPage, { draftOnly: true });
        this.updateHUD(session);
      } else if (ev.key === "Backspace" && session.selectedTarget) {
        this.deleteSelectedMeasurement(session.reader);
      } else {
        this.undoLast(session.reader);
      }
      return;
    }

    if (ev.key === "Delete" && session.selectedTarget) {
      stopEv();
      this.deleteSelectedMeasurement(session.reader);
      return;
    }

    if (hasMod || ev.altKey) return;

    if (["arrowup", "arrowdown", "arrowleft", "arrowright"].includes(kLower) && session.selectedTarget) {
      stopEv();
      const step = ev.shiftKey ? 1.0 : 0.25;
      const dx = kLower === "arrowleft" ? -step : kLower === "arrowright" ? step : 0;
      const dy = kLower === "arrowup" ? step : kLower === "arrowdown" ? -step : 0;
      this.nudgeSelectedTarget(session, dx, dy);
      return;
    }

    const cfgKeys = this.getConfig();
    const kClose = String(cfgKeys.hotkeyClose || "e").toLowerCase();
    const kDisplay = String(cfgKeys.hotkeyDisplay || "h").toLowerCase();
    const kLoupe = String(cfgKeys.hotkeyLoupe || "z").toLowerCase();
    const kSnap = String(cfgKeys.hotkeyCurveSnap || "f").toLowerCase();

    if (kLower === kClose) {
      const canClose = session.draft?.tool === "polyline" && session.draft.points.length >= 3;
      if (canClose) stopEv();
      if (!session.cKeyHeld) {
        session.cKeyHeld = true;
        if (canClose) this.refreshPolylineClosePreview(session);
      }
      return;
    }

    if (ev.key === "?") {
      stopEv();
      this.toggleShortcutsHelpMenu(session);
      return;
    }

    if (
      session.cursorMenuMode &&
      !["1", "2", "3", "4", "5", "6"].includes(kLower) &&
      session._cursorMenuHotkeys?.has(kLower)
    ) {
      stopEv();
      session._cursorMenuHotkeys.get(kLower)();
      return;
    }

    if ((kLower === "2" || kLower === "3" || kLower === "5" || kLower === "6") && typeof this.openCursorMenuByShortcut === "function") {
      stopEv();
      this.closeHudPopover(session);
      this.openCursorMenuByShortcut(
        session,
        kLower === "2" ? "calibrate" : kLower === "3" ? "measure" : kLower === "5" ? "import" : "export"
      );
      return;
    }
    if (kLower === "4" || ev.code === "Digit4") {
      stopEv();
      if (ev.repeat) return;
      this.closeAllMenus(session);
      this.startSaveHold?.(session, "key");
      return;
    }
    const singleKeyActions = {
      "[": () => this.cycleActivePlot(session, -1),
      "]": () => this.cycleActivePlot(session, 1),
      ",": () => this.cycleActiveSeries(session, -1),
      ".": () => this.cycleActiveSeries(session, 1),
      [kDisplay]: () => this.cycleDisplayMode(session),
      [kLoupe]: () => this.toggleLoupe(session.reader),
      [kSnap]: () => this.toggleCurveSnap(session.reader),
      m: () => this.toggleHudCollapsed(session),
      r: () => this.toggleRegression(session.reader),
      g: () => (ev.shiftKey ? this.toggleLinkedGuides(session.reader) : this.toggleAxisGuides(session.reader)),
      k: () => {
        this.closeAllMenus(session);
        this.openLinkAxisDialog(session);
      }
    };
    if (ev.shiftKey && kLower === "s") {
      stopEv();
      this.toggleSyncSample(session.reader);
      return;
    }
    const mappedTool = kLower === "1"
      ? "area"
      : Object.keys(TOOL_HOTKEYS).find((t) => TOOL_HOTKEYS[t] === kLower) || null;
    if (mappedTool && !(kLower === kClose || kLower === kDisplay || kLower === kLoupe || kLower === kSnap)) {
      stopEv();
      this.selectTool(session, mappedTool);
      return;
    }
    const codeKey = !ev.shiftKey
      ? (ev.code === "BracketLeft" ? "[" : ev.code === "BracketRight" ? "]" : ev.code === "Comma" ? "," : ev.code === "Period" ? "." : null)
      : null;
    const action = singleKeyActions[kLower] || (codeKey ? singleKeyActions[codeKey] : null);
    if (action) {
      stopEv();
      action();
    }
  },

  findPageElAtClientPoint(doc, targetEl, clientX, clientY) {
    const direct = targetEl?.closest?.("#viewer .page[data-page-number]");
    if (direct) return direct;
    if (!doc || !Number.isFinite(clientX) || !Number.isFinite(clientY)) return null;
    for (const pageEl of doc.querySelectorAll?.("#viewer .page[data-page-number]") || []) {
      const r = pageEl.getBoundingClientRect?.();
      if (r && clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
        return pageEl;
      }
    }
    return null;
  },

  handleViewerInput(session, ev, pane = null) {
    if (!session.active) return;
    const p = pane || session;
    const target = ev.target;
    const targetEl = target?.nodeType === 3 ? target.parentElement : target;
    const isHudEl = Boolean(targetEl?.closest?.(`#${HUD_ID}, .zm-popover, .zm-calib-pop, .zm-cursor-menu, .zm-stats-card`));
    if (ev.type === "pointermove" && isHudEl) {
      this.hideToolCursorBadge?.(session);
      return;
    }
    if (["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(targetEl?.tagName)) return;
    if (isHudEl) return;
    if (ev.type === "pointerdown" || ev.type === "mousedown") {
      session._lastActivePane = p;
    }

    if (
      session._suppressUntilUp &&
      (ev.type === "mouseup" ||
        ev.type === "pointercancel" ||
        (ev.type === "pointerup" && ev.pointerType && ev.pointerType !== "mouse"))
    ) {
      session._suppressUntilUp = false;
      this.syncInteractionState(session);
      ev.preventDefault();
      ev.stopImmediatePropagation();
      return;
    }

    if (ev.type === "pointermove") {
      session._lastClientX = ev.clientX;
      session._lastClientY = ev.clientY;
      session._lastClientTime = Date.now();
      if (
        !p.isSecondary &&
        session.tool &&
        !session.loupeActive &&
        !session.cursorMenuMode &&
        !session.hudPopoverEl &&
        !session.calibPopoverEl
      ) {
        this.updateToolCursorBadge?.(session, ev.clientX, ev.clientY);
      }
    }

    const blocking = this.shouldBlockPdfTextSelection(session);
    if (!blocking) {
      if (ev.type === "pointermove") {
        const lPage = targetEl?.closest?.("#viewer .page[data-page-number]") || null;
        if (lPage) {
          const lIdx = parseInt(lPage.getAttribute("data-page-number"), 10) - 1;
          if (Number.isFinite(lIdx) && lIdx >= 0) {
            const lPt = this.clientToPdfPoint(session, lIdx, lPage, ev.clientX, ev.clientY, null, null, p);
            if (session.loupeActive) {
              if (!p.isSecondary) this.updateLoupe(session, lIdx, lPage, ev.clientX, ev.clientY, lPt, this.getConfig());
              else this.hideLoupe(session);
            }
            const prevPlotId = session.hoveredPlotId ?? null;
            const prevPlotPage = session.hoveredPlotPage ?? null;
            const hp = this.findPlotAtPoint(session, lIdx, lPt);
            session.hoveredPlotId = hp ? hp.id : null;
            session.hoveredPlotPage = hp ? lIdx : null;
            if ((session.displayMode || "smart") === "smart" && prevPlotId !== session.hoveredPlotId) {
              if (prevPlotPage != null && prevPlotPage !== lIdx) this.renderPageOverlay(session, prevPlotPage, { skipSiblings: true });
              this.renderPageOverlay(session, lIdx, { skipSiblings: true });
            }
            const prevHover = session.hoveredMeas;
            const nextHover = this.hitTestHoveredMeasurement?.(session, lIdx, lPage, lPt, p) || null;
            const hoverChanged =
              (prevHover?.plotId ?? null) !== (nextHover?.plotId ?? null) ||
              (prevHover?.measIndex ?? null) !== (nextHover?.measIndex ?? null) ||
              (prevHover?.pageIndex ?? null) !== (nextHover?.pageIndex ?? null);
            session.hoverPt = lPt;
            session.hoverPageIndex = lIdx;
            session.hoveredMeas = nextHover;
            if (hoverChanged || session.axisGuidesActive) {
              this.renderPageOverlay(session, lIdx, { draftOnly: true });
            }
            this.syncSeriesStatsCard?.(session, p);
          }
        } else {
          if (session.loupeActive) this.hideLoupe(session);
          if (session.hoverPageIndex != null) {
            const gPage = session.hoverPageIndex;
            session.hoverPt = null;
            session.hoverPageIndex = null;
            if (session.axisGuidesActive) {
              this.renderPageOverlay(session, gPage, { draftOnly: true });
            }
          }
          if (session.hoveredMeas) {
            const hPage = session.hoveredMeas.pageIndex;
            session.hoveredMeas = null;
            if (hPage != null) this.renderPageOverlay(session, hPage, { draftOnly: true });
            this.scheduleHideSeriesStatsCard?.(session);
          }
          if (session.hoveredPlotId != null) {
            const prevPage = session.hoveredPlotPage;
            session.hoveredPlotId = null;
            session.hoveredPlotPage = null;
            if ((session.displayMode || "smart") === "smart" && prevPage != null) {
              this.renderPageOverlay(session, prevPage, { skipSiblings: true });
            }
          }
        }
      }
      const badgeTarget = targetEl?.closest?.("[data-plot-badge-id]");
      if (ev.button === 0 && badgeTarget && ev.type === "dblclick") {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        return;
      }
      if (ev.type === "pointerdown" && ev.button === 0 && badgeTarget) {
        const badgePage = targetEl.closest("#viewer .page[data-page-number]");
        const badgePageIndex = badgePage ? parseInt(badgePage.getAttribute("data-page-number"), 10) - 1 : -1;
        if (Number.isFinite(badgePageIndex) && badgePageIndex >= 0) {
          ev.preventDefault();
          ev.stopImmediatePropagation();
          this.handleOverlayPointerDown(session, badgePageIndex, badgePage, ev, p);
        }
      } else if (ev.type === "pointerdown" && ev.button === 0 && !session.draft && session.tool !== "area") {
        const clickPage = this.findPageElAtClientPoint(p.viewerDoc, targetEl, ev.clientX, ev.clientY);
        if (clickPage) {
          const cIdx = parseInt(clickPage.getAttribute("data-page-number"), 10) - 1;
          if (Number.isFinite(cIdx) && cIdx >= 0) {
            const cPt = this.clientToPdfPoint(session, cIdx, clickPage, ev.clientX, ev.clientY, null, null, p);
            const hp = this.findPlotAtPoint(session, cIdx, cPt);
            if (hp) {
              if (session.activePlotId !== hp.id) {
                session.activePlotId = hp.id;
                this.clearSelection?.(session);
                this.renderAllOverlays(session);
                this.updateHUD(session, `Active: ${hp.label}`);
              }
            } else if (session.activePlotId != null) {
              session.activePlotId = null;
              this.clearSelection?.(session);
              this.renderAllOverlays(session);
              this.updateHUD(session, "Plot unselected");
            }
          }
        }
      }
      return;
    }

    if (ev.type === "selectstart" || ev.type === "dragstart") {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      return;
    }

    const isButtonEv = ["pointerdown", "pointerup", "mousedown", "mouseup", "click", "dblclick"].includes(ev.type);
    if (isButtonEv && ev.button !== 0) return;

    let pageEl = targetEl?.closest?.("#viewer .page[data-page-number]") || null;
    const isGestureEv = ["pointermove", "pointerup", "pointercancel", "mousemove", "mouseup"].includes(ev.type);
    if (!pageEl && isGestureEv) {
      const activeGesture = session.dragState || session.draft;
      if (activeGesture) pageEl = p.overlays.get(activeGesture.pageIndex)?.pageEl || null;
    }
    if (!pageEl) return;

    const pageIndex = parseInt(pageEl.getAttribute("data-page-number"), 10) - 1;
    if (!Number.isFinite(pageIndex) || pageIndex < 0) return;

    ev.preventDefault();
    ev.stopImmediatePropagation();

    if (ev.type === "pointerdown") this.handleOverlayPointerDown(session, pageIndex, pageEl, ev, p);
    else if (ev.type === "pointermove") this.handleOverlayPointerMove(session, pageIndex, pageEl, ev, p);
    else if (ev.type === "pointerup" || ev.type === "pointercancel") this.handleOverlayPointerUp(session, pageIndex);
    else if (ev.type === "dblclick") this.handleOverlayDblClick(session, pageIndex);
  },

  attachPaneObservers(session, pane) {
    const p = pane || session;
    let scheduled = false;
    const scheduleSync = () => {
      if (scheduled) return;
      scheduled = true;
      const raf = Zotero.getMainWindow()?.requestAnimationFrame;
      if (typeof raf === "function") {
        raf(() => {
          scheduled = false;
          this.invalidateCurveCache(session);
          this.syncPageOverlays(session);
        });
      } else {
        setTimeout(() => {
          scheduled = false;
          this.invalidateCurveCache(session);
          this.syncPageOverlays(session);
        }, 16);
      }
    };

    const viewer = p.viewerDoc.getElementById("viewer");
    if (viewer) {
      const mainWin = Zotero.getMainWindow();
      const MO = mainWin?.MutationObserver || p.viewerWin?.MutationObserver;
      const moWin = mainWin?.MutationObserver ? mainWin : p.viewerWin;
      if (MO) {
        try {
          const cb =
            moWin === mainWin
              ? scheduleSync
              : this.exportCallbackForObject(scheduleSync, MO, moWin);
          const obs = new MO(cb);
          const opts = this.cloneForObject(
            { childList: true, subtree: false },
            obs,
            moWin
          );
          obs.observe(viewer, opts);
          p.observer = obs;
        } catch (err) {
          Zotero.debug(
            `[ZotMeasure] MutationObserver attach failed (non-fatal): ${err?.message || err}`
          );
        }
      }
    }

    const eb = p.pdfApp?.eventBus;
    if (eb && typeof eb.on === "function") {
      const onRefresh = this.exportCallbackForObject(
        () => {
          session._snapCache = null;
          scheduleSync();
        },
        eb,
        p.viewerWin
      );
      for (const evName of ["pagerendered", "scalechanging", "rotationchanging", "pagechanging"]) {
        try {
          eb.on(evName, onRefresh);
          p.eventListeners.push([evName, onRefresh]);
        } catch (_) {
          // Ignore
        }
      }
    }

    const keyHandler = (ev) => this.handleViewerKeyDown(session, ev);
    const resetCloseKey = () => {
      if (!session.cKeyHeld) return;
      session.cKeyHeld = false;
      if (session.active && session.draft?.tool === "polyline") {
        this.refreshPolylineClosePreview(session);
      }
    };
    const swallowEscapeUp = (ev) => {
      if (ev.key === "Escape" && session._swallowEscUntil && Date.now() < session._swallowEscUntil) {
        ev.preventDefault();
        ev.stopPropagation();
        ev.stopImmediatePropagation?.();
        session._swallowEscUntil = 0;
        return true;
      }
      return false;
    };
    const swallowDialogTab = (ev) => {
      if (ev.key !== "Tab" && ev.code !== "Tab") return false;
      if (!this.getActiveDialogEl?.(session)) return false;
      ev.preventDefault();
      ev.stopPropagation();
      ev.stopImmediatePropagation?.();
      return true;
    };
    const keyPressHandler = (ev) => {
      swallowDialogTab(ev);
    };
    const keyUpHandler = (ev) => {
      if (swallowDialogTab(ev)) return;
      if (swallowEscapeUp(ev)) return;
      if ((ev.key === "4" || ev.code === "Digit4") && session._saveHold?.source === "key") {
        this.endSaveHold?.(session, { triggerShortSave: true });
        return;
      }
      if (ev.key?.toLowerCase() === this.getConfig().hotkeyClose) resetCloseKey();
    };
    const blurHandler = () => {
      resetCloseKey();
      this.cancelSaveHold?.(session);
      if (session._suppressUntilUp) {
        session._suppressUntilUp = false;
        this.syncInteractionState(session);
      }
    };

    p.keyHandler = keyHandler;
    p.keyPressHandler = keyPressHandler;
    p.keyUpHandler = keyUpHandler;
    p.blurHandler = blurHandler;
    const keyTarget = p.viewerWin || p.viewerDoc;
    keyTarget.addEventListener("keydown", keyHandler, true);
    keyTarget.addEventListener("keypress", keyPressHandler, true);
    keyTarget.addEventListener("keyup", keyUpHandler, true);
    p.viewerWin?.addEventListener("blur", blurHandler, true);
    if (!p.isSecondary && session.toolbarDoc && session.toolbarDoc !== p.viewerDoc) {
      session.toolbarDoc.defaultView?.addEventListener?.("keydown", keyHandler, true);
      session.toolbarDoc.defaultView?.addEventListener?.("keypress", keyPressHandler, true);
      session.toolbarDoc.defaultView?.addEventListener?.("keyup", keyUpHandler, true);
      session.toolbarDoc.addEventListener("keydown", keyHandler, true);
      session.toolbarDoc.addEventListener("keypress", keyPressHandler, true);
      session.toolbarDoc.addEventListener("keyup", keyUpHandler, true);
    }
    if (!p.isSecondary) {
      const topWin = session.toolbarDoc?.defaultView?.top || Zotero.getMainWindow?.();
      if (
        topWin &&
        topWin !== p.viewerWin &&
        topWin !== session.toolbarDoc?.defaultView &&
        !session._topKeyHandler
      ) {
        const isReaderActiveInTop = () => {
          try {
            if (topWin.Zotero_Tabs?.selectedID) {
              return Zotero.Reader?.getByTabID?.(topWin.Zotero_Tabs.selectedID) === session.reader;
            }
            return session.toolbarDoc?.defaultView?.top === topWin;
          } catch (_) {
            return false;
          }
        };
        const isTargetInReader = (ev) => {
          try {
            const ownerDoc = ev.target?.ownerDocument || ev.target;
            if (
              ownerDoc === session.viewerDoc ||
              ownerDoc === session.secondaryPane?.viewerDoc ||
              ownerDoc === session.toolbarDoc
            ) {
              return true;
            }
            if (ownerDoc === topWin.document) {
              const activeEl = topWin.document?.activeElement;
              const activeTag = String(activeEl?.tagName || "").toUpperCase();
              return (
                !["INPUT", "TEXTAREA", "SELECT", "SEARCH-TEXTBOX"].includes(activeTag) &&
                !activeEl?.isContentEditable
              );
            }
          } catch (_) {}
          return false;
        };
        const topKeyHandler = (ev) => {
          if (!session.active || ev._zmHandled) return;
          if (!isReaderActiveInTop() || !isTargetInReader(ev)) return;
          this.handleViewerKeyDown(session, ev);
        };
        const topKeyPressHandler = (ev) => {
          if (!session.active || !isReaderActiveInTop()) return;
          swallowDialogTab(ev);
        };
        const topKeyUpHandler = (ev) => {
          if (!session.active || !isReaderActiveInTop()) return;
          if (swallowDialogTab(ev)) return;
          if ((ev.key === "4" || ev.code === "Digit4") && session._saveHold?.source === "key") {
            this.endSaveHold?.(session, { triggerShortSave: true });
            return;
          }
          swallowEscapeUp(ev);
        };
        try {
          topWin.addEventListener("keydown", topKeyHandler, true);
          topWin.addEventListener("keypress", topKeyPressHandler, true);
          topWin.addEventListener("keyup", topKeyUpHandler, true);
          session._topKeyWin = topWin;
          session._topKeyHandler = topKeyHandler;
          session._topKeyPressHandler = topKeyPressHandler;
          session._topKeyUpHandler = topKeyUpHandler;
        } catch (_) {}
      }
    }

    const viewerInputHandler = (ev) => this.handleViewerInput(session, ev, p);
    const inputTarget = p.viewerWin || p.viewerDoc;
    p.viewerInputHandler = viewerInputHandler;
    p.viewerInputTarget = inputTarget;
    for (const evName of VIEWER_INPUT_EVENTS) {
      inputTarget.addEventListener(evName, viewerInputHandler, true);
    }

    const selectionChangeHandler = () => {
      if (!this.shouldBlockPdfTextSelection(session)) return;
      const activeEl = p.viewerDoc?.activeElement;
      const activeTag = String(activeEl?.tagName || "").toUpperCase();
      if (
        activeTag === "INPUT" ||
        activeTag === "TEXTAREA" ||
        activeEl?.isContentEditable ||
        activeEl?.closest?.(".zm-calib-pop, .zm-cursor-menu, .zm-popover")
      ) {
        return;
      }
      if (!p.isSecondary) {
        this.clearViewerSelection(session);
      } else {
        try { p.viewerWin?.getSelection?.()?.removeAllRanges?.(); } catch (_) {}
      }
    };
    p.selectionChangeHandler = selectionChangeHandler;
    p.viewerDoc.addEventListener("selectionchange", selectionChangeHandler);

    if (p._annSelectCleanup) {
      try { p._annSelectCleanup(); } catch (_) {}
      p._annSelectCleanup = null;
    }
    const annDocs = [p.viewerDoc];
    if (!p.isSecondary && session.toolbarDoc && session.toolbarDoc !== p.viewerDoc) {
      annDocs.push(session.toolbarDoc);
    }
    const onAnnClick = (ev) => {
      if (!session.active) return;
      const t = ev.target;
      const el = t?.nodeType === 3 ? t.parentElement : t;
      const annEl = el?.closest?.("[data-annotation-id], [data-annotation-key], [data-sidebar-annotation-id], .annotation, .annotationLayer");
      if (!annEl) return;
      const directKey =
        annEl.getAttribute?.("data-sidebar-annotation-id") ||
        annEl.getAttribute?.("data-annotation-id") ||
        annEl.getAttribute?.("data-annotation-key") ||
        annEl.dataset?.sidebarAnnotationId ||
        annEl.dataset?.annotationId ||
        annEl.dataset?.annotationKey ||
        null;
      const win = p.viewerWin || Zotero.getMainWindow?.();
      const schedule = typeof win?.setTimeout === "function" ? win.setTimeout.bind(win) : setTimeout;
      const trySyncSelected = (allowRetry) => {
        if (!session.active) return;
        let key = directKey;
        if (!key) {
          try {
            const ir = session.reader?._internalReader;
            key =
              ir?._state?.selectedAnnotationIDs?.[0] ||
              ir?._selectedAnnotationIDs?.[0] ||
              null;
          } catch (_) {}
        }
        if (key) {
          Promise.resolve(this.syncActivePlotFromAnnotation(session, key)).catch(() => {});
        } else if (allowRetry) {
          schedule(() => trySyncSelected(false), 120);
        }
      };
      schedule(() => trySyncSelected(true), 40);
    };
    for (const d of annDocs) {
      try { d.addEventListener("click", onAnnClick, true); } catch (_) {}
    }
    p._annSelectCleanup = () => {
      for (const d of annDocs) {
        try { d.removeEventListener("click", onAnnClick, true); } catch (_) {}
      }
    };

    if (p._pointerLeaveCleanup) {
      try { p._pointerLeaveCleanup(); } catch (_) {}
      p._pointerLeaveCleanup = null;
    }
    const docRoot = p.viewerDoc?.documentElement;
    if (docRoot && typeof docRoot.addEventListener === "function") {
      const onPointerLeave = () => {
        if (!p.isSecondary) this.hideToolCursorBadge?.(session);
      };
      docRoot.addEventListener("pointerleave", onPointerLeave);
      p._pointerLeaveCleanup = () => {
        try { docRoot.removeEventListener("pointerleave", onPointerLeave); } catch (_) {}
      };
    }

    this.installPdfViewInputGuard(session, p);
  },

  attachViewerObservers(session) {
    this.attachPaneObservers(session, session);

    // Watch outer reader DOM for split-view iframe open/close
    const tbDoc = session.toolbarDoc;
    if (tbDoc?.body && !session._splitViewObserver) {
      const mainWin = Zotero.getMainWindow();
      const MO = mainWin?.MutationObserver || tbDoc.defaultView?.MutationObserver;
      const moWin = mainWin?.MutationObserver ? mainWin : tbDoc.defaultView;
      if (MO) {
        let splitScheduled = false;
        const onSplitMut = () => {
          if (splitScheduled) return;
          splitScheduled = true;
          const schedule = typeof moWin?.setTimeout === "function" ? moWin.setTimeout.bind(moWin) : setTimeout;
          schedule(() => {
            splitScheduled = false;
            const prevSec = session.secondaryPane?.viewerWin || null;
            const nextSec = this.syncSecondaryPane(session)?.viewerWin || null;
            if (prevSec !== nextSec) {
              this.syncPageOverlays(session, { forceRender: true });
            }
          }, 120);
        };
        try {
          const cb = moWin === mainWin
            ? onSplitMut
            : this.exportCallbackForObject(onSplitMut, MO, moWin);
          const obs = new MO(cb);
          const opts = this.cloneForObject({ childList: true, subtree: true }, obs, moWin);
          obs.observe(tbDoc.body, opts);
          session._splitViewObserver = obs;
        } catch (_) {}
      }
    }
  },

  async syncActivePlotFromAnnotation(session, annKey) {
    if (!session?.active || !annKey) return;
    let match = session.plots.find(
      (p) => p.savedAreaKey === annKey || p.recoveredStoreKey === annKey
    );
    if (!match) {
      try {
        const attachment = await this.resolveAttachmentForReader(session.reader);
        const anns = attachment?.getAnnotations?.() || [];
        const ann = anns.find((a) => a.key === annKey);
        const tag = this.getConfig()?.annotationTag || "zot-measurement";
        const hasTag = Boolean(
          ann &&
          (ann.hasTag?.(tag) || (ann.getTags?.() || []).some((t) => t.tag === tag))
        );
        if (hasTag) {
          await this.importPlotsFromZotero(session.reader, { showToast: false, silentIfNone: true });
          match = session.plots.find(
            (p) => p.savedAreaKey === annKey || p.recoveredStoreKey === annKey
          );
        }
      } catch (_) {}
    }
    if (match && session.activePlotId !== match.id) {
      session.activePlotId = match.id;
      this.clearSelection?.(session);
      this.renderAllOverlays(session);
      this.updateHUD(session, `Active: ${match.label}`);
    }
  },

  syncPaneOverlays(session, pane, { forceRender = false } = {}) {
    const p = pane || session;
    const doc = p.viewerDoc;
    if (!doc) return;
    const pages = doc.querySelectorAll("#viewer .page[data-page-number]");
    const seen = new Set();
    const changedPages = new Set();

    for (const pageEl of pages) {
      const pageNum = parseInt(pageEl.getAttribute("data-page-number"), 10);
      if (!Number.isFinite(pageNum) || pageNum < 1) continue;
      const pageIndex = pageNum - 1;
      seen.add(pageIndex);

      let entry = p.overlays.get(pageIndex);
      let isNew = false;
      if (!entry || entry.pageEl !== pageEl || !entry.svg.isConnected) {
        const old = pageEl.querySelector("." + OVERLAY_CLASS);
        if (old) old.remove();

        const svg = doc.createElementNS(SVG_NS, "svg");
        svg.setAttribute("class", OVERLAY_CLASS);
        svg.style.cssText =
          "position:absolute;inset:0;width:100%;height:100%;z-index:200;" +
          "overflow:visible;user-select:none;-moz-user-select:none;";

        const pos = p.viewerWin.getComputedStyle?.(pageEl)?.position;
        if (!pos || pos === "static") {
          pageEl.style.position = "relative";
        }
        pageEl.appendChild(svg);
        this.bindOverlayEvents(session, pageIndex, pageEl, svg);
        entry = { pageEl, svg, staticLayer: null, draftLayer: null };
        p.overlays.set(pageIndex, entry);
        isNew = true;
      }

      const { pageWidth, pageHeight, scale } = this.getPageMetrics(
        session,
        pageIndex,
        pageEl,
        p
      );
      const metricsChanged =
        isNew ||
        entry.pageWidth !== pageWidth ||
        entry.pageHeight !== pageHeight ||
        Math.abs((entry.lastScale || 0) - scale) > 1e-4;

      if (metricsChanged) {
        entry.pageWidth = pageWidth;
        entry.pageHeight = pageHeight;
        entry.lastScale = scale;
        entry.svg.setAttribute("viewBox", `0 0 ${pageWidth} ${pageHeight}`);
        changedPages.add(pageIndex);
      }
      if (pageEl.lastElementChild !== entry.svg) {
        pageEl.appendChild(entry.svg);
      }
    }

    for (const [idx, entry] of Array.from(p.overlays.entries())) {
      if (!seen.has(idx)) {
        try {
          entry.svg.remove();
        } catch (_) {
          // Ignore
        }
        p.overlays.delete(idx);
      }
    }

    if (forceRender) {
      for (const pageIndex of p.overlays.keys()) {
        this.renderPanePageOverlay(session, p, pageIndex);
      }
    } else {
      for (const pageIndex of changedPages) {
        this.renderPanePageOverlay(session, p, pageIndex);
      }
    }
  },

  syncPageOverlays(session, { forceRender = false } = {}) {
    this.syncSecondaryPane(session);
    for (const p of this.getAllPanes(session)) {
      this.syncPaneOverlays(session, p, { forceRender });
    }
    this.syncInteractionState(session);
  },

  renderAllOverlays(session) {
    for (const p of this.getAllPanes(session)) {
      for (const pageIndex of p.overlays.keys()) {
        this.renderPanePageOverlay(session, p, pageIndex);
      }
    }
    this.syncSiblingSessions?.(session);
  },

  formatMeasurementLabelLines(m, info, config = {}) {
    const raw = String(info?.shortLabel || "").trim();
    if (!raw) return [""];
    if (m.type === "angle") return [raw];
    if (m.type === "point") {
      const parts = raw.split(/,\s+/);
      if (parts.length === 2) return [parts[0], parts[1]];
      if (parts.length >= 3) return [`${parts[0]}, ${parts[1]}`, parts.slice(2).join(", ")];
      return [raw];
    }
    if (m.type === "line" && info.distanceStr) {
      const line2Parts = [];
      if (config.showDeltaXY !== false && (info.dxStr || info.dyStr)) {
        line2Parts.push(`Δ(${info.dxStr}, ${info.dyStr})`);
      }
      if (config.showAngle !== false && info.angleStr) {
        line2Parts.push(info.angleStr);
      }
      return line2Parts.length ? [`#${m.id} ${info.distanceStr}`, line2Parts.join(" ")] : [`#${m.id} ${info.distanceStr}`];
    }
    if (m.type === "polyline" && info.areaStr) {
      const isClosed = this.isPolylineClosed(m);
      const lenLbl = info.distanceStr ? `${isClosed ? "P=" : "L="}${info.distanceStr}` : "";
      const areaLbl = `${isClosed ? "A=" : "AUC="}${info.areaStr}`;
      return lenLbl ? [`#${m.id} ${lenLbl}`, areaLbl] : [`#${m.id} ${areaLbl}`];
    }
    if (m.type === "circle" && info.areaStr) {
      const rPart = info.distanceStr ? info.distanceStr.split(",")[0].trim() : "";
      return rPart ? [`#${m.id} ${rPart}`, `A=${info.areaStr}`] : [`#${m.id} A=${info.areaStr}`];
    }
    if (raw.length > 18) {
      if (raw.includes(" | ")) {
        const parts = raw.split(" | ");
        const mid = Math.ceil(parts.length / 2);
        return [parts.slice(0, mid).join(" | "), parts.slice(mid).join(" | ")];
      }
      if (raw.includes(", ")) {
        const parts = raw.split(", ");
        const mid = Math.ceil(parts.length / 2);
        return [parts.slice(0, mid).join(", "), parts.slice(mid).join(", ")];
      }
    }
    return [raw];
  },

  renderPageOverlay(session, pageIndex, { draftOnly = false, skipSiblings = false } = {}) {
    for (const p of this.getAllPanes(session)) {
      if (p.overlays.has(pageIndex)) {
        this.renderPanePageOverlay(session, p, pageIndex, { draftOnly });
      }
    }
    if (!draftOnly && !skipSiblings) {
      this.syncSiblingSessions?.(session, pageIndex);
    }
  },

  renderPanePageOverlay(session, pane, pageIndex, { draftOnly = false } = {}) {
    const p = pane || session;
    const entry = p.overlays.get(pageIndex);
    if (!entry || !entry.svg) return;
    const { svg, pageEl } = entry;
    const doc = p.viewerDoc;
    const config = this.getConfig();
    const { viewport, pageHeight, scale } = this.getPageMetrics(session, pageIndex, pageEl, p);
    const inv = 1 / Math.max(0.35, scale);
    const strokeW = config.lineWidth * inv;
    const rDot = Math.max(2.6, config.lineWidth * 1.6) * inv;
    const fontSize = 10.5 * inv;

    let staticLayer = entry.staticLayer;
    let draftLayer = entry.draftLayer;
    if (!staticLayer || staticLayer.parentNode !== svg || !draftLayer || draftLayer.parentNode !== svg) {
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      staticLayer = doc.createElementNS(SVG_NS, "g");
      staticLayer.setAttribute("class", "zm-static");
      draftLayer = doc.createElementNS(SVG_NS, "g");
      draftLayer.setAttribute("class", "zm-draft");
      svg.appendChild(staticLayer);
      svg.appendChild(draftLayer);
      entry.staticLayer = staticLayer;
      entry.draftLayer = draftLayer;
      draftOnly = false;
    }

    let activeParent = staticLayer;
    const svgEl = (tag, attrs = {}, parent = activeParent) => {
      const el = doc.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) {
        if (v !== undefined && v !== null) el.setAttribute(k, String(v));
      }
      if (parent) parent.appendChild(el);
      return el;
    };

    const vpScale = viewport?.scale || 1;
    const hasVpConvert = Boolean(viewport && typeof viewport.convertToViewportPoint === "function");
    const toSvg = (pt) => {
      if (hasVpConvert) {
        try {
          const vpPt = viewport.convertToViewportPoint(pt[0], pt[1]);
          if (vpPt && Number.isFinite(vpPt[0]) && Number.isFinite(vpPt[1])) {
            return [vpPt[0] / vpScale, vpPt[1] / vpScale];
          }
        } catch (_) {}
      }
      return [pt[0], pageHeight - pt[1]];
    };

    const drawLabel = (sx, sy, textOrLines, bgColor, align = "middle", opacity = 1, badgePlotId = null, bounds = null, placedRects = null) => {
      const isBadge = badgePlotId != null;
      const lines = Array.isArray(textOrLines)
        ? textOrLines.map((l) => String(l ?? "")).filter(Boolean)
        : String(textOrLines ?? "").split("\n");
      if (!lines.length) lines.push("");
      const g = svgEl("g", {
        opacity: opacity < 1 ? opacity : null,
        "data-plot-badge-id": isBadge ? badgePlotId : null
      });
      if (isBadge) {
        g.style.cursor = "pointer";
        g.style.pointerEvents = "auto";
        const titleEl = svgEl("title", {}, g);
        titleEl.textContent = "Click to select; double-click to rename";
      }
      const lblFont = (isBadge ? 9.5 : 8.5) * inv;
      const lineH = lblFont * 1.18;
      const padX = (isBadge ? 3.5 : 2.8) * inv;
      const padY = (isBadge ? 2.0 : 1.5) * inv;
      const maxLen = Math.max(...lines.map((l) => l.length));
      const estW = Math.max(20 * inv, maxLen * lblFont * 0.58 + padX * 2);
      const estH = lines.length * lineH + padY * 2;
      let rx = align === "start" ? sx : sx - estW / 2;
      let ry = sy - estH - 3 * inv;
      const clampToBounds = (x, y) => {
        if (!bounds) return [x, y];
        const margin = 2 * inv;
        const maxRx = Math.max(bounds.bx + margin, bounds.bx + bounds.bw - estW - margin);
        const maxRy = Math.max(bounds.by + margin, bounds.by + bounds.bh - estH - margin);
        return [
          Math.max(bounds.bx + margin, Math.min(maxRx, x)),
          Math.max(bounds.by + margin, Math.min(maxRy, y))
        ];
      };
      if (bounds) {
        const margin = 2 * inv;
        if (ry < bounds.by + margin) ry = sy + rDot + 3 * inv;
        [rx, ry] = clampToBounds(rx, ry);
      }
      if (placedRects && !isBadge) {
        const gap = 2 * inv;
        const overlaps = (x, y) =>
          placedRects.some((r) => !(x + estW + gap <= r.x || r.x + r.w + gap <= x || y + estH + gap <= r.y || r.y + r.h + gap <= y));
        if (overlaps(rx, ry)) {
          const step = estH + gap;
          for (const mult of [-1, 1, -2, 2, -3, 3]) {
            const [tx, ty] = clampToBounds(rx, ry + mult * step);
            if (!overlaps(tx, ty)) {
              rx = tx;
              ry = ty;
              break;
            }
          }
        }
        placedRects.push({ x: rx, y: ry, w: estW, h: estH });
      }
      const tx = align === "start" ? rx + padX : rx + estW / 2;
      svgEl("rect", {
        x: rx, y: ry, width: estW, height: estH, rx: 2.5 * inv,
        fill: isBadge ? "rgba(18, 22, 29, 0.84)" : "rgba(18, 22, 29, 0.74)",
        stroke: bgColor, "stroke-width": 0.7 * inv
      }, g);
      const t = svgEl("text", {
        x: tx, y: ry + padY + lblFont * 0.92,
        "text-anchor": align, fill: "#f8fafc", "font-size": lblFont,
        "font-family": "ui-monospace, SFMono-Regular, monospace"
      }, g);
      for (let i = 0; i < lines.length; i++) {
        const tsp = svgEl("tspan", { x: tx, dy: i === 0 ? 0 : lineH }, t);
        tsp.textContent = lines[i];
      }
    };

    const drawDot = (sx, sy, color, opacity = 1) =>
      svgEl("circle", {
        cx: sx, cy: sy, r: rDot, fill: color, stroke: "#ffffff",
        "stroke-width": 0.9 * inv, opacity: opacity < 1 ? opacity : null
      });

    const drawPolylineShape = (pts, color, dashed = false, opacity = 1, filled = false) => {
      const sPts = pts.map(toSvg);
      const ptsAttr = sPts.map((p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).join(" ");
      if (filled && sPts.length >= 3) {
        svgEl("polygon", { points: ptsAttr, fill: color, "fill-opacity": 0.16 * opacity, stroke: "none" });
      }
      svgEl("polyline", {
        points: ptsAttr, fill: "none", stroke: color, "stroke-width": strokeW,
        "stroke-linecap": "round", "stroke-linejoin": "round",
        "stroke-dasharray": dashed ? `${5 * inv},${3.5 * inv}` : null,
        opacity: opacity < 1 ? opacity : null
      });
      for (const [sx, sy] of sPts) drawDot(sx, sy, color, opacity);
      return sPts;
    };

    const drawAngleArc = (s1, sv, s2, color = CALIB_EXTRA_COLORS.y2Axis, opacity = 1) => {
      const arc = this.computeAngleArc(s1, sv, s2, 24 * inv, 2 * inv);
      if (!arc) return;
      const { rArc, a1, a2, diff } = arc;
      svgEl("path", {
        d: `M ${sv[0] + rArc * Math.cos(a1)} ${sv[1] + rArc * Math.sin(a1)} A ${rArc} ${rArc} 0 0 ${diff >= 0 ? 1 : 0} ${sv[0] + rArc * Math.cos(a2)} ${sv[1] + rArc * Math.sin(a2)}`,
        fill: "none", stroke: color, "stroke-width": strokeW, opacity: opacity < 1 ? opacity : null
      });
    };

    const ctx = { config, inv, strokeW, rDot, svgEl, toSvg, drawLabel, drawDot, drawPolylineShape, drawAngleArc };

    if (!draftOnly) {
      while (staticLayer.firstChild) staticLayer.removeChild(staticLayer.firstChild);
      activeParent = staticLayer;
      this.renderStaticPageLayer(ctx, session, pageIndex);
    }

    while (draftLayer.firstChild) draftLayer.removeChild(draftLayer.firstChild);
    activeParent = draftLayer;
    this.renderDraftOverlay(ctx, session, pageIndex);
  },

  renderStaticPageLayer(ctx, session, pageIndex) {
    const { config, inv, strokeW, rDot, svgEl, toSvg, drawLabel, drawDot, drawPolylineShape, drawAngleArc } = ctx;
    const pagePlots = this.getPlotsOnPage(session, pageIndex).slice().sort((a, b) =>
      a.id === session.activePlotId ? 1 : b.id === session.activePlotId ? -1 : a.id - b.id
    );
    const displayMode = session.displayMode || "smart";
    const showMarkers = displayMode !== "off";
    const showLabels = displayMode === "all";
    const isSmartMode = displayMode === "smart";
    const nowMs = Date.now();

    for (const plot of pagePlots) {
      const isActivePlot = plot.id === session.activePlotId;
      const isFlashing = Boolean(plot._savedFlashUntil && plot._savedFlashUntil > nowMs);
      const opacity = isActivePlot ? 1 : 0.65;
      const borderColor = isFlashing ? "#22c55e" : plot.dirty ? "#f59e0b" : "#22c55e";
      const s1 = toSvg([plot.rectPdf[0], plot.rectPdf[1]]);
      const s2 = toSvg([plot.rectPdf[2], plot.rectPdf[3]]);
      const bx = Math.min(s1[0], s2[0]), by = Math.min(s1[1], s2[1]);
      const bw = Math.abs(s2[0] - s1[0]), bh = Math.abs(s2[1] - s1[1]);
      const bounds = { bx, by, bw, bh };

      const showBorder =
        isFlashing ||
        (displayMode !== "off" && (
          !isSmartMode ||
          isActivePlot ||
          session.tool === "area" ||
          plot.id === session.hoveredPlotId ||
          Boolean(session.dragState && session.dragState.target?.plotId === plot.id)
        ));
      if (showBorder) {
        svgEl("rect", {
          x: bx, y: by, width: bw, height: bh, fill: "none", stroke: borderColor,
          "stroke-width": (isFlashing ? 2.8 : isActivePlot ? 1.8 : 1.0) * inv,
          "stroke-opacity": isFlashing ? 0.95 : isActivePlot ? 0.85 : 0.45,
          "stroke-dasharray": isFlashing ? null : `${6 * inv},${4 * inv}`
        });
      }

      const statusTag = plot.dirty
        ? (plot.measurements.length ? `${plot.measurements.length}m*` : "unsaved")
        : `${plot.measurements.length}m ✓`;
      const isLinked = Boolean(plot.axisLinks && (plot.axisLinks.x || plot.axisLinks.y));
      const syncTag = session.syncSampleActive && isLinked ? " · SYNC ON" : "";
      drawLabel(bx, by, `${plot.label} [${statusTag}${syncTag}]`, borderColor, "start", isActivePlot ? 1 : 0.85, plot.id);

      if (!showMarkers) continue;

      const cal = plot.calibration;
      if (cal && config.showCalibLines) {
        const lineGuides = [
          [cal.scaleBar, config.scaleBarColor, (c) => `Scale: ${c.knownLength}${c.unit ? " " + c.unit : ""}`],
          [cal.xAxis, config.calibXColor, (c) => `X: ${c.v1}→${c.v2}${c.unit ? " " + c.unit : ""}`],
          [cal.yAxis, config.calibYColor, (c) => `Y: ${c.v1}→${c.v2}${c.unit ? " " + c.unit : ""}`],
          [cal.y2Axis, CALIB_EXTRA_COLORS.y2Axis, (c) => `Y2: ${c.v1}→${c.v2}${c.unit ? " " + c.unit : ""}`]
        ];
        for (const [cObj, col, fmt] of lineGuides) {
          if (!cObj) continue;
          const sPts = drawPolylineShape([cObj.p1, cObj.p2], col, true, opacity);
          if (showLabels) {
            drawLabel((sPts[0][0] + sPts[1][0]) / 2, (sPts[0][1] + sPts[1][1]) / 2, fmt(cObj), col, "middle", opacity, null, bounds);
          }
        }
        if (cal.homography?.srcPts?.length === 4) {
          const pts = [...cal.homography.srcPts, cal.homography.srcPts[0]];
          const sPts = drawPolylineShape(pts, CALIB_EXTRA_COLORS.homography, true, opacity);
          if (showLabels) drawLabel(sPts[0][0], sPts[0][1] - 4 * inv, "4-Pt Warp", CALIB_EXTRA_COLORS.homography, "start", opacity, null, bounds);
        }
        if (cal.polar?.center && cal.polar?.refPt) {
          const sc = toSvg(cal.polar.center), srPt = toSvg(cal.polar.refPt);
          const sr = Math.hypot(srPt[0] - sc[0], srPt[1] - sc[1]);
          svgEl("circle", {
            cx: sc[0], cy: sc[1], r: sr, fill: "none", stroke: CALIB_EXTRA_COLORS.polar,
            "stroke-width": strokeW * 0.85, "stroke-dasharray": `${5 * inv},${3.5 * inv}`,
            opacity: opacity < 1 ? opacity : null
          });
          drawPolylineShape([cal.polar.center, cal.polar.refPt], CALIB_EXTRA_COLORS.polar, true, opacity);
          if (showLabels) {
            drawLabel(srPt[0], srPt[1], `Polar r=${cal.polar.rMax}${cal.polar.unit ? " " + cal.polar.unit : ""}`, CALIB_EXTRA_COLORS.polar, "middle", opacity, null, bounds);
          }
        }
        if (cal.ternary?.vertices?.length === 3) {
          const v = cal.ternary.vertices;
          const sPts = drawPolylineShape([v[0], v[1], v[2], v[0]], CALIB_EXTRA_COLORS.ternary, true, opacity);
          if (showLabels) {
            ["A", "B", "C"].forEach((lbl, idx) => drawLabel(sPts[idx][0], sPts[idx][1], lbl, CALIB_EXTRA_COLORS.ternary, "middle", opacity, null, bounds));
          }
        }
        if (cal.baseline?.points?.length >= 2) {
          const sPts = drawPolylineShape(cal.baseline.points, CALIB_EXTRA_COLORS.baseline, true, opacity);
          if (showLabels) {
            const mid = Math.floor(sPts.length / 2);
            const prev = Math.max(0, mid - 1);
            drawLabel((sPts[mid][0] + sPts[prev][0]) / 2, (sPts[mid][1] + sPts[prev][1]) / 2 - 4 * inv, "Baseline", CALIB_EXTRA_COLORS.baseline, "middle", opacity, null, bounds);
          }
        }
      }

      const isDrawingMeasTool = Boolean(
        session.tool && ["line", "polyline", "point", "angle", "circle"].includes(session.tool)
      );
      const lastMeas =
        isActivePlot && isDrawingMeasTool && plot.measurements.length
          ? plot.measurements[plot.measurements.length - 1]
          : null;
      const selectedMeasIndices = new Set();
      if (session.tool === "select") {
        const selList = this.getSelectedTargets ? this.getSelectedTargets(session) : (session.selectedTarget ? [session.selectedTarget] : []);
        for (const t of selList) {
          if (t && t.plotId === plot.id && (t.kind === "meas" || t.kind === "measEdge")) {
            selectedMeasIndices.add(t.measIndex);
          }
        }
      }
      const hasMultiSeries = Array.isArray(plot.series) && plot.series.length > 1;
      const defaultSid = plot.series?.[0]?.id || 1;
      const activeSid = Number(plot.activeSeriesId) || defaultSid;
      const placedLabelRects = [];

      for (let mi = 0; mi < plot.measurements.length; mi++) {
        const m = plot.measurements[mi];
        const info = this.computeMeasurementInfo(m, cal, config, plot);
        const showThisLabel = showLabels || (isSmartMode && (m === lastMeas || selectedMeasIndices.has(mi)));
        const labelLines = showThisLabel ? this.formatMeasurementLabelLines(m, info, config) : null;
        if (m.type === "point") {
          const isActiveSeries = !hasMultiSeries || (Number(m.seriesId) || defaultSid) === activeSid;
          const mOpacity = isActiveSeries ? opacity : opacity * 0.42;
          const ptColor = this.getSeriesById(plot, m.seriesId, config)?.color || config.lineColor;
          const [sx, sy] = toSvg(m.points[0]);
          const arm = rDot * 1.9;
          for (const [x1, y1, x2, y2] of [[sx - arm, sy, sx + arm, sy], [sx, sy - arm, sx, sy + arm]]) {
            svgEl("line", {
              x1, y1, x2, y2, stroke: ptColor, "stroke-width": Math.max(1.1 * inv, strokeW * 0.7),
              opacity: mOpacity < 1 ? mOpacity : null
            });
          }
          drawDot(sx, sy, ptColor, mOpacity);
          if (showThisLabel) {
            drawLabel(sx, sy, labelLines, ptColor, "middle", mOpacity, null, bounds, placedLabelRects);
          } else if (isSmartMode && isActiveSeries) {
            const idxText = svgEl("text", {
              x: sx + rDot * 1.3, y: sy - rDot * 0.9,
              fill: "#f8fafc", stroke: "rgba(15, 23, 42, 0.9)", "stroke-width": 2.2 * inv,
              "paint-order": "stroke", "font-size": 8.5 * inv, "font-weight": "600",
              "font-family": "ui-monospace, SFMono-Regular, monospace",
              opacity: mOpacity < 1 ? mOpacity : null
            });
            idxText.textContent = `#${m.id}`;
          }
        } else if (m.type === "angle" && m.points.length >= 3) {
          const sPts = drawPolylineShape(m.points, config.lineColor, false, opacity, false);
          drawAngleArc(sPts[0], sPts[1], sPts[2], CALIB_EXTRA_COLORS.y2Axis, opacity);
          if (showThisLabel) drawLabel(sPts[1][0], sPts[1][1] - 8 * inv, labelLines, CALIB_EXTRA_COLORS.y2Axis, "middle", opacity, null, bounds, placedLabelRects);
        } else if (m.type === "circle" && m.points.length >= 3) {
          const sPts = m.points.map(toSvg);
          for (const sp of sPts) drawDot(sp[0], sp[1], config.lineColor, opacity);
          if (info.circleFit) {
            const sc = toSvg([info.circleFit.cx, info.circleFit.cy]);
            const sr = Math.hypot(sPts[0][0] - sc[0], sPts[0][1] - sc[1]);
            svgEl("circle", {
              cx: sc[0], cy: sc[1], r: sr, fill: "rgba(46, 168, 229, 0.08)",
              stroke: config.lineColor, "stroke-width": strokeW, opacity: opacity < 1 ? opacity : null
            });
            drawDot(sc[0], sc[1], CALIB_EXTRA_COLORS.y2Axis, opacity);
            if (showThisLabel) drawLabel(sc[0], sc[1] - 6 * inv, labelLines, config.lineColor, "middle", opacity, null, bounds, placedLabelRects);
          }
        } else {
          const isClosed = this.isPolylineClosed(m);
          const drawPts = this.getClosedPolylinePoints(m.points, isClosed);
          const sPts = drawPolylineShape(drawPts, config.lineColor, false, opacity, isClosed);
          if (showThisLabel) {
            const mid = Math.floor(sPts.length / 2);
            const prev = Math.max(0, mid - 1);
            const [lx, ly] = isClosed && sPts.length >= 3
              ? this.getPolygonCentroid(sPts)
              : [(sPts[mid][0] + sPts[prev][0]) / 2, (sPts[mid][1] + sPts[prev][1]) / 2];
            drawLabel(lx, ly, labelLines, config.lineColor, "middle", opacity, null, bounds, placedLabelRects);
          }
        }
      }

      if (session.regressionActive) {
        this.renderRegressionOverlay(ctx, session, plot, cal, opacity, showLabels);
      }
    }

    if (session.tool === "select") {
      const targets = this.getSelectedTargets ? this.getSelectedTargets(session) : (session.selectedTarget ? [session.selectedTarget] : []);
      const isMulti = targets.length > 1;
      for (const t of targets) {
        if (!t) continue;
        const spPlot = session.plots.find((p) => p.id === t.plotId && p.pageIndex === pageIndex);
        if (!spPlot) continue;
        if (t.kind === "measEdge" || (isMulti && t.kind === "meas" && spPlot.measurements?.[t.measIndex]?.points?.length >= 2)) {
          const m = spPlot.measurements?.[t.measIndex];
          if (m?.points?.length >= 2) {
            const pts = this.getClosedPolylinePoints(m.points, this.isPolylineClosed(m));
            const sPts = pts.map(toSvg).map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
            svgEl("polyline", {
              points: sPts,
              fill: "none",
              stroke: "#facc15",
              "stroke-width": Math.max(2.6 * inv, strokeW * 1.8),
              "stroke-linecap": "round",
              "stroke-linejoin": "round",
              opacity: 0.55
            });
          }
        } else {
          const selPt = this.getEditableTargetPoint(spPlot, t);
          if (selPt) {
            const [sx, sy] = toSvg(selPt);
            svgEl("circle", {
              cx: sx, cy: sy, r: rDot * 2.4, fill: "rgba(250, 204, 21, 0.22)",
              stroke: "#facc15", "stroke-width": Math.max(1.8 * inv, strokeW)
            });
          }
        }
      }
    }
  },

  renderRegressionOverlay(ctx, session, plot, cal, opacity, showLabels) {
    const { config, inv, strokeW, svgEl, toSvg, drawLabel } = ctx;
    const regStats = this.computeSeriesStats(plot, plot.activeSeriesId, config);
    if (
      !regStats ||
      regStats.n < 2 ||
      !Number.isFinite(regStats.minX) ||
      !Number.isFinite(regStats.maxX) ||
      regStats.maxX - regStats.minX <= 1e-12
    ) {
      return;
    }
    const regColor = this.getActiveSeries(plot, config)?.color || "#22c55e";
    const yPref = session.activeYAxis === "y2" && cal?.y2Axis ? "y2" : "y1";
    const yAx = yPref === "y2" && cal?.y2Axis ? cal.y2Axis : cal?.yAxis;
    const isCurved = Boolean(
      cal?.homography?.H ||
      cal?.xAxis?.mode === "log" || cal?.xAxis?.mode === "ln" ||
      yAx?.mode === "log" || yAx?.mode === "ln"
    );
    const steps = isCurved ? 24 : 1;
    const span = regStats.maxX - regStats.minX;
    const regPdfPts = [];
    for (let i = 0; i <= steps; i++) {
      const xv = regStats.minX + (span * i) / steps;
      const pdfPt = this.plotXYToPdfPoint(xv, regStats.slope * xv + regStats.intercept, cal, yPref);
      if (pdfPt) regPdfPts.push(pdfPt);
    }
    if (regPdfPts.length < 2) return;
    const sRegPts = regPdfPts.map(toSvg);
    const pathD = sRegPts.map((p, idx) => `${idx === 0 ? "M" : "L"}${p[0].toFixed(2)},${p[1].toFixed(2)}`).join(" ");
    svgEl("path", {
      d: pathD, fill: "none", stroke: regColor,
      "stroke-width": Math.max(1.8 * inv, strokeW * 1.15),
      "stroke-dasharray": `${6 * inv},${3.5 * inv}`,
      opacity: opacity < 1 ? opacity : 0.95
    });
    if (showLabels) {
      const dp = config.decimalPlaces;
      const sign = regStats.intercept >= 0 ? "+" : "-";
      const r2Txt = Number.isFinite(regStats.r2) ? ` | R²=${this.fmtNum(regStats.r2, 3)}` : "";
      const eqTxt = `${regStats.seriesName}: y=${this.fmtNum(regStats.slope, dp)}x ${sign} ${this.fmtNum(Math.abs(regStats.intercept), dp)}${r2Txt}`;
      const midPt = sRegPts[Math.floor(sRegPts.length / 2)];
      drawLabel(midPt[0], midPt[1] - 10 * inv, eqTxt, regColor, "middle", opacity);
    }
  },

  renderDraftOverlay(ctx, session, pageIndex) {
    const { config, inv, strokeW, rDot, svgEl, toSvg, drawLabel, drawDot, drawPolylineShape, drawAngleArc } = ctx;

    // Axis projection crosshairs (optional live guide inside calibrated plot + linked plots)
    if (session.axisGuidesActive && session.hoverPt && session.hoverPageIndex === pageIndex) {
      const hPlot = this.findPlotAtPoint(session, pageIndex, session.hoverPt);
      if (hPlot) {
        const [cx, cy] = toSvg(session.hoverPt);
        const s1 = toSvg([hPlot.rectPdf[0], hPlot.rectPdf[1]]);
        const s2 = toSvg([hPlot.rectPdf[2], hPlot.rectPdf[3]]);
        const bx = Math.min(s1[0], s2[0]), by = Math.min(s1[1], s2[1]);
        const bw = Math.abs(s2[0] - s1[0]), bh = Math.abs(s2[1] - s1[1]);
        const dash = `${3.5 * inv},${3.5 * inv}`;
        svgEl("line", {
          x1: bx, y1: cy, x2: bx + bw, y2: cy,
          stroke: config.calibYColor, "stroke-width": 1 * inv, "stroke-dasharray": dash, opacity: 0.65
        });
        svgEl("line", {
          x1: cx, y1: by, x2: cx, y2: by + bh,
          stroke: config.calibXColor, "stroke-width": 1 * inv, "stroke-dasharray": dash, opacity: 0.65
        });
        const dp = config.decimalPlaces;
        const cal = hPlot.calibration;
        const yPref = session.activeYAxis === "y2" && cal?.y2Axis ? "y2" : "y1";
        if (cal?.polar || cal?.ternary) {
          const txt = this.formatCursorReadout(session.hoverPt, cal, config, yPref);
          drawLabel(cx, cy - 8 * inv, txt, config.lineColor || "#2ea8e5", "middle", 0.94);
        } else if (cal?.scaleBar && !cal?.xAxis && !cal?.yAxis && !cal?.homography?.H) {
          const k = cal.scaleBar.unitsPerPt;
          const u = cal.scaleBar.unit ? ` ${cal.scaleBar.unit}` : "";
          const dx = (session.hoverPt[0] - cal.scaleBar.p1[0]) * k;
          const dy = (session.hoverPt[1] - cal.scaleBar.p1[1]) * k;
          drawLabel(cx, by + bh + 10 * inv, `X=${this.fmtNum(dx, dp)}${u}`, config.calibXColor, "middle", 0.92);
          drawLabel(bx + 2 * inv, cy, `Y=${this.fmtNum(dy, dp)}${u}`, config.calibYColor, "start", 0.92);
        } else {
          const m = this.mapPointToPlotXY(session.hoverPt, cal, yPref);
          if (Number.isFinite(m.x)) {
            const xLbl = m.xUnit ? `X=${this.fmtNum(m.x, dp)} ${m.xUnit}` : `X=${this.fmtNum(m.x, dp)}`;
            drawLabel(cx, by + bh + 10 * inv, xLbl, config.calibXColor, "middle", 0.92);
          }
          if (Number.isFinite(m.y)) {
            const yTag = yPref === "y2" ? "Y2" : "Y";
            const yCol = yPref === "y2" ? CALIB_EXTRA_COLORS.y2Axis : config.calibYColor;
            const yLbl = m.yUnit ? `${yTag}=${this.fmtNum(m.y, dp)} ${m.yUnit}` : `${yTag}=${this.fmtNum(m.y, dp)}`;
            drawLabel(bx + 2 * inv, cy, yLbl, yCol, "start", 0.92);
          }
        }
        if (session.linkedGuidesActive && hPlot.axisLinks) {
          const projections = this.computeLinkedAxisProjections(
            session,
            hPlot,
            session.hoverPt,
            session.activeYAxis,
            { samePageOnly: true }
          );
          const dp = config.decimalPlaces;
          for (const proj of projections) {
            const pA = toSvg(proj.p1);
            const pB = toSvg(proj.p2);
            const lCol = proj.dstAxis === "x" ? config.calibXColor : config.calibYColor;
            svgEl("line", {
              x1: pA[0], y1: pA[1], x2: pB[0], y2: pB[1],
              stroke: lCol, "stroke-width": 1.2 * inv, "stroke-dasharray": dash, opacity: 0.85
            });
            const lbl = `${proj.dstAxis.toUpperCase()}=${this.fmtNum(proj.value, dp)}${proj.unit ? " " + proj.unit : ""}`;
            drawLabel(pA[0], pA[1], lbl, lCol, "middle", 0.92);
          }
        }
      }
    }

    // Hover halo & label reveal (for Smart / Marks modes or Select inspection)
    const displayMode = session.displayMode || "smart";
    if (!session.draft && session.hoveredMeas && session.hoveredMeas.pageIndex === pageIndex && displayMode !== "off") {
      const hPlot = session.plots.find((p) => p.id === session.hoveredMeas.plotId && p.pageIndex === pageIndex);
      const hm = hPlot?.measurements?.[session.hoveredMeas.measIndex];
      if (hPlot && hm && hm.points?.length) {
        const s1 = toSvg([hPlot.rectPdf[0], hPlot.rectPdf[1]]);
        const s2 = toSvg([hPlot.rectPdf[2], hPlot.rectPdf[3]]);
        const bounds = {
          bx: Math.min(s1[0], s2[0]), by: Math.min(s1[1], s2[1]),
          bw: Math.abs(s2[0] - s1[0]), bh: Math.abs(s2[1] - s1[1])
        };
        const info = this.computeMeasurementInfo(hm, hPlot.calibration, config, hPlot);
        let lx, ly, col = config.lineColor;
        if (hm.type === "point") {
          col = this.getSeriesById(hPlot, hm.seriesId, config)?.color || config.lineColor;
          [lx, ly] = toSvg(hm.points[0]);
          svgEl("circle", {
            cx: lx, cy: ly, r: rDot * 2.2, fill: "rgba(56, 189, 248, 0.18)",
            stroke: col, "stroke-width": Math.max(1.5 * inv, strokeW * 0.85)
          });
        } else if (hm.type === "angle" && hm.points.length >= 3) {
          col = CALIB_EXTRA_COLORS.y2Axis;
          [lx, ly] = toSvg(hm.points[1]);
          svgEl("circle", {
            cx: lx, cy: ly, r: rDot * 2.2, fill: "rgba(245, 158, 11, 0.16)",
            stroke: col, "stroke-width": Math.max(1.5 * inv, strokeW * 0.85)
          });
        } else if (hm.type === "circle" && info.circleFit) {
          const sc = toSvg([info.circleFit.cx, info.circleFit.cy]);
          const sp0 = toSvg(hm.points[0]);
          const sr = Math.hypot(sp0[0] - sc[0], sp0[1] - sc[1]);
          svgEl("circle", {
            cx: sc[0], cy: sc[1], r: sr, fill: "none",
            stroke: "#38bdf8", "stroke-width": strokeW * 1.8, opacity: 0.45
          });
          [lx, ly] = sc;
        } else {
          const isClosed = this.isPolylineClosed(hm);
          const sPts = this.getClosedPolylinePoints(hm.points, isClosed).map(toSvg);
          const ptsAttr = sPts.map((p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).join(" ");
          svgEl("polyline", {
            points: ptsAttr, fill: "none", stroke: "#38bdf8",
            "stroke-width": strokeW * 2.2, "stroke-linecap": "round",
            "stroke-linejoin": "round", opacity: 0.35
          });
          const mid = Math.floor(sPts.length / 2);
          const prev = Math.max(0, mid - 1);
          [lx, ly] = isClosed && sPts.length >= 3
            ? this.getPolygonCentroid(sPts)
            : [(sPts[mid][0] + sPts[prev][0]) / 2, (sPts[mid][1] + sPts[prev][1]) / 2];
        }
        drawLabel(lx, ly, this.formatMeasurementLabelLines(hm, info, config), col, "middle", 1, null, bounds);
      }
    }

    if (!session.draft || session.draft.pageIndex !== pageIndex) return;
    const pts = session.draft.hoverPt ? [...session.draft.points, session.draft.hoverPt] : session.draft.points;
    const tool = session.draft.tool;
    if (tool === "area" && pts.length >= 2) {
      const s1 = toSvg(pts[0]), s2 = toSvg(pts[1]);
      const rx = Math.min(s1[0], s2[0]), ry = Math.min(s1[1], s2[1]);
      const rw = Math.abs(s2[0] - s1[0]), rh = Math.abs(s2[1] - s1[1]);
      svgEl("rect", {
        x: rx, y: ry, width: rw, height: rh, fill: "none", stroke: config.saveColor,
        "stroke-width": strokeW, "stroke-dasharray": `${6 * inv},${4 * inv}`
      });
      drawDot(s1[0], s1[1], config.saveColor);
      drawDot(s2[0], s2[1], config.saveColor);
      drawLabel(rx + rw / 2, ry, this.formatLiveDraftReadout(session, config), config.saveColor);
      return;
    }

    const toolColors = {
      scale: config.scaleBarColor,
      calibX: config.calibXColor,
      calibY: config.calibYColor,
      calibY2: CALIB_EXTRA_COLORS.y2Axis,
      calibHomography: CALIB_EXTRA_COLORS.homography,
      calibPolar: CALIB_EXTRA_COLORS.polar,
      calibTernary: CALIB_EXTRA_COLORS.ternary,
      calibBaseline: CALIB_EXTRA_COLORS.baseline
    };
    const color = toolColors[tool] || config.lineColor;
    const isSnapClose = Boolean(tool === "polyline" && session.draft.snappingToClose && session.draft.points.length >= 3);
    const drawPts = session.draft.locked && (tool === "calibHomography" || tool === "calibTernary") && pts.length >= 3
      ? [...pts, pts[0]]
      : pts;
    const sPts = drawPolylineShape(drawPts, isSnapClose ? "#22c55e" : color, true, 1, isSnapClose);

    if (tool === "angle" && sPts.length >= 3) {
      drawAngleArc(sPts[0], sPts[1], sPts[2], CALIB_EXTRA_COLORS.y2Axis, 1);
    } else if (tool === "circle" && pts.length >= 3) {
      const fit = this.fitCircle3Points(pts[0], pts[1], pts[2]);
      if (fit) {
        const sc = toSvg([fit.cx, fit.cy]);
        const sr = Math.hypot(sPts[0][0] - sc[0], sPts[0][1] - sc[1]);
        svgEl("circle", {
          cx: sc[0], cy: sc[1], r: sr, fill: "rgba(46, 168, 229, 0.08)",
          stroke: color, "stroke-width": strokeW, "stroke-dasharray": `${5 * inv},${3.5 * inv}`
        });
        drawDot(sc[0], sc[1], CALIB_EXTRA_COLORS.y2Axis);
      }
    } else if (tool === "calibPolar" && sPts.length >= 2) {
      const sr = Math.hypot(sPts[1][0] - sPts[0][0], sPts[1][1] - sPts[0][1]);
      svgEl("circle", {
        cx: sPts[0][0], cy: sPts[0][1], r: sr, fill: "none", stroke: color,
        "stroke-width": strokeW * 0.85, "stroke-dasharray": `${5 * inv},${3.5 * inv}`
      });
    }

    if (tool === "polyline" && session.draft.points.length >= 3 && sPts.length >= 3) {
      svgEl("circle", {
        cx: sPts[0][0], cy: sPts[0][1], r: isSnapClose ? rDot * 2.6 : rDot * 1.75,
        fill: isSnapClose ? "rgba(34, 197, 94, 0.25)" : "none",
        stroke: "#22c55e", "stroke-width": Math.max(1.6 * inv, strokeW),
        "stroke-dasharray": !isSnapClose ? `${3 * inv},${2.5 * inv}` : null,
        opacity: !isSnapClose ? 0.85 : null
      });
    }
    if (sPts.length >= 2) {
      const last = sPts[sPts.length - 1];
      drawLabel(last[0], last[1], this.formatLiveDraftReadout(session, config), isSnapClose ? "#22c55e" : color);
    }
  },
});
