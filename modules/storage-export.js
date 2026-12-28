/* global Zotero, Components, ZotMeasurePlugin, PLUGIN_VERSION */
// File, note, SVG, batch & clipboard exporters

Object.assign(ZotMeasurePlugin, {
  escapeHTML(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  },

  escapeCSV(str) {
    const s = String(str || "").replace(/\r?\n/g, " ");
    if (/[",]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  },

  async pickSaveFile(defaultName, ext, label) {
    let FilePickerClass = null;
    try {
      const mod = ChromeUtils.importESModule(
        "chrome://zotero/content/modules/filePicker.mjs"
      );
      FilePickerClass = mod?.FilePicker || null;
    } catch (_) {
      // Fallback
    }
    if (!FilePickerClass && Zotero.FilePicker) {
      FilePickerClass = Zotero.FilePicker;
    }
    if (!FilePickerClass) {
      throw new Error("Zotero FilePicker module is unavailable.");
    }

    const fp = new FilePickerClass();
    fp.init(Zotero.getMainWindow(), `Export ${label}`, fp.modeSave);
    fp.appendFilter(label, `*.${ext}`);
    fp.defaultString = defaultName;
    fp.defaultExtension = ext;
    const res = await fp.show();
    if (res !== fp.returnOK && res !== fp.returnReplace) return null;
    return fp.file;
  },

  async exportToChildNote(reader) {
    const session = this.sessions.get(reader);
    if (!session || !session.plots.length) {
      this.showToast("No plots or measurements to summarize yet.", 3000);
      return;
    }

    const attachment = await this.resolveAttachmentForReader(reader);
    if (!attachment) return;
    if (!attachment.library.editable) {
      this.showToast("This PDF library is read-only.", 3000);
      return;
    }

    const config = this.getConfig();
    const title = attachment.getField("title") || "PDF";
    const totalMeas = session.plots.reduce((acc, p) => acc + p.measurements.length, 0);
    const html = [
      `<h1>Plot Measurements — ${this.escapeHTML(title)}</h1>`,
      `<p><em>${session.plots.length} plot(s), ${totalMeas} measurement(s) recorded by ZotMeasure.</em></p>`
    ];

    for (const plot of session.plots) {
      html.push(
        `<h2>${this.escapeHTML(plot.label)} (Page ${plot.pageIndex + 1})</h2>`,
        `<p><strong>Calibration:</strong> ${this.escapeHTML(this.formatCalibrationSummary(plot.calibration))}</p>`
      );
      if (plot.note) {
        html.push(`<p><strong>Note:</strong> ${this.escapeHTML(plot.note)}</p>`);
      }
      if (!plot.measurements.length) {
        html.push("<p><em>No measurements recorded in this plot.</em></p>");
        continue;
      }
      html.push(
        "<table><thead><tr><th>#</th><th>Series</th><th>Type</th><th>Summary</th><th>Points</th></tr></thead><tbody>"
      );
      for (const { m, info, typeLabel, ptsStr } of this.collectPlotMeasurementRows(plot, config)) {
        html.push(
          `<tr><td>${m.id}</td><td>${this.escapeHTML(info.seriesName || "")}</td>` +
            `<td>${this.escapeHTML(typeLabel)}</td>` +
            `<td><code>${this.escapeHTML(info.shortLabel)}</code></td>` +
            `<td>${this.escapeHTML(ptsStr)}</td></tr>`
        );
      }
      html.push("</tbody></table>");
    }

    const note = new Zotero.Item("note");
    note.libraryID = attachment.libraryID;
    const parentID = attachment.parentItemID || attachment.id;
    if (parentID) note.parentID = parentID;
    note.setNote(html.join("\n"));
    if (config.annotationTag) note.addTag(config.annotationTag, 0);
    await note.saveTx();

    this.showToast(
      `Created summary child note for ${session.plots.length} plot(s).`,
      3500
    );
  },

  formatCSVRow(cols) {
    return cols.map((v) => this.escapeCSV(v)).join(",");
  },

  measurementCSVFields(row) {
    const { m, info, typeLabel, ptsStr, calStr } = row;
    return [
      m.id,
      info.seriesName || "",
      typeLabel,
      info.shortLabel,
      info.distanceStr,
      info.areaStr || "",
      info.dxStr,
      info.dyStr,
      info.angleStr,
      ptsStr,
      calStr
    ];
  },

  collectPlotMeasurementRows(plot, config) {
    const calStr = this.formatCalibrationSummary(plot.calibration);
    return plot.measurements.map((m) => {
      const info = this.computeMeasurementInfo(m, plot.calibration, config, plot);
      const ptsStr = m.points
        .map((p) => this.formatCursorReadout(p, plot.calibration, config, m.yAxis || "y1"))
        .join(" -> ");
      return {
        m,
        info,
        calStr,
        typeLabel: info.isClosed ? "polyline (closed)" : m.type,
        ptsStr
      };
    });
  },

  async exportMeasurementsFile(reader, format) {
    const session = this.sessions.get(reader);
    if (!session || !session.plots.length) {
      this.showToast("No plots or measurements to export yet.", 3000);
      return;
    }

    const attachment = await this.resolveAttachmentForReader(reader);
    const config = this.getConfig();
    const rawTitle = attachment?.getField("title") || "pdf-plot-measurements";
    const safeTitle = rawTitle
      .replace(/\.pdf$/i, "")
      .replace(/[^A-Za-z0-9._-]+/g, "_")
      .slice(0, 60);

    const fmt = String(format || "csv").toLowerCase();
    const extMap = {
      csv: ["csv", "CSV Spreadsheet"],
      md: ["md", "Markdown Document"],
      json: ["json", "JSON Data"],
      svg: ["svg", "Vector SVG Overlay"]
    };
    const [ext, extLabel] = extMap[fmt] || extMap.csv;
    const filePath = await this.pickSaveFile(
      `${safeTitle}-plot-measurements.${ext}`,
      ext,
      extLabel
    );
    if (!filePath) return;

    let content = "";
    const totalMeas = session.plots.reduce((acc, p) => acc + p.measurements.length, 0);

    if (fmt === "json") {
      const payload = {
        exportedAt: new Date().toISOString(),
        documentTitle: rawTitle,
        version: PLUGIN_VERSION,
        plots: session.plots.map((plot) => ({
          id: plot.id,
          label: plot.label,
          note: plot.note,
          page: plot.pageIndex + 1,
          rectPdf: plot.rectPdf,
          calibration: plot.calibration,
          series: plot.series,
          seriesStats: (plot.series || []).map((s) => this.computeSeriesStats(plot, s.id, config)).filter(Boolean),
          measurements: plot.measurements.map((m) => ({
            ...m,
            computed: this.computeMeasurementInfo(m, plot.calibration, config, plot)
          }))
        }))
      };
      content = JSON.stringify(payload, null, 2) + "\n";
    } else if (fmt === "svg") {
      const activePlot = this.getActivePlot(session) || session.plots[0];
      content = this.buildPlotSVG(activePlot, config);
    } else if (fmt === "csv") {
      const rows = [
        "Plot,Page,PlotNote,ID,Series,Type,Summary,Distance,Area,DeltaX,DeltaY,Angle,Points,Calibration"
      ];
      for (const plot of session.plots) {
        const calStr = this.formatCalibrationSummary(plot.calibration);
        if (!plot.measurements.length) {
          rows.push(
            this.formatCSVRow([plot.label, plot.pageIndex + 1, plot.note, "", "", "area", "(no measurements)", "", "", "", "", "", "", calStr])
          );
          continue;
        }
        for (const row of this.collectPlotMeasurementRows(plot, config)) {
          rows.push(
            this.formatCSVRow([plot.label, plot.pageIndex + 1, plot.note, ...this.measurementCSVFields(row)])
          );
        }
      }
      content = rows.join("\n") + "\n";
    } else {
      const escPipe = (s) =>
        String(s || "")
          .replace(/\|/g, "\\|")
          .replace(/\r?\n/g, " ");
      const md = [
        `# Plot Measurements: ${rawTitle}`,
        "",
        `Total: **${session.plots.length}** plot(s), **${totalMeas}** measurement(s).`,
        ""
      ];
      for (const plot of session.plots) {
        md.push(
          `## ${plot.label} (Page ${plot.pageIndex + 1})`,
          "",
          `- **Calibration:** ${this.formatCalibrationSummary(plot.calibration)}`
        );
        if (plot.note) md.push(`- **Note:** ${plot.note}`);
        md.push("");
        if (!plot.measurements.length) {
          md.push("_No measurements recorded in this plot._", "");
          continue;
        }
        md.push(
          "| # | Series | Type | Summary | Points |",
          "| ---: | --- | --- | --- | --- |"
        );
        for (const { m, info, typeLabel, ptsStr } of this.collectPlotMeasurementRows(plot, config)) {
          md.push(
            `| ${m.id} | ${escPipe(info.seriesName || "")} | ${escPipe(typeLabel)} | \`${escPipe(info.shortLabel)}\` | ${escPipe(ptsStr)} |`
          );
        }
        md.push("");
      }
      content = md.join("\n") + "\n";
    }

    await Zotero.File.putContentsAsync(filePath, content);
    this.showToast(
      `Exported ${session.plots.length} plot(s) (${totalMeas} measurement(s)) to ${fmt.toUpperCase()}.`,
      3500
    );
  },

  async copyToClipboard(reader, format = "tsv") {
    const session = this.sessions.get(reader);
    const plot = this.getActivePlot(session);
    if (!plot) {
      this.showToast("No active plot to copy.", 2500);
      return;
    }
    const config = this.getConfig();
    const rows = plot.measurements.map((m) => {
      const info = this.computeMeasurementInfo(m, plot.calibration, config, plot);
      const ptsStr = m.points.map((p) => this.formatCursorReadout(p, plot.calibration, config, m.yAxis || "y1")).join(" -> ");
      return [m.id, info.seriesName || "", info.isClosed ? "polyline(closed)" : m.type, info.shortLabel, info.distanceStr || "", info.areaStr || "", ptsStr];
    });
    const CLIPBOARD_FORMATTERS = {
      tsv: (r) => ["ID\tSeries\tType\tSummary\tDistance\tArea/AUC\tPoints", ...r.map((row) => row.join("\t"))].join("\n"),
      md: (r) => [
        "| ID | Series | Type | Summary | Distance | Area/AUC | Points |",
        "| ---: | --- | --- | --- | --- | --- | --- |",
        ...r.map((row) => `| ${row.map((c) => String(c).replace(/\|/g, "\\|")).join(" | ")} |`)
      ].join("\n"),
      latex: (r) => {
        const escTex = (s) => String(s).replace(/([_%&#$])/g, "\\$1");
        return [
          "\\begin{tabular}{rllllll}",
          "\\hline",
          "ID & Series & Type & Summary & Distance & Area/AUC & Points \\\\",
          "\\hline",
          ...r.map((row) => `${row.map(escTex).join(" & ")} \\\\`),
          "\\hline",
          "\\end{tabular}"
        ].join("\n");
      }
    };
    const text = (CLIPBOARD_FORMATTERS[format] || CLIPBOARD_FORMATTERS.tsv)(rows);
    try {
      if (session.viewerWin?.navigator?.clipboard?.writeText) {
        await session.viewerWin.navigator.clipboard.writeText(text);
      } else {
        throw new Error("navigator.clipboard unavailable");
      }
    } catch (_) {
      try {
        const cb = Components.classes["@mozilla.org/widget/clipboardhelper;1"]
          .getService(Components.interfaces.nsIClipboardHelper);
        cb.copyString(text);
      } catch (e) {
        this.showToast(`Clipboard copy failed: ${e.message || e}`, 3500);
        return;
      }
    }
    this.showToast(`Copied ${plot.label} (${rows.length} rows) as ${format.toUpperCase()} to clipboard.`, 3000);
  },

  buildPlotSVG(plot, config) {
    const [x1, y1, x2, y2] = plot.rectPdf;
    const w = Math.max(10, x2 - x1);
    const h = Math.max(10, y2 - y1);
    const esc = (s) => this.escapeHTML(s);
    const saveColor = esc(config.saveColor);
    const lineColor = esc(config.lineColor);
    const strokeWidth = Number(config.lineWidth) || 2;
    const toSvg = (pt) => [Number((pt[0] - x1).toFixed(2)), Number((y2 - pt[1]).toFixed(2))];
    const els = [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w.toFixed(2)} ${h.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}">`,
      `  <rect x="0" y="0" width="${w.toFixed(2)}" height="${h.toFixed(2)}" fill="none" stroke="${saveColor}" stroke-width="1" stroke-dasharray="4,3"/>`
    ];
    for (const m of plot.measurements) {
      const sPts = m.points.map(toSvg);
      if (m.type === "point") {
        const series = this.getSeriesById(plot, m.seriesId, config);
        const col = esc(series?.color || config.lineColor);
        els.push(`  <circle cx="${sPts[0][0]}" cy="${sPts[0][1]}" r="3" fill="${col}" stroke="#ffffff" stroke-width="0.8"/>`);
      } else if (m.type === "circle" && m.points.length >= 3) {
        const fit = this.fitCircle3Points(m.points[0], m.points[1], m.points[2]);
        if (fit) {
          const sc = toSvg([fit.cx, fit.cy]);
          els.push(`  <circle cx="${sc[0]}" cy="${sc[1]}" r="${fit.r.toFixed(2)}" fill="none" stroke="${lineColor}" stroke-width="${strokeWidth}"/>`);
        }
      } else {
        const ptsAttr = sPts.map((p) => `${p[0]},${p[1]}`).join(" ");
        const tag = this.isPolylineClosed(m) ? "polygon" : "polyline";
        els.push(`  <${tag} points="${ptsAttr}" fill="none" stroke="${lineColor}" stroke-width="${strokeWidth}"/>`);
      }
    }
    els.push("</svg>");
    return els.join("\n") + "\n";
  },

  async exportBatchSelectedItemsCSV() {
    try {
      const zp = Zotero.getActiveZoteroPane();
      const items = zp ? zp.getSelectedItems() : [];
      if (!items.length) {
        this.showToast("Select one or more items/PDFs in the Zotero library first.", 3500);
        return;
      }
      const config = this.getConfig();
      const rows = [
        "PaperTitle,Attachment,Plot,Page,ID,Series,Type,Summary,Distance,Area,DeltaX,DeltaY,Angle,Points,Calibration"
      ];
      let totalPlots = 0;
      let totalMeas = 0;
      const allAttIds = [];
      const itemAttIdsMap = new Map();
      for (const item of items) {
        if (!(item.isAttachment?.() && item.attachmentContentType === "application/pdf") && typeof item.getAttachments === "function") {
          const attIds = item.getAttachments();
          itemAttIdsMap.set(item, attIds);
          for (const aid of attIds) allAttIds.push(aid);
        }
      }
      const attById = new Map();
      if (allAttIds.length) {
        const uniqueIds = Array.from(new Set(allAttIds));
        const fetched = await Zotero.Items.getAsync(uniqueIds);
        for (const att of (fetched || [])) {
          if (att && att.attachmentContentType === "application/pdf") {
            attById.set(att.id, att);
          }
        }
      }
      for (const item of items) {
        const attachments = [];
        if (item.isAttachment?.() && item.attachmentContentType === "application/pdf") {
          attachments.push(item);
        } else {
          for (const aid of (itemAttIdsMap.get(item) || [])) {
            const att = attById.get(aid);
            if (att) attachments.push(att);
          }
        }
        const parentTitle = item.getField?.("title") || "Untitled";
        for (const att of attachments) {
          const storeMap = await this.loadAttachmentPlotsFromStoreNote(att);
          const anns = typeof att.getAnnotations === "function" ? await Promise.resolve(att.getAnnotations() || []) : [];
          for (const ann of Array.isArray(anns) ? anns : []) {
            const storeEntry = ann?.key ? storeMap[ann.key] || null : null;
            const plot = this.parsePlotFromZoteroAnnotation(ann, config, storeEntry);
            if (!plot) continue;
            totalPlots++;
            for (const row of this.collectPlotMeasurementRows(plot, config)) {
              totalMeas++;
              rows.push(
                this.formatCSVRow([
                  parentTitle,
                  att.getField?.("title") || "",
                  plot.label,
                  plot.pageIndex + 1,
                  ...this.measurementCSVFields(row)
                ])
              );
            }
          }
        }
      }
      if (!totalPlots) {
        this.showToast("No saved ZotMeasure annotations found in the selected items.", 3500);
        return;
      }
      const filePath = await this.pickSaveFile("zotero-batch-plot-measurements.csv", "csv", "CSV Spreadsheet");
      if (!filePath) return;
      await Zotero.File.putContentsAsync(filePath, rows.join("\n") + "\n");
      this.showToast(`Batch exported ${totalPlots} plot(s) (${totalMeas} measurement(s)) from ${items.length} item(s).`, 4000);
    } catch (err) {
      this.showToast(`Batch export error: ${err.message || err}`, 4000);
    }
  }
});
