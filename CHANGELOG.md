# Changelog

All notable changes to ZotMeasure are documented in this file.

## v1.8.0 - 2026-12-29

- Fixed duplicate `hudCollapsed` property in `bootstrap.js` so saved collapsed/expanded state (defaulting to collapsed) is honored on new PDF sessions.
- Split HUD popovers, dialogs, inline rename, color picker, and shortcuts help into `modules/hud-dialogs.js`, unifying `openInlinePlotRename()` and `openInlineSeriesRename()` into `openInlineRenamePopover()` and `bindSelectDoubleClickRename()`.
- Added full text selection and standard editing shortcut support (`Ctrl+A`, `Ctrl+C`, `Ctrl+V`, `Ctrl+X`, `Ctrl+Z`, `Ctrl+Y`, drag/double-click selection) inside all popover inputs and textareas via `isolateTextPopoverEvents()`, CSS `user-select: text`, and viewer/selection guard exemptions.
- Converted `completeHomographyCalibration()`, `completePolarCalibration()`, `completeTernaryCalibration()`, and `createNewPointSeries()` from blocking `promptText` dialogs to non-blocking `openCalibrationPopover` dialogs, and removed dead `promptText()`, `renameActivePlot()`, and `renameActiveSeries()` helpers.
- Extracted shared `pdfToPageViewportPoint()` projection helper (`modules/overlay.js`) and `buildPlotTableRowCells()` export helper (`modules/storage-export.js`), and made `Sync Sample` undo atomic (single `Ctrl+Z` reverts all linked points dropped together).

## v1.7.0 - 2026-12-29

- Added Shared Axes across plots in the same PDF (`Calibrate [2]` -> `Link Axis to Plot...`, hotkey `K`): supports `X -> X`, `Y -> Y`, `Both X & Y`, and cross-axis `X -> Y` / `Y -> X` links.
- Supported three alignment modes (`Stacked / Same Line`, `Offset` with 1 anchor click, and `Use Own Calibration` in data space) plus optional `Identity`, `Linear (v2 = a*v1 + b)`, and `Reciprocal (v2 = c / v1)` transforms for differing units or scales.
- Added `Linked Guides` (`L`) and `Sync Sample` (`S`) toggles inside `View`, keeping Row 1 of the toolbar unchanged while showing a contextual `Sync ON` chip and `X<->Plot N` status pill indicator on Row 2 (clicking opens `Edit Calibration` / `Unlink Axes`).
- Persisted optional `axisLinks` per plot and `axisGroups` on the store envelope (omitted when unused), added conditional `AxisGroup` column to CSV export, and added `Export Synced Wide CSV...` (`S`) to the `Export [6]` menu when linked plots exist.

## v1.6.0 - 2026-12-29

- Renumbered remaining point IDs sequentially when deleting a point from the `Pts` popover or via `Select` + `Delete`/`Backspace`, syncing updated IDs on save.
- Fixed `Backspace` and other hotkeys firing while typing inside text inputs (such as the hex color field) and renamed the series color picker header to `Pick Point Series Color`.
- Attached viewer key listeners to `viewerWin` in capture mode with normalized lowercase matching and `stopImmediatePropagation()` so single-key hotkeys (including `p`) work reliably without Shift before PDF.js shortcuts.
- Added a compact floating tool indicator badge next to the cursor when a tool is active (and prefixed the loupe readout with the active tool name).
- Updated `Show: Smart` plot outlines to stay visible when a tool or calibration/measure menu is active, and to show all plot outlines on the page while `Plot Area` is active.
- Colored plot outlines amber when unsaved and green when saved, flashed plot outlines green on save, and synced unsaved/saved colors (`#f19837` / `#5fb236`) to the associated Zotero annotation.
- Added undo toast hints after deleting points, live point hover highlighting from the `Pts` popover, live hex color swatch preview in the series color picker (reverted on cancel), multi-plot unsaved counts on `Save [4]`, and `(uncal)` warnings on the cursor tool badge for uncalibrated plots.
- Fixed open dropdowns and popovers (`View`, `Calibrate`, `Measure`, `Export`, `Pts`, series color picker, and `?` help) so clicking their toggle button closes them cleanly instead of re-opening.
- Enabled selecting an existing plot by clicking inside it or activating its Zotero annotation (with auto-import when tagged `zot-measurement`), enabling `Calibrate`, `Measure`, `Export`, and `Delete Plot` immediately.
- Added `Export Active Plot PNG (with PDF)` (up to 2400 px baked PNG for slides) and `Export Active Plot SVG (with PDF)` (vector overlays over an embedded PDF raster image) to the `Export [6]` menu, plus parameterized `renderAreaThumbnailDataURL()`.
- Registered a Zotero `Notifier` observer for external annotation `delete`/`trash` events (cleaning up the store note on permanent deletion while marking trashed plots recoverable), ignored trashed annotations during import/pruning, and compacted `serializePlotPayload()` by omitting empty default fields.
- Added a deterministic `fnv1a64` integrity checksum to the `ZotMeasure Data` note envelope, `inspectStoreNoteForAttachment()`, hydration validation warnings, `repairStoreNoteFromSession()`, and a contextual `Store !` HUD health badge and repair menu.

