# ZotMeasure

A Zotero (10–11) plugin for calibrating figures and measuring plots, curves, and distances directly inside Zotero's built-in PDF reader.

## Benefits

- **100% Offline & Local**: Runs completely on your computer with zero network requests, no cloud uploads, and no external servers. Your PDFs, unpublished manuscripts, figures, and measurements stay local.
- **No AI Integrations Required**: Deterministic, math-based calibration and snapping—no API keys, subscriptions, or external AI services needed.
- **No Telemetry or Accounts**: No tracking, analytics, or sign-in required.
- **No Context Switching**: Measure and digitize figures right inside Zotero's PDF reader without taking screenshots or switching to separate web or desktop tools.
- **Lightweight & Zero External Dependencies**: Pure JavaScript plugin with no extra software or runtime libraries to install.
- **Non-Destructive & Persistent**: Never alters your original PDF files. Measurements are stored in zoom-invariant PDF coordinates and saved as Zotero annotations linked to the exact paper and page.
- **Analysis-Ready**: Export straight to CSV, Markdown, JSON, SVG, or clipboard (TSV / Markdown / LaTeX) to avoid manual transcription errors.

## Features

- **Flexible Plot Calibration**:
  - **Scale bar** (for microscopy images, maps, and diagrams)
  - **Linear, Log10, and Natural Log (ln) axes**
  - **Dual-Y axes** (for plots with two vertical scales)
  - **Affine & 4-point homography** (for tilted, skewed, or perspective-distorted plots)
  - **Polar and Ternary plots**
- **Measurement & Digitizing Tools**:
  - **Line & Polyline**: Straight-line distances, $\Delta X / \Delta Y$, angles, and multi-segment paths.
  - **Point**: Record calibrated $(X, Y)$ coordinates along curves or scatter plots.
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
2. Open Zotero and go to **Tools → Plugins** (or **Add-ons**).
3. Click the gear icon → **Install Plugin From File...** and select the downloaded `.xpi` file.
