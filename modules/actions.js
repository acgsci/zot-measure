/* global Zotero, ZotMeasurePlugin, TOOL_LABELS */
// Session, plot, series, and undo/redo history actions

Object.assign(ZotMeasurePlugin, {
  closeAllMenus(session) {
    if (!session) return;
    if (session.cursorMenuMode) this.closeCursorMenu(session);
    this.closeHudPopover(session);
    this.closeCalibrationPopover?.(session);
    this.hideSeriesStatsCard?.(session);
  },

  selectTool(session, key) {
    if (!session) return;
    this.closeAllMenus(session);
    if (key !== "area" && !this.getActivePlot(session)) {
      if (session.plots.length === 1) {
        session.activePlotId = session.plots[0].id;
      } else {
        session.tool = session.plots.length ? null : "area";
        session.draft = null;
        this.updateHUD(
          session,
          session.plots.length
            ? "Select a plot from the dropdown or click inside one first"
            : "Select a Plot Area first (click 2 corners)"
        );
        return;
      }
    }
    if (session.tool === key) {
      session.tool = null;
      session.draft = null;
      this.clearSelection?.(session);
      this.hideToolCursorBadge?.(session);
      this.renderAllOverlays(session);
      this.updateHUD(session, `${TOOL_LABELS[key] || key} deselected`);
      return;
    }
    session.tool = key;
    session.draft = null;
    if (key === "area") {
      session.activePlotId = null;
      this.clearSelection?.(session);
    } else if (key !== "select") {
      this.clearSelection?.(session);
    }
    this.renderAllOverlays(session);
    this.updateHUD(session);
    if (
      session.toolCursorEl &&
      session.toolCursorEl.style.display !== "none" &&
      Number.isFinite(session._lastClientX) &&
      Number.isFinite(session._lastClientY)
    ) {
      this.updateToolCursorBadge?.(session, session._lastClientX, session._lastClientY);
    }
  },

  cycleActivePlot(session, delta = 1) {
    const ordered = this.getSortedPlots ? this.getSortedPlots(session) : session?.plots || [];
    if (!ordered.length) {
      this.showToast("No plots yet — draw a Plot Area (1).", 2200);
      return;
    }
    const n = ordered.length;
    const curIdx = ordered.findIndex((p) => p.id === session.activePlotId);
    const nextIdx = curIdx < 0 ? (delta < 0 ? n - 1 : 0) : (curIdx + delta + n) % n;
    const next = ordered[nextIdx];
    session.activePlotId = next.id;
    session.draft = null;
    if (session.tool === "area") {
      session.tool = this.hasAnyCalibration(next.calibration) ? "select" : null;
    }
    this.renderAllOverlays(session);
    this.updateHUD(session, `Plot ${nextIdx + 1}/${n}: ${next.label}`);
    this.scrollToPlot(session, next);
  },

  cycleActiveSeries(session, delta = 1) {
    const plot = this.getActivePlot(session);
    if (!plot) {
      this.showToast("Select a Plot Area first.", 2000);
      return;
    }
    const config = this.getConfig();
    this.ensurePlotSeries(plot, config);
    const n = plot.series.length;
    if (n <= 1) {
      this.showToast(`Only one series (${plot.series[0].name}) in this plot.`, 2000);
      return;
    }
    const curIdx = plot.series.findIndex((s) => s.id === Number(plot.activeSeriesId));
    const nextIdx = curIdx < 0 ? 0 : (curIdx + delta + n) % n;
    const next = plot.series[nextIdx];
    plot.activeSeriesId = next.id;
    this.renderAllOverlays(session);
    this.updateHUD(session, `Series ${nextIdx + 1}/${n}: ${next.name}`);
  },

  cycleDisplayMode(readerOrSession) {
    const session = readerOrSession?.overlays ? readerOrSession : this.sessions.get(readerOrSession);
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

  toggleAxisGuides(reader) {
    const session = this.sessions.get(reader);
    if (!session) return;
    session.axisGuidesActive = !session.axisGuidesActive;
    if (
      session.axisGuidesActive &&
      session.hoverPt == null &&
      Number.isFinite(session._lastClientX) &&
      Number.isFinite(session._lastClientY)
    ) {
      const pane = this.getActiveViewPane?.(session) || session;
      const pageEl = this.findPageElAtClientPoint?.(
        pane?.viewerDoc,
        null,
        session._lastClientX,
        session._lastClientY
      );
      if (pageEl) {
        const idx = parseInt(pageEl.getAttribute("data-page-number"), 10) - 1;
        if (Number.isFinite(idx) && idx >= 0) {
          session.hoverPageIndex = idx;
          session.hoverPt = this.clientToPdfPoint(
            session,
            idx,
            pageEl,
            session._lastClientX,
            session._lastClientY,
            null,
            null,
            pane
          );
        }
      }
    }
    if (session.hoverPageIndex != null) {
      this.renderPageOverlay(session, session.hoverPageIndex, { draftOnly: true });
    } else {
      this.renderAllOverlays(session);
    }
    this.updateHUD(session, `Axis projection crosshairs: ${session.axisGuidesActive ? "ON" : "OFF"}`);
  },

  toggleLoupe(reader) {
    const session = this.sessions.get(reader);
    if (!session) return;
    const cur = session.loupeMode || (session.loupeActive ? "pdf" : "off");
    const next = cur === "off" ? "pdf" : cur === "pdf" ? "drawings" : "off";
    session.loupeMode = next;
    session.loupeActive = next !== "off";
    if (session.loupeActive) {
      this.showLoupeAtLastCursor?.(session);
    } else {
      this.hideLoupe(session);
    }
    const labels = { off: "OFF", pdf: "ON (PDF)", drawings: "ON (+ Drawings)" };
    this.updateHUD(session, `Magnifier Loupe: ${labels[next]}`);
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

    this.openCalibrationPopover(session, {
      title: `New Point Series (${plot.label})`,
      fields: [
        { name: "name", label: "Series Name", value: defaultName, placeholder: "e.g. Control, Treated" }
      ],
      onSubmit: ({ name }) => {
        const cleanName = String(name || "").trim() || defaultName;
        this.pushHistory(session, "New Series");
        const color = this.getNextSeriesColor(plot, config);
        const newSeries = { id: nextId, name: cleanName, color };
        plot.series.push(newSeries);
        plot.activeSeriesId = newSeries.id;
        plot.dirty = true;
        session.tool = "point";
        session.draft = null;
        this.renderAllOverlays(session);
        this.updateHUD(session, `Created ${cleanName} (${plot.label}) — Point tool active`);
        return true;
      },
      onCancel: () => {
        this.syncSeriesSelector(session);
      }
    });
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

  pushHistory(session, label = "Action", meta = null) {
    if (!session) return;
    try {
      const snap = this.cloneSessionSnapshot(session);
      session.undoStack.push(meta ? { label, snap, meta } : { label, snap });
      if (session.undoStack.length > 50) session.undoStack.shift();
      session.redoStack = [];
    } catch (_) {
      // Ignore serialization error
    }
  },

  stepHistory(session, fromStack, toStack, verb) {
    const curSnap = this.cloneSessionSnapshot(session);
    const entry = fromStack.pop();
    toStack.push(entry.meta ? { label: entry.label, snap: curSnap, meta: entry.meta } : { label: entry.label, snap: curSnap });
    const restored = this.deepClone(entry.snap);
    if (verb === "Undid" && ["Delete Plot", "Clear All Plots", "Delete Annotation"].includes(entry.label)) {
      const delSet = Array.isArray(entry.meta?.deletedKeys) && entry.meta.deletedKeys.length
        ? new Set(entry.meta.deletedKeys)
        : null;
      for (const p of restored.plots) {
        if (!delSet || delSet.has(p.savedAreaKey)) {
          p.dirty = true;
          p.savedAreaKey = null;
        }
      }
    }
    session.plots = restored.plots;
    session.activePlotId = restored.activePlotId;
    session.nextPlotId = restored.nextPlotId;
    this.clearSelection?.(session);
    session.hoveredMeas = null;
    this.renderAllOverlays(session);
    this.updateHUD(session, `${verb}: ${entry.label}`);
    if (verb === "Undid" && entry.label === "Delete Annotation") {
      const restoredCount = Math.max(1, restored.plots.length - curSnap.plots.length);
      this.showToast?.(
        `Restored ${restoredCount} plot${restoredCount === 1 ? "" : "s"} — Save (4) or hold to Save All to re-create annotations.`,
        4000
      );
    }
    if (session.hudPopoverEl?.isConnected && typeof session.hudPopoverEl._refreshPoints === "function") {
      session.hudPopoverEl._refreshPoints();
    }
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

  resetDeletePlotConfirm(session) {
    if (session?._delConfirmTimer) {
      const win = session.viewerWin || Zotero.getMainWindow();
      try { win?.clearTimeout?.(session._delConfirmTimer); } catch (_) {}
      session._delConfirmTimer = null;
    }
    if (session) session._delConfirmPlotId = null;
    const btn = session?.hudRefs?.delPlotBtn;
    if (btn) {
      btn.classList.remove("is-confirm-delete");
      btn.textContent = "Delete Plot";
      btn.title = "Click twice to delete active plot (Ctrl+Z to undo)";
    }
  },

  armDeletePlotConfirm(session, plot) {
    this.resetDeletePlotConfirm(session);
    session._delConfirmPlotId = plot.id;
    const btn = session?.hudRefs?.delPlotBtn;
    if (btn) {
      btn.classList.add("is-confirm-delete");
      btn.textContent = "Confirm?";
      btn.title = `Click again to delete "${plot.label}" (auto-cancels in 4s)`;
    }
    this.updateHUD(session, `Click "Confirm?" to delete ${plot.label}`);
    const win = session.viewerWin || Zotero.getMainWindow();
    if (typeof win?.setTimeout === "function") {
      session._delConfirmTimer = win.setTimeout(() => {
        if (session._delConfirmPlotId === plot.id) {
          this.resetDeletePlotConfirm(session);
          this.updateHUD(session);
        }
      }, 4000);
    }
  },

  deleteActivePlot(reader) {
    const session = this.sessions.get(reader);
    const plot = this.getActivePlot(session);
    if (!plot) {
      this.showToast("No active plot to delete.", 2000);
      return;
    }
    this.pushHistory(session, "Delete Plot", { deletedKeys: [plot.savedAreaKey].filter(Boolean) });
    const pageIndex = plot.pageIndex;
    const label = plot.label;
    const removeKeys = [plot.savedAreaKey, plot.recoveredStoreKey].filter(Boolean);
    const annKeys = [plot.savedAreaKey].filter(Boolean);
    session.draft = null;
    session.plots = session.plots.filter((p) => p.id !== plot.id);
    if (removeKeys.length) this.removePlotsFromStoreNote(reader, removeKeys);
    if (annKeys.length && typeof this.deleteZoteroAnnotationsByKeys === "function") {
      this.deleteZoteroAnnotationsByKeys(reader, annKeys);
    }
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
    const annKeys = session.plots
      .map((p) => p.savedAreaKey)
      .filter(Boolean);
    session.draft = null;
    session.plots = [];
    if (removeKeys.length) this.removePlotsFromStoreNote(reader, removeKeys);
    if (annKeys.length && typeof this.deleteZoteroAnnotationsByKeys === "function") {
      this.deleteZoteroAnnotationsByKeys(reader, annKeys);
    }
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
  },

  toggleLinkedGuides(reader) {
    const session = this.sessions.get(reader);
    if (!session) return;
    session.linkedGuidesActive = !session.linkedGuidesActive;
    if (session.hoverPageIndex != null) {
      this.renderPageOverlay(session, session.hoverPageIndex, { draftOnly: true });
    }
    this.updateHUD(session, `Linked guides: ${session.linkedGuidesActive ? "ON" : "OFF"}`);
  },

  toggleSyncSample(reader) {
    const session = this.sessions.get(reader);
    if (!session) return;
    session.syncSampleActive = !session.syncSampleActive;
    this.renderAllOverlays(session);
    this.updateHUD(session, `Sync Sample: ${session.syncSampleActive ? "ON" : "OFF"}`);
  },

  unlinkPlotAxes(session, plot, axisKey = null) {
    if (!session || !plot?.axisLinks) return;
    this.pushHistory(session, "Unlink Axis");
    if (axisKey && (axisKey === "x" || axisKey === "y")) {
      delete plot.axisLinks[axisKey];
      if (!Object.keys(plot.axisLinks).length) plot.axisLinks = null;
    } else {
      plot.axisLinks = null;
    }
    plot.dirty = true;
    this.renderAllOverlays(session);
    this.updateHUD(session, `Unlinked axis on ${plot.label}`);
  },

  formatPlotLinkSummary(session, plot) {
    if (!plot?.axisLinks) return "";
    const parts = [];
    for (const ax of ["x", "y"]) {
      const l = plot.axisLinks[ax];
      if (!l?.groupId) continue;
      const peer = (session?.plots || []).find(
        (p) => p.id !== plot.id && (p.axisLinks?.x?.groupId === l.groupId || p.axisLinks?.y?.groupId === l.groupId)
      );
      parts.push(`${ax.toUpperCase()}⇄${peer ? peer.label : l.groupId}`);
    }
    return parts.join(" ");
  }
});
