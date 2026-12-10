# CIMS Frontend — Contract & Import Management System

A single-page web application for managing the full import trade chain of a commodity business:
**Sales Contract → Proforma Invoice (PI / SPI) → Letter of Credit (LC) → Shipment (vessel, BL, CI, documents) → Reports**,
with role- and module-based permissions and per-contract user assignment.

All data comes from the backend in `../cims-backend` (REST API, PostgreSQL). See
[Services and backend](#services-and-backend).

---

## Table of contents
1. [Quick start](#quick-start)
2. [Technical specification](#technical-specification)
3. [Project structure](#project-structure)
4. [Architecture](#architecture)
5. [Design system (theme, fonts, colours)](#design-system)
6. [Forms & validation](#forms--validation)
7. [Data grid](#data-grid)
8. [File handling](#file-handling)
9. [Authentication, roles & permissions](#authentication-roles--permissions)
10. [Application features](#application-features)
11. [Business rules](#business-rules)
12. [Master data](#master-data)
13. [Services and backend](#services-and-backend)
14. [Adding a new module](#adding-a-new-module)

---

## Quick start
```bash
cp .env.example .env   # VITE_API_URL = address of the backend
npm install
npm run dev       # http://localhost:5173
npm run build     # production build -> dist/
npm run preview   # serve the production build
npm run lint      # ESLint
```
Start the backend first (see `../cims-backend/README.md`). Sign in with a user of its database.

---

## Technical specification

### Core stack
| Area | Technology | Version |
|------|-----------|---------|
| Language | JavaScript (ES2022, ES modules, JSX) — no TypeScript | — |
| UI library | React (StrictMode) | ^18.3.1 |
| Build tool / dev server | Vite + `@vitejs/plugin-react` | ^5.4.11 / ^4.3.3 |
| Routing | React Router (`createBrowserRouter`, lazy routes) | ^6.28.0 |
| Component library | MUI (Material UI) + Emotion | ^6.1.7 / ^11.13 |
| Icons | `@mui/icons-material` (Outlined set) | ^6.1.7 |
| Data grid | AG Grid Community + `ag-grid-react` (Quartz theme) | ^32.3.3 |
| Forms | React Hook Form | ^7.53.2 |
| Validation | Zod + `@hookform/resolvers` | ^3.23.8 / ^3.9.1 |
| Server-state / caching | TanStack Query | ^5.59.20 |
| Client state | Zustand (with `persist` middleware) | ^5.0.1 |
| Notifications | notistack (snackbars) | ^3.0.1 |
| Dates | Day.js | ^1.11.13 |
| Printing | react-to-print + print CSS | ^3.0.2 |
| Font | Inter via `@fontsource/inter` (weights 400/500/600/700) | ^5.1.0 |
| Linting | ESLint 9 (flat config) + react-hooks, react-refresh plugins | ^9.14.0 |

### Tooling & configuration
- **Path alias:** `@` → `src/` (configured in `vite.config.js` and `jsconfig.json`), e.g. `import X from '@/components/DataGrid'`.
- **Dev server:** port `5173`. **Build:** `chunkSizeWarningLimit: 1500`.
- **Code splitting:** every page is loaded with `React.lazy` + `Suspense` (linear progress fallback) in `src/app/router.jsx`.
- **Entry:** `src/main.jsx` imports fonts, AG Grid CSS, theme CSS and renders `<App />`.
- **Page title / favicon:** `index.html` (`CIMS — Contract & Import Management`, `public/favicon.svg`).
- **Browser APIs used:** `fetch`, `sessionStorage` (sign-in), `localStorage` (theme), `matchMedia` (initial dark-mode), `window.print`.

### Typography
- **Font family:** `"Inter", "Segoe UI", Roboto, Helvetica, Arial, sans-serif` (self-hosted through Fontsource, no CDN).
- **Weights loaded:** 400, 500, 600, 700.
- **MUI typography overrides:**
  - `h4` — 700, letter-spacing −0.02em · `h5` — 700, −0.01em · `h6` — 650
  - `subtitle1/2` — 600 · `button` — 600, **no uppercase** (`textTransform: none`) · `overline` — 700, +0.08em
- **AG Grid:** Inter, 13 px, row height 44 px, header height 44 px.
- Card titles 1 rem / 650; card sub-headers 0.8 rem; checklist file chip labels 12 px.

### Colour palette (`src/theme/theme.js`)
| Token | Light | Dark |
|-------|-------|------|
| Primary (navy) | `#0B2545` (light `#1B3A66`, dark `#06172C`) | `#5B8DEF` (light `#86AAF3`, dark `#3D6CCB`) |
| Secondary (teal) | `#13A89E` (dark `#0E8178`) | same |
| Success / Warning / Error / Info | `#1E9E5A` / `#E69A1A` / `#D64545` / `#2F80ED` | same |
| Background default / paper | `#F3F6FA` / `#FFFFFF` | `#0D1421` / `#141D2E` |
| Text primary / secondary | `#16233A` / `#5B6B82` | `#E6EBF2` / `#9AA7BA` |
| Divider | `rgba(11,37,69,0.10)` | `rgba(255,255,255,0.08)` |

Brand constants: navy `#0B2545`, navy-light `#1B3A66`, teal `#13A89E`, teal-dark `#0E8178`.

### Component styling defaults
- **Shape:** border radius 10 px; buttons 8 px, no elevation, 16 px horizontal padding; dialogs 14 px.
- **Cards:** flat (elevation 0) with 1 px divider border and a soft shadow; header padding 16×20 px with bottom border; content padding 20 px.
- **Inputs:** `TextField` and `FormControl` default to `size="small"` and `fullWidth`; outlined input background white (light) / 2 % white (dark); disabled background `#F5F7FA` (light); required asterisk is red.
- **Tables:** header cells weight 650 with tinted background.
- **Navigation:** selected item gets a teal tint (16 % alpha) with rounded 8 px item shape.
- **Scrollbars:** 8 px, rounded thumb.
- **Tooltips:** always with arrow.
- **Dark / light mode:** toggle in the header; initial value from `prefers-color-scheme`; persisted (`cims:ui`) together with the drawer collapsed state.
- **Responsive:** collapsible left drawer on desktop, temporary (slide-over) drawer on mobile; form grids use a responsive column layout (`FormGrid` / `Span`).
- **Print:** `src/theme/print.css` hides app chrome (`.no-print`, app bar, nav, footer) and forces exact colours so reports print cleanly.

---

## Project structure
```
src/
  main.jsx            entry: fonts, CSS, render
  app/                App (providers) and router (lazy routes, guards)
  layouts/            AppLayout (header, collapsible drawer, footer), navConfig (menu tree)
  components/         DataGrid (AG Grid wrapper), form/RHFFields + zodHelpers, FileUploader,
                      ConfirmProvider, PageHeader, Common (SectionCard, DetailGrid, StatusChip…),
                      States (empty / error / skeleton), QtySummaryBar, Can
  features/
    auth/             LoginPage, route guards
    dashboard/        DashboardPage (KPIs, expiring LCs, pending qty)
    contracts/        list / form / view + Zod schema
    pi/               PI + SPI list / form / view + schema
    lc/               LC list / form / view, contract-level LC view, amendments, schema
    shipments/        list / form / view, DocumentChecklist, schema
    reports/          VesselReportPage, VesselDetailPage
    assignments/      contract assignment dialog, ownership banner, "not assigned" state
    users/            UserListPage, UserFormDialog, PermissionGrid, PermissionsDialog
    settings/         Master-data pages (finance & banking, shipment, document types, organizations)
    misc/             NotFoundPage, RouteError
  hooks/              useApi (TanStack Query hooks), useSubmit, useUnsavedChanges
  services/
    api/              single entry point used by the whole UI
    http/             calls to the backend, one file for each module
    fileStore.js      upload, preview and download of files
  store/              authStore, uiStore (Zustand)
  theme/              theme.js (MUI), agGridTheme.css, print.css
  utils/              calc (business rules), format, constants, permissions
```

---

## Architecture
- **Layering:** `Page → hook (useApi) → services/api → services/http → backend`. The http services turn the answers into the shape the pages use.
- **Server state:** TanStack Query hooks per entity (`contractHooks`, `piHooks`, `lcHooks`, `shipmentHooks`, `userHooks`, `assignmentHooks`, `useLookups`, `useVesselReport`, `useVesselDetail`) — list / detail / create / update / delete with automatic cache invalidation.
- **Client state:** Zustand — `authStore` (session user, permissions, `useCan()`), `uiStore` (theme, drawer; persisted).
- **Routing:** `createBrowserRouter`; `ProtectedRoute` (needs login), `GuestRoute` (login only when signed out), `RoleGuard` (role list), `PermissionGuard` (module + action). A `crud()` helper builds `list`, `:id`, `new`, `:id/edit` routes with the right action guard (`view` / `create` / `edit`). Unknown URLs render `NotFoundPage`; route errors render `RouteError`.
- **Navigation:** a declarative tree in `layouts/navConfig.jsx`; items bind to a permission `module`/`action` or to `roles`, and are hidden automatically when the user lacks access.
- **UX helpers:** `useUnsavedChanges` (leave-page guard on dirty forms), `useSubmit` (maps server/API errors onto form fields), `ConfirmProvider` (promise-based confirm dialogs), notistack snackbars, loading skeletons, empty and error states with retry.

---

## Design system
Reusable building blocks (use these instead of ad-hoc markup):

| Component | Purpose |
|-----------|---------|
| `PageHeader` | Title, subtitle, breadcrumbs and action buttons |
| `SectionCard` | Titled card section with optional icon / action |
| `DetailGrid` / `ReadOnlyField` | Label–value layout for view pages |
| `FormGrid` / `Span` | Responsive N-column form layout, with column spanning |
| `StatusChip` | Coloured chip for statuses (Active, Closed, Expired, vessel statuses…) |
| `EmptyState`, `ErrorState`, `FormSkeleton` | Standard empty / error / loading states |
| `QtySummaryBar` | Progress bar showing allocated vs contract qty with tolerance |
| `Can` | Render children only when the user has a permission |
| `DataGrid` | Standard list grid (see below) |
| `FileUploader` / `FileList` | Attachments with preview and download |

---

## Forms & validation
- **Form engine:** React Hook Form with `FormProvider`; **schema validation:** Zod through `zodResolver`. Each feature keeps its schema in `schema.js` next to its form (`contracts`, `pi`, `lc`, `shipments`).
- **Field components (`components/form/RHFFields.jsx`):**
  - `RHFText` — text, number, date and select (pass `options`). Number inputs disable mouse-wheel changes, accept decimals, minimum 0. Date inputs always shrink the label. Supports start/end adornments and helper text.
  - `RHFAutocomplete` — searchable select storing only the value; optional `onCreate` shows an *Add "…"* entry to create a master-data value inline (used for sellers, ports).
- **Zod helpers (`zodHelpers.js`):** `reqStr`, `optStr`, `reqNum` (positive, number-coerced), `optNum` (non-negative), `reqDate`, `optDate`, `fileList` (array of file metadata). Empty inputs become `undefined` so “required” errors fire correctly.
- **Cross-field rules (`superRefine`):** e.g. shipment *To* ≥ *From*, LC expiry after issue date, per container qty required for packaging that needs it (set in Master Data), duplicate SPI numbers, same SPI used twice in an LC, BL qty ≥ duty-paid / discharge-permission qty.
- **Normalisation:** commodity and vessel names are upper-cased on submit; IMO number must be exactly 7 digits.
- **Behaviour:** inline error messages under each field, required asterisks in red, unsaved-changes prompt, error mapping from the API, double-submit protection.
- **Date format:** stored as ISO `YYYY-MM-DD`, displayed as `DD-MMM-YYYY` (`utils/format.js`). Quantities and money are formatted through `fmtQty` / `fmtMoney`.

### Form field reference
**Sales Contract** — Contract No, Contract Date, Buyer (master), Seller (master, add inline), Incoterms, Tolerance %, Commodity, Origin, Country (master, optional), Transportation Method (master, optional), Total Qty, Unit (master), Unit Price, Currency, Packaging (master), Per-container Qty (when the packaging needs it), Shipment From/To, Status (Active/Closed), Remarks, Documents. *Total price = qty × unit price (auto).*

**PI / SPI** — Sales Contract, PI No, PI Date, PI Validity, PI Unit Price, Port of Loading, Port of Discharge, PI documents; repeating SPI rows (SPI No, Qty; amount auto-calculated). Live total-vs-contract bar with tolerance.

**Letter of Credit** — LC Type (Sight / Upas), Payment Duration (days, required for Upas), Bank, Sales Contract; repeating LC rows: SPI, LC No, Issue Date, Expiry Date, LC Done Qty, LC Amount (auto), Currency (from the contract, read-only), Insurance Cover Note No, Insurance Company, LC documents, **amendments** (date, new value, reasons, new shipment date, new expiry date, charge, remarks, optional file).

**Shipment** — Vessel Name, Vessel Type, IMO No, Flag, Shipper, Consignee, Notify Party, Port of Registry, Load Port, Hold/Hatch, Demurrage Rate, Vessel Status, ETA, ETC, Sailing Date; **document checklist** (Document type + file(s)); repeating contract blocks: Contract, Discharge Against (LOI / OBL) with status, Duty-paid Qty, Discharge-permission Qty, Import Permit Qty, Remarks, and per-SPI **BL** (No, Date, Qty) and **CI** (No, Date, Amount).

**User** — User Name, User ID, Password, Role, Active switch, module × action permission checkboxes.

---

## Data grid
`components/DataGrid.jsx` wraps **AG Grid Community (Quartz theme)** and is used for every list and the vessel report:
- Quick search box, per-column filters, sorting, pagination.
- **CSV export** (`exportFileName`).
- Audit columns (Created By / At, Updated By / At) through `auditCols()`; the PI and LC lists show the same in their own tables.
- Pinned **Actions** column — View / Edit / Delete (Delete asks for confirmation). Edit/Delete are hidden for rows flagged `canModify: false`.
- Helper column builders `numCol`, `dateCol`; pinned bottom **total rows**.
- Theme-aware (light/dark) via `agGridTheme.css` — teal accents (`#13A89E`), row hover tint, zebra rows.
- Empty state and loading overlay built in.

---

## File handling
- Accepted types: `.pdf .jpg .jpeg .png .doc .docx .xls .xlsx`; maximum **20 MB** per file (`DOC_ACCEPT`, `MAX_FILE_MB`).
- Files are saved on the server as soon as they are picked; the record keeps the metadata (`id, name, size, type, uploadedAt`). `services/fileStore.js`: `saveFile`, `openFile`, `downloadFile`.
- Components: `FileUploader` (drag/click upload with progress), `FileList` (preview / download / remove), and shipment `DocumentChecklist` (one row per document type, attach button, file chips, uploaded-count summary).

---

## Authentication, roles & permissions
- **Roles:** `SYSTEM_ADMIN`, `ADMIN`, `USER`.
- **Login:** User ID + password, checked by the server; the session token is kept in `authStore` (`sessionStorage`).
- **Permission registry (`utils/permissions.js`)** — single source of truth. Modules: Sales Contract, PI, LC, Shipment, Reports (view only), Master Data. Actions: **view, create, edit, delete**. Create/Edit/Delete imply View. Stored as `permissions: { [module]: { view, create, edit, delete } }`.
- System Administrator always has full access; others need explicit grants. The Dashboard is open to every signed-in user.
- Enforced in **menus** (hidden items), **routes** (`PermissionGuard`/`RoleGuard`), **buttons** (`Can`, `useCan`) and, for real, on the **server**.
- **Contract assignment:** see [Business rules](#business-rules).

---

## Application features

### Dashboard
KPI cards (contracts, LCs, shipments, pending LC quantity), list of **LC expiring within 15 days**, pending-quantity overview, quick-action buttons, vessels by status and upcoming arrivals. Cards are clickable shortcuts to their lists.

### Sales Contract
- Create / edit / view / delete contracts with commodity, quantity, price (auto total), tolerance, packaging, shipment window, status and documents.
- Buyer and seller chosen from master data (sellers can be added inline).
- Contract list grid with search, filters, CSV export; view page with information, commodity & price, documents and ownership (assigned user).
- Delete also removes the contract's PI, SPIs, LCs, BL/CI data and its part of any shipment, after a warning.

### Proforma Invoice (PI / SPI)
- One PI per contract; multiple SPIs (number + quantity, amount auto-calculated). SPI numbers are unique across all PIs.
- Live **SPI total vs contract quantity** bar honouring the configurable tolerance.
- PI documents; list / view / edit / delete; delete blocked when an SPI has an LC.

### Letter of Credit
- Open one or several LCs per contract against its SPIs, with bank, type (Sight/Upas), payment duration, issue / expiry, done qty, amount, insurance cover note, insurance company and documents. Currency always follows the contract.
- **Amendments** with date, new value, reasons, new shipment / expiry date, charge, remarks and an optional file; latest value is the effective LC value, latest new expiry date is the current expiry.
- Derived status from the current expiry date: **Active / Expiring (≤ 15 days) / Expired**.
- LC pending quantity per contract; contract-level LC view (`/lc/contract/:id`); detail view with amendment history.
- Quantity and amount checks against SPI **plus contract tolerance**.
- Shipment can be created straight from the LC / contract detail view.

### Shipment
- Vessel particulars (name, type, IMO, flag, registry, hold/hatch, demurrage rate, status) and voyage dates (ETA, ETC, sailing date).
- One vessel carries many contracts; per contract: Discharge Against **LOI / OBL** with status, duty-paid qty, discharge-permission qty, import permit qty and remarks.
- Per-SPI **Bill of Lading** and **Commercial Invoice** capture, also while the SPI's LC is pending (the row shows an "LC pending" tag); BL qty validated against SPI qty + tolerance; CI amount = BL qty × PI unit price.
- **Document checklist** driven by master data (the pinned document first) with file uploads and an uploaded/total counter.
- List, view, edit, delete with duplicate-contract protection.

### Reports
- **Vessel Report** — one row per vessel/contract with vessel, contract, parties, buyer IRC/TIN/BIN, commodity, status, shipment range, ETA / ETC / sailing date, LC & BL numbers, quantities (contract, BL, LC done, LC pending), discharge-against and more; filters, totals row, CSV export and **print**.
- **Single Vessel Report** — drill-down with seller & buyer, vessel particulars, voyage schedule, cargo summary and the full SPI → LC → BL → CI breakdown, printable.

### Administration
- **Users:** the System Administrator creates, edits, activates/deactivates and deletes users (soft delete, so a deleted User ID cannot be reused), assigns roles and sets the **permission checkbox grid**. Admins can open the page to **assign / transfer contracts**. Assignment history is kept. Plain-text passwords are visible to the System Administrator only.
- **Master Data** (permission `settings`):
  - *Finance & Banking* — currencies, banks, insurance companies, LC amendment reasons.
  - *Shipment* — ports, countries, packaging types, transportation methods, vessel types, vessel statuses, incoterms, LOI/OBL statuses.
  - *Document Types* — shipment checklist documents (ordered).
  - *Organizations* — buyers (name, IRC, TIN, BIN) and sellers.
  - Lookups can be added, renamed and removed. A rename shows everywhere; a value that a contract uses cannot be removed.

### General
Light/dark theme, collapsible navigation, responsive layout, unsaved-changes warning, confirm dialogs for destructive actions, toast notifications, printable reports, 404 and route-error pages.

---

## Business rules
The server enforces these rules (`BackendPlan.md` section 6); the forms check many of them first:
- Vessel 1 ─< n Contracts; each contract ships on one vessel.
- Contract 1 ─ 1 PI ─< n SPIs; Σ SPI qty is not above contract qty + tolerance % (less is allowed). SPI No is unique across all PIs.
- Each SPI has at most 1 LC (with amendments; files optional), 1 BL and 1 CI. BL/CI do not need an LC.
- Each LC has one insurance cover note and uses the contract currency.
- LC done qty / amount ≤ SPI qty / amount **+ contract tolerance %**; BL qty ≤ SPI qty + tolerance %.
- Duty-paid qty and discharge-permission qty cannot exceed total BL qty.
- LC pending qty = contract qty − Σ LC done qty (never negative).
- Total price = qty × unit price; SPI amount = SPI qty × SPI unit price.
- LC status from the current expiry date (latest amended one, else original): Active / Expiring (≤ 15 days) / Expired.
- **Contract assignment:** each contract has one assigned user (transferable). Only that user, an Admin or the System Administrator can create/edit/delete the contract and its PI, LC and shipment; everyone else is view-only (`canModify` on the rows). History is kept.
- **Contract no:** unique (case ignored). On rename, a no reserved for someone else is rejected, and a `USER` can only change to a no reserved for them.
- **Contract delete cascades:** PI, SPIs, LCs, BL/CI and the contract's part of a shipment (the shipment goes only if no contract is left). The contract no stays reserved for the assigned user. The uploaded files of the contract, its PI, LCs, amendments and the shipments deleted with it are erased from the disk too (a shipment that keeps other contracts keeps its files).
- **Delete guards:** PI with LCs; SPI with LC. An SPI or PI that has BL/CI data cannot be removed either (409, "remove BL/CI first").
- **Pending contract:** a contract with PI qty or LC qty still remaining stays pending, also when the remainder is inside the tolerance.

---

## Services and backend
All data goes through `src/services/api/index.js`, which uses `src/services/http/*`.
- `client.js` — sends the token, turns errors into `ApiError` (message and form field).
- The forms work with master data **names** and text ids; the http services translate them to the ids of the server.
- The database design is in [`DataBaseTable.md`](DataBaseTable.md) and [`schema.sql`](schema.sql), the build plan in [`BackendPlan.md`](BackendPlan.md).

---

## Adding a new module
1. Add one entry to `MODULES` in `utils/permissions.js` (it appears in the permission grid automatically).
2. Add a menu item in `layouts/navConfig.jsx` using the module key.
3. Add routes in `app/router.jsx` (use `crud(...)` for list / view / form).
4. Create `features/<name>/` with pages and a Zod `schema.js`; add hooks in `hooks/useApi.js`.
5. Add the service in `services/http/` and expose it from `services/api/index.js`.
