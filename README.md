# ZotMeasure

A Zotero (10-11) plugin for calibrating figures and measuring plots, curves, and distances directly inside Zotero's built-in PDF reader.

## Benefits

- **Local & Private**: 100% offline with zero telemetry, accounts, or cloud uploads.
- **No AI Required**: Deterministic, math-based calibration with no API keys or subscriptions.
- **Built Into Zotero**: Measure directly in the PDF reader with no screenshots or context switching.
- **Lightweight**: Primarily JavaScript with zero external dependencies.
- **Non-Destructive**: Never modifies PDFs; saves zoom-invariant measurements as Zotero annotations.
- **Export-Ready**: Outputs directly to CSV, Tidy Points CSV, Synced Wide CSV, Markdown, JSON, SVG, PNG (with PDF), SVG (with PDF), or clipboard (TSV, Markdown, LaTeX).

## Quick Start

1. Open a PDF in Zotero and press `Alt+Shift+M` (or click the ZotMeasure toolbar button).
2. Draw a **Plot Area** (`1` / `A`), then calibrate via **Calibrate** (`2`) using **Scale Bar** (`B`), **Cal X** (`X`), **Cal Y** (`Y`), or advanced modes.
3. Measure via **Measure** (`3`) using **Point** (`P`), **Line** (`L`), **Polyline** (`O`), **Angle** (`N`), or **Circle** (`C`), then press **Save** (`4`) or **Export** (`6`)—or **Import** (`5`) saved/recoverable plots.
4. Click inside any existing plot (or activate its Zotero annotation) to select and load it immediately for editing, re-calibration, or export.

## Highlights

- **Flexible Calibration**: Scale bar, linear/log10/ln, dual-Y, affine, 4-point homography, polar, and ternary plots.
- **Shared Axes & Multi-Panel Figures**: Link axes across plots in the same PDF with synchronized guides, sampling, and wide CSV export.
- **Measurement & Digitizing**: Points, lines, polylines, angles, circles, closed-loop area, AUC integration, and live OLS regression stats.
- **HUD & Precision Aids**: Compact 2-row collapsible HUD, magnifier loupe, curve snapping, drag-to-edit vertices, and non-blocking popovers.
- **Save & Export**: Synced Zotero annotations plus tidy CSV, Markdown, JSON, SVG, and PDF-backed PNG/SVG exports.

## Installation

1. Download `zot-measure-v1.8.0.xpi` from the [Releases](../../releases) page.
2. Open Zotero and go to **Tools > Plugins** (or **Add-ons**).
3. Click the gear icon > **Install Plugin From File...** and select the downloaded `.xpi` file.

See [CHANGELOG.md](CHANGELOG.md) for full release history.

## Detailed Features & Shortcuts

<details>
<summary><strong>Detailed Features</strong></summary>

### Flexible Plot Calibration

- **Scale bar** (for microscopy images, maps, and diagrams)
- **Linear, Log10, and Natural Log (ln) axes**
- **Dual-Y axes** (for plots with two vertical scales)
- **Affine & 4-point homography** (for tilted, skewed, or perspective-distorted plots)
- **Polar and Ternary plots**
- **Post-placement editing**: Click the calibration status pill in Row 2 (or drag handles in `Select` mode).

### Shared Axes & Multi-Panel Figures

- **Link axes across plots in the same PDF**: Open `Calibrate [2]` > **Link Axis to Plot...** (`K`) to create `X -> X`, `Y -> Y`, `Both X & Y`, or cross-axis `X <-> Y` links.
- **Three alignment modes**: **Stacked / Same Line**, **Offset** (1 anchor click), and **Use Own Calibration** (data-space alignment).
- **Optional transforms**: **Identity**, **Linear (`v2 = a*v1 + b`)**, and **Reciprocal (`v2 = c / v1`)** for differing units or scales.
- **Linked Guides & Sync Sample**: Toggle **Linked Guides** (`L`) and **Sync Sample** (`S`) inside `View`; shows a contextual `Sync ON` chip and `X<->Plot N` status pill on Row 2 (click to edit calibration or unlink), with atomic single-`Ctrl+Z` undo across linked plots dropped together.
- **Linked export**: Adds a conditional `AxisGroup` column to CSV exports and enables **Export Synced Wide CSV...** (`S`) in `Export [6]` when linked plots exist.

### Measurement & Digitizing Tools

- **Line & Polyline**: Straight-line distances, dX / dY, angles, per-vertex segment lengths, and interior corner angles.
- **Point**: Record calibrated (X, Y) coordinates across multiple named series, with double-click inline rename for plots and series, a series color picker, live point hover highlighting from the `Pts` popover, and automatic sequential point renumbering when deleting points (from `Pts` or via `Select` + `Delete`/`Backspace`).
- **Angle & Circle**: Measure angles (with arc and degree label) and circular radii, diameters, circumferences, and areas.
- **Closed-Loop Area & AUC**: Measure enclosed areas and integrate Area Under the Curve (AUC) with a configurable baseline.
- **Live Regression Statistics**: See live OLS fit and R^2 stats while digitizing points.

### Precision Aids & HUD