## v1.5.1 - 2026-12-29

- Combined the separate drag handle and collapse/expand button into a single unified toolbar handle button aligned above `?` on Row 2: click (or `M`) toggles collapse/expand, drag (`>= 4 px`) repositions, and right-click or `Shift+click` recenters.
- Fixed `Alt+Shift+M` shortcut detection (`ev.code === "KeyM"`, deduplicated listener attached across toolbar, main window, and reader iframe docs).
- Fixed fast toolbar dragging by capturing pointer events on the handle (`setPointerCapture` + `pointercancel`/`blur` cleanup).
- Activated the associated Zotero annotation when switching plots in the dropdown, deselected the plot when clicking outside, and allowed `Plot Area` and `Calibrate`/`Measure` to mutually deselect.
- Hid plot area outlines in `Show: Smart` mode unless hovered, fixed `Show:` button label updates by moving `formatMeasurementLabelLines()` onto `ZotMeasurePlugin`, and locked button widths (`Plot Area`, `Calibrate`, `Measure`, `Save`).
- Removed the plot rename pencil button, widened the plot dropdown, and enabled double-click inline rename directly on the dropdown (plus `unselected` state when clicking outside plots).
- Showed live series statistics in the dynamic readout when hovering points in a series, positioned the `Export` menu near the toolbar button on click vs. beside the plot on hotkey `6`, and included `scaleBar` calibration in loupe/cursor coordinates.
- Supported all calibration modes in loupe/cursor coordinates (including `y2Axis`-only fallback), re-applied top-centering on `Alt+Shift+M` when no custom drag position is saved, and displayed the loupe immediately on hotkey press before moving the mouse.
- Removed the series rename pencil button, added double-click inline rename on the series dropdown, and made the series color swatch open a picker with Zotero's 8 default highlight colors and a hex input.

## v1.5.0 - 2026-12-29

- Unified the HUD into a compact 2-row layout: Row 1 holds workflow and I/O (`Plot Area [1]`, `Calibrate [2]`, `Measure [3]`, `Save [4]`, `Import [5]`, `Export [6]`, `Delete Plot`) in both collapsed and expanded views; Row 2 holds actions (`Undo`, `Redo`), view controls (`Show`, `Loupe`, `View`, `?`), contextual controls, and the live readout.
- Tucked `Guides` (`G`), `Curve Snap` (`F`), and `Regression` (`R`) into the unified `View` menu with an active-aid dot indicator (`View *`), while preserving their direct global hotkeys.
- Made `Plot` selector, Point `Series` cluster, `Y1`/`Y2` toggle, and `Close Loop` appear contextually only when relevant.
- Refined progressive workflow highlighting: `Plot Area [1]` -> `Calibrate [2]` (subtle green border once calibrated) -> `Measure [3]` (highlighted once calibrated with no measurements) -> `Save [4]` (amber when unsaved).
- Tightened HUD density and enforced single-row `nowrap` layout with overflow safety.
- Added HUD auto-centering on window/monitor resize, relative position persistence after user drag (4 px drag threshold), strict 4-edge viewport clamping, open-menu repositioning on resize, and position reset via right-click/`Shift+dblclick` on the grab handle or `View` menu.
- Unified Row 1 placement and fixed width across collapsed and expanded views: moved `[Plot]` selector and rename right after `Plot Area [1]`, showing `undefined` before the first plot exists, and added stable `min-width` on `Calibrate [2]` and `Measure [3]`.
- Moved `?` shortcuts button to the start of Row 2 directly under the grab handle, and nested `Magnifier Loupe` (`Z`) inside the `View` menu.
- Formatted PDF overlay measurement labels into compact two-row pills (`<tspan>`) with lightweight per-plot collision avoidance.
- Updated `scrollToPlot()` so selecting or cycling to a saved plot navigates to and activates its associated Zotero annotation (`reader.navigate({ annotationKey })`).

