# ZotMeasure

[![Latest Release](https://img.shields.io/github/v/release/acgsci/zot-measure?label=Release&color=2ea8e5)](https://github.com/acgsci/zot-measure/releases/latest)
[![Zotero 10–11](https://img.shields.io/badge/Zotero-10%E2%80%9311-cc2936)](#installation)
[![License: AGPLv3](https://img.shields.io/badge/License-AGPLv3-blue)](LICENSE)
[![DOI](https://zenodo.org/badge/github/1514637148.svg)](https://doi.org/10.5281/zenodo.25889249)

A Zotero (10–11) plugin for calibrating figures and measuring plots, curves, and distances directly inside Zotero's PDF reader.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark/zotmeasure-toolbar.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/zotmeasure-toolbar.svg">
  <img alt="ZotMeasure 2-row HUD toolbar" src="docs/screenshots/zotmeasure-toolbar.svg">
</picture>

[Why ZotMeasure](#why-zotmeasure) · [Installation](#installation) · [Quick Start](#quick-start) · [Data Storage](#data-storage) · [Features & Shortcuts](#detailed-features--shortcuts)

## Why ZotMeasure

- **Local & Private**: 100% offline. No telemetry, AI APIs, accounts, or cloud uploads.
- **Built Into Zotero**: Native PDF reader integration with light/dark mode, split-view, multi-window sync, and contextual menus beside each plot area.
- **Non-Destructive**: Never modifies PDFs; stores zoom-invariant data as Zotero annotations plus a checksummed child note.
- **Export-Ready**: One-click CSV (full, points, synced, batch), Markdown, JSON, SVG/PNG, Child Note, and clipboard (TSV, Markdown, LaTeX).

## Installation

1. Download the latest `zot-measure-v*.xpi` from the [Latest Release](https://github.com/acgsci/zot-measure/releases/latest) page *(Firefox users: right-click the link and choose **Save Link As…** — left-clicking makes Firefox try to install the `.xpi` as a Firefox add-on and show a false "corrupt" error)*.
2. In Zotero, open **Tools > Plugins** (or **Add-ons**).
3. Click the gear icon > **Install Plugin From File…** and select the downloaded `.xpi` file.

See [CHANGELOG.md](CHANGELOG.md) for the full release history.

## Status & Feedback

ZotMeasure is provided **"as is"** without warranty. Verify critical measurements against your source figures before relying on them.

Report bugs or suggestions on [GitHub Issues](../../issues) with your Zotero version and steps to reproduce.

## Quick Start

1. Open a PDF in Zotero and press `Alt+Shift+M` (or click the ZotMeasure toolbar button <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark/zotmeasure-toolbar-button.svg"><source media="(prefers-color-scheme: light)" srcset="docs/screenshots/zotmeasure-toolbar-button.svg"><img src="docs/screenshots/zotmeasure-toolbar-button.svg" alt="ZotMeasure toolbar button" height="22" align="absmiddle"></picture>).
2. Draw a **Plot Area** (`1`), then open **Calibrate** (`2`) to set your scale or axes.
3. Open **Measure** (`3`) to digitize points or measure lines, curves, angles, and circles.
4. Press `4` to **Save** (hold `4` or **Save** to **Save All**), `5` to **Import**, or `6` to **Export**.

## Data Storage

Measurements are stored non-destructively as Zotero annotations synced to a checksummed `ZotMeasure Data` child note (with standalone-PDF fallback and `Ctrl+Z` deletion recovery).

> [!WARNING]
> Do not manually edit child notes tagged `zot-measure-store` — ZotMeasure manages their checksummed JSON directly, and manual edits will trigger a `Store !` mismatch warning.

<details>
<summary><strong>Storage Details</strong></summary>

- **Area Annotations & Tags**: Each saved plot creates a Zotero **area (image) annotation** with a baked overlay snapshot and readable comment, tagged `zot-measurement` by default (customizable in Preferences; also applied to exported summary notes) so plots are searchable and clickable in Zotero's annotations sidebar.
- **Synced Child Note (`ZotMeasure Data`)**: Attached PDFs store plot data in one child note tagged `zot-measure-store` using a checksummed (`fnv1a64`) JSON envelope with serialized writes (safe to view in Zotero's editor).
- **Fallback & Comments**: Standalone PDFs (or notes over 220k chars) embed `[zot-measure-data:{...}]` in the annotation comment; otherwise comments stay human-readable (`csv`, `tsv`, or `prose`).
- **Deletion Recovery**: Permanently deleting a PDF annotation removes its store entry and pushes an Undo snapshot (`Ctrl+Z` restores while the tab is open). Trashed annotations remain recoverable via **Save (`4`)** or **Import (`5`)**.

</details>

## Detailed Features & Shortcuts

<details>
<summary><strong>Detailed Features</strong></summary>

### 1. Define Plot Area (`1`)

- Click two opposite corners around any figure to create a zoom-invariant **Plot Area**.
- Cycle plots spatially with `[` / `]` (page, top-to-bottom, right-to-left) and **right-click** the plot dropdown to rename inline.
- **Compact 2-Row HUD (`M`)**: Collapses/expands, drags to reposition (right-click or `Shift+Click` handle to recenter), scales for narrow windows, and keeps dialogs keyboard-isolated (`Tab`/`Shift+Tab` trapped, focus returned to the PDF reader).

### 2. Calibrate (`2`)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark/menu-calibrate.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/menu-calibrate.svg">
  <img alt="Calibrate context menu" src="docs/screenshots/menu-calibrate.svg">
</picture>

- **Calibration Modes**: **Scale Bar** (`B`), **Linear / Log10 / ln** axes (`X`, `Y`), **Dual-Y** (`Y2`), **4-Pt Warp** homography for tilted/skewed plots, **Polar**, and **Ternary** coordinate systems.
- **Drawable AUC Baseline (`N`)**: Multi-point polyline baseline (`Enter` or double-click to finish, draggable in `Select`, clearable via `Edit…`) for relative AUC integration across linear, dual-Y, log, homography, scale bar, and polar plots.
- **Live Preview & Editing**: Geometry stays visible while filling compact, plot-anchored dialogs. Click the calibration status pill in Row 2 (or **`Edit…`** / drag handles in `Select`) to adjust values later.
- **Shared Axes (`K` — Link Axis to Plot…)**: Link `X → X`, `Y → Y`, `Both X & Y`, or cross-axis `X ↔ Y` across plots (including unsaved/uncalibrated targets):
  - *Calibration Sharing*: **Aligned Panels (Share Axis)**, **Same Scale, Shifted (1-Pt Anchor)**, or **Independent Axes (Link Values Only)**.
  - *Unit Conversion*: **Same Units (1:1)**, **Scale / Shift (`a·x + b`)**, or **Inverse (`c / x`)** (Independent Axes only).
  - Toggle **Linked Guides (`Shift+G`)** for projected crosshairs and **Sync Sample (`Shift+S`)** for synchronized clicks with atomic single-`Ctrl+Z` undo (`· SYNC ON`).

### 3. Measure (`3`)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark/menu-measure.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/menu-measure.svg">
  <img alt="Measure context menu" src="docs/screenshots/menu-measure.svg">
</picture>

| Tool | Description | Example |
| --- | --- | :---: |
| **Select / Edit (`S`)** | Drag handles/edges, nudge with Arrow keys (`Shift` for larger steps), delete with `Delete`/`Backspace`, and **`Shift+Click`** to multi-select (atomic batch nudge/delete + Undo). | <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark/tool-select.svg"><source media="(prefers-color-scheme: light)" srcset="docs/screenshots/tool-select.svg"><img alt="Select tool example" src="docs/screenshots/tool-select.svg"></picture> |
| **Point (`P`)** | Digitize `(X, Y)` coordinates across named series with **right-click** inline rename, color picker, `Pts ▾` popover (hover highlight + delete), and auto-renumbering. | <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark/tool-point.svg"><source media="(prefers-color-scheme: light)" srcset="docs/screenshots/tool-point.svg"><img alt="Point tool example" src="docs/screenshots/tool-point.svg"></picture> |
| **Line (`L`)** | Straight-line distance, ΔX, ΔY, slope, and angle (hold `Shift` to snap angle). | <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark/tool-line.svg"><source media="(prefers-color-scheme: light)" srcset="docs/screenshots/tool-line.svg"><img alt="Line tool example" src="docs/screenshots/tool-line.svg"></picture> |
| **Polyline (`O`)** | Open or closed multi-point curves with segment lengths, interior angles, planar face decomposition for self-intersecting loops, and overlap-only piecewise AUC over curved/tilted baselines. | <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark/tool-polyline.svg"><source media="(prefers-color-scheme: light)" srcset="docs/screenshots/tool-polyline.svg"><img alt="Polyline tool example" src="docs/screenshots/tool-polyline.svg"></picture> |
| **Angle (`A`)** | 3-point angle (`P1 → Vertex → P2`) with wrapped arc and degree/radian readout. | <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark/tool-angle.svg"><source media="(prefers-color-scheme: light)" srcset="docs/screenshots/tool-angle.svg"><img alt="Angle tool example" src="docs/screenshots/tool-angle.svg"></picture> |
| **Circle (`C`)** | 3-point circle fit with center, radius, diameter, circumference, and area. | <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark/tool-circle.svg"><source media="(prefers-color-scheme: light)" srcset="docs/screenshots/tool-circle.svg"><img alt="Circle tool example" src="docs/screenshots/tool-circle.svg"></picture> |

- **Precision Aids, Stats & Preferences**:
  - **Hover Series Stats Card**: Shows `X range`, `Y range`, `Mean`, `Median`, `Avg Δ`, `Linear Fit` (`y = mx + b`), `R²`, and `AUC` (with baseline), plus clickable **`ISI`** (mean ± SD spacing, auto `Hz` for `s`/`ms`/`μs`) and **`FWHM`** toggles.
  - **Magnifier Loupe (`Z`)**: Cycles `Off` → `PDF only` → `PDF + drawings`. **Guides (`G`)** show crosshairs with live coordinates; **Curve Snap (`F`)** snaps to curves.
  - **Display Modes (`H`)**: Cycles `Smart` (hides last drawing's label after deselecting while keeping `Select`-ed labels), `All`, `Marks`, and `Off`.
  - **Preferences**: Customize colors, line width, decimal places, annotation tags, loupe zoom/size, snap radius, AUC baseline, and hotkeys (`E`, `H`, `Z`, `F`).

### 4. Save (`4`)

- Tap **`4`** or click **Save** to save the active plot; hold **`4`** or the **Save** button for **500 ms** (with left-to-right progress fill) to **Save All** unsaved plots.
- The Save button disables and shows **`Saving…`** while writing; mid-save edits stay marked unsaved.
- See [Data Storage](#data-storage) for how annotations, child notes, and deletion recovery work.

### 5. Import (`5`) & Export (`6`)

| Import (`5`) | Export (`6`) |
| :---: | :---: |
| <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark/menu-import.svg"><source media="(prefers-color-scheme: light)" srcset="docs/screenshots/menu-import.svg"><img alt="Import context menu" src="docs/screenshots/menu-import.svg"></picture> | <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark/menu-export.svg"><source media="(prefers-color-scheme: light)" srcset="docs/screenshots/menu-export.svg"><img alt="Export context menu" src="docs/screenshots/menu-export.svg"></picture> |

- **Import (`5`)**: **From Zotero (`Z`)** or **From JSON File… (`J`)** — supports all ZotMeasure JSON formats, single plots, and plot arrays; creates fresh PDF annotations, remaps colliding `axisLinks` group IDs, and merges into the single `ZotMeasure Data` child note.
- **Export (`6`)**: Unified one-row-per-point tabular exports (CSV variants, Markdown, Child Note, and TSV/Markdown/LaTeX clipboard), round-trippable JSON, and figure exports (SVG and PDF-backed PNG/SVG) — with RFC-4180 quoting, UTF-8 BOM, CSV formula-injection guards, and XML/HTML/LaTeX escaping.

</details>

<details>
<summary><strong>Keyboard Shortcuts</strong></summary>

### Workflow & Navigation

| Key | Action |
| --- | --- |
| `Alt+Shift+M` | Open / Close ZotMeasure mode |
| `M` | Collapse / Expand HUD toolbar |
| `1` | Plot Area tool |
| `2` / `3` | Open Calibrate / Measure menu (beside active plot) |
| `4` *(tap / hold 500 ms)* | Save active plot / **Save All** unsaved plots |
| `5` / `6` | Open Import / Export menu (beside active plot) |
| `[` / `]` | Cycle plots (spatial order) |
| `,` / `.` | Cycle point series |
| `?` | Toggle shortcuts help menu |
| `Esc` | Cancel draft, deselect tool, or exit ZotMeasure mode |

### Calibration

| Key | Action |
| --- | --- |
| `B` | Scale Bar calibration |
| `X` / `Y` | Calibrate X / Y axis |
| `N` *(in Calibrate)* | Draw AUC Baseline polyline |
| `K` | Link Axis to Plot… |

### Measurement & Editing

| Key | Action |
| --- | --- |
| `S` | Select / Edit tool |
| `Shift+Click` *(in Select)* | Toggle multi-selection of measurements |
| `P` | Point tool |
| `L` | Line tool |
| `O` | Polyline tool |
| `A` | Angle tool |
| `C` | Circle tool |
| `E` *(hold + click)* | Close Polyline Loop *(configurable)* |
| `Arrow keys` *(Shift = larger)* | Nudge selected measurement(s) or handle |
| `Delete` / `Backspace` | Delete selected measurement(s) (or undo last draft vertex) |
| `Ctrl+Z` / `Ctrl+Y` | Undo / Redo (includes external annotation deletions) |
| `Tab` / `Shift+Tab` | Move between fields inside calibration & rename dialogs |

### View & Precision Aids

| Key | Action |
| --- | --- |
| `H` | Cycle display mode: Smart / All / Marks / Off *(configurable)* |
| `Z` | Cycle Magnifier Loupe: Off / PDF / PDF + Drawings *(configurable)* |
| `F` | Toggle Curve Snapping *(configurable)* |
| `G` | Toggle Axis Projection Guides (with live coordinates) |
| `Shift+G` | Toggle Linked Guides |
| `Shift+S` | Toggle Sync Sample |
| `R` | Toggle Live Regression & Stats |

</details>

## Acknowledgements

This plugin was generated with the help of Gemini and Antigravity, motivated by frustrations with prior workflows and as a learning exercise.

## License

Copyright (C) 2026 acgsci

This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License version 3 (AGPLv3) as published by the Free Software Foundation. See [LICENSE](LICENSE) for details.
