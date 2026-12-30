/* global Zotero, ZotMeasurePlugin, TOOL_LABELS, TOOL_SHORT_LABELS */
// Overlay pointer/keyboard interaction, loupe, curve contrast snapping & vertex editing

Object.assign(ZotMeasurePlugin, {
  bindOverlayEvents(session, pageIndex, pageEl, svg) {
    const cancelMoveRaf = () => {
      if (session._moveRafId != null) {
        try {
          const rafWin = Zotero.getMainWindow?.() || session.viewerWin;
          rafWin?.cancelAnimationFrame?.(session._moveRafId);
        } catch (_) {}
        session._moveRafId = null;
      }
      session._pendingMove = null;
    };

    svg.addEventListener("pointerleave", () => {
      cancelMoveRaf();
      session._snapCache = null;
      const hadHover = Boolean(session.hoveredMeas || session.hoverPt);
      const hadPlotHover = session.hoveredPlotId != null;
      session.hoveredMeas = null;
      session.hoverPt = null;
      session.hoverPageIndex = null;
      session.hoveredPlotId = null;
      session.hoveredPlotPage = null;
      if (hadPlotHover && (session.displayMode || "smart") === "smart") {
        this.renderPageOverlay(session, pageIndex);
      } else if (hadHover) {
        this.renderPageOverlay(session, pageIndex, { draftOnly: true });
      }
      this.hideLoupe(session);
      this.hideToolCursorBadge(session);
      this.scheduleHideSeriesStatsCard?.(session);
    });
  },

  hitTestHoveredMeasurement(session, pageIndex, pageEl, pt, pane = null) {
    const { scale } = this.getPageMetrics(session, pageIndex, pageEl, pane);
    const tol = Math.max(5.5, 10 / Math.max(0.35, scale));
    const plots = this.getPlotsOnPage(session, pageIndex).slice().sort((a, b) =>
      a.id === session.activePlotId ? -1 : b.id === session.activePlotId ? 1 : b.id - a.id
    );
    for (const plot of plots) {
      for (let mi = plot.measurements.length - 1; mi >= 0; mi--) {
        const m = plot.measurements[mi];
        if (!m?.points?.length) continue;
        if (m.type === "point") {
          if (Math.hypot(pt[0] - m.points[0][0], pt[1] - m.points[0][1]) <= tol) {
            return { plotId: plot.id, measIndex: mi, pageIndex };
          }
        } else if (m.type === "circle" && m.points.length >= 3) {
          if (m.points.some((p) => Math.hypot(pt[0] - p[0], pt[1] - p[1]) <= tol)) {
            return { plotId: plot.id, measIndex: mi, pageIndex };
          }
          const fit = this.fitCircle3Points(m.points[0], m.points[1], m.points[2]);
          if (fit && Math.abs(Math.hypot(pt[0] - fit.cx, pt[1] - fit.cy) - fit.r) <= tol) {
            return { plotId: plot.id, measIndex: mi, pageIndex };
          }
        } else {
          const pts = this.getClosedPolylinePoints(m.points, this.isPolylineClosed(m));
          for (let i = 1; i < pts.length; i++) {
            if (this.pointToSegmentDist(pt, pts[i - 1], pts[i]) <= tol) {
              return { plotId: plot.id, measIndex: mi, pageIndex };
            }
          }
        }
      }
    }
    return null;
  },

  handleOverlayPointerUp(session, pageIndex) {
    if (!session.active) return;
    if (session.dragState) {
      session.dragState = null;
      this.renderPageOverlay(session, pageIndex);
      this.updateHUD(session);
    }
  },

  handleOverlayPointerMove(session, pageIndex, pageEl, ev, pane = null) {
    if (!session.active) return;
    session._pendingMove = {
        pageIndex,
        pageEl,
        pane: pane || session,
        clientX: ev.clientX,
        clientY: ev.clientY,
        shiftKey: ev.shiftKey,
        altKey: ev.altKey
      };
      if (session._moveRafId != null) return;
      const rafWin = Zotero.getMainWindow?.() || session.viewerWin;
      const runMove = () => {
        session._moveRafId = null;
        const m = session._pendingMove;
        session._pendingMove = null;
        if (!m || !session.active) return;
        const config = this.getConfig();
        const pdfCanvas = m.pageEl?.querySelector?.("canvas") || null;
        const canvasRect = (pdfCanvas || m.pageEl).getBoundingClientRect();
        const activePane = m.pane || session;
        let pt = this.clientToPdfPoint(session, m.pageIndex, m.pageEl, m.clientX, m.clientY, pdfCanvas, canvasRect, activePane);
        if (session.curveSnapActive && !m.altKey && session.tool !== "area" && session.tool !== "select") {
          pt = this.snapToCurveContrast(session, m.pageIndex, m.pageEl, m.clientX, m.clientY, pt, config, pdfCanvas, canvasRect, activePane);
        }
        const isDragging = Boolean(session.dragState && session.dragState.pageIndex === m.pageIndex);
        const isDrafting = Boolean(session.draft && !session.draft.locked && session.draft.pageIndex === m.pageIndex);
        let hoveredPlot = null;
        let cursorReadout = null;
        if (isDragging) {
          hoveredPlot = this.getActivePlot(session);
          cursorReadout = this.formatCursorReadout(pt, hoveredPlot?.calibration || null, config, session.activeYAxis);
        } else if (!isDrafting || session.loupeActive) {
          hoveredPlot =
            this.findPlotAtPoint(session, m.pageIndex, pt) ||
            (this.getActivePlot(session)?.pageIndex === m.pageIndex
              ? this.getActivePlot(session)
              : null);
          cursorReadout = this.formatCursorReadout(pt, hoveredPlot?.calibration || null, config, session.activeYAxis);
        }

        session.hoverPt = pt;
        session.hoverPageIndex = m.pageIndex;

        if (activePane.isSecondary) {
          this.hideLoupe(session);
          this.hideToolCursorBadge(session);
        } else if (session.loupeActive) {
          this.hideToolCursorBadge(session);
          this.updateLoupe(session, m.pageIndex, m.pageEl, m.clientX, m.clientY, pt, config, pdfCanvas, canvasRect, cursorReadout);
        } else {
          this.hideLoupe(session);
          this.updateToolCursorBadge(session, m.clientX, m.clientY);
        }

        if (isDragging) {
          const synced = this.applyDragMove(session, pt);
          if (synced) this.renderAllOverlays(session);
          else this.renderPageOverlay(session, m.pageIndex);
          this.setReadout(session, `Editing: ${cursorReadout}`);
          return;
        }

        if (isDrafting) {
          const lastPt = session.draft.points[session.draft.points.length - 1];
          const rawPt =
            session.draft.tool !== "area"
              ? this.snapPointIfShift(lastPt, pt, m.shiftKey, config)
              : pt;
          session.draft.rawHoverPt = rawPt;
          session.draft.snappingToClose = false;
          if (session.draft.tool === "polyline" && session.draft.points.length >= 3) {
            const closeTol = this.getCloseSnapTolerance(session, m.pageIndex, m.pageEl);
            const firstPt = session.draft.points[0];
            if (
              session.cKeyHeld ||
              Math.hypot(pt[0] - firstPt[0], pt[1] - firstPt[1]) <= closeTol
            ) {
              pt = [firstPt[0], firstPt[1]];
              session.draft.snappingToClose = true;
            } else {
              pt = rawPt;
            }
          } else {
            pt = rawPt;
          }
          session.draft.hoverPt = pt;
          this.renderPageOverlay(session, m.pageIndex, { draftOnly: true });
          this.setReadout(session, this.formatLiveDraftReadout(session, config));
        } else {
          const prevPlotId = session.hoveredPlotId ?? null;
          const prevPlotPage = session.hoveredPlotPage ?? null;
          const hoverHitPlot = this.findPlotAtPoint(session, m.pageIndex, pt);
          session.hoveredPlotId = hoverHitPlot ? hoverHitPlot.id : null;
          session.hoveredPlotPage = hoverHitPlot ? m.pageIndex : null;
          if ((session.displayMode || "smart") === "smart" && prevPlotId !== session.hoveredPlotId) {
            if (prevPlotPage != null && prevPlotPage !== m.pageIndex) this.renderPageOverlay(session, prevPlotPage, { skipSiblings: true });
            this.renderPageOverlay(session, m.pageIndex, { skipSiblings: true });
          }
          const prevHover = session.hoveredMeas;
          const nextHover = this.hitTestHoveredMeasurement(session, m.pageIndex, m.pageEl, pt, activePane);
          const hoverChanged =
            (prevHover?.plotId ?? null) !== (nextHover?.plotId ?? null) ||
            (prevHover?.measIndex ?? null) !== (nextHover?.measIndex ?? null) ||
            (prevHover?.pageIndex ?? null) !== (nextHover?.pageIndex ?? null);
          session.hoveredMeas = nextHover;
          if (hoverChanged || session.axisGuidesActive) {
            this.renderPageOverlay(session, m.pageIndex, { draftOnly: true });
          }
          this.syncSeriesStatsCard?.(session, activePane);
          let readoutText = hoveredPlot ? `${hoveredPlot.label}: ${cursorReadout}` : cursorReadout;
          if (nextHover) {
            const hPlot = session.plots.find((p) => p.id === nextHover.plotId && p.pageIndex === nextHover.pageIndex);
            const hm = hPlot?.measurements?.[nextHover.measIndex];
            if (hPlot && hm) {
              const info = this.computeMeasurementInfo(hm, hPlot.calibration, config, hPlot);
              if (hm.type === "point") {
                const stats = this.computeSeriesStats(hPlot, hm.seriesId, config);
                const dp = config.decimalPlaces;
                if (stats && stats.n >= 2) {
                  const r2Txt = Number.isFinite(stats.r2) ? ` R²=${this.fmtNum(stats.r2, 3)}` : "";
                  const aucTxt = Number.isFinite(stats.auc) ? ` AUC=${this.fmtNum(stats.auc, dp)}` : "";
                  readoutText = `${stats.seriesName} (n=${stats.n}): mean(${this.fmtNum(stats.meanX, dp)}, ${this.fmtNum(stats.meanY, dp)}) | m=${this.fmtNum(stats.slope, dp)}${r2Txt}${aucTxt}`;
                } else if (stats && stats.n === 1) {
                  readoutText = `${stats.seriesName} #${hm.id} (n=1): ${info.dxStr}, ${info.dyStr}`;
                }
              } else {
                readoutText = `${hPlot.label} ${info.shortLabel}`;
              }
            }
          }
          this.setReadout(session, readoutText);
        }
      };
      if (rafWin && typeof rafWin.requestAnimationFrame === "function") {
        session._moveRafId = rafWin.requestAnimationFrame(runMove);
      } else {
        runMove();
      }
  },

  commitMeasurement(session, plot, { type, points, pageIndex, seriesId = null, closed = false, historyLabel = null, switchedPlot = false, skipHistory = false }) {
    const config = this.getConfig();
    if (!skipHistory) this.pushHistory(session, historyLabel || `Add ${type}`);
    const m = {
      id: this.getNextMeasurementId(plot, type, seriesId),
      plotId: plot.id,
      yAxis: session.activeYAxis === "y2" && plot.calibration?.y2Axis ? "y2" : "y1",
      pageIndex,
      type,
      points,
      savedInk: false,
      createdAt: Date.now()
    };
    if (type === "point" && seriesId != null) m.seriesId = seriesId;
    if (type === "polyline") m.closed = Boolean(closed);
    plot.measurements.push(m);
    plot.dirty = true;
    if (switchedPlot) this.renderAllOverlays(session);
    else this.renderPageOverlay(session, pageIndex);
    const info = this.computeMeasurementInfo(m, plot.calibration, config, plot);
    this.updateHUD(session, `${plot.label} ${info.shortLabel}`);
    return m;
  },

  handleOverlayPointerDown(session, pageIndex, pageEl, ev, pane = null) {
      if (!session.active || ev.button !== 0 || session.calibPopoverEl) return;
      const activePane = pane || session;
      if (this.shouldBlockPdfTextSelection(session)) {
        if (!activePane.isSecondary) this.clearViewerSelection(session);
        else {
          try { activePane.viewerWin?.getSelection?.()?.removeAllRanges?.(); } catch (_) {}
        }
      }
      const config = this.getConfig();

      // Clicking a plot's header badge selects it; double-clicking opens inline rename
      const badgeEl = ev.target?.closest?.("[data-plot-badge-id]");
      if (badgeEl) {
        const badgePlotId = parseInt(badgeEl.getAttribute("data-plot-badge-id"), 10);
        const badgePlot = session.plots.find((p) => p.id === badgePlotId);
        if (badgePlot) {
          const now = Date.now();
          const isDouble =
            session._lastBadgeClick &&
            session._lastBadgeClick.plotId === badgePlot.id &&
            now - session._lastBadgeClick.time <= 450;
          if (isDouble) {
            session._lastBadgeClick = null;
            session.activePlotId = badgePlot.id;
            this.openInlinePlotRename(session, badgePlot, badgeEl);
            return;
          }
          session._lastBadgeClick = { plotId: badgePlot.id, time: now };
          const changed = session.activePlotId !== badgePlot.id;
          session.activePlotId = badgePlot.id;
          session.draft = null;
          if (session.tool === "area") {
            session.tool = this.hasAnyCalibration(badgePlot.calibration) ? "select" : null;
          }
          if (changed) this.renderAllOverlays(session);
          this.updateHUD(session, `Active: ${badgePlot.label} (double-click badge to rename)`);
          return;
        }
      }

      let pt = this.clientToPdfPoint(session, pageIndex, pageEl, ev.clientX, ev.clientY, null, null, activePane);
      if (session.curveSnapActive && !ev.altKey && session.tool !== "area" && session.tool !== "select") {
        pt = this.snapToCurveContrast(session, pageIndex, pageEl, ev.clientX, ev.clientY, pt, config, null, null, activePane);
      }

      // Select / Edit mode
      if (session.tool === "select") {
        const hit = this.hitTestEditableTarget(session, pageIndex, pageEl, pt, activePane);
        if (hit) {
          const isMeasHit = hit.kind === "meas" || hit.kind === "measEdge";
          if (ev.shiftKey && isMeasHit) {
            const list = (this.getSelectedTargets ? this.getSelectedTargets(session) : [])
              .filter((t) => t && (t.kind === "meas" || t.kind === "measEdge"));
            const existingIdx = list.findIndex((t) => t.plotId === hit.plotId && t.measIndex === hit.measIndex);
            if (existingIdx >= 0) {
              list.splice(existingIdx, 1);
            } else {
              list.push(hit);
              session.activePlotId = hit.plotId;
            }
            session.selectedTargets = list;
            session.selectedTarget = list[list.length - 1] || null;
            this.renderAllOverlays(session);
            this.updateHUD(
              session,
              list.length
                ? `Selected ${list.length} measurement${list.length === 1 ? "" : "s"} — Arrows to nudge, Del to remove`
                : "Selection cleared"
            );
            return;
          }
          session.activePlotId = hit.plotId;
          session.selectedTarget = hit;
          session.selectedTargets = isMeasHit ? [hit] : [];
          const dragState = { pageIndex, target: hit, startPt: pt, historyPushed: false };
          if (hit.kind === "measEdge") {
            const hp = session.plots.find((p) => p.id === hit.plotId);
            const hm = hp?.measurements?.[hit.measIndex];
            if (hm?.points) {
              dragState.origPoints = hm.points.map((p) => [p[0], p[1]]);
            }
          }
          session.dragState = dragState;
          this.renderAllOverlays(session);
          this.updateHUD(session, `Selected ${hit.desc} — drag to move, Shift+Click to multi-select, Arrows to nudge, Del to remove`);
        } else {
          this.clearSelection?.(session);
          const hp = this.findPlotAtPoint(session, pageIndex, pt);
          if (hp) {
            session.activePlotId = hp.id;
            this.renderAllOverlays(session);
            this.updateHUD(session, `Active: ${hp.label} (click any handle to edit)`);
          } else {
            session.activePlotId = null;
            session.tool = null;
            session._suppressUntilUp = true;
            this.renderAllOverlays(session);
            this.updateHUD(session, "Clicked outside plot — unselected");
          }
        }
        return;
      }

      // Step 1: Plot Area selection tool creates a new plot
      if (session.tool === "area") {
        if (!session.draft || session.draft.pageIndex !== pageIndex || session.draft.tool !== "area") {
          session.draft = {
            pageIndex,
            plotId: null,
            tool: "area",
            points: [pt],
            hoverPt: pt
          };
          this.renderAllOverlays(session);
          this.updateHUD(session, "Plot Area: click opposite corner");
          return;
        }

        const p1 = session.draft.points[0];
        const p2 = pt;
        session.draft = null;
        if (Math.abs(p2[0] - p1[0]) < 8 || Math.abs(p2[1] - p1[1]) < 8) {
          this.renderPageOverlay(session, pageIndex);
          this.updateHUD(session, "Plot Area too small — click 2 wider corners");
          return;
        }

        const rectPdf = [
          Number(Math.min(p1[0], p2[0]).toFixed(2)),
          Number(Math.min(p1[1], p2[1]).toFixed(2)),
          Number(Math.max(p1[0], p2[0]).toFixed(2)),
          Number(Math.max(p1[1], p2[1]).toFixed(2))
        ];

        const plotId = session.nextPlotId++;
        const plot = {
          id: plotId,
          label: `Plot ${plotId}`,
          note: "",
          pageIndex,
          rectPdf,
          calibration: {},
          series: [
            {
              id: 1,
              name: "Series 1",
              color: config.lineColor || "#2ea8e5"
            }
          ],
          activeSeriesId: 1,
          measurements: [],
          savedAreaKey: null,
          dirty: true,
          createdAt: Date.now()
        };
        this.pushHistory(session, "Add Plot");
        session.plots.push(plot);
        session.activePlotId = plot.id;
        session.tool = null; // Highlight calibration buttons next before measuring
        this.renderAllOverlays(session);
        this.updateHUD(
          session,
          `${plot.label} created — Step 2: calibrate (Scale Bar, Cal X, or Cal Y)`
        );
        return;
      }

      // Steps 2 & 3: Clicking inside another plot area activates that plot; clicking outside deselects the active tool
      const hitPlot = this.findPlotAtPoint(session, pageIndex, pt);

      if (!session.tool) {
        if (hitPlot && session.activePlotId !== hitPlot.id) {
          session.activePlotId = hitPlot.id;
          this.renderAllOverlays(session);
          this.updateHUD(session, `Active: ${hitPlot.label}`);
        }
        return;
      }

      let targetPlot = null;
      let switchedPlot = false;

      if (hitPlot) {
        targetPlot = hitPlot;
        if (session.activePlotId !== hitPlot.id) {
          session.activePlotId = hitPlot.id;
          switchedPlot = true;
          // Cancel any incomplete draft belonging to a different plot
          if (session.draft && session.draft.plotId !== hitPlot.id) {
            session.draft = null;
          }
        }
      } else {
        session.draft = null;
        session.selectedTarget = null;
        session.activePlotId = null;
        session.tool = null;
        session._suppressUntilUp = true;
        this.renderAllOverlays(session);
        this.updateHUD(session, "Clicked outside plot — unselected");
        return;
      }

      if (session.tool === "linkAnchor") {
        const pending = session._pendingAxisLink;
        if (!pending || pending.targetPlotId !== targetPlot.id) {
          session._pendingAxisLink = null;
          session.tool = null;
          this.updateHUD(session, "Axis link cancelled");
          return;
        }
        const srcPlot = session.plots.find((p) => p.id === pending.sourcePlotId);
        const srcCalKey = pending.srcAxis === "x" ? "xAxis" : "yAxis";
        const srcAxisObj = srcPlot?.calibration?.[srcCalKey];
        if (!srcPlot || !srcAxisObj) {
          session._pendingAxisLink = null;
          session.tool = null;
          this.showToast("Source plot axis is no longer calibrated.", 3000);
          this.updateHUD(session);
          return;
        }
        const anchorPt = pt;
        let effectiveSrc = srcAxisObj;
        if (pending.transform && pending.transform.type !== "identity") {
          const tv1 = this.applyAxisLinkTransform(srcAxisObj.v1, pending.transform);
          const tv2 = this.applyAxisLinkTransform(srcAxisObj.v2, pending.transform);
          if (Number.isFinite(tv1) && Number.isFinite(tv2) && tv1 !== tv2) {
            effectiveSrc = { ...srcAxisObj, v1: tv1, v2: tv2 };
          }
        }
        this.openCalibrationPopover(session, {
          title: `Offset Anchor (${targetPlot.label} ${pending.dstAxis.toUpperCase()})`,
          fields: [
            { name: "val", label: `Value at Click${effectiveSrc.unit ? " (" + effectiveSrc.unit + ")" : ""}`, value: String(effectiveSrc.v1) }
          ],
          onSubmit: ({ val }) => {
            const anchorVal = parseFloat(String(val).trim());
            if (!Number.isFinite(anchorVal)) {
              this.showToast("Enter a valid numeric anchor value.", 3000);
              return false;
            }
            const built = this.buildOffsetAxisFromSource(effectiveSrc, anchorPt, anchorVal);
            if (!built) {
              this.showToast("Could not build offset axis (log scale requires > 0).", 3500);
              return false;
            }
            this.pushHistory(session, "Link Offset Axis");
            const dstCalKey = pending.dstAxis === "x" ? "xAxis" : "yAxis";
            targetPlot.calibration[dstCalKey] = built;
            if (!srcPlot.axisLinks) srcPlot.axisLinks = {};
            if (!srcPlot.axisLinks[pending.srcAxis]) {
              srcPlot.axisLinks[pending.srcAxis] = { groupId: pending.groupId, mode: "data" };
              srcPlot.dirty = true;
            }
            if (!targetPlot.axisLinks) targetPlot.axisLinks = {};
            targetPlot.axisLinks[pending.dstAxis] = {
              groupId: pending.groupId,
              mode: "offset",
              ...(pending.transform && pending.transform.type !== "identity" ? { transform: pending.transform } : {})
            };
            targetPlot.dirty = true;
            session._pendingAxisLink = null;
            session.tool = null;
            this.renderAllOverlays(session);
            this.updateHUD(session, `Linked ${targetPlot.label} ${pending.dstAxis.toUpperCase()} to ${srcPlot.label}`);
            return true;
          },
          onCancel: () => {
            session._pendingAxisLink = null;
            session.tool = null;
            this.updateHUD(session, "Axis link cancelled");
          }
        });
        return;
      }

      if (session.tool === "point") {
        const activeSeries = this.getActiveSeries(targetPlot, config);
        this.commitMeasurement(session, targetPlot, {
          type: "point",
          points: [pt],
          pageIndex,
          seriesId: activeSeries.id,
          historyLabel: "Add Point",
          switchedPlot
        });
        if (session.syncSampleActive && targetPlot.axisLinks) {
          const projections = this.computeLinkedAxisProjections(
            session,
            targetPlot,
            pt,
            session.activeYAxis,
            { samePageOnly: true }
          );
          const seenPlots = new Set();
          let syncedCount = 0;
          const pdfCanvas = pageEl?.querySelector?.("canvas") || null;
          const canvasRect = pdfCanvas?.getBoundingClientRect?.() || null;
          for (const proj of projections) {
            if (seenPlots.has(proj.plot.id)) continue;
            seenPlots.add(proj.plot.id);
            let samplePt = proj.mid;
            if (session.curveSnapActive && pdfCanvas && canvasRect && canvasRect.width > 0 && canvasRect.height > 0) {
              samplePt = this.sampleContrastAlongLine(session, pageIndex, pageEl, proj.p1, proj.p2, pdfCanvas, canvasRect) || proj.mid;
            }
            const dstSeries = this.getActiveSeries(proj.plot, config);
            this.commitMeasurement(session, proj.plot, {
              type: "point",
              points: [samplePt],
              pageIndex: proj.plot.pageIndex,
              seriesId: dstSeries.id,
              historyLabel: "Sync Sample Point",
              switchedPlot: false,
              skipHistory: true
            });
            syncedCount++;
          }
          if (syncedCount > 0) {
            this.renderAllOverlays(session);
            this.updateHUD(session, `Sync sampled ${1 + syncedCount} plots`);
          }
        }
        return;
      }

      if (
        !session.draft ||
        session.draft.pageIndex !== pageIndex ||
        session.draft.tool !== session.tool ||
        session.draft.plotId !== targetPlot.id
      ) {
        session.draft = {
          pageIndex,
          plotId: targetPlot.id,
          tool: session.tool,
          points: [pt],
          hoverPt: pt
        };
        this.renderAllOverlays(session);
        this.updateHUD(session);
        return;
      }

      const lastPt = session.draft.points[session.draft.points.length - 1];

      if (session.tool === "polyline" || session.tool === "calibBaseline") {
        if (session.tool === "polyline" && session.draft.points.length >= 3) {
          const closeTol = this.getCloseSnapTolerance(session, pageIndex, pageEl);
          const firstPt = session.draft.points[0];
          if (
            session.cKeyHeld ||
            Math.hypot(pt[0] - firstPt[0], pt[1] - firstPt[1]) <= closeTol
          ) {
            this.finishPolylineDraft(session, true);
            return;
          }
        }
        pt = this.snapPointIfShift(lastPt, pt, ev.shiftKey, config);
        if (Math.hypot(pt[0] - lastPt[0], pt[1] - lastPt[1]) >= 1.5) {
          session.draft.points.push(pt);
        }
        session.draft.hoverPt = pt;
        session.draft.snappingToClose = false;
        this.renderPageOverlay(session, pageIndex);
        this.updateHUD(session, this.formatLiveDraftReadout(session, config));
        return;
      }

      pt = this.snapPointIfShift(lastPt, pt, ev.shiftKey, config);

      // Multi-point fixed-count tools: angle (3), circle (3), calibTernary (3), calibHomography (4)
      const neededPts =
        session.tool === "calibHomography"
          ? 4
          : ["angle", "circle", "calibTernary"].includes(session.tool)
            ? 3
            : 2;

      if (neededPts > 2) {
        session.draft.points.push(pt);
        session.draft.hoverPt = pt;
        if (session.draft.points.length < neededPts) {
          this.renderPageOverlay(session, pageIndex);
          this.updateHUD(
            session,
            `${TOOL_LABELS[session.tool]}: click point ${session.draft.points.length + 1} of ${neededPts}`
          );
          return;
        }
        const collected = session.draft.points.slice();
        if (session.tool === "calibHomography") {
          session.draft = { pageIndex, plotId: targetPlot.id, tool: session.tool, points: collected, hoverPt: null, locked: true };
          this.renderPageOverlay(session, pageIndex, { draftOnly: true });
          this.completeHomographyCalibration(session, targetPlot, collected);
        } else if (session.tool === "calibTernary") {
          session.draft = { pageIndex, plotId: targetPlot.id, tool: session.tool, points: collected, hoverPt: null, locked: true };
          this.renderPageOverlay(session, pageIndex, { draftOnly: true });
          this.completeTernaryCalibration(session, targetPlot, collected);
        } else if (session.tool === "angle" || session.tool === "circle") {
          session.draft = null;
          this.commitMeasurement(session, targetPlot, {
            type: session.tool,
            points: collected,
            pageIndex
          });
        }
        return;
      }

      // 2-point tools: scale, calibX, calibY, calibY2, calibPolar, line
      const p1 = session.draft.points[0];
      const p2 = pt;
      if (Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) < 1.0) {
        session.draft = null;
        this.renderPageOverlay(session, pageIndex);
        this.updateHUD(session, "Points too close — try again");
        return;
      }

      if (session.tool === "scale") {
        session.draft = { pageIndex, plotId: targetPlot.id, tool: session.tool, points: [p1, p2], hoverPt: null, locked: true };
        this.renderPageOverlay(session, pageIndex, { draftOnly: true });
        this.completeScaleBarCalibration(session, targetPlot, p1, p2);
      } else if (session.tool === "calibX" || session.tool === "calibY" || session.tool === "calibY2") {
        const axKey = session.tool === "calibX" ? "xAxis" : session.tool === "calibY2" ? "y2Axis" : "yAxis";
        session.draft = { pageIndex, plotId: targetPlot.id, tool: session.tool, points: [p1, p2], hoverPt: null, locked: true };
        this.renderPageOverlay(session, pageIndex, { draftOnly: true });
        this.completeAxisCalibration(session, targetPlot, axKey, p1, p2);
      } else if (session.tool === "calibPolar") {
        session.draft = { pageIndex, plotId: targetPlot.id, tool: session.tool, points: [p1, p2], hoverPt: null, locked: true };
        this.renderPageOverlay(session, pageIndex, { draftOnly: true });
        this.completePolarCalibration(session, targetPlot, p1, p2);
      } else {
        session.draft = null;
        this.commitMeasurement(session, targetPlot, {
          type: "line",
          points: [p1, p2],
          pageIndex,
          historyLabel: "Add Line",
          switchedPlot
        });
      }
  },

  handleOverlayDblClick(session, pageIndex) {
    if (!session.active || !session.draft || session.draft.pageIndex !== pageIndex) return;
    if (session.draft.tool === "polyline") {
      this.finishPolylineDraft(session, Boolean(session.cKeyHeld));
    } else if (session.draft.tool === "calibBaseline") {
      this.finishBaselineDraft(session);
    }
  },

  finishBaselineDraft(session) {
    if (!session.draft || session.draft.tool !== "calibBaseline") return;
    const { pageIndex, plotId, points } = session.draft;
    if (points.length < 2) {
      this.showToast("Baseline needs at least 2 points.", 2500);
      return;
    }
    session.draft = null;
    const plot = session.plots.find((p) => p.id === plotId);
    if (plot) {
      this.pushHistory(session, "Calibrate Baseline");
      plot.calibration = plot.calibration || {};
      plot.calibration.baseline = {
        points: points.map(([x, y]) => [Number(x.toFixed(2)), Number(y.toFixed(2))])
      };
      plot.dirty = true;
      session.tool = null;
      this.renderPageOverlay(session, pageIndex);
      this.updateHUD(session, `${plot.label}: AUC Baseline set (${points.length} pts)`);
    } else {
      this.renderPageOverlay(session, pageIndex);
      this.updateHUD(session);
    }
  },

  finishPolylineDraft(session, forceClose = false) {
    if (!session.draft || session.draft.tool !== "polyline") return;
    const { pageIndex, plotId, points } = session.draft;
    session.draft = null;
    const plot = session.plots.find((p) => p.id === plotId);
    if (plot && points.length >= 2) {
      const pts = points.map((p) => [p[0], p[1]]);
      let closed = Boolean(forceClose && pts.length >= 3);
      if (!closed && pts.length >= 4) {
        const closeTol = this.getCloseSnapTolerance(session, pageIndex, null);
        const first = pts[0];
        const last = pts[pts.length - 1];
        if (Math.hypot(last[0] - first[0], last[1] - first[1]) <= closeTol) {
          closed = true;
        }
      }
      const closedPts = this.getClosedPolylinePoints(pts, closed);
      if (closed && closedPts.length === pts.length) {
        closedPts[closedPts.length - 1] = [closedPts[0][0], closedPts[0][1]];
      }
      this.commitMeasurement(session, plot, {
        type: "polyline",
        points: closedPts,
        pageIndex,
        closed,
        historyLabel: "Add Polyline"
      });
    } else {
      this.renderPageOverlay(session, pageIndex);
      this.updateHUD(session);
    }
  },

  invalidateCurveCache(session, pageIndex = null) {
    if (!session?._curveCache) return;
    if (pageIndex === null || pageIndex === undefined) {
      session._curveCache.clear();
    } else {
      session._curveCache.delete(pageIndex);
    }
  },

  getCurveImageData(session, pageIndex, pdfCanvas, canvasRect) {
    if (!pdfCanvas || !canvasRect || !canvasRect.width || !canvasRect.height) return null;
    if (!session._curveCache) session._curveCache = new Map();
    const key = `${pageIndex}:${Math.round(canvasRect.width)}x${Math.round(canvasRect.height)}`;
    const cached = session._curveCache.get(key);
    if (cached) return cached;
    try {
      const ctx = pdfCanvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return null;
      const w = Math.min(pdfCanvas.width || Math.round(canvasRect.width), 2048);
      const h = Math.min(pdfCanvas.height || Math.round(canvasRect.height), 2048);
      if (w <= 0 || h <= 0) return null;
      const img = ctx.getImageData(0, 0, w, h);
      const entry = { img, w, h, rectW: canvasRect.width, rectH: canvasRect.height };
      session._curveCache.set(key, entry);
      if (session._curveCache.size > 6) {
        const firstKey = session._curveCache.keys().next().value;
        session._curveCache.delete(firstKey);
      }
      return entry;
    } catch (_) {
      return null;
    }
  },

  hideLoupe(session) {
    if (session?.loupeEl) {
      session.loupeEl.style.display = "none";
    }
  },

  hideToolCursorBadge(session) {
    if (session?.toolCursorEl) {
      session.toolCursorEl.style.display = "none";
    }
  },

  updateToolCursorBadge(session, clientX, clientY) {
    const doc = session?.viewerDoc;
    if (
      !doc ||
      !session.active ||
      !session.tool ||
      session.loupeActive ||
      session.cursorMenuMode ||
      session.hudPopoverEl ||
      session.calibPopoverEl
    ) {
      this.hideToolCursorBadge(session);
      return;
    }
    if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) {
      this.hideToolCursorBadge(session);
      return;
    }
    let badge = session.toolCursorEl;
    if (!badge) {
      badge = doc.createElement("div");
      badge.className = "zm-cursor-tag";
      doc.body.appendChild(badge);
      session.toolCursorEl = badge;
      this.injectedElements.add(badge);
    }
    const baseLabel = session.tool === "area"
      ? "Plot Area"
      : TOOL_SHORT_LABELS[session.tool] || TOOL_LABELS[session.tool] || session.tool;
    const isMeasTool = ["line", "polyline", "point", "angle", "circle"].includes(session.tool);
    const uncalibrated = isMeasTool && !this.hasAnyCalibration(this.getActivePlot(session)?.calibration);
    badge.textContent = uncalibrated ? `${baseLabel} (uncal)` : baseLabel;
    badge.style.left = `${Math.round(clientX + 14)}px`;
    badge.style.top = `${Math.round(clientY + 14)}px`;
    badge.style.display = "block";
  },

  showLoupeAtLastCursor(session) {
    const doc = session?.viewerDoc;
    if (!doc) return;
    let clientX = session._lastClientX;
    let clientY = session._lastClientY;
    const activePlot = this.getActivePlot(session);
    if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) {
      const plotRect = activePlot ? this.getPlotViewportRect?.(session, activePlot) : null;
      if (plotRect) {
        clientX = (plotRect.left + plotRect.right) / 2;
        clientY = (plotRect.top + plotRect.bottom) / 2;
      } else {
        clientX = (doc.documentElement.clientWidth || 800) / 2;
        clientY = (doc.documentElement.clientHeight || 600) / 2;
      }
    }
    let pageEl = null;
    try {
      const hitEl = doc.elementFromPoint?.(clientX, clientY);
      pageEl = hitEl?.closest?.("#viewer .page[data-page-number]") || null;
    } catch (_) {}
    let pageIndex = pageEl ? parseInt(pageEl.getAttribute("data-page-number"), 10) - 1 : -1;
    if (!pageEl || !Number.isFinite(pageIndex) || pageIndex < 0) {
      const fallbackIdx =
        session.hoverPageIndex != null
          ? session.hoverPageIndex
          : activePlot?.pageIndex != null
            ? activePlot.pageIndex
            : Math.max(0, (session.pdfApp?.pdfViewer?.currentPageNumber || 1) - 1);
      pageEl = doc.querySelector(`#viewer .page[data-page-number="${fallbackIdx + 1}"]`);
      pageIndex = fallbackIdx;
    }
    if (!pageEl) return;
    const pdfCanvas = pageEl.querySelector?.("canvas") || null;
    const canvasRect = (pdfCanvas || pageEl).getBoundingClientRect();
    if (!canvasRect.width || !canvasRect.height) return;
    const pt = this.clientToPdfPoint(session, pageIndex, pageEl, clientX, clientY, pdfCanvas, canvasRect);
    this.updateLoupe(session, pageIndex, pageEl, clientX, clientY, pt, this.getConfig(), pdfCanvas, canvasRect, null);
  },

  drawLoupeOverlays(ctx, session, pageIndex, pageEl, pdfCanvas, metrics, srcX, srcY, zoom, config) {
    if (!metrics?.pageWidth || !metrics?.pageHeight) return;
    const toLoupe = (pt) => {
      const [svgX, svgY] = this.pdfToSvgPoint(session, pageIndex, pageEl, pt);
      return [
        ((svgX / metrics.pageWidth) * pdfCanvas.width - srcX) * zoom,
        ((svgY / metrics.pageHeight) * pdfCanvas.height - srcY) * zoom
      ];
    };
    const setDash = (pattern) => {
      if (typeof ctx.setLineDash !== "function") return;
      try {
        const cloned = typeof this.cloneForObject === "function"
          ? this.cloneForObject(pattern, ctx, session.viewerWin)
          : pattern;
        ctx.setLineDash(cloned);
      } catch (_) {}
    };

    const lw = Math.max(1.5, Number(config.lineWidth) || 2);
    for (const plot of session.plots || []) {
      if (plot.pageIndex !== pageIndex) continue;
      if (Array.isArray(plot.rectPdf) && plot.rectPdf.length >= 4) {
        const p1 = toLoupe([plot.rectPdf[0], plot.rectPdf[1]]);
        const p2 = toLoupe([plot.rectPdf[2], plot.rectPdf[3]]);
        const bx = Math.min(p1[0], p2[0]);
        const by = Math.min(p1[1], p2[1]);
        const bw = Math.abs(p2[0] - p1[0]);
        const bh = Math.abs(p2[1] - p1[1]);
        ctx.save();
        ctx.strokeStyle = plot.dirty ? "#f59e0b" : "#22c55e";
        ctx.lineWidth = plot.id === session.activePlotId ? 1.8 : 1.1;
        if (plot.id === session.activePlotId) setDash([6, 4]);
        ctx.strokeRect(bx, by, bw, bh);
        ctx.restore();
      }
      if (typeof this.drawPlotShapesOnCanvas === "function") {
        this.drawPlotShapesOnCanvas(ctx, plot, toLoupe, config, {
          lw,
          rDot: 3.5,
          viewerWin: session.viewerWin
        });
      }
    }

    const d = session.draft;
    if (d && d.pageIndex === pageIndex && Array.isArray(d.points) && d.points.length) {
      const pts = d.hoverPt ? [...d.points, d.hoverPt] : d.points.slice();
      const lPts = pts.map(toLoupe);
      ctx.save();
      if (d.tool === "area" && lPts.length >= 2) {
        const bx = Math.min(lPts[0][0], lPts[1][0]);
        const by = Math.min(lPts[0][1], lPts[1][1]);
        const bw = Math.abs(lPts[1][0] - lPts[0][0]);
        const bh = Math.abs(lPts[1][1] - lPts[0][1]);
        ctx.strokeStyle = "#f59e0b";
        ctx.lineWidth = 1.5;
        setDash([6, 4]);
        ctx.strokeRect(bx, by, bw, bh);
      } else if (lPts.length >= 1) {
        const draftColor =
          d.tool === "scale" ? config.scaleBarColor
            : d.tool === "calibX" ? config.calibXColor
              : d.tool === "calibY" ? config.calibYColor
                : d.tool === "calibY2" ? "#f59e0b"
                  : config.lineColor || "#2ea8e5";
        ctx.strokeStyle = draftColor;
        ctx.lineWidth = lw;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        setDash([5, 3]);
        ctx.beginPath();
        ctx.moveTo(lPts[0][0], lPts[0][1]);
        for (let i = 1; i < lPts.length; i++) ctx.lineTo(lPts[i][0], lPts[i][1]);
        ctx.stroke();
        setDash([]);
        for (const [lx, ly] of d.points.map(toLoupe)) {
          ctx.beginPath();
          ctx.arc(lx, ly, 3.5, 0, Math.PI * 2);
          ctx.fillStyle = draftColor;
          ctx.fill();
          ctx.lineWidth = 1.2;
          ctx.strokeStyle = "#ffffff";
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  },

  updateLoupe(session, pageIndex, pageEl, clientX, clientY, pt, config, preCanvas = null, preRect = null, preReadout = null) {
    const doc = session.viewerDoc;
    if (!doc) return;
    const size = config.loupeSize || 130;
    const zoom = config.loupeZoom || 5;
    if (!session.loupeEl) {
      const wrap = doc.createElement("div");
      wrap.className = "zm-loupe-wrap";
      const lens = doc.createElement("div");
      lens.className = "zm-loupe-lens";
      const cv = doc.createElement("canvas");
      lens.appendChild(cv);
      const readout = doc.createElement("div");
      readout.className = "zm-loupe-readout";
      wrap.appendChild(lens);
      wrap.appendChild(readout);
      doc.body.appendChild(wrap);
      session.loupeEl = wrap;
      session.loupeLens = lens;
      session.loupeCanvas = cv;
      session.loupeReadout = readout;
      this.injectedElements.add(wrap);
    }
    const wrap = session.loupeEl;
    const lens = session.loupeLens;
    const cv = session.loupeCanvas;
    if (cv.width !== size || cv.height !== size) {
      cv.width = size;
      cv.height = size;
      lens.style.width = `${size}px`;
      lens.style.height = `${size}px`;
    }
    const pdfCanvas = preCanvas || pageEl?.querySelector("canvas");
    if (!pdfCanvas) {
      wrap.style.display = "none";
      return;
    }
    const rect = preRect || pdfCanvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const metrics = this.getPageMetrics(session, pageIndex, pageEl);
    let sx = ((clientX - rect.left) / rect.width) * pdfCanvas.width;
    let sy = ((clientY - rect.top) / rect.height) * pdfCanvas.height;
    if (pt && metrics.pageWidth > 0 && metrics.pageHeight > 0) {
      const [svgX, svgY] = this.pdfToSvgPoint(session, pageIndex, pageEl, pt);
      if (Number.isFinite(svgX) && Number.isFinite(svgY)) {
        sx = (svgX / metrics.pageWidth) * pdfCanvas.width;
        sy = (svgY / metrics.pageHeight) * pdfCanvas.height;
      }
    }
    const mid = Math.floor(size / 2) + 0.5;
    const srcW = size / zoom;
    const srcH = size / zoom;
    const srcX = sx - mid / zoom;
    const srcY = sy - mid / zoom;

    const ctx = cv.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 0, size, size);
    try {
      ctx.drawImage(pdfCanvas, srcX, srcY, srcW, srcH, 0, 0, size, size);
    } catch (_) {}
    if (session.loupeMode === "drawings" && (session.displayMode || "smart") !== "off") {
      this.drawLoupeOverlays(ctx, session, pageIndex, pageEl, pdfCanvas, metrics, srcX, srcY, zoom, config);
    }
    ctx.strokeStyle = "rgba(239, 68, 68, 0.9)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, mid); ctx.lineTo(size, mid);
    ctx.moveTo(mid, 0); ctx.lineTo(mid, size);
    ctx.stroke();

    const isInspect = Boolean(session.loupeActive && !session.tool);
    const activeToolTag = session.tool
      ? (session.tool === "area" ? "Plot Area" : TOOL_SHORT_LABELS[session.tool] || TOOL_LABELS[session.tool] || session.tool)
      : "Inspect";
    lens.style.borderColor = isInspect ? "#38bdf8" : "";
    if (session.loupeReadout && pt) {
      if (preReadout !== null) {
        session.loupeReadout.textContent = `${activeToolTag} · ${preReadout}`;
      } else {
        const hoveredPlot =
          this.findPlotAtPoint(session, pageIndex, pt) ||
          (this.getActivePlot(session)?.pageIndex === pageIndex ? this.getActivePlot(session) : null);
        const coords = this.formatCursorReadout(
          pt,
          hoveredPlot?.calibration || null,
          config,
          session.activeYAxis
        );
        session.loupeReadout.textContent = `${activeToolTag} · ${coords}`;
      }
    }

    const offset = 22;
    const totalH = size + 26;
    let left = clientX + offset;
    let top = clientY - totalH - offset;
    if (left + size > doc.documentElement.clientWidth - 8) left = clientX - size - offset;
    if (top < 8) top = clientY + offset;
    wrap.style.left = `${left}px`;
    wrap.style.top = `${top}px`;
    wrap.style.display = "flex";
  },

  snapToCurveContrast(session, pageIndex, pageEl, clientX, clientY, fallbackPt, config, preCanvas = null, preRect = null, pane = null) {
    try {
      const pdfCanvas = preCanvas || pageEl?.querySelector("canvas");
      if (!pdfCanvas) return fallbackPt;
      const rect = preRect || pdfCanvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return fallbackPt;
      const scaleX = pdfCanvas.width / rect.width;
      const scaleY = pdfCanvas.height / rect.height;
      const cx = Math.floor((clientX - rect.left) * scaleX);
      const cy = Math.floor((clientY - rect.top) * scaleY);
      const rad = Math.max(2, Math.round((config.curveSnapRadiusPx || 8) * Math.max(1, scaleX)));
      const sc = session._snapCache;
      if (sc && sc.canvas === pdfCanvas && sc.cx === cx && sc.cy === cy && sc.rad === rad) {
        return sc.pt || fallbackPt;
      }
      const x0 = Math.max(0, cx - rad);
      const y0 = Math.max(0, cy - rad);
      const w = Math.min(pdfCanvas.width - x0, rad * 2 + 1);
      const h = Math.min(pdfCanvas.height - y0, rad * 2 + 1);
      if (w <= 0 || h <= 0) return fallbackPt;
      const cachedPage = this.getCurveImageData(session, pageIndex, pdfCanvas, rect);
      let data = null;
      if (cachedPage && cachedPage.img && cachedPage.w === pdfCanvas.width && cachedPage.h === pdfCanvas.height) {
        const srcData = cachedPage.img.data;
        const stride = cachedPage.w * 4;
        const sub = new Uint8ClampedArray(w * h * 4);
        for (let dy = 0; dy < h; dy++) {
          const srcOff = (y0 + dy) * stride + x0 * 4;
          sub.set(srcData.subarray(srcOff, srcOff + w * 4), dy * w * 4);
        }
        data = sub;
      } else {
        const ctx = pdfCanvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return fallbackPt;
        data = ctx.getImageData(x0, y0, w, h).data;
      }

      // Estimate local background RGB from the window perimeter
      let bgR = 0, bgG = 0, bgB = 0, bgCount = 0;
      for (let dy = 0; dy < h; dy++) {
        for (let dx = 0; dx < w; dx++) {
          if (dy === 0 || dy === h - 1 || dx === 0 || dx === w - 1) {
            const idx = (dy * w + dx) * 4;
            bgR += data[idx];
            bgG += data[idx + 1];
            bgB += data[idx + 2];
            bgCount++;
          }
        }
      }
      if (bgCount > 0) {
        bgR /= bgCount;
        bgG /= bgCount;
        bgB /= bgCount;
      }

      let bestScore = -Infinity;
      let bestX = cx;
      let bestY = cy;
      for (let dy = 0; dy < h; dy++) {
        for (let dx = 0; dx < w; dx++) {
          const idx = (dy * w + dx) * 4;
          const dr = data[idx] - bgR;
          const dg = data[idx + 1] - bgG;
          const db = data[idx + 2] - bgB;
          const contrast = Math.hypot(dr, dg, db);
          if (contrast > 32) {
            const dist = Math.hypot(x0 + dx - cx, y0 + dy - cy);
            const score = contrast - dist * 5.0;
            if (score > bestScore) {
              bestScore = score;
              bestX = x0 + dx;
              bestY = y0 + dy;
            }
          }
        }
      }
      if (bestScore > -Infinity) {
        const snapClientX = rect.left + (bestX + 0.5) / scaleX;
        const snapClientY = rect.top + (bestY + 0.5) / scaleY;
        const snapped = this.clientToPdfPoint(session, pageIndex, pageEl, snapClientX, snapClientY, pdfCanvas, rect, pane);
        session._snapCache = { canvas: pdfCanvas, cx, cy, rad, pt: snapped };
        return snapped;
      }
      session._snapCache = { canvas: pdfCanvas, cx, cy, rad, pt: null };
    } catch (_) {
      // Fallback safely
    }
    return fallbackPt;
  },

  hitTestEditableTarget(session, pageIndex, pageEl, pt, pane = null) {
    const { scale } = this.getPageMetrics(session, pageIndex, pageEl, pane);
    const tol = Math.max(5.0, 9.0 / Math.max(0.35, scale));
    const plots = this.getPlotsOnPage(session, pageIndex);
    for (let pi = plots.length - 1; pi >= 0; pi--) {
      const plot = plots[pi];
      for (let mi = plot.measurements.length - 1; mi >= 0; mi--) {
        const m = plot.measurements[mi];
        for (let vi = 0; vi < m.points.length; vi++) {
          const mp = m.points[vi];
          if (Math.hypot(pt[0] - mp[0], pt[1] - mp[1]) <= tol) {
            return {
              plotId: plot.id,
              kind: "meas",
              measIndex: mi,
              pointIndex: vi,
              desc: `${plot.label} #${m.id} (${m.type} pt ${vi + 1})`
            };
          }
        }
      }
      for (const ck of ["scaleBar", "xAxis", "yAxis", "y2Axis"]) {
        const cObj = plot.calibration?.[ck];
        if (!cObj?.p1 || !cObj?.p2) continue;
        for (const ep of ["p1", "p2"]) {
          if (Math.hypot(pt[0] - cObj[ep][0], pt[1] - cObj[ep][1]) <= tol) {
            return {
              plotId: plot.id,
              kind: "calib",
              calibKey: ck,
              endpoint: ep,
              desc: `${plot.label} ${ck} ${ep}`
            };
          }
        }
      }
      const basePts = plot.calibration?.baseline?.points;
      if (Array.isArray(basePts)) {
        for (let bi = 0; bi < basePts.length; bi++) {
          if (Math.hypot(pt[0] - basePts[bi][0], pt[1] - basePts[bi][1]) <= tol) {
            return {
              plotId: plot.id,
              kind: "baseline",
              pointIndex: bi,
              desc: `${plot.label} Baseline pt ${bi + 1}`
            };
          }
        }
      }
      const [x1, y1, x2, y2] = plot.rectPdf;
      const corners = [
        { name: "BL", pt: [x1, y1] },
        { name: "TR", pt: [x2, y2] },
        { name: "TL", pt: [x1, y2] },
        { name: "BR", pt: [x2, y1] }
      ];
      for (const c of corners) {
        if (Math.hypot(pt[0] - c.pt[0], pt[1] - c.pt[1]) <= tol) {
          return {
            plotId: plot.id,
            kind: "rect",
            corner: c.name,
            desc: `${plot.label} corner ${c.name}`
          };
        }
      }
    }
    for (let pi = plots.length - 1; pi >= 0; pi--) {
      const plot = plots[pi];
      for (let mi = plot.measurements.length - 1; mi >= 0; mi--) {
        const m = plot.measurements[mi];
        if ((m.type !== "line" && m.type !== "polyline") || !m.points || m.points.length < 2) continue;
        const pts = this.getClosedPolylinePoints(m.points, this.isPolylineClosed(m));
        for (let i = 1; i < pts.length; i++) {
          if (this.pointToSegmentDist(pt, pts[i - 1], pts[i]) <= tol) {
            return {
              plotId: plot.id,
              kind: "measEdge",
              measIndex: mi,
              desc: `${plot.label} #${m.id} (${m.type})`
            };
          }
        }
      }
    }
    return null;
  },

  getEditableTargetPoint(plot, target) {
    if (target.kind === "meas") return plot.measurements[target.measIndex]?.points?.[target.pointIndex] || null;
    if (target.kind === "calib") return plot.calibration?.[target.calibKey]?.[target.endpoint] || null;
    if (target.kind === "baseline") return plot.calibration?.baseline?.points?.[target.pointIndex] || null;
    if (target.kind === "rect") {
      const [x1, y1, x2, y2] = plot.rectPdf;
      return { BL: [x1, y1], TR: [x2, y2], TL: [x1, y2], BR: [x2, y1] }[target.corner] || null;
    }
    return null;
  },

  updateEditableTargetPoint(plot, target, pt) {
    const nx = Number(pt[0].toFixed(2));
    const ny = Number(pt[1].toFixed(2));
    if (target.kind === "meas") {
      const m = plot.measurements[target.measIndex];
      if (!m?.points?.[target.pointIndex]) return false;
      m.points[target.pointIndex] = [nx, ny];
    } else if (target.kind === "calib") {
      const cObj = plot.calibration?.[target.calibKey];
      if (!cObj?.[target.endpoint]) return false;
      cObj[target.endpoint] = [nx, ny];
      if (target.calibKey === "scaleBar") {
        const d = Math.hypot(cObj.p2[0] - cObj.p1[0], cObj.p2[1] - cObj.p1[1]);
        if (d > 0) cObj.unitsPerPt = cObj.knownLength / d;
      }
    } else if (target.kind === "baseline") {
      const bPts = plot.calibration?.baseline?.points;
      if (!Array.isArray(bPts) || !bPts[target.pointIndex]) return false;
      bPts[target.pointIndex] = [nx, ny];
    } else if (target.kind === "rect") {
      const r = plot.rectPdf.slice();
      if (target.corner === "BL") { r[0] = nx; r[1] = ny; }
      else if (target.corner === "TR") { r[2] = nx; r[3] = ny; }
      else if (target.corner === "TL") { r[0] = nx; r[3] = ny; }
      else if (target.corner === "BR") { r[2] = nx; r[1] = ny; }
      else return false;
      plot.rectPdf = [Math.min(r[0], r[2]), Math.min(r[1], r[3]), Math.max(r[0], r[2]), Math.max(r[1], r[3])];
    } else {
      return false;
    }
    plot.dirty = true;
    return true;
  },

  applyDragMove(session, pt) {
    const t = session.dragState?.target;
    if (!t) return;
    const plot = session.plots.find((p) => p.id === t.plotId);
    if (!plot) return;
    if (t.kind === "measEdge") {
      const m = plot.measurements[t.measIndex];
      const orig = session.dragState.origPoints;
      if (!m || !orig) return;
      if (!session.dragState.historyPushed) {
        this.pushHistory(session, "Edit");
        session.dragState.historyPushed = true;
      }
      const dx = pt[0] - session.dragState.startPt[0];
      const dy = pt[1] - session.dragState.startPt[1];
      m.points = orig.map(([x, y]) => [Number((x + dx).toFixed(2)), Number((y + dy).toFixed(2))]);
      plot.dirty = true;
      return;
    }
    if (!session.dragState.historyPushed) {
      this.pushHistory(session, "Edit");
      session.dragState.historyPushed = true;
    }
    this.updateEditableTargetPoint(plot, t, pt);
    if (t.kind === "calib" && (t.calibKey === "xAxis" || t.calibKey === "yAxis")) {
      return (this.propagateLinkedAxisCalibration?.(session, plot, t.calibKey) || 0) > 0;
    }
    return false;
  },

  nudgeSelectedTarget(session, dx, dy) {
    const allSel = this.getSelectedTargets ? this.getSelectedTargets(session) : [];
    const multi = allSel.length > 1 ? allSel : null;
    if (multi) {
      const seen = new Set();
      const jobs = [];
      for (const item of multi) {
        if (!item || (item.kind !== "meas" && item.kind !== "measEdge")) continue;
        const key = `${item.plotId}:${item.measIndex}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const plot = session.plots.find((p) => p.id === item.plotId);
        const m = plot?.measurements?.[item.measIndex];
        if (plot && m?.points?.length) jobs.push({ plot, m });
      }
      if (!jobs.length) return;
      this.pushHistory(session, "Nudge");
      for (const { plot, m } of jobs) {
        m.points = m.points.map(([x, y]) => [Number((x + dx).toFixed(2)), Number((y + dy).toFixed(2))]);
        plot.dirty = true;
      }
      this.renderAllOverlays(session);
      this.updateHUD(session, `Nudged ${jobs.length} measurements (${dx >= 0 ? "+" : ""}${dx}, ${dy >= 0 ? "+" : ""}${dy} pt)`);
      return;
    }
    const t = session.selectedTarget;
    if (!t) return;
    const plot = session.plots.find((p) => p.id === t.plotId);
    if (!plot) return;
    if (t.kind === "measEdge") {
      const m = plot.measurements[t.measIndex];
      if (!m?.points?.length) return;
      this.pushHistory(session, "Nudge");
      m.points = m.points.map(([x, y]) => [Number((x + dx).toFixed(2)), Number((y + dy).toFixed(2))]);
      plot.dirty = true;
      this.renderPageOverlay(session, plot.pageIndex);
      this.updateHUD(session, `Nudged ${t.desc} (${dx >= 0 ? "+" : ""}${dx}, ${dy >= 0 ? "+" : ""}${dy} pt)`);
      return;
    }
    const curPt = this.getEditableTargetPoint(plot, t);
    if (!curPt) return;
    this.pushHistory(session, "Nudge");
    this.updateEditableTargetPoint(plot, t, [curPt[0] + dx, curPt[1] + dy]);
    const synced = t.kind === "calib" && (t.calibKey === "xAxis" || t.calibKey === "yAxis")
      ? (this.propagateLinkedAxisCalibration?.(session, plot, t.calibKey) || 0)
      : 0;
    if (synced > 0) this.renderAllOverlays(session);
    else this.renderPageOverlay(session, plot.pageIndex);
    this.updateHUD(
      session,
      `Nudged ${t.desc} (${dx >= 0 ? "+" : ""}${dx}, ${dy >= 0 ? "+" : ""}${dy} pt)${synced > 0 ? ` (+${synced} synced)` : ""}`
    );
  },

  sampleContrastAlongLine(session, pageIndex, pageEl, p1, p2, pdfCanvas, canvasRect) {
    try {
      const steps = 24;
      const metrics = this.getPageMetrics(session, pageIndex, pageEl);
      if (!metrics?.pageWidth || !metrics?.pageHeight) return null;
      const scaleX = pdfCanvas.width / metrics.pageWidth;
      const scaleY = pdfCanvas.height / metrics.pageHeight;
      const cached = this.getCurveImageData(session, pageIndex, pdfCanvas, canvasRect);
      const useCache = Boolean(
        cached?.img?.data &&
        cached.w === pdfCanvas.width &&
        cached.h === pdfCanvas.height
      );
      const directCtx = useCache
        ? null
        : pdfCanvas.getContext("2d", { willReadFrequently: true });
      if (!useCache && !directCtx) return null;
      const w = useCache ? cached.w : pdfCanvas.width;
      const h = useCache ? cached.h : pdfCanvas.height;
      const stride = w * 4;
      const readRGB = (px, py) => {
        if (useCache) {
          const off = py * stride + px * 4;
          const d = cached.img.data;
          return [d[off], d[off + 1], d[off + 2]];
        }
        const d = directCtx.getImageData(px, py, 1, 1).data;
        return [d[0], d[1], d[2]];
      };
      let bgR = 0, bgG = 0, bgB = 0, bgN = 0;
      for (let i = 0; i <= 4; i++) {
        const f = i / 4;
        const pt = [p1[0] + f * (p2[0] - p1[0]), p1[1] + f * (p2[1] - p1[1])];
        const sp = this.pdfToSvgPoint(session, pageIndex, pageEl, pt);
        const px = Math.max(0, Math.min(w - 1, Math.round(sp[0] * scaleX)));
        const py = Math.max(0, Math.min(h - 1, Math.round(sp[1] * scaleY)));
        const [r, g, b] = readRGB(px, py);
        bgR += r; bgG += g; bgB += b; bgN++;
      }
      if (!bgN) return null;
      bgR /= bgN; bgG /= bgN; bgB /= bgN;
      let bestScore = -1;
      let bestPt = null;
      for (let i = 1; i < steps; i++) {
        const f = i / steps;
        const pt = [p1[0] + f * (p2[0] - p1[0]), p1[1] + f * (p2[1] - p1[1])];
        const sp = this.pdfToSvgPoint(session, pageIndex, pageEl, pt);
        const px = Math.max(0, Math.min(w - 1, Math.round(sp[0] * scaleX)));
        const py = Math.max(0, Math.min(h - 1, Math.round(sp[1] * scaleY)));
        const [r, g, b] = readRGB(px, py);
        const dr = r - bgR;
        const dg = g - bgG;
        const db = b - bgB;
        const score = dr * dr + dg * dg + db * db;
        if (score > bestScore) {
          bestScore = score;
          bestPt = pt;
        }
      }
      return bestScore > 1800 ? bestPt : null;
    } catch (_) {
      return null;
    }
  },

  deleteSelectedMeasurement(reader) {
    const session = this.sessions.get(reader);
    const allSel = this.getSelectedTargets ? this.getSelectedTargets(session) : [];
    const multi = allSel.length > 1 ? allSel : null;
    if (multi) {
      const byPlot = new Map();
      for (const item of multi) {
        if (!item || (item.kind !== "meas" && item.kind !== "measEdge")) continue;
        let set = byPlot.get(item.plotId);
        if (!set) {
          set = new Set();
          byPlot.set(item.plotId, set);
        }
        set.add(item.measIndex);
      }
      if (!byPlot.size) {
        this.showToast("Select a measurement first (Select tool).", 2200);
        return;
      }
      this.pushHistory(session, "Delete Measurements");
      let deletedCount = 0;
      for (const [plotId, idxSet] of byPlot.entries()) {
        const plot = session.plots.find((p) => p.id === plotId);
        if (!plot) continue;
        const indices = Array.from(idxSet).sort((a, b) => b - a);
        const affectedSeries = new Set();
        for (const idx of indices) {
          if (!plot.measurements[idx]) continue;
          const removed = plot.measurements.splice(idx, 1)[0];
          deletedCount++;
          if (removed.type === "point" && removed.seriesId != null) affectedSeries.add(removed.seriesId);
        }
        if (typeof this.renumberSeriesPoints === "function") {
          for (const sid of affectedSeries) this.renumberSeriesPoints(plot, sid);
        }
        plot.dirty = true;
      }
      this.clearSelection?.(session);
      this.renderAllOverlays(session);
      const msg = `Deleted ${deletedCount} measurements — Ctrl+Z to undo`;
      this.updateHUD(session, msg);
      this.showToast(msg, 2500);
      return;
    }
    const t = session?.selectedTarget;
    if (!session || !t || (t.kind !== "meas" && t.kind !== "measEdge")) {
      this.showToast("Select a measurement first (Select tool).", 2200);
      return;
    }
    const plot = session.plots.find((p) => p.id === t.plotId);
    if (!plot || !plot.measurements[t.measIndex]) return;
    this.pushHistory(session, "Delete Measurement");
    const removed = plot.measurements.splice(t.measIndex, 1)[0];
    if (removed.type === "point" && typeof this.renumberSeriesPoints === "function") {
      this.renumberSeriesPoints(plot, removed.seriesId);
    }
    plot.dirty = true;
    this.clearSelection?.(session);
    this.renderPageOverlay(session, plot.pageIndex);
    const msg = removed.type === "point"
      ? `Deleted point #${removed.id} (renumbered) — Ctrl+Z to undo`
      : `Deleted #${removed.id} (${removed.type}) — Ctrl+Z to undo`;
    this.updateHUD(session, msg);
    if (removed.type === "point") this.showToast(msg, 2500);
  }
});