## v1.4.1 - 2026-12-28

- Hardened child data note handling: detected tagged `zot-measure-store` notes that fail JSON parsing, refusing to overwrite them with a duplicate note and falling back to embedded annotation comments with a warning toast.
- Clamped future `updatedAt` timestamps in store notes (5-minute clock-skew allowance) so a poisoned timestamp cannot block future plot saves.
- Added strict `Number.isFinite` coordinate validation in `hydratePlotPayload()` for `scaleBar`, `xAxis`, `yAxis`, `y2Axis`, and measurement points, dropping measurements below their minimum valid point count.
- Fixed collapsed vertical `Calibrate` / `Measure` menu styling by including `.zm-cursor-menu` in light/dark CSS variable blocks and matching HUD button borders, padding, and shadow.
- Positioned the vertical `Calibrate` / `Measure` options menu to the side of the active plot area (right side when space permits, left otherwise; falls back to the toolbar button).
- Displayed `[2]` and `[3]` hotkey labels on the collapsed `Calibrate` and `Measure` buttons.
- Added unified `1`-`6` workflow hotkeys across both collapsed and expanded views: `Plot Area [1]`, `Calibrate [2]`, `Measure [3]`, `Save [4]`, `Import [5]`, and `Export [6]` (leaving `Delete Plot` unmapped to prevent accidental deletion).
- Enabled hotkeys while focus is inside the contextual `Calibrate` / `Measure` menu, with repeat-press closing/deselecting and cross-hotkey switching (also closing open popovers on `Esc` or switch).
- Preserved `[4]` in the `Save` button label across `Save [4]`, `Save* [4]`, and `Saved [4]` states, and switched `Export [6]` to the same styled vertical contextual menu beside the plot area.
- Unified `More Cal`, `Edit Calibration`, `Calibrate [2]`, `Measure [3]`, and `Export [6]` onto one shared `openActionMenu()` / `getCalibMenuItems()` system with active sub-tool labels on collapsed buttons (`Cal: ... [2]`, `Meas: ... [3]`).
- Refactored plot, series, toggle, and undo/redo action methods out of `modules/hud.js` into `modules/actions.js`, centralized `TOOL_HOTKEYS` and `TOOL_SHORT_LABELS` in `bootstrap.js`, and replaced raw unit-separator bytes in `modules/hud.js` with `\u001f` escapes.
- Added menu-scoped hotkeys inside `Calibrate` / `More Cal` (`D` Y2, `W` 4-Pt Warp, `Q` Polar, `T` Ternary, `U` Edit) and `Export` (`T`/`D`/`K` copy, `V`/`I`/`W`/`J`/`U`/`H`/`B` export), plus `[`/`]` plot cycling, `,`/`.` series cycling, and `?` shortcuts help overlay.
- Updated stale `1.4.0` fallback version string in `modules/storage-export.js` to `1.4.1`.

## v1.4.0 - 2026-12-28

