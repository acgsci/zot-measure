# Changelog

All notable changes to ZotMeasure are documented in this file.

## v1.5.1 - 2026-12-29

- Combined the separate drag handle and collapse/expand button into a single unified toolbar handle button aligned above `?` on Row 2: click (or `M`) toggles collapse/expand, drag (`>= 4 px`) repositions, and right-click or `Shift+click` recenters.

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
