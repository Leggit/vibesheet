# Feature roadmap

This roadmap distinguishes implemented behavior from planned work. The current app provides local browser persistence, range editing and formatting, common aggregate formulas, sorting and filtering, list validation, buffered row rendering, and bounded undo/redo. Real-time collaboration and chart rendering are not complete.

## Status legend

- `[x]` Implemented in the current app.
- `[~]` Partially implemented; usable in a limited demo or preview.
- `[ ]` Not implemented or not production-ready.

## 1. Core editing and spreadsheet behavior

- [x] Insert and delete rows and columns with configurable limits.
- [x] Resize rows and columns and freeze rows or columns.
- [x] Copy, cut, paste, fill down/right, and edit rectangular ranges.
- [x] Apply bold, italic, underline, number formats, colors, alignment, borders, and wrapping.
- [x] Sort filtered data while preserving header behavior.
- [x] Apply list validation and filter rows by exact cell values.
- [x] Undo and redo bounded workbook snapshots.
- [x] Support formula references, ranges, arithmetic, cycle detection, and basic formula errors.
- [ ] Add merged and unmerged cells, frozen panes beyond the top-left cell region, row/column grouping, and hide/show dimensions.
- [ ] Add find and replace, go-to, selection search, spell checking, and autocomplete.
- [ ] Add drag-and-drop fill handles with series detection, copy/paste of rich styles, and cross-sheet paste.
- [ ] Add range names, structured references, named formulas, array formulas, and multiple-sheet formulas.
- [ ] Add richer formula coverage: `IF`, `IFS`, `AND`, `OR`, `NOT`, `COUNTIF(S)`, `SUMIF(S)`, `VLOOKUP`, `HLOOKUP`, `XLOOKUP`, `INDEX`, `MATCH`, `TEXT`, `DATE`, and error-handling functions.
- [ ] Add formula autocomplete, references by selecting ranges, dependency inspection, and recalculation status.
- [ ] Add workbook, sheet, cell, and range-level permissions to the editing model.

## 2. Data import, export, and presentation

- [x] Import and export CSV.
- [x] Download and restore JSON workbook backups.
- [x] Open the browser print dialog for print/export PDF.
- [x] Create bar, line, and pie charts from selected ranges with validated, formula-aware source data.
- [x] Render editable charts with axes, legends, data labels, category sorting, resizing, and position editing.
- [~] Update charts when source cells change; charts currently support one source range each.
- [ ] Import and export `.xlsx` workbooks while preserving supported sheets, formulas, styles, and metadata.
- [ ] Add reusable print layouts, page setup, print areas, headers/footers, pagination preview, and PDF generation.
- [ ] Add conditional formatting, data bars, color scales, icon sets, custom formats, and formatting rules.
- [ ] Add tables, table-specific formulas, total rows, banded rows, and table filters.
- [ ] Add pivot tables, calculated fields, subtotals, and one-click summaries.
- [ ] Add images, hyperlinks, comments, notes, and rich text cells.

## 3. Sheets, navigation, and productivity

- [x] Navigate and add sheets.
- [x] Virtualize rendered rows with a buffered grid.
- [~] Provide menus, shortcut documentation, formula bar editing, and basic keyboard navigation.
- [ ] Rename, duplicate, move, delete, hide, and recolor sheets.
- [ ] Add sheet tabs for very large workbook sizes and keyboard/tab search.
- [ ] Add split panes, zoom controls, custom view definitions, and saved selection state.
- [ ] Complete touch interactions, mobile sheet navigation, and responsive dialogs/toolbars.
- [ ] Add accessible grid semantics, complete focus management, screen-reader announcements, and full keyboard operation of every action.
- [ ] Add an actionable command palette and improved shortcuts for edit, navigation, and data operations.

## 4. Durable storage and collaboration

- [x] Define a framework-independent repository contract.
- [x] Persist workbooks to browser local storage.
- [x] Synchronize local-storage and BroadcastChannel updates across tabs.
- [x] Record local workbook revisions and restore a previous revision.
- [x] Display demo identity, sharing entries, comments, presence, and a conflict-choice banner.
- [ ] Replace demo sharing and presence with authenticated users and server-backed workbook records.
- [ ] Enforce owner/editor/viewer permissions in the repository and all mutation paths.
- [ ] Implement durable revision storage with retention, labels, diffs, and authorized restore.
- [ ] Add server-side optimistic concurrency, conflict merging, and atomic save operations.
- [ ] Synchronize live presence, selections, edits, and cursor activity with per-user presence metadata.
- [ ] Add threaded comments, mentions, assigned tasks, replies, resolved history, and in-app notifications.
- [ ] Deliver external email and webhook notifications through opt-in integrations.
- [ ] Add import/export of sharing policies and audit logs for ownership and permission changes.

## 5. Reliability, recovery, and offline behavior

- [x] Show save/loading/error/offline status and retry saving.
- [~] Detect cross-tab revisions and expose a keep-local/keep-newer choice.
- [ ] Queue offline edits and merge or replay them after reconnecting without losing changes.
- [ ] Add storage quota, corruption, migration, and multi-workbook recovery flows.
- [ ] Validate repository responses and persisted schema versions with explicit migration and rollback behavior.
- [ ] Detect concurrent writes deterministically and preserve edit-level conflict resolution rather than whole-workbook overwrite.
- [ ] Add autosave health indicators, manual recovery checkpoints, and last-known-good restore.
- [ ] Add end-to-end and persistence-failure tests for load, save, offline, quota, corruption, retries, and conflicts.
- [ ] Add collaboration tests for joined users, permission changes, simultaneous edits, stale revisions, and presence expiry.
- [ ] Add browser and device matrix testing for keyboard, touch, rendering, file APIs, and storage behavior.

## 6. Performance and scalability

- [x] Buffer virtualized row rendering and maintain bounded undo/redo history.
- [ ] Optimize sparse-cell formula recalculation and avoid recalculating unchanged cells.
- [ ] Add incremental filtering, sorting, and range aggregation for large sheets.
- [ ] Add bounded worker-based parsing and recalculation for expensive formulas.
- [ ] Profile large-workbook interactions and enforce measurable limits with graceful degradation.
- [ ] Paginate or virtualize sheet tabs, revisions, comments, and long sharing lists.

## 7. Testing and release quality

- [x] Cover core formulas, workbook operations, persistence models, CSV, and chart/revision store behavior.
- [ ] Add component tests for editing, menus, dialogs, clipboard handling, validation, and chart controls.
- [ ] Add visual and accessibility regression tests for grid, toolbar, dialogs, and mobile layouts.
- [ ] Add end-to-end tests for every file flow and cross-tab synchronization.
- [ ] Document supported browsers, storage limitations, formula compatibility, and import/export data-loss rules.
- [ ] Define release quality gates for build, tests, accessibility, performance, and browser compatibility.

## Implementation principles

- Keep workbook rules, formulas, imports, exports, and transformations in framework-independent domain code.
- Keep UI components thin; use the workbook store as the command boundary.
- Keep persistence behind `WorkbookRepository` and isolate transport details from UI components.
- Extend the stored workbook with explicit schema versions and migrations before adding server or collaboration fields.
- Make collaboration changes behind a documented consistency model with tests for stale writes and conflict recovery.
