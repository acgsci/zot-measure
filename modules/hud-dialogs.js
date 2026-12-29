/* global Zotero, ZotMeasurePlugin */
// HUD popovers, calibration dialogs, inline rename, color picker & keyboard-isolated text fields

Object.assign(ZotMeasurePlugin, {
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
      { helpLabel: "Guides / Linked / Sync / Reg", key: "G / L / S / R" },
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
      ["ternary", `Edit Ternary (${(cal.ternary?.labels || []).join("/")})`]
    ];
    const present = labels.filter(([k]) => Boolean(cal?.[k]));
    const linkSummary = typeof this.formatPlotLinkSummary === "function" ? this.formatPlotLinkSummary(session, plot) : "";
    if (!present.length && !linkSummary) {
      this.showToast("No calibration placed on the active plot yet.", 2500);
      return;
    }
    const resolvedAnchor = anchorEl || session.hudEl || null;
    if ((present.length === 1 && !linkSummary) || !resolvedAnchor) {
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

  openCalibrationPopover(session, { title, fields, onSubmit, onCancel }) {
    const doc = session.viewerDoc;
    if (!doc) return false;
    this.closeCalibrationPopover(session);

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