- **Compact 2-Row HUD**: Features a unified collapse/drag/recenter handle—click (or press `M`) to collapse/expand (state persisted across sessions, defaulting to collapsed), drag to reposition, and right-click or `Shift+click` to recenter. View aids (**Guides**, **Curve Snap**, **Regression**, **Loupe**, **Linked Guides**, **Sync Sample**) live under the `View` menu.
- **Magnifier Loupe** (`Z`): Zoomed-in cursor view with live coordinate readout.
- **Curve Snapping** (`F`): Automatically snaps clicks to nearby plotted curves.
- **Floating Cursor Tool Badge & Outlines**: Shows the active tool beside the cursor (with an `(uncal)` warning on uncalibrated plots). Plot outlines are colored amber when unsaved and green when saved, synced with the associated Zotero annotation.
- **Non-Blocking Popovers**: Calibration and series popovers are non-blocking and support full text selection and standard editing shortcuts (`Ctrl+A`, `Ctrl+C`, `Ctrl+V`, `Ctrl+X`, `Ctrl+Z`, `Ctrl+Y`).
- **Drag-to-Edit & Angle Snapping**: Reposition placed points directly or hold `Shift` to snap angles.

### Save & Export

- Save directly as Zotero annotations (`area`, `area+ink`, `ink`, or `note`, with optional baked overlay).
- Unified one-row-per-point export schema preserving every vertex across **CSV**, **Batch CSV**, **Synced Wide CSV**, **Markdown**, **Child Note**, and clipboard (**TSV / Markdown / LaTeX**), plus **Tidy Points CSV**, **JSON**, **SVG** (with calibration guides and angle arcs), **Export Active Plot PNG (with PDF)** (up to 2400 px for slides), and **Export Active Plot SVG (with PDF)** (vector overlays over an embedded PDF raster image).

### Customizable Preferences

- Adjust colors, line width, decimal places, annotation tags, loupe zoom/size, curve snap radius, AUC baseline, and hotkeys (`E`, `H`, `Z`, `F`).

</details>

<details>
<summary><strong>Keyboard Shortcuts</strong></summary>

| Key | Action |
| --- | --- |
| `Alt+Shift+M` | Open / Close ZotMeasure mode |
| `M` | Collapse / Expand HUD toolbar |
| `1`–`6` | Workflow actions: Plot Area / Calibrate / Measure / Save / Import / Export |
| `[` / `]` | Cycle plots |
| `,` / `.` | Cycle point series |
| `?` | Toggle shortcuts help overlay |
| `A` | Plot Area |
| `S` | Select / Edit |
| `B` | Scale Bar |
| `X` / `Y` | Calibrate X / Y axis |
| `K` *(in Calibrate)* | Link Axis to Plot... |
| `P` | Point |
| `L` | Line |
| `O` | Polyline |
| `N` | Angle |
| `C` | Circle |
| `E` *(hold + click)* | Close Polyline Loop *(configurable)* |
| `H` | Cycle display mode: Smart / All / Marks / Off *(configurable)* |
| `Z` | Toggle Magnifier Loupe *(configurable)* |
| `F` | Toggle Curve Snapping *(configurable)* |
| `G` | Toggle Axis Projection Guides |
| `R` | Toggle Live Regression & Stats |
| `L` *(in View)* | Toggle Linked Guides |
| `S` *(in View)* | Toggle Sync Sample |
| `S` *(in Export)* | Export Synced Wide CSV... |
| `Ctrl+Z` / `Ctrl+Y` | Undo / Redo |
| `Tab` / `Shift+Tab` | Move between fields in calibration & rename dialogs |
| `Esc` | Cancel draft, deselect tool, or exit ZotMeasure mode |

</details>

## Data Storage

- For PDFs attached to a Zotero parent item, ZotMeasure stores structured plot data in a synced child note titled **ZotMeasure Data** (tagged `zot-measure-store`) using a self-describing JSON envelope (`format: "zot-measure-store"`, `schemaVersion: 1`) protected by an `fnv1a64` integrity checksum. A contextual `Store !` health badge and repair menu appear in the HUD if tampering or corruption is detected.
- Optional `axisLinks` (per plot) and `axisGroups` (on the store envelope) are stored only when shared axes are configured and omitted when unused.
- Annotation comments stay clean and human-readable (`csv` by default, or `tsv` / `prose`).
- If the PDF is standalone (no parent item) or the child data note exceeds 220,000 characters, ZotMeasure automatically falls back to embedding `[zot-measure-data:{...}]` in the annotation comment.
- A Zotero `Notifier` observer automatically tracks external annotation deletions: permanently deleting an annotation cleans up its entry in the store note, while trashed annotations remain recoverable via **Import** (or cleaned up with **Prune Deleted Plots**).

## Status & Feedback

ZotMeasure is under active development, and all features are provided **"as is"** without warranty of any kind. Please verify critical measurements against your source figures before relying on them.

Testing and feedback are welcome! If you encounter a bug, unexpected behavior, or have a suggestion, please open an issue on the [GitHub Issues](../../issues) page with your Zotero version, steps to reproduce, and any relevant details.

## Acknowledgements

This plugin was generated with the help of Gemini and Antigravity. The design principles and frustrations with prior workflows are the author's own.

## License

Copyright (C) 2026 acgsci

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License version 3 (AGPLv3) as published
by the Free Software Foundation.
