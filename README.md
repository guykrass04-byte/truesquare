<img src="static/icons/icon-128.png" width="80" height="80" alt="TrueSquare icon">

# TrueSquare: Table to CSV, Excel & Markdown

A Chrome extension by Carpenter Apps. Copy any table on a web page as CSV, Excel-ready text, Markdown or HTML. Free, no row limits, no account, no tracking.

<a href="https://chromewebstore.google.com/detail/truesquare-table-to-csv-e/igommpdkjlafagbocihikhjmaoimijci"><img src="assets/chrome-web-store-badge.png" width="206" height="58" alt="Available in the Chrome Web Store"></a>

![TrueSquare open beside a population table, showing a preview and the Copy for Excel / Sheets button](store/screenshot-1.png)

Guides: [copy a table from a website to Excel](https://guykrass04-byte.github.io/truesquare/copy-website-table-to-excel/) and [turn a website table into Markdown](https://guykrass04-byte.github.io/truesquare/website-table-to-markdown/).

This repository holds the free core, licensed under GPL-3.0.

## What it does

- Finds every table on the page: real `<table>`s, ARIA grids built from `div`s, and list-built tables such as `ul > li > div`.
- Copies the table you pick for Excel or Google Sheets (tab-separated), or as CSV, Markdown or HTML.
- Shows a preview of the first rows before you export, with a column picker: untick columns to drop them, or use the arrows to reorder. Every copy and download follows the preview.
- Downloads CSV with a UTF-8 BOM, so Excel opens accents and non-Latin text correctly.
- Downloads a real Excel file (.xlsx) where numbers are numbers: `1,420` becomes 1420, `12.5%` becomes 0.125 and `$1,299.00` keeps its currency format. Each column's decimal separator is worked out from its own values, so `1.234,56` on a German page comes out right. Codes like `007`, phone numbers and 16-digit IDs stay text.
- Keeps values exactly as the page shows them in CSV, Markdown and HTML: `1,420` stays `1,420`.
- **Copy for Excel / Sheets** writes numbers the way your spreadsheet reads them, so a German page's `652.230` pastes as 652230 into an English Excel instead of 652.23, and an English `1,420` pastes as 1420 into a German one instead of 1,42.
- Expands merged cells, flattens lists to `a; b; c`, and can keep links as Markdown links.
- Neutralises spreadsheet formulas in CSV (`=`, `@`, and `+`/`-` that aren't numbers) so a malicious page can't plant one in your file.

## Privacy

- Permissions: `activeTab`, `scripting`, `clipboardWrite` and `storage`. Nothing runs until you click the toolbar icon, and then only on that tab.
- `storage` keeps two options and your last-used format in the browser's local extension storage. It is never synced and never sent anywhere.
- No network requests, no analytics, no remote code. The bundle is not minified, so you can read exactly what runs.
- One runtime dependency: [fflate](https://github.com/101arrowz/fflate) (MIT), used only to zip the .xlsx file.

## Develop

Requires [Bun](https://bun.sh).

```sh
bun install
bun test          # unit tests (DOM via happy-dom)
bun run typecheck
bun run build     # writes dist/
```

Load `dist/` in Chrome: open `chrome://extensions`, turn on Developer mode, click **Load unpacked**, and pick the `dist` folder.

## Layout

| Path | What |
|---|---|
| `src/core/extract.ts` | Table, ARIA grid and repeated-layout to matrix; cell text rules |
| `src/core/detect.ts` | Finds table-like structures and labels them |
| `src/core/format.ts` | CSV, TSV, Markdown and HTML output |
| `src/core/columns.ts` | Column picker model: drop and reorder columns |
| `src/core/links.ts` | "Include link URLs": URL columns for sheets, anchors for HTML |
| `src/ui/mark.ts` | Brand mark and UI icons (shared with `scripts/icons.ts`) |
| `static/help.html` | The help page the panel's "?" opens |
| `demo/index.html` | Demo page that loads the built panel (for screenshots and reviews) |
| `src/core/localise.ts` | Rewrites numbers for the reader's locale (Copy for Excel / Sheets) |
| `src/core/xlsx.ts` | .xlsx writer: number parsing, styles, shared strings, zip |
| `src/ui/overlay.ts` | The picker panel (Shadow DOM) |
| `src/content.ts` | Injected on click; toggles the panel |
| `src/background.ts` | Service worker; injects the content script |

## License

GPL-3.0-only. See `LICENSE`.
