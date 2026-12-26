# Vibesheet

As a full stack developer, I have long been in awe of feature rich and highly complex web based applications like Google Sheets, and have often wondered what the code for these applications might look like. For a long time all I could do was imagine how developers might have approached such huge tasks, but hearing about AI being used to copy behemoth applications like the Adobe suite inspired me to try my own bit of copycatting - and now here is my very own spreadsheet application: _Vibesheet_.

Does it have feature parity with Excel and Google Sheets? Absolutely not. Is it full of bugs and half completed functionality? Yes. Did it only take a few prompts and a couple of hours to build? Also yes.

![alt text](readme-image.png)

## Tech stack at a glance

An Angular 21 and TypeScript spreadsheet UI structured as a small feature-oriented application. It demonstrates standalone components, signal-based state, a pure formula domain, virtualized rows, undo/redo, and dependency-injected persistence.

## Run locally

Use Node.js 24 LTS or 26+, then:

```sh
npm install
npm start
```

Open [http://localhost:4200](http://localhost:4200). Workbook data is saved in this browser's local storage.

```sh
npm test
npm run build
```

## Deploy to GitHub Pages

The `main` branch is deployed automatically with GitHub Actions. In the GitHub repository, open **Settings → Pages** and set the build and deployment source to **GitHub Actions**. After the workflow completes, the app is available at [https://leggit.github.io/vibesheet/](https://leggit.github.io/vibesheet/).

The Pages build uses `/vibesheet/` as its base path, so Angular assets load correctly from this project site's URL.

## Architecture

- `src/app/features/` contains UI features: the workbook page composes smaller header, toolbar, formula-bar, grid, tabs, and status components.
- `src/app/core/state/workbook-store.ts` keeps the UI-facing command API and coordinates workbook state, history, and persistence. Cell formatting, clipboard, and sheet commands live in focused collaborators; `workbook-selection-state.ts` owns selection and edit-draft state, and `workbook-history.ts` owns bounded undo/redo snapshots.
- `src/app/domain/` contains framework-independent cell-reference, seed-data, formula, and workbook transformation logic.
- Grid keyboard, selection, and resize interactions are isolated from the grid layout component. Chart cards own chart interaction, while chart-view calculation and the settings dialog are separate feature modules.
- `src/app/core/data-access/` defines the repository contract, local-storage adapter, and debounced persistence coordinator. Replace the provider in `app.config.ts` with a server implementation without making UI components depend on transport details.
- `src/app/app.routes.ts` lazy-loads the workbook feature; Angular strict template checking is enabled.

The grid renders only a buffered window of rows while maintaining the sheet scroll extent. Rows and columns can be inserted, deleted, resized, and frozen. Range selection supports copy, cut, paste, fill, and formatting; the toolbar also provides list validation, sorting, and filters. Formulas support arithmetic, parentheses, and `SUM`, `AVERAGE`, `MIN`, `MAX`, and `COUNT` over cell references and ranges.

Select a range by dragging across cells or holding Shift while navigating with the arrow keys. The grid supports Ctrl/Cmd+C/X/V for clipboard actions, Ctrl+D/R to fill down/right, and Ctrl+Z/Y for undo/redo. Filters use the first row as headers; sort operations preserve that header row. List validation is configured from the toolbar for the current cell or selection.

Presence and sharing are local demos. Charts render from sheet ranges, but there is no server-backed multi-user synchronization, production permission enforcement, or durable cross-device version history. See [ROADMAP.md](ROADMAP.md) for implemented and planned work.
