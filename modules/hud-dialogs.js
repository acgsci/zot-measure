/* global Zotero, ZotMeasurePlugin */
// HUD popovers, calibration dialogs, inline rename, color picker & keyboard-isolated text fields

Object.assign(ZotMeasurePlugin, {
  getActiveDialogEl(session) {
    return (
      (session?.calibPopoverEl?.isConnected && session.calibPopoverEl) ||
      (session?.hudPopoverEl?.isConnected && session.hudPopoverEl) ||
      (session?.cursorMenuMode === "series-color" && session?.cursorMenuEl?.isConnected && session.cursorMenuEl) ||
      null
    );
  },

  restoreViewerFocusAfterDialog(session, doc) {
    const targetDoc = doc || session?.viewerDoc;
    try {
      const container = targetDoc?.getElementById?.("viewerContainer");
      if (container && typeof container.focus === "function") {
        container.focus({ preventScroll: true });
        return;
      }
      targetDoc?.defaultView?.focus?.();
    } catch (_) {}
  },

  isolateTextPopoverEvents(pop) {
    if (!pop) return;
    const stop = (ev) => {
      ev.stopPropagation();
    };
    for (const evName of [
      "keydown", "keyup", "keypress",
      "copy", "cut", "paste",
      "selectstart", "mousedown", "pointerdown"
    ]) {
      pop.addEventListener(evName, stop);
    }
    const swallowTab = (ev) => {
      if (ev.key !== "Tab" && ev.code !== "Tab") return;
      ev.preventDefault();
      ev.stopPropagation();
      ev.stopImmediatePropagation?.();
    };
    pop.addEventListener("keypress", swallowTab, true);
    pop.addEventListener("keyup", swallowTab, true);
  },

  trapDialogTab(doc, pop, ev) {
    if (ev.key !== "Tab" && ev.code !== "Tab") return false;
    ev.preventDefault();
    ev.stopPropagation();
    ev.stopImmediatePropagation?.();
    if (ev.type && ev.type !== "keydown") return true;
    const focusables = Array.from(
      pop.querySelectorAll("input:not(:disabled), textarea:not(:disabled), select:not(:disabled), button:not(:disabled)")
    ).filter((el) => {
      if (el.hidden) return false;
      if (typeof el.getBoundingClientRect === "function") {
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 && rect.height <= 0) return false;
      }
      return el.offsetParent !== null || el === doc?.activeElement;
    });
    if (!focusables.length) return true;
    let idx = focusables.indexOf(doc.activeElement);
    if (idx === -1) idx = focusables.indexOf(ev.target);
    const nextIdx = ev.shiftKey
      ? (idx <= 0 ? focusables.length - 1 : idx - 1)
      : (idx === -1 || idx >= focusables.length - 1 ? 0 : idx + 1);
    const target = focusables[nextIdx];
    const focusTarget = () => {
      try {
        target.focus();
        if (target.tagName === "INPUT" && typeof target.select === "function") target.select();
      } catch (_) {}
    };
    focusTarget();
    const reclaim = () => {
      try {
        if (!pop.isConnected) return;
        const cur = doc?.activeElement;
        if (cur === target || pop.contains(cur)) {
          const topActive = doc?.defaultView?.top?.document?.activeElement;
          if (!topActive || topActive === doc?.defaultView?.frameElement || pop.contains(topActive)) return;
        }
        focusTarget();
      } catch (_) {}
    };
    Promise.resolve().then(reclaim);
    const sched = typeof doc?.defaultView?.setTimeout === "function"
      ? doc.defaultView.setTimeout.bind(doc.defaultView)
      : setTimeout;
    sched(reclaim, 0);
    return true;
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

  toggleShortcutsHelpMenu(session) {
    const cfg = this.getConfig();
    const items = [
      { header: "Workflow & I/O" },
      { helpLabel: "Plot Area", key: "1" },
      { helpLabel: "Calibrate Menu", key: "2" },
      { helpLabel: "Measure Menu", key: "3" },
      { helpLabel: "Save Active Plot", key: "4" },
      { helpLabel: "Import Menu (Zotero / JSON)", key: "5" },
      { helpLabel: "Export Menu", key: "6" },
      "---",
      { header: "Direct Tools" },
      { helpLabel: "Select / Scale / Cal X / Cal Y", key: "S B X Y" },
      { helpLabel: "Line / Poly / Point / Angle / Circle", key: "L O P A C" },
      "---",
      { header: "Navigation & View" },
      { helpLabel: "Prev / Next Plot", key: "[ / ]" },
      { helpLabel: "Prev / Next Series", key: ", / ." },
      { helpLabel: "Collapse / Expand HUD", key: "M" },
      { helpLabel: "Display / Loupe / Snap / Close", key: `${cfg.hotkeyDisplay || "H"} ${cfg.hotkeyLoupe || "Z"} ${cfg.hotkeyCurveSnap || "F"} ${cfg.hotkeyClose || "E"}`.toUpperCase() },
      { helpLabel: "Guides / Linked / Sync / Reg", key: "G / Shift+G / Shift+S / R" },
      { helpLabel: "Link Axis to Plot", key: "K" },
      { helpLabel: "This Help (or Esc to close)", key: "?" }
    ];
    this.openActionMenu(session, "help", session.hudRefs?.helpBtn || session.hudEl, items, { anchorMode: "center" });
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
      ["ternary", `Edit Ternary (${(cal.ternary?.labels || []).join("/")})`],
      ["baseline", `Clear AUC Baseline (${cal.baseline?.points?.length || 0} pts)`]
    ];
    const present = labels.filter(([k]) => (k === "baseline" ? Boolean(cal?.baseline?.points?.length >= 2) : Boolean(cal?.[k])));
    const linkSummary = typeof this.formatPlotLinkSummary === "function" ? this.formatPlotLinkSummary(session, plot) : "";
    if (!present.length && !linkSummary) {
      this.showToast("No calibration placed on the active plot yet.", 2500);
      return;
    }
    const runCalEdit = (key) => {
      if (key === "baseline") {
        this.pushHistory(session, "Clear Baseline");
        delete plot.calibration.baseline;
        plot.dirty = true;
        this.renderPageOverlay(session, plot.pageIndex);
        this.updateHUD(session, `${plot.label}: AUC Baseline cleared`);
        return;
      }
      this.editCalibrationByKey(session, plot, key);
    };
    const resolvedAnchor = anchorEl || session.hudEl || null;
    if ((present.length === 1 && !linkSummary && present[0][0] !== "baseline") || !resolvedAnchor) {
      if (present.length) runCalEdit(present[0][0]);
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
          onClick: () => runCalEdit(key)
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

  openLinkAxisDialog(session) {
    const activePlot = this.getActivePlot(session);
    if (!activePlot) {
      this.showToast("Select a target Plot Area first.", 2500);
      return;
    }
    const ordered = typeof this.getSortedPlots === "function" ? this.getSortedPlots(session) : session.plots;
    const eligible = ordered.filter((p) => p.id !== activePlot.id);
    if (!eligible.length) {
      this.showToast("Create at least 2 Plot Areas before linking axes.", 3500);
      return;
    }
    const hasAxisAny = (p) => {
      const c = p?.calibration;
      return Boolean(c?.xAxis || c?.yAxis || c?.y2Axis || c?.homography?.H);
    };
    this.openCalibrationPopover(session, {
      title: `Link Axis (${activePlot.label})`,
      fields: [
        {
          name: "sourcePlotId",
          label: "Source Plot",
          type: "select",
          value: String(eligible[0].id),
          options: eligible.map((p) => [
            String(p.id),
            `${p.label} (p.${p.pageIndex + 1}${hasAxisAny(p) ? "" : ", uncal"})`
          ])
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
          label: "Calibration Sharing",
          type: "select",
          value: "data",
          options: [
            ["stacked", "Aligned Panels (Share Axis)"],
            ["offset", "Same Scale, Shifted (1-Pt Anchor)"],
            ["data", "Independent Axes (Link Values Only)"]
          ]
        },
        {
          name: "transformType",
          label: "Unit Conversion",
          type: "select",
          value: "identity",
          options: [
            ["identity", "Same Units (1:1)"],
            ["linear", "Scale / Shift (a·x + b)"],
            ["reciprocal", "Inverse (c / x)"]
          ]
        },
        { name: "paramA", label: "Scale a / c", value: "", placeholder: "Scale a (default 1)" },
        { name: "paramB", label: "Offset b", value: "", placeholder: "Offset b (default 0)" }
      ],
      onMount: (inputs) => {
        const ALIGN_TIPS = {
          stacked: "Stacked/side-by-side panels sharing a page edge (e.g., upper/lower time-series). Copies axis position & scale.",
          offset: "Same scale at a different position (e.g., shifted subplot or inset). Click 1 known point to anchor.",
          data: "Each plot keeps its own calibration; links values only (e.g., different sizes, log vs. linear, or pages)."
        };
        const TRANSFORM_TIPS = {
          identity: "Same units and scale (e.g., s → s, nm → nm).",
          linear: "Linear conversion v₂ = a·v₁ + b (e.g., s → ms: a=1000; °C → K: a=1, b=273.15).",
          reciprocal: "Reciprocal quantity v₂ = c / v₁ (e.g., nm ↔ cm⁻¹: c=1e7; nm ↔ eV: c=1239.84). Independent Axes only."
        };
        const applyOptionTips = (sel, tips) => {
          if (!sel?.options) return;
          for (const opt of sel.options) {
            if (tips[opt.value]) opt.title = tips[opt.value];
          }
        };
        applyOptionTips(inputs.alignMode, ALIGN_TIPS);
        applyOptionTips(inputs.transformType, TRANSFORM_TIPS);

        const syncTransformFields = () => {
          const mode = inputs.transformType?.value || "identity";
          if (inputs.transformType) inputs.transformType.title = TRANSFORM_TIPS[mode] || "";
          const a = inputs.paramA;
          const b = inputs.paramB;
          if (!a || !b) return;
          if (mode === "identity") {
            a.style.display = "none";
            b.style.display = "none";
            a.disabled = true;
            b.disabled = true;
            a.value = "";
            b.value = "";
          } else if (mode === "reciprocal") {
            a.style.display = "";
            a.disabled = false;
            a.placeholder = "Constant c (default 1)";
            a.title = "Constant c (default 1)";
            a.setAttribute("aria-label", "Constant c (default 1)");
            b.style.display = "none";
            b.disabled = true;
            b.value = "";
          } else {
            a.style.display = "";
            a.disabled = false;
            a.placeholder = "Scale a (default 1)";
            a.title = "Scale a (default 1)";
            a.setAttribute("aria-label", "Scale a (default 1)");
            b.style.display = "";
            b.disabled = false;
            b.placeholder = "Offset b (default 0)";
            b.title = "Offset b (default 0)";
            b.setAttribute("aria-label", "Offset b (default 0)");
          }
        };
        const syncAlignMode = () => {
          const align = inputs.alignMode?.value || "data";
          if (inputs.alignMode) inputs.alignMode.title = ALIGN_TIPS[align] || "";
          const sel = inputs.transformType;
          if (sel?.options) {
            const allowRecip = align === "data";
            for (const opt of sel.options) {
              if (opt.value === "reciprocal") {
                opt.disabled = !allowRecip;
                opt.hidden = !allowRecip;
              }
            }
            if (!allowRecip && sel.value === "reciprocal") {
              sel.value = "identity";
            }
          }
          syncTransformFields();
        };
        inputs.alignMode?.addEventListener("change", syncAlignMode);
        inputs.transformType?.addEventListener("change", syncTransformFields);
        syncAlignMode();
      },
      onSubmit: ({ sourcePlotId, linkType, alignMode, transformType, paramA, paramB }) => {
        const srcPlot = session.plots.find((p) => p.id === parseInt(sourcePlotId, 10));
        if (!srcPlot) return false;
        if (alignMode !== "data" && transformType === "reciprocal") {
          this.showToast("Inverse (c / x) requires Independent Axes.", 3500);
          return false;
        }
        const aVal = String(paramA || "").trim() === "" ? 1 : parseFloat(paramA);
        const bVal = String(paramB || "").trim() === "" ? 0 : parseFloat(paramB);
        let transform = { type: "identity" };
        if (transformType === "linear") {
          transform = this.normalizeAxisTransform({ type: "linear", a: aVal, b: bVal });
        } else if (transformType === "reciprocal") {
          transform = this.normalizeAxisTransform({ type: "reciprocal", c: aVal });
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

        this.pushHistory(session, "Link Axis");
        if (!srcPlot.axisLinks) srcPlot.axisLinks = {};
        if (!activePlot.axisLinks) activePlot.axisLinks = {};
        if (!srcPlot.calibration) srcPlot.calibration = {};
        if (!activePlot.calibration) activePlot.calibration = {};
        for (const [srcAxis, dstAxis] of pairs) {
          const gid = makeGroupId(srcAxis);
          if (alignMode === "stacked") {
            const srcCalKey = srcAxis === "x" ? "xAxis" : "yAxis";
            const dstCalKey = dstAxis === "x" ? "xAxis" : "yAxis";
            const srcObj = srcPlot.calibration[srcCalKey];
            const dstObj = activePlot.calibration[dstCalKey];
            if (srcObj) {
              const [p1, p2] = typeof this.projectAxisGeometryToPlot === "function"
                ? this.projectAxisGeometryToPlot(srcObj, srcPlot, activePlot, srcAxis, dstAxis)
                : [srcObj.p1.slice(), srcObj.p2.slice()];
              const tv1 = this.applyAxisLinkTransform(srcObj.v1, transform);
              const tv2 = this.applyAxisLinkTransform(srcObj.v2, transform);
              const useT = Number.isFinite(tv1) && Number.isFinite(tv2) && tv1 !== tv2;
              activePlot.calibration[dstCalKey] = {
                p1,
                p2,
                v1: useT ? tv1 : srcObj.v1,
                v2: useT ? tv2 : srcObj.v2,
                unit: srcObj.unit || "",
                mode: srcObj.mode || "linear"
              };
            } else if (dstObj) {
              const [p1, p2] = typeof this.projectAxisGeometryToPlot === "function"
                ? this.projectAxisGeometryToPlot(dstObj, activePlot, srcPlot, dstAxis, srcAxis)
                : [dstObj.p1.slice(), dstObj.p2.slice()];
              const sv1 = this.invertAxisLinkTransform(dstObj.v1, transform);
              const sv2 = this.invertAxisLinkTransform(dstObj.v2, transform);
              const useInv = Number.isFinite(sv1) && Number.isFinite(sv2) && sv1 !== sv2;
              srcPlot.calibration[srcCalKey] = {
                p1,
                p2,
                v1: useInv ? sv1 : dstObj.v1,
                v2: useInv ? sv2 : dstObj.v2,
                unit: dstObj.unit || "",
                mode: dstObj.mode || "linear"
              };
              srcPlot.dirty = true;
            }
          }
          if (!srcPlot.axisLinks[srcAxis]) {
            srcPlot.axisLinks[srcAxis] = { groupId: gid, mode: alignMode === "stacked" ? "stacked" : "data" };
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
    const pop = doc.createElement("div");
    pop.className = "zm-popover zm-points-pop";
    pop.dataset.popKey = "points";

    const renderRows = () => {
      const curPlot = this.getActivePlot(session);
      if (!curPlot) {
        this.closeHudPopover(session);
        return;
      }
      this.ensurePlotSeries(curPlot, config);
      const curSeries = this.getActiveSeries(curPlot, config);
      const curDefaultSid = curPlot.series[0].id;
      while (pop.firstChild) pop.removeChild(pop.firstChild);
      const entries = [];
      for (let i = 0; i < curPlot.measurements.length; i++) {
        const m = curPlot.measurements[i];
        if (m.type === "point" && (Number(m.seriesId) || curDefaultSid) === curSeries.id) {
          entries.push({ m, measIndex: i });
        }
      }
      if (!entries.length) {
        const empty = doc.createElement("div");
        empty.style.cssText = "padding:6px 8px;opacity:0.75;font-size:11px;";
        empty.textContent = `No points in "${curSeries.name}" yet.`;
        pop.appendChild(empty);
      } else {
        for (const { m, measIndex } of entries) {
          const row = doc.createElement("div");
          row.className = "zm-pt-row";
          row.addEventListener("pointerenter", () => {
            session.hoveredMeas = { plotId: curPlot.id, measIndex, pageIndex: curPlot.pageIndex };
            this.renderPageOverlay(session, curPlot.pageIndex, { draftOnly: true });
            this.syncSeriesStatsCard?.(session);
          });
          row.addEventListener("pointerleave", () => {
            if (session.hoveredMeas?.plotId === curPlot.id && session.hoveredMeas?.measIndex === measIndex) {
              session.hoveredMeas = null;
              this.renderPageOverlay(session, curPlot.pageIndex, { draftOnly: true });
              this.scheduleHideSeriesStatsCard?.(session);
            }
          });
          const btn = doc.createElement("button");
          btn.type = "button";
          btn.className = "zm-popover-item";
          const coord = this.formatCursorReadout(m.points[0], curPlot.calibration, config, m.yAxis || "y1");
          btn.textContent = `#${m.id}  ${coord}`;
          btn.title = "Highlight and select this point";
          btn.addEventListener("click", (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            session.tool = "select";
            session.selectedTarget = {
              plotId: curPlot.id,
              kind: "meas",
              measIndex,
              pointIndex: 0,
              desc: `${curPlot.label} #${m.id}`
            };
            session.selectedTargets = [session.selectedTarget];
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
            curPlot.measurements.splice(measIndex, 1);
            if (typeof this.renumberSeriesPoints === "function") {
              this.renumberSeriesPoints(curPlot, curSeries.id);
            }
            curPlot.dirty = true;
            this.clearSelection?.(session);
            session.hoveredMeas = null;
            this.renderPageOverlay(session, curPlot.pageIndex);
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
      if (entries.length || curPlot.series.length > 1) {
        const sep = doc.createElement("div");
        sep.className = "zm-popover-sep";
        pop.appendChild(sep);
        if (entries.length) {
          const clrBtn = doc.createElement("button");
          clrBtn.type = "button";
          clrBtn.className = "zm-popover-item";
          clrBtn.textContent = `Clear "${curSeries.name}" Points`;
          clrBtn.addEventListener("click", (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            this.closeHudPopover(session);
            this.clearActiveSeriesPoints(session.reader);
          });
          pop.appendChild(clrBtn);
        }
        if (curPlot.series.length > 1) {
          const delSerBtn = doc.createElement("button");
          delSerBtn.type = "button";
          delSerBtn.className = "zm-popover-item";
          delSerBtn.style.color = "var(--zm-danger-fg)";
          delSerBtn.textContent = `Delete Series "${curSeries.name}"`;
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

    pop._refreshPoints = renderRows;
    renderRows();
    const onPopTab = (ev) => {
      if (this.trapDialogTab(doc, pop, ev)) ev._zmHandled = true;
    };
    pop.addEventListener("keydown", onPopTab, true);
    pop.addEventListener("keypress", onPopTab, true);
    pop.addEventListener("keyup", onPopTab, true);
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

  closeCalibrationPopover(session, { preserveLockedDraft = false } = {}) {
    if (session?._calibPopCleanup) {
      try { session._calibPopCleanup(); } catch (_) {}
      session._calibPopCleanup = null;
    }
    let hadFocus = false;
    let popDoc = null;
    if (session?.calibPopoverEl) {
      popDoc = session.calibPopoverEl.ownerDocument || session.viewerDoc;
      try {
        hadFocus = Boolean(session.calibPopoverEl.contains?.(popDoc?.activeElement));
      } catch (_) {}
      try { session.calibPopoverEl.remove(); } catch (_) {}
      this.injectedElements.delete(session.calibPopoverEl);
      session.calibPopoverEl = null;
    }
    session._calibPopPane = null;
    if (!preserveLockedDraft && session?.draft?.locked) {
      const pIdx = session.draft.pageIndex;
      session.draft = null;
      this.renderPageOverlay?.(session, pIdx, { draftOnly: true });
    }
    this.syncInteractionState(session);
    if (hadFocus && !preserveLockedDraft) {
      this.restoreViewerFocusAfterDialog(session, popDoc);
    }
  },

  openInlineRenamePopover(session, anchorEl, { value = "", placeholder = "", ariaLabel = "Rename", minWidth = 215, onCommit }) {
    const doc = session?.viewerDoc;
    if (!doc) return false;
    this.closeAllMenus(session);
    this.closeCalibrationPopover(session);

    const pop = doc.createElement("div");
    pop.className = "zm-calib-pop";
    pop.style.minWidth = `${minWidth}px`;
    this.isolateTextPopoverEvents(pop);

    const form = doc.createElement("form");
    const input = doc.createElement("input");
    input.type = "text";
    input.value = value;
    input.setAttribute("aria-label", ariaLabel);
    input.placeholder = placeholder;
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
      if (ev._zmHandled) return;
      ev.stopPropagation();
      if (this.trapDialogTab(doc, pop, ev)) {
        ev._zmHandled = true;
        return;
      }
      if (ev.key === "Escape") {
        ev.preventDefault();
        close();
      }
    }, true);
    form.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const next = input.value.trim();
      close();
      if (typeof onCommit === "function") onCommit(next);
    });

    doc.body.appendChild(pop);
    const win = session.viewerWin || doc.defaultView;
    const rect = anchorEl?.getBoundingClientRect?.();
    const popW = pop.offsetWidth || minWidth + 10;
    const popH = pop.offsetHeight || 88;
    const vw = win?.innerWidth || doc.documentElement.clientWidth || 1000;
    const vh = win?.innerHeight || doc.documentElement.clientHeight || 800;
    const left = Math.max(8, Math.min(vw - popW - 8, Math.round(rect ? rect.left : (vw - popW) / 2)));
    const top = Math.max(8, Math.min(vh - popH - 8, Math.round(rect ? rect.bottom + 6 : 84)));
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

  openInlineSeriesRename(session, plot, series, anchorEl) {
    if (!plot || !series) return false;
    return this.openInlineRenamePopover(session, anchorEl, {
      value: series.name || "",
      placeholder: "Series name",
      ariaLabel: "Rename point series",
      minWidth: 210,
      onCommit: (next) => {
        if (next && next !== series.name) {
          this.pushHistory(session, "Rename Series");
          series.name = next;
          plot.dirty = true;
          this.renderPageOverlay(session, plot.pageIndex);
          this.updateHUD(session, `Renamed series to "${next}"`);
        }
      }
    });
  },

  openInlinePlotRename(session, plot, anchorEl) {
    if (!plot) return false;
    return this.openInlineRenamePopover(session, anchorEl, {
      value: plot.label || "",
      placeholder: "Plot name",
      ariaLabel: "Rename plot",
      minWidth: 220,
      onCommit: (next) => {
        if (next && next !== plot.label) {
          this.pushHistory(session, "Rename Plot");
          plot.label = next;
          plot.dirty = true;
          this.renderPageOverlay(session, plot.pageIndex);
          this.updateHUD(session, `Renamed to ${plot.label}`);
        }
      }
    });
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
    this.isolateTextPopoverEvents(pop);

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
      if (this.trapDialogTab(doc, pop, ev)) {
        ev._zmHandled = true;
        return;
      }
      if (ev.key === "Escape") {
        ev.preventDefault();
        this.closeCursorMenu(session);
        this.updateHUD(session);
      }
    });
    const onColorTab = (ev) => {
      if (this.trapDialogTab(doc, pop, ev)) ev._zmHandled = true;
    };
    pop.addEventListener("keypress", onColorTab, true);
    pop.addEventListener("keyup", onColorTab, true);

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

  openCalibrationPopover(session, { title, fields, onSubmit, onCancel, onMount }) {
    const targetPane = this.resolveCursorMenuPane?.(session, "calibrate", "plot") || session;
    const doc = targetPane?.viewerDoc;
    if (!doc) return false;
    this.closeCalibrationPopover(session, { preserveLockedDraft: true });
    this.ensureActiveStyle?.(session, doc);

    const pop = doc.createElement("div");
    pop.className = "zm-calib-pop";
    this.isolateTextPopoverEvents(pop);

    const h = doc.createElement("h4");
    h.textContent = title;
    pop.appendChild(h);

    const form = doc.createElement("form");
    const grid = doc.createElement("div");
    grid.className = "zm-calib-grid";
    const inputs = {};

    for (const f of fields) {
      let el;
      const hint = f.placeholder || f.label || "";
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
        if (hint) el.placeholder = hint;
      }
      if (f.label || f.placeholder) el.title = f.label || f.placeholder;
      el.setAttribute("aria-label", f.label || f.placeholder || f.name);
      inputs[f.name] = el;
      grid.appendChild(el);
    }
    if (typeof onMount === "function") onMount(inputs, pop);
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
      if (ev._zmHandled) return;
      ev.stopPropagation();
      if (this.trapDialogTab(doc, pop, ev)) {
        ev._zmHandled = true;
        return;
      }
      if (ev.key === "Escape") {
        ev.preventDefault();
        finishCancel();
      }
    }, true);
    form.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const vals = {};
      for (const [k, el] of Object.entries(inputs)) vals[k] = el.value;
      if (onSubmit(vals) !== false) {
        this.closeCalibrationPopover(session);
      }
    });

    doc.body.appendChild(pop);
    const vw = doc.documentElement.clientWidth || 1000;
    const vh = doc.documentElement.clientHeight || 800;
    const popW = pop.offsetWidth || 190;
    const popH = pop.offsetHeight || 120;
    const gap = 10;
    const hudRect = !targetPane.isSecondary ? session.hudEl?.getBoundingClientRect?.() : null;
    const minTop = hudRect ? Math.max(8, Math.round(hudRect.bottom + 8)) : 8;
    const plotRect = this.getPlotViewportRect?.(session, this.getActivePlot(session), targetPane);
    let left;
    let top;
    if (plotRect) {
      if (plotRect.right + gap + popW <= vw - 8) {
        left = Math.round(plotRect.right + gap);
      } else if (plotRect.left - gap - popW >= 8) {
        left = Math.round(plotRect.left - gap - popW);
      } else {
        left = Math.max(8, Math.min(vw - popW - 8, Math.round(plotRect.left)));
      }
      top = Math.max(minTop, Math.min(vh - popH - 8, Math.round(plotRect.top)));
    } else {
      left = Math.max(8, Math.round((vw - popW) / 2));
      top = Math.max(minTop, Math.min(vh - popH - 8, minTop));
    }
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;

    session.calibPopoverEl = pop;
    session._calibPopPane = targetPane;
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
