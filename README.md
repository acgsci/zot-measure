# ZotMeasure

A Zotero (10-11) plugin for calibrating figures and measuring plots, curves, and distances directly inside Zotero's built-in PDF reader.

## Benefits

- **Local & Private**: 100% offline with zero telemetry, accounts, or cloud uploads.
- **No AI Required**: Deterministic, math-based calibration with no API keys or subscriptions.
- **Built Into Zotero**: Measure directly in the PDF reader with no screenshots or context switching.
- **Lightweight**: Primarily JavaScript with zero external dependencies.
- **Non-Destructive**: Never modifies PDFs; saves zoom-invariant measurements as Zotero annotations.
- **Export-Ready**: Outputs directly to CSV, Markdown, JSON, SVG, or clipboard (TSV, Markdown, LaTeX).

## Features

- **Flexible Plot Calibration**:
  - **Scale bar** (for microscopy images, maps, and diagrams)
  - **Linear, Log10, and Natural Log (ln) axes**
  - **Dual-Y axes** (for plots with two vertical scales)
  - **Affine & 4-point homography** (for tilted, skewed, or perspective-distorted plots)
  - **Polar and Ternary plots**
- **Measurement & Digitizing Tools**:
  - **Line & Polyline**: Straight-line distances, dX / dY, angles, and multi-segment paths.
  - **Point**: Record calibrated (X, Y) coordinates along curves or scatter plots.
  - **Angle & Circle**: Measure angles and circular radii, diameters, and areas.
  - **Closed-Loop Area & AUC**: Measure enclosed areas and integrate Area Under the Curve (AUC) with a configurable baseline.
  - **Live Regression Statistics**: See live fit statistics while digitizing points.
- **Precision Aids**:
  - **Two-Row HUD**: Quick access to tools, **Calibrate**, and **Export** popovers with inline calibration dialogs.
  - **Magnifier Loupe** (`L`): Zoomed-in cursor view with live coordinate readout.
  - **Curve Snapping** (`S`): Automatically snaps clicks to nearby plotted curves.
  - **Drag-to-Edit Vertices & Angle Snapping**: Reposition placed points directly or hold `Shift` to snap angles.
- **Save & Export**:
  - Save directly as Zotero annotations (`area`, `area+ink`, `ink`, or `note`, with optional baked overlay).
  - Export to **CSV**, **Markdown**, **JSON**, **SVG**, clipboard (**TSV / Markdown / LaTeX**), or **batch export**.
- **Customizable Preferences**: Adjust colors, line width, decimal places, annotation tags, loupe zoom/size, curve snap radius, AUC baseline, and hotkeys (`C`, `H`, `L`, `S`).

## Installation

1. Download `zot-measure-v1.0.0.xpi` from the [Releases](../../releases) page.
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
