# ZotMeasure

A Zotero (10-11) plugin for calibrating figures and measuring plots, curves, and distances directly inside Zotero's built-in PDF reader.

## Benefits

- **Local & Private**: 100% offline with zero telemetry, accounts, or cloud uploads.
- **No AI Required**: Deterministic, math-based calibration with no API keys or subscriptions.
- **Built Into Zotero**: Measure directly in the PDF reader with no screenshots or context switching.
- **Lightweight**: Primarily JavaScript with zero external dependencies.
- **Non-Destructive**: Never modifies PDFs; saves zoom-invariant measurements as Zotero annotations.
- **Export-Ready**: Outputs directly to CSV, Tidy Points CSV, Markdown, JSON, SVG, or clipboard (TSV, Markdown, LaTeX).

## Quick Start

1. Open a PDF in Zotero and press `Alt+Shift+M` (or click the ZotMeasure toolbar button).
2. Draw a **Plot Area** (`A`), then calibrate with **Scale Bar** (`B`), **Cal X** (`X`), **Cal Y** (`Y`), or **More Cal**.
3. Measure with **Point** (`P`), **Line** (`L`), **Polyline** (`O`), **Angle** (`N`), or **Circle** (`C`), then click **Save Plot**.

## Features

- **Flexible Plot Calibration**:
  - **Scale bar** (for microscopy images, maps, and diagrams)
  - **Linear, Log10, and Natural Log (ln) axes**
  - **Dual-Y axes** (for plots with two vertical scales)
  - **Affine & 4-point homography** (for tilted, skewed, or perspective-distorted plots)
  - **Polar and Ternary plots**
  - **Post-placement editing**: Click the calibration status pill in Row 2 (or drag handles in `Select` mode).
- **Measurement & Digitizing Tools**:
  - **Line & Polyline**: Straight-line distances, dX / dY, angles, per-vertex segment lengths, and interior corner angles.
  - **Point**: Record calibrated (X, Y) coordinates across multiple named series.
  - **Angle & Circle**: Measure angles (with arc and degree label) and circular radii, diameters, circumferences, and areas.
  - **Closed-Loop Area & AUC**: Measure enclosed areas and integrate Area Under the Curve (AUC) with a configurable baseline.
  - **Live Regression Statistics**: See live OLS fit and R^2 stats while digitizing points.
- **Precision Aids & HUD**:
  - **Contextual Collapsed HUD (Default)**: Automatically steps through Plot Area, Calibration, and Measurement tools; press `M` to expand the full two-row HUD.
  - **Magnifier Loupe** (`Z`): Zoomed-in cursor view with live coordinate readout.
  - **Curve Snapping** (`F`): Automatically snaps clicks to nearby plotted curves.
  - **Drag-to-Edit & Angle Snapping**: Reposition placed points directly or hold `Shift` to snap angles.
- **Save & Export**:
  - Save directly as Zotero annotations (`area`, `area+ink`, `ink`, or `note`, with optional baked overlay).
  - Unified one-row-per-point export schema preserving every vertex across **CSV**, **Batch CSV**, **Markdown**, **Child Note**, and clipboard (**TSV / Markdown / LaTeX**), plus **Tidy Points CSV**, **JSON**, and **SVG** (with calibration guides and angle arcs).
- **Customizable Preferences**: Adjust colors, line width, decimal places, annotation tags, loupe zoom/size, curve snap radius, AUC baseline, and hotkeys (`E`, `H`, `Z`, `F`).

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `Alt+Shift+M` | Open / Close ZotMeasure mode |
| `M` | Collapse / Expand HUD toolbar |
| `1` / `2` / `3` | Collapsed workflow: Plot Area / Calibrate menu / Measure menu |
| `A` | Plot Area |
| `S` | Select / Edit |
| `B` | Scale Bar |
| `X` / `Y` | Calibrate X / Y axis |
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
| `Ctrl+Z` / `Ctrl+Y` | Undo / Redo |
| `Tab` / `Shift+Tab` | Move between fields in calibration & rename dialogs |
| `Esc` | Cancel draft, deselect tool, or exit ZotMeasure mode |

## Data Storage

- For PDFs attached to a Zotero parent item, ZotMeasure stores structured plot data in a synced child note titled **ZotMeasure Data** (tagged `zot-measure-store`) using a self-describing JSON envelope (`format: "zot-measure-store"`, `schemaVersion: 1`).
- Annotation comments stay clean and human-readable (`csv` by default, or `tsv` / `prose`).
- If the PDF is standalone (no parent item) or the child data note exceeds 220,000 characters, ZotMeasure automatically falls back to embedding `[zot-measure-data:{...}]` in the annotation comment.
- Deleting an annotation does not delete its stored data: click **Import** to recover orphaned plots, or run **Prune Deleted Plots** from the toolbar menu to clean them up.

## Installation

1. Download `zot-measure-v1.4.0.xpi` from the [Releases](../../releases) page.
2. Open Zotero and go to **Tools > Plugins** (or **Add-ons**).
3. Click the gear icon > **Install Plugin From File...** and select the downloaded `.xpi` file.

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
