# TrueSquare (Table Exporter): product spec (LOCKED 2026-12-01)

Status: LOCKED by Reuben 2026-12-01 (drafted 2026-11-30). No code yet. Goal G6 · Project PR3 · Strategy S3.
Evidence: `~/projects/store-mining/data/table-capture-findings.md` (all 360 Table Capture reviews, 62 at 1-3★).
Store title: **TrueSquare: Table to CSV, Excel & Markdown** (LOCKED 2026-12-01, 42 chars). Brand word "TrueSquare" = a carpenter's square, accurate output. "Free, no row limits" goes in the 132-char summary, not the title. Store name-clash check for "TrueSquare" still pending.
Publisher: **Carpenter Apps** (LOCKED 2026-12-01). Public brand on the Chrome Web Store and the publisher page; Dodo KYC, PAN and bank stay in Reuben's legal name. carpenterapps.com and carpentryapps.com were unregistered on 2026-12-01 (registry RDAP). Trademark search not done yet.

## The one-line pitch

Copy or download any web table as CSV, Excel, Markdown or Google Sheets. Free, no row limit, no account, no tracking.

## Who it's for

People who hit Table Capture's paywall or row cap mid-task: analysts, students, ops and finance staff, developers pasting tables into docs or Markdown. They search the store for "table to csv" after being blocked, which means they arrive already annoyed and ready to switch.

## Free core (never paywalled)

Each line answers a review complaint.

| Feature | Fixes |
|---|---|
| Detect every table on the page, including div/ARIA grids and list-built tables | "table not detected", "ul > li > div" tables, wrong table picked |
| Highlight-on-hover picker plus a list of all tables found, with no page scroll jump | wrong table selected, scroll jumps to top |
| Copy as TSV (pastes cleanly into Excel/Sheets), CSV, Markdown, HTML | "Markdown copy behind subscription", columns merged on paste |
| Download CSV and .xlsx, **no row cap** | CSV download paywalled, 153/250-row caps |
| Preview grid before export, with a column picker (drop or reorder columns) | "copy a column subset", no way to check output |
| Correct values: locale-aware numbers (1,420 stays 1420), keep links as text or Markdown links, flatten lists sensibly, expand merged cells | 1,420 → 1,42; links stripped; lists mangled; merged cells lost |
| Works on large tables (tested at 10,000+ rows) without freezing | out of memory, slow on big tables |
| Clear 3-step onboarding shown on first click | "no instructions" |

## Paid upgrade (one-time purchase, not a subscription)

Reviewers asked for one-time pricing explicitly. Suggested price: about $9-15 one-time (to test; see open questions).
- **Multi-page capture:** follow "next" buttons or pagination and merge pages into one export (Table Capture's paid version of this is reported broken).
- **All tables at once:** export every table on a page into one .xlsx with a tab each.
- **Push to Google Sheets:** a new sheet or append to an existing one.
- **Saved column/format presets per site** for repeat exports.
- Same no-tracking rule applies to paid users.

## Trust rules (these become the listing's selling point)

- Permissions: `activeTab`, `scripting`, `clipboardWrite` and `storage` (local options only; see Stack). No "read your browsing history", no all-sites access, nothing running until the icon is clicked.
- No analytics, no remote code, no network calls in the free core. Google Sheets push (paid) is the only network feature, and it's opt-in.
- Open-source the free core so anyone can check it (a direct answer to the "spyware" reviews on Table Capture and the 2026 JSON Formatter scandal).

## Out of scope (for now)

Scraping that needs a login, scheduled or automatic scraping, servers or user accounts, AI features (your constraint: no chatbot wrappers), Firefox/Edge ports.

## Build plan (weekend-sized)

1. **Day 1:** table detection (real tables and div grids), picker UI, copy as TSV/CSV/Markdown, CSV download, value cleanup.
2. **Day 2:** preview plus column picker, .xlsx export (a client-side library), large-table test, listing assets, submit to the store.
3. **Later:** the paid features, after the free version has users and reviews.

## Store listing angle (draft copy, no em-dashes)

> **Copy any table. Free. No limits.**
> Export web tables to CSV, Excel, Markdown or Google Sheets in one click. No row cap, no account, no subscription. Numbers come out right, links are kept, and nothing is tracked. It only runs when you click it.

## Open questions for Reuben

1. **Payments from India:** ANSWERED 2026-12-01: Dodo Payments (Polar as backup). See PAYMENTS.md.
2. **Price:** ANSWERED 2026-12-01: $12 one-time.
3. **Name:** ANSWERED 2026-12-01: "TrueSquare: Table to CSV, Excel & Markdown" (see header).
4. **Open-source the free core:** ANSWERED 2026-12-01: yes. Paid features (multi-page, Sheets push, presets) stay closed. License: GPL-3.0 (LOCKED 2026-12-01).
5. **Ship order:** ANSWERED 2026-12-01 (LOCKED): free core first; paid features (and Dodo setup) after it has users.

## Stack (decided 2026-12-01)

- Chrome Manifest V3. Permissions: `activeTab`, `scripting`, `clipboardWrite`, `storage`. Downloads use a Blob link from the content script, so the `downloads` permission is dropped (one fewer permission than planned). `storage` added by Reuben 2026-12-04 (Impeccable critique F27, "fix all 29"): `chrome.storage.local` only, holding two options and the last-used format; never synced, never sent.
- Plain TypeScript, no UI framework. The picker UI lives in a Shadow DOM so page CSS can't break it.
- Bun bundles (`bun run build` → `dist/`) and tests (`bun test`, DOM via happy-dom). Node 18 on this machine is too old for most modern tooling, and Bun avoids that.
- Zero runtime dependencies on Day 1. The .xlsx writer (Day 2) is the first library to pick.
- Values are exported exactly as displayed on the page (never re-parsed), which is how "1,420" stays "1,420", for CSV, Markdown and HTML. Number parsing happens in two places: the .xlsx download (real numeric cells) and, changed by Reuben 2026-12-04 after the manual test, **Copy for Excel / Sheets**, which rewrites numbers it can read with certainty into the reader's browser locale with no thousands separators. Reason: a German page's "652.230" pasted into an English Excel became 652.23 (the Table Capture "1,420 → 1,42" bug in reverse). Ambiguous columns, codes and dates stay as displayed.