- Minimal collapsed toolbar (`Plot Area`, `Calibrate`, `Measure`, `Save`, `Import`, `Export`, `Delete Plot`) with stationary vertical `Calibrate` and `Measure` menus anchored smartly near the cursor or button.
- Added `1` / `2` / `3` step hotkeys (`Plot Area`, `Calibrate` menu, `Measure` menu), right-aligned hotkey badges, `ArrowUp`/`ArrowDown`/`Enter` menu navigation, and divider separating common vs. advanced calibration tools.
- Allowed activating the Magnifier Loupe with no tool selected, with a sky-blue border and `Inspect` readout label.
- Persisted HUD position (`hudLeft`, `hudTop`) and collapsed state (`hudCollapsed`) across sessions.
- Added amber unsaved highlight (`is-dirty`) and brief green confirmation flash (`is-saved-flash`) on the `Save` button.
- Required two-click confirmation on `Delete Plot` (`Confirm?` state, 4s auto-reset, and `Esc` cancel).
- Removed associated Zotero PDF annotations and empty `ZotMeasure Data` child data notes when deleting plots, clearing `savedAreaKey` on undo so restored plots save cleanly as new annotations.

## v1.3.0 - 2026-12-28

- Reassigned hotkeys by frequency of use: `A` (Plot Area), `S` (Select), `B` (Scale Bar), `X` (Cal X), `Y` (Cal Y), `L` (Line), `O` (Polyline), `P` (Point), `N` (Angle), `C` (Circle); moved toggles to `Z` (Loupe), `F` (Curve Snap), `E` (Close Loop).
- Underlined hotkey accelerator letters on both expanded and collapsed HUD buttons.
- Fixed compact HUD width jitter with a fixed-width readout bar and reordered Row 1 to follow workflow order (separating `Del Plot` from `Save Plot`).
- Added calibration visualization (guides + labels) and angle arcs with degree labels to exported SVGs.
- Added post-placement editing for all calibration types and `Tab` / `Shift+Tab` focus trapping inside calibration and inline rename dialogs.
- Added fainter plot area outlines, tighter bounds-clamped measurement labels, and smarter scroll-to-plot navigation on dropdown swap.
- Export polish: renamed `Area/AUC` to `Area_AUC`, added plot units to Markdown/HTML/clipboard headers, added `% Calibration:` header to clipboard LaTeX, added `<title>` and endpoint dots to SVG, omitted redundant `fullComment` from JSON, and guarded empty `points-csv` exports.
- Security & cleanup: removed `Alt+Shift+M` toolbar shortcut listeners on `shutdown()` and scoped GitHub Actions `contents: write` permission to the `release` job only.
- Added standard 8-calibration x 6-measurement export test fixture, non-overlapping blank PDF, SVG contact sheet, and sample exports.

## v1.2.0 - 2026-12-28

- Switched CSV, Batch CSV, Markdown, Child Note HTML, and clipboard TSV/MD/LaTeX exports to a unified one-row-per-point schema (`Series` holds point role for shapes), preserving all vertices for angles, polylines, lines, and circles.
- Added per-vertex segment distances (`Distance`, `TotalDistance`) and interior corner angles (`AngleDeg`, `AngleRad`) for polylines.
- Kept `DeltaX`, `DeltaY`, and `AngleRad` while consolidating type-specific columns.

## v1.1.0 - 2026-12-28

- Split coordinates into separate numeric columns, separated raw numeric values from unit columns, and added Tidy Points CSV export.
- Added UTF-8 BOM and formula-injection guard to CSV exports, full single-pass `escapeLaTeX()`, batch CSV join keys (`ItemKey`, `AttachmentKey`, `Year`, `DOI`), series summary stats in Markdown/Child Note, and self-describing JSON export envelope.
- Used strict `,` delimiter for CSV annotation comments.

## v1.0.0 - 2026-12-27

- Initial release of ZotMeasure (`zot-measure@acgsci.github.io`), converted from `pdf-plot-ruler` with renamed namespaces, prefs, DOM IDs, CSS variables, self-describing JSON storage envelope (`zot-measure-store` tag), AGPLv3 license, and 48x48 / 96x96 icons.
- Escaped single quotes in `escapeHTML()`.
- Unnested common calibration tools (`Scale Bar`, `Cal X`, `Cal Y`), highlighted calibration after drawing a plot area, added contextual collapsed toolbar (default), always-visible `Save Plot` / `Del Plot`, scroll-to-plot navigation, double-click inline plot rename, concise PDF toolbar dropdown, and `Alt+Shift+M` / `M` shortcuts.
