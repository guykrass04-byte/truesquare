# Chrome Web Store listing: TrueSquare (draft, 2026-12-13)

Status: LOCKED by Reuben 2026-12-20 (store listing copy; "Who it's for" and "Who should look elsewhere" added with his approval the same day). No em-dashes anywhere in store copy.

## Store listing tab

**Name** (from manifest): TrueSquare: Table to CSV, Excel & Markdown

**Summary** (from manifest `description`, max 132 chars):
Copy any web table to Excel, CSV or Markdown with the numbers kept right. Free, no row limits, no tracking.

**Category:** Productivity (pick the closest tools/workflow sub-category the dashboard offers)

**Language:** English

**Description:**

Copy any table. Free. No limits.

TrueSquare copies or downloads tables from almost any web page as Excel, CSV, Markdown or HTML. No row cap, no account, no subscription. Click the icon, pick a table, and you're done.

WHAT IT DOES
• Finds every table on the page, including grids built from divs and lists that other tools miss.
• Copy for Excel or Google Sheets: pastes straight into your spreadsheet, with numbers in your own format.
• Copy as CSV, Markdown or HTML.
• Download a real Excel file (.xlsx) where numbers are numbers, or a CSV that opens cleanly in Excel.
• Preview the rows first, then untick or reorder columns. Every copy and download follows your choices.
• Light and dark mode. Keyboard shortcut: Alt+Shift+E.

NUMBERS COME OUT RIGHT
• "1,420" becomes 1420 in Excel, not 1.42.
• German and other European number formats are read correctly, column by column.
• Percentages and currency stay usable. Codes like 007 and long IDs stay as text.

HONEST ABOUT WHAT YOU GET
• On a paged table (like "Showing 1 to 10 of 57"), TrueSquare tells you only that page is included, instead of letting you think you got everything.
• Merged cells are expanded, lists are flattened, and links can be kept as Markdown links or URL columns.
• Formulas hidden in a page are neutralised in CSV and Copy for Excel, so a page can't plant one in your spreadsheet.

PRIVATE BY DESIGN
• Runs only when you click it, and only on that tab.
• No network requests, no analytics, no tracking, no account.
• Remembers three settings on your device and nothing else.

WHO IT'S FOR
• Anyone who copies tables from websites into Excel or Google Sheets and is tired of fixing the numbers afterwards.
• Analysts, researchers, students and journalists pulling data from reports, Wikipedia, stats sites and dashboards.
• Developers and writers who need a table as Markdown for docs, READMEs or notes.

WHO SHOULD LOOK ELSEWHERE
• You need every page of a paged table in one go. TrueSquare takes the page you're on.
• You need scheduled or automatic scraping across many pages or sites.
• Your table is inside a PDF, an image, or a Google Sheets file.

The core is free forever, with no row limit.

## Graphic assets

| Asset | File | Size |
|---|---|---|
| Store icon | `static/icons/icon-128.png` | 128×128 |
| Screenshot 1 | `store/screenshot-1.png` (panel on a reference table) | 1280×800 |
| Screenshot 2 | `store/screenshot-2.png` (column picker) | 1280×800 |
| Screenshot 3 | `store/screenshot-3.png` (paged-table warning) | 1280×800 |
| Screenshot 4 | `store/screenshot-4.png` (dark mode, privacy) | 1280×800 |
| Small promo tile | `store/promo-440x280.png` | 440×280 |

Regenerate all of them with `bun run build && bash store/render.sh`.

## Privacy practices tab

**Single purpose:**
Copy or download a table from the current web page as a spreadsheet, CSV, Markdown or HTML.

**Permission justifications:**
- `activeTab`: Reads the tables on the tab the user clicked the toolbar icon on, only at that moment, so they can be shown and exported.
- `scripting`: Injects the TrueSquare panel into that tab after the user clicks the icon. Nothing runs before the click.
- `clipboardWrite`: Copies the table the user chose to the clipboard when they press a Copy button.
- `storage`: Saves three settings (two checkboxes and the last-used export format) in chrome.storage.local on the user's device. No table contents, URLs or browsing data are stored.

**Remote code:** No, I am not using remote code. All code ships in the package.

**Data usage:** tick none of the data categories. TrueSquare collects no user data.

**Certifications** (tick all three):
- I do not sell or transfer user data to third parties, outside of the approved use cases.
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- I do not use or transfer user data to determine creditworthiness or for lending purposes.

**Privacy policy URL:** https://github.com/guykrass04-byte/truesquare/blob/main/PRIVACY.md (for now; may move to privacypolgen later).

## Distribution tab

- **Visibility:** Public
- **Regions:** All regions
- **Pricing:** Free

## Package

`bun run build && python3 -m zipfile -c truesquare-0.1.1.zip dist/.` (`zip` isn't installed here; the zip is git-ignored). `manifest.json` must sit at the zip's root. Upload that zip.
