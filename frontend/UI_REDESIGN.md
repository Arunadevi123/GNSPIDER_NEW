# GNSpider 2.0 — UI redesign notes

## Run it
```bash
cd frontend
npm install        # required once: adds the bundled Plus Jakarta Sans font
npm run dev        # http://localhost:5173 (API proxied to :8081)
npm run build      # type-check + production build (now passes with 0 errors)
```

## What changed
- **Login**: role dropdown removed. Users sign in with Employee ID + password only; the
  backend already returns the role. Adds caps-lock warning, show/hide password,
  "remember my Employee ID", a loading/success state, a help dialog, and a reset-password
  dialog with a strength meter.
- **Light / dark mode**: toggle on the login page, in the header, and in the profile menu
  (Light / Dark / Auto). The choice is saved and applied before first paint (no flash).
- **Shell**: one sidebar for every role (including the EMP001 legacy admin menu) with
  quick filter, auto-expanding groups, active indicators, a collapsible icon mode
  (remembered), and a user card with logout. The header has breadcrumbs, a
  **Ctrl/⌘ + K** page search, notifications, and a profile menu.
- **Dashboard**: greeting hero with live clock, DSR alerts, colour-coded quick-access
  tiles, a month calendar, and "Recently visited" pages.
- **All other pages**: hard-coded colours were converted to theme variables
  (`src/styles/global.css`), so every page works in both themes. Tables, inputs and
  buttons share one modern style.
- **Fixes**: props removed in MUI v9 (`inputProps`, `InputProps`, `PaperProps`, Stack
  `alignItems`, and so on) were migrated, which fixes ignored labels and broken
  alignment. Leave Summary now shows its rows (missing hook dependency).

## Version 2 — AI-style redesign
- **Look:** an aurora palette (indigo to violet to cyan), glass surfaces, animated gradient text,
  glowing borders, and a cursor spotlight on cards. Light and dark both use it.
- **Login:** an interactive particle field that reacts to the mouse, a 3D tilting
  sign-in card, a typewriter headline, a live activity stack, a magnetic sign-in button, and
  a celebration burst on success.
- **Sidebar (new layout):** a dark icon rail (home, search, menu toggle, pinned pages,
  theme, account) next to a glass menu panel (filter, Pinned section, workspace menu).
  Hover any menu item to pin it.
- **One-click page toolbar (every page):** refresh, export the table to CSV (Excel), print,
  pin to quick bar, and focus mode.
- **Command palette (Ctrl/⌘ + K):** searches pages and runs actions.
- **Automatic status pills:** table cells reading Approved / Pending / Rejected (and similar words)
  are colour-coded on every page.

## Version 4 — smart dashboard (no chatbot)
The chat assistant has been removed. The dashboard is now a "smart" bento layout built from live data:
- **Today's brief:** clickable chips generated from your data (DSRs to review, leave waiting,
  who is out today, the next holiday), plus a workday-progress ring.
- **Leave requests donut:** approved, pending and rejected, with percentages. Hover to inspect.
- **Launchpad:** your modules as app icons. Right-click an icon to pin it.
- **Smart insights:** auto-generated cards (pending DSRs, the oldest pending leave, people on leave today,
  an upcoming holiday, the busiest leave month), each with a one-click action.
- **Leave trend:** bars for the last 6 months. **Calendar:** marks holidays. **Pinned / Recently visited.**

## Version 3 — redesigned module pages
A shared page kit (`src/components/ui/`) now powers the module pages:
- **PageHeader**: an icon, a short title and a one-line description in place of the old cyan bars.
- **DataTable**: click-to-filter stat cards, instant search (press `/`), filter chips with counts,
  a date-range picker with presets, sortable columns, a column picker (secondary columns are hidden by default
  to keep pages clean), table/card views (automatic on phones), compact mode, a slide-in **detail panel**
  for every row, copy details, CSV export, and modern pagination.
- **StatusChip / NameCell**: coloured status pills and avatar initials.
- **FormDialog**: one consistent add/edit dialog.

Rebuilt pages: Leave Summary, WFH Summary, Leave & LOP (paid vs LOP bars), Leave balances (meters),
Overall leave (year heat-map), Credit leaves and Edit leaves (edit/delete in a dialog), Holiday calendar
(next-holiday countdown and month cards, loads automatically, remembers your region), Ticket Summary,
Help Desk, Attendance, Attendance Summary/Master/Daily tracker, Announcements (card board with
save state), PMS (4-step pipeline), PMS report, Recruitment report (clickable funnel), Job opportunities,
Resource requests, Referrals, Interview process/feedback, Selected candidates, and Release notes.
Each page keeps its original data source and logic.

## Theming
Colours live in `src/styles/global.css` as `--gn-*` CSS variables, with one block for
light and one for dark. Change `--gn-primary` and `--gn-gradient` to re-brand.
