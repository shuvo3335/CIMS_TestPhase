# CIMS: Project Overview (Step 1)

> Written before the backend. The app now uses the backend in `../cims-backend`; the old mock services were removed.

> **Last updated:** 2026-12-09. The open questions are decided (section 6). The text follows `BackendPlan.md` (the latest plan, the backend is built on it), then `README.md`, then the frontend code. See section 8.
>
> The "Where found" columns name the frontend file, or the backend module (`../cims-backend/src/modules/*`) that now holds the rule.

This file describes what the frontend code does and every data field it uses. It is the input for the database design (Step 2 and Step 3).

- **Source:** the current working copy of `cims-frontend` (branch `main`).
- **File paths** are relative to `cims-frontend/src/` unless noted.
- **Assumption** marks a guess. **Q1, Q2, ...** point to the questions and decisions in section 6.
- Where this file and `BackendPlan.md` disagree, `BackendPlan.md` wins (see section 7).

---

## 1. Summary

**CIMS (Contract & Import Management System)** manages the import process of a commodity trading business. `.env.example` names the company "NGI Group".

The main chain is:

**Sales Contract → Proforma Invoice (PI) with SPIs → Letter of Credit (LC) with amendments → Shipment (vessel, BL, CI, documents) → Reports**

The app uses the backend in `../cims-backend` (REST API, PostgreSQL). Records are in the database and files are on the server disk. The frontend keeps only the sign-in token (`sessionStorage`) and screen settings in the browser. The business rules are enforced by the backend (`BackendPlan.md` section 6).

### 1.1 User roles

| Role (code) | Label | What this role can do |
|---|---|---|
| `SYSTEM_ADMIN` | System Administrator | Everything. Always has all module permissions. Only role that can add, edit and delete users, set permissions and see user passwords. |
| `ADMIN` | Admin | Needs module permissions like a normal user. Can change **every** contract (no assignment needed). Can open the Users page to assign, transfer and release contracts. |
| `USER` | User | Needs module permissions. Can create, edit and delete only contracts **assigned** to them (and their PI, LC, shipment). Can view all records that the module permission allows. |

There is no self sign-up. Disabled users cannot sign in.

### 1.2 Permission model (`utils/permissions.js`)

| Module key | Label | Actions |
|---|---|---|
| `sales_contract` | Sales Contract | view, create, edit, delete |
| `pi` | Proforma Invoice (PI) | view, create, edit, delete |
| `lc` | Letter of Credit (LC) | view, create, edit, delete |
| `shipment` | Shipment | view, create, edit, delete |
| `reports` | Reports | view |
| `settings` | Master Data | view, create, edit, delete |

- Create, edit or delete always include view.
- The Dashboard is open to every signed-in user.
- Permissions are given **per user**, not per role.
- To change a record, a user needs **both** the module permission **and** the contract assignment (admins skip the assignment check).
- For a shipment with several contracts, a `USER` must hold **all** of them.
- Small exceptions: `pi` or `shipment` create/edit may add a port, `lc` create/edit may add an insurance company, `sales_contract` create/edit may add a seller (quick add in the backend lookups module).
- The Master Data screens check only `settings:edit`. `settings:create` and `settings:delete` exist in the grid and the backend, but the screens do not check them yet (open, not decided).

---

## 2. Modules and screens

| Module | Screen | Route | File |
|---|---|---|---|
| Auth | Login | `/login` | `features/auth/LoginPage.jsx` |
| Dashboard | KPI cards, vessels by status, upcoming arrivals, expiring LCs | `/` | `features/dashboard/DashboardPage.jsx` |
| Sales Contract | List | `/contracts` | `features/contracts/ContractListPage.jsx` |
| | New / Edit | `/contracts/new`, `/contracts/:id/edit` | `ContractFormPage.jsx` |
| | View (with assignment block and history) | `/contracts/:id` | `ContractViewPage.jsx`, `features/assignments/ContractOwnership.jsx` |
| PI / SPI | List (grouped by contract, SPIs expandable) | `/pi` | `features/pi/PIListPage.jsx` |
| | New / Edit | `/pi/new`, `/pi/:id/edit` | `PIFormPage.jsx` |
| | View | `/pi/:id` | `PIViewPage.jsx` |
| Letter of Credit | List (grouped by contract) | `/lc` | `features/lc/LCListPage.jsx` |
| | Open LC / Edit (with amendments) | `/lc/new`, `/lc/:id/edit` | `LCFormPage.jsx`, `AmendmentSection.jsx` |
| | View (amendment history) | `/lc/:id` | `LCViewPage.jsx` |
| | All LCs of one contract | `/lc/contract/:contractId` | `LCContractViewPage.jsx` |
| Shipment | List | `/shipments` | `features/shipments/ShipmentListPage.jsx` |
| | New / Edit (contracts, BL/CI, document checklist) | `/shipments/new`, `/shipments/:id/edit` | `ShipmentFormPage.jsx`, `DocumentChecklist.jsx` |
| | View | `/shipments/:id` | `ShipmentViewPage.jsx` |
| Reports | Vessel-wise report (filters, totals, CSV) | `/reports/vessels` | `features/reports/VesselReportPage.jsx` |
| | Single vessel report (print) | `/reports/vessels/:shipmentId` | `VesselDetailPage.jsx` |
| Users | User list, add/edit dialog, permissions dialog, assign contracts dialog | `/admin/users` | `features/users/*`, `features/assignments/AssignContractDialog.jsx` |
| Master Data | Finance & Banking: currencies, banks, insurance companies, LC amendment reasons | `/admin/master-data/finance-banking` | `features/settings/SettingsPage.jsx` |
| | Shipment: ports, countries, packaging types, transportation methods, vessel types, vessel statuses, incoterms, LOI/OBL statuses | `/admin/master-data/shipment` | same |
| | Document Types: shipment checklist documents (ordered) | `/admin/master-data/document-types` | same |
| | Organizations: buyers, sellers | `/admin/master-data/organizations` | same |

---

## 3. Data fields by module

"Required?" follows the Zod form schemas and the backend checks. "Auto" means the app or the server calculates the value.

### 3.0 Audit fields (every record)

The backend (`utils/audit.js`) stamps these on **every** row, from the signed-in session. They are never taken from the request body.

| Field name | Where found | Sample value | Required? | Notes |
|---|---|---|---|---|
| createdAt | backend `utils/audit.js` | `2026-12-02T05:10:00Z` | Auto | Set once on insert. Never changes. |
| createdById / createdByName | same | `u_demo` / `Commercial Officer` | Auto | Name is a snapshot. Never changes. Empty for seed data. |
| updatedAt | same | timestamp | Auto | Changed on every save. |
| updatedById / updatedByName | same | `u_admin` / `System Admin` | Auto | Last person who saved. |
| deletedAt / deletedBy | `DataBaseTable.md`, `schema.sql` | | Auto | **Database only.** No screen shows them (soft delete, Q14). |

- The Contract, PI, LC and Shipment lists show **Created By, Created At, Updated By, Updated At** (`auditCols()` in `components/DataGrid.jsx`; the PI and LC lists use their own tables). Dates use `fmtDateTime` (`dd MMM yyyy HH:mm`).
- The vessel report "Created By" column is the **contract's** `createdByName`.

### 3.1 Authentication and users

| Field name | Where found | Sample value | Required? | Notes |
|---|---|---|---|---|
| id | backend `users` | `1` | Auto | Internal ID. |
| userId | `features/users/UserFormDialog.jsx`, `auth/LoginPage.jsx` | `admin` | Yes | Login name. Min 3. Only letters, numbers, `.`, `-`, `_`. Unique, not case sensitive. In the database it is the primary key of `users` (`user_id`), so a deleted login ID cannot be used again. |
| name | `UserFormDialog.jsx` | `Commercial Officer` | Yes | Min 2 characters. |
| password | `UserFormDialog.jsx`, backend `users` | `user123` | Yes on create | Min 6. Blank on edit keeps the old one. Stored as plain text (decision Q1); returned only to `SYSTEM_ADMIN`. |
| passwordHash | | | Not used | Removed with the mock. Only the session token is hashed (SHA-256, `user_sessions`). |
| role | `UserFormDialog.jsx`, `utils/constants.js` | `USER` | Yes | `SYSTEM_ADMIN`, `ADMIN`, `USER`. Default `USER`. |
| active | `UserFormDialog.jsx` | `true` | Yes | Default true. Disabling releases all assigned contracts. |
| permissions | `PermissionGrid.jsx`, `utils/permissions.js` | `{ lc: { view: true, edit: true } }` | No | Module × action. Empty for `SYSTEM_ADMIN`. |
| createdAt | `UserListPage.jsx` | `2026-08-20T09:00:00Z` | Auto | Shown as "Created". |
| updatedAt, createdBy, updatedBy | backend `utils/audit.js` | timestamp, user | Auto | See section 3.0. |
| activeContracts | backend `users` | `3` | Derived | Count of active assignments. Do not store. |
| token | `store/authStore.js` | random string | Auto | Sent as `Authorization: Bearer`. The database keeps only its hash. Valid 12 hours. Kept in `sessionStorage` and shared between tabs of one browser (Q2). |

Rules: at least one active System Administrator must remain; a user cannot delete their own account.

### 3.2 Contract assignment

| Field name | Where found | Sample value | Required? | Notes |
|---|---|---|---|---|
| contractNo | backend `assignments`, `AssignContractDialog.jsx` | `NGI/BW/2026/004` | Yes | May be a number for a contract that **does not exist yet** (reserved number). |
| salesContractId | `assignments.js` | `sc_bw001` | No | Empty until the contract is created. |
| assignedTo | `assignments.js` | user ID | Yes | Only active users can receive contracts. |
| assignedBy | `assignments.js` | user ID | No | Empty means "System" (migration). |
| assignedAt | `assignments.js`, `ContractOwnership.jsx` | timestamp | Auto | Updated on transfer. |
| transferredTo | `assignments.js` | user ID | No | Last transfer target. Always equals `assignedTo` after a transfer. |
| status | `assignments.js` | `active` | Yes | `active`, `released`. |
| history.contractNo | `assignments.js` | `NGI/BW/2026/001` | Yes | |
| history.salesContractId | `assignments.js` | `sc_bw001` | No | Filled later when a reserved number becomes a contract. |
| history.action | `assignments/format.js` | `TRANSFER` | Yes | `ASSIGN`, `TRANSFER`, `RELEASE`, `AUTO_UNASSIGN`, `MIGRATION`. |
| history.fromUser / fromUserName | `assignments.js` | user ID / name | No | Name is saved as a snapshot. |
| history.toUser / toUserName | `assignments.js` | user ID / name | No | Name is saved as a snapshot. |
| history.doneBy / doneByName | `assignments.js` | user ID / `System` | No | |
| history.doneAt | `ContractOwnership.jsx` | timestamp | Auto | History is sorted newest first. |

Rules: one **active** assignment per contract (or per contract number). A non-admin can create a contract, or change a contract's number, only with a number reserved for them. Nobody can rename a contract to a number reserved for another user. Deleting a user or disabling a user releases the assignment. Deleting a contract keeps its number reserved for the assigned user, so it can be created again. History is never removed.

### 3.3 Sales Contract

| Field name | Where found | Sample value | Required? | Notes |
|---|---|---|---|---|
| contractNo | `features/contracts/schema.js` | `NGI/BW/2026/001` | Yes | Max 60. Unique, not case sensitive. In the database it is the primary key of `sales_contracts`; a deleted number can be created again. |
| date | `contracts/schema.js` | `2026-08-10` | Yes | Contract date. Default today. |
| status | `utils/constants.js` | `ACTIVE` | Yes | `ACTIVE` ("Active / Running"), `CLOSED`. |
| buyer | `ContractFormPage.jsx` | `NGI Foods Ltd.` | Yes | Selected from buyer master. Stored as name text today. |
| seller | `ContractFormPage.jsx` | `Agro Trade Bulgaria EOOD` | Yes | Selected from seller master; can be added inline. |
| tolerance | `contracts/schema.js` | `10` | No | Percent, 0 or more. Form default 10. Drives SPI, LC and BL limits. |
| incoterms | `contracts/schema.js` | `CFR` | Yes | Max 10. Master list. Default `CFR`. |
| commodity | `contracts/schema.js` | `BULGARIAN WHEAT` | Yes | Free text, saved in upper case (Q3). |
| origin | `contracts/schema.js` | `Bulgaria` | Yes | Free text (Q3). Shown as "Origin" on the form, next to the separate Country field below (Q21). |
| country | `contracts/schema.js` | `Bulgaria` | No | New. Chosen from the Country master list. Shown in the contract list and on the view page. |
| transportationMethod | `contracts/schema.js` | `Sea` | No | New. Chosen from the Transportation Method master list. |
| totalQty | `contracts/schema.js` | `55000` | Yes | More than 0. **Not locked:** it can be edited after a PI or LC exists (owner decision 2026-12-08). The PI or LC total may then differ from the contract; the screens show the remaining qty (`piRemainingQty`, `lcRemainingQty`). |
| unit | `ContractFormPage.jsx` | `MT` | Yes | From the unit table in the database (`MT, KG, LTR, PCS`). Master Data has no screen for units yet. |
| unitPrice | `contracts/schema.js` | `245` | Yes | More than 0. |
| currency | `contracts/schema.js` | `USD` | Yes | Max 5. Master list. |
| totalPrice | `utils/calc.js` | `13475000.00` | Auto | `totalQty × unitPrice`, 2 decimals. |
| packaging | `ContractFormPage.jsx`, `utils/constants.js` | `Bulk` | Yes | **Changed:** now a Master Data text (default values `Bulk`, `Container`), not a fixed code. Old records with `BULK` / `CONTAINER` display as `Bulk` / `Container`. A packaging with the flag `requires_container_qty` (set in Master Data) needs `perContainerQty` (Q22). |
| perContainerQty | `contracts/schema.js` | `25` | If the packaging has the flag | More than 0. Empty for other packaging. |
| shipmentFrom | `contracts/schema.js` | `2026-09-01` | Yes | |
| shipmentTo | `contracts/schema.js` | `2026-09-30` | Yes | Must be on or after `shipmentFrom`. |
| remarks | `contracts/schema.js` | `Milling wheat, protein 12.5% min.` | No | Max 1000. |
| files | `contracts/schema.js` | `Sales Contract NGI-BW-001.pdf` | No | Several files (see 3.9). |
| createdAt / createdBy / updatedAt / updatedBy | backend `utils/audit.js` | timestamp, user | Auto | See section 3.0. `createdByName` is the "Created By" column in the vessel report. |

Display only on contract screens (derived, do not store): `piId`, `piNo`, `spiCount`, `shipmentId`, `vesselName`, assignment info, `isPending`, `canModify`, approx. containers (`ceil(totalQty / perContainerQty)`).

IRC / TIN / BIN shown on the form come from the buyer master.

- **List:** search all columns, column filters, sorting, paging (20 per page), CSV export.
- **Delete rule:** deleting a contract also deletes its PI, SPIs, LCs, BL/CI data and its part of any shipment. A shipment is deleted only when no other contract is on it. The user is warned first. The uploaded files of the contract, PI, LCs, amendments and the shipments deleted with it are erased from the disk (a shipment that keeps other contracts keeps its files). The rows stay soft deleted.
- **Pending:** a contract with PI qty or LC qty still remaining stays pending, also inside the tolerance (`contracts.status.js`).

### 3.4 Proforma Invoice (PI) and SPI

**PI (one per contract)**

| Field name | Where found | Sample value | Required? | Notes |
|---|---|---|---|---|
| contractId | `features/pi/schema.js` | `sc_bw001` | Yes | One PI per contract. A new PI needs an `ACTIVE` contract. A PI and its SPIs cannot be moved to another contract (409, owner decision). |
| piNo | `pi/schema.js` | `PI-ATB-2026-118` | Yes | Max 60. Unique, not case sensitive. |
| spiDate | `PIFormPage.jsx` | `2026-08-20` | Yes | Labelled "PI Date" on the form, "SPI Date" on view/list. Default today. |
| spiValidity | `PIFormPage.jsx` | `2026-10-20` | Yes | "PI Validity". On or after `spiDate`. |
| unitPrice | `pi/schema.js` | `245` | Yes | "PI Unit Price". More than 0. Pre-filled from the contract. |
| pol | `pi/schema.js` | `Varna, Bulgaria` | Yes | Port of loading. Master list; can be added inline. |
| pod | `pi/schema.js` | `Chattogram, Bangladesh` | Yes | Port of discharge. Same list. |
| files | `pi/schema.js` | `PI-ATB-2026-118.pdf` | No | PI documents. |
| lcType | old sample data | `SIGHT` | Not used | Removed from the PI form and the mock data. Not part of the design. |

**SPI (many per PI)**

| Field name | Where found | Sample value | Required? | Notes |
|---|---|---|---|---|
| id | backend `pi` | `spi_bw_1` | Auto | LC and BL/CI link to this ID. |
| spiNo | `pi/schema.js` | `PI-ATB-2026-118/1` | Yes | Max 60. Unique across all PIs, not case sensitive (Q4). Suggested as `<piNo>/<n>`. |
| qty | `pi/schema.js` | `8000` | Yes | More than 0. |
| amount | `utils/calc.js` | `1960000.00` | Auto | `qty × PI unitPrice`. |

Rules: at least one SPI. Sum of SPI qty must **not be above** contract qty + contract tolerance %; less is allowed and the rest shows as remaining. An SPI with an LC cannot be removed. A PI with LCs cannot be deleted. An SPI or PI that has BL/CI data cannot be removed either (409, "remove BL/CI first"). An SPI qty can be lowered below its LC qty (the LC must then be corrected before it can be saved). SPI order (1, 2, 3 ...) is shown on screen.

Derived: `totalSpiQty`, `totalSpiAmount`, `lcCount`, pending LC count, per-SPI `lcId` / `lcNo`.

PI form quantity bar (`components/QtySummaryBar.jsx`, display only): contract qty, SPI total, remaining and, when tolerance is above 0, **max qty with tolerance** (`contractQty × (1 + tolerance / 100)`) and **remaining to max**. Do not store.

- **List search:** contract no, PI no, SPI no, buyer, seller, commodity, ports, LC no. Sorted by contract no.

### 3.5 Letter of Credit (LC)

The form opens several LCs at once. `lcType`, `paymentDurationDays`, `bank` and `contractId` are entered once but saved on **each** LC.

| Field name | Where found | Sample value | Required? | Notes |
|---|---|---|---|---|
| contractId | `features/lc/schema.js` | `sc_bw001` | Yes | Contract must have a PI. An LC cannot be moved to another contract (409); it can change to a free SPI of the same contract. |
| piId | backend `lc` | `pi_bw001` | Auto | From the contract. |
| spiId | `lc/schema.js` | `spi_bw_1` | Yes | **One LC per SPI.** |
| lcType | `utils/constants.js` | `SIGHT` | Yes | `SIGHT` (Sight LC), `UPAS` (Upas LC) (Q5). Old stored `USANCE` values are changed to `UPAS` on load. |
| paymentDurationDays | `lc/schema.js` | `180` | If `UPAS` | Days. Optional for Sight. |
| bank | `lc/schema.js` | `Sonali Bank PLC` | Yes | Master list. |
| lcNo | `lc/schema.js` | `LC-0526-3401` | Yes | Max 60. Unique, not case sensitive. |
| issueDate | `lc/schema.js` | `2026-08-25` | Yes | |
| expiryDate | `lc/schema.js` | `2026-12-31` | Yes | Must be **after** issue date. |
| doneQty | `lc/schema.js` | `8000` | Yes | More than 0. Max = SPI qty + tolerance %. |
| amount | `LCFormPage.jsx` | `1960000.00` | Yes (auto) | Read-only: `doneQty × PI unitPrice`. Max = SPI amount + tolerance %. Original LC value. The server calculates it and ignores a sent amount. |
| currency | `LCFormPage.jsx`, backend `lc` | `USD` | Auto | Always the contract currency, read-only (Q6). Not an LC column in the database. |
| insuranceCoverNoteNo | `lc/schema.js` | `ICN/2026/7701` | Yes | Max 60. |
| insuranceCompany | `lc/schema.js` | `Green Delta Insurance PLC` | Yes | Max 120. Master list; can be added inline. |
| files | `lc/schema.js` | `LC-0526-3401.pdf` | No | LC documents. |
| amendments | `AmendmentSection.jsx` | list | No | See below. |

**LC amendment (many per LC)**

| Field name | Where found | Sample value | Required? | Notes |
|---|---|---|---|---|
| seq | backend `lc` | `1` | Auto | 1st, 2nd, ... Order in the list. |
| date | `lc/schema.js` | `2026-09-05` | Yes | |
| value | `lc/schema.js` | `1999200` | Yes | **New total** LC value after this amendment. More than 0. |
| valueChange | `lcs.js`, `AmendmentDetails.jsx` | `39200` | Auto | New value minus previous value (first one: minus original amount). Can be negative. |
| reasons | `AmendmentSection.jsx` | `["Value increase", "Shipment date change"]` | Yes | Multi-select, at least one. Master list. |
| newShipmentDate | `lc/schema.js` | `2026-10-10` | No | Empty = no change (Q7). |
| newExpiryDate | `lc/schema.js` | `2027-01-15` | No | Empty = no change (Q7). Must be after the LC issue date (422). The amendment value has no upper limit. |
| charge | `lc/schema.js` | `50` | No | 0 or more, in LC currency. |
| remarks | `lc/schema.js` | `Shipment period extended by 10 days` | No | Max 500. |
| files | `lc/schema.js` | `LC-0526-3401 Amendment 1.pdf` | No | **Changed:** optional now (was required). The service check was removed too. |

Derived: **current LC value** = last amendment value, else `amount`. **Current expiry date** = last amendment `newExpiryDate`, else `expiryDate` (the original is kept, Q7). **LC status** from the current expiry date: `EXPIRED` (past), `EXPIRING` (15 days or less), `ACTIVE`. LC pending qty = contract qty − sum of `doneQty` (never below 0). Contract value, opened value and remaining value.

- **List search:** contract no, buyer, seller, commodity, LC no, SPI no, bank. Filter by contract (`?contract=`).

### 3.6 Shipment

**Shipment / vessel header**

| Field name | Where found | Sample value | Required? | Notes |
|---|---|---|---|---|
| vesselName | `features/shipments/schema.js` | `MV OCEAN PRIDE` | Yes | Max 100, upper case. |
| vesselType | `shipments/schema.js` | `Supramax` | Yes | Master list. |
| imoNo | `shipments/schema.js` | `9456123` | Yes | Exactly 7 digits. |
| flag | `shipments/schema.js` | `Panama` | Yes | Free text. |
| shipper | `shipments/schema.js` | `Agro Trade Bulgaria EOOD` | No | Free text, max 100 (Q8). |
| consignee | `shipments/schema.js` | `NGI Foods Ltd.` | No | Free text, max 150 (Q8). |
| notifyParty | `shipments/schema.js` | `NGI Foods Ltd.` | No | Free text, max 150 (Q8). |
| portOfRegistry | `shipments/schema.js` | `Panama City` | Yes | Typed as free text, but renaming a master port also changes it (Q9). The form shows no required mark although the schema requires it. |
| loadPort | `shipments/schema.js` | `Varna, Bulgaria` | No | Port master list; can be added inline. |
| holdHatch | `shipments/schema.js` | `5/5` | No | Text, max 30. |
| demurrageRate | `shipments/schema.js` | `14500` | No | USD per day (fixed currency in the UI). |
| status | backend `master` | `Sailed` | Yes | Vessel status master list. Default `Not Start Yet`. The code treats `Discharged` as "finished". |
| eta | `shipments/schema.js` | `2026-11-25` | Yes | Estimated arrival. |
| etc | `shipments/schema.js` | `2026-11-20` | No | Estimated completion. |
| sld | `shipments/schema.js` | `2026-10-02` | No | Sailing date. |
| spd | `DataBaseTable.md` | `2026-10-01` | Not used | "Shipping Date". Removed from the screens (Q10). |
| nominationFiles | old sample data | file list | Not used | Old field. Merged into the "Vessel Nomination" checklist item. |

**Document checklist (per shipment)**

| Field name | Where found | Sample value | Required? | Notes |
|---|---|---|---|---|
| docType | `DocumentChecklist.jsx` | `Health Certificate` | Yes | Master list, ordered. Each type once per shipment. "Vessel Nomination" is always first. |
| files | `shipments/schema.js` | file list | Yes | At least one file. A type without a file is not saved and shows as "Pending". |

**Contract on a shipment (one or more per shipment)**

| Field name | Where found | Sample value | Required? | Notes |
|---|---|---|---|---|
| contractId | `shipments/schema.js` | `sc_bw001` | Yes | A contract can be on **only one** shipment (Q11). |
| dischargeAgainst | `utils/constants.js` | `LOI` | No | Empty, `LOI`, `OBL`. |
| loi | `shipments/schema.js` | `Received` | No | Discharge status. Used when `LOI` is chosen; else reset to `Pending`. |
| obl | `shipments/schema.js` | `Pending` | No | Same, for `OBL`. |
| dutyPaidQty | `shipments/schema.js` | `24000` | No | 0 or more, not above the total BL qty of the contract. |
| dischargePermissionQty | `shipments/schema.js` | `16000` | No | Same limit. |
| importPermitQty | `shipments/schema.js` | `20000` | No | 0 or more, no upper limit in the code. Shown on the shipment view, in the shipment list (sum of its contracts), in the vessel report and in the single vessel report. |
| remarks | `shipments/schema.js` | `Partial duty paid; balance on arrival.` | No | Max 1000. |
| docPaymentAcceptance | `DataBaseTable.md` | `ACCEPTED` | Not used | `PENDING`, `ACCEPTED`, `PAID`. Commented out in the UI (Q10). |
| docPaymentDate | `DataBaseTable.md` | `2026-10-20` | Not used | Same (Q10). |

**BL and CI (one row per SPI of each contract on the shipment)**

| Field name | Where found | Sample value | Required? | Notes |
|---|---|---|---|---|
| spiId | `shipments/schema.js` | `spi_bw_1` | Yes | |
| blNo | `ShipmentFormPage.jsx` | `VAR/CTG/26/101` | No | Max 60. |
| blDate | same | `2026-10-01` | No | |
| blQty | same | `7985.50` | No | Max = SPI qty + tolerance %. |
| ciNo | same | `CI-ATB-26-501` | No | Max 60. |
| ciDate | same | `2026-10-02` | No | |
| ciAmount | same | `1956447.50` | No (auto) | Read-only: `blQty × PI unitPrice`. |

Rules: BL/CI can be entered for **every** SPI, also while its LC is still pending (**changed:** the lock and the clearing of values were removed; the row only shows an "LC pending" tag). The BL qty limit (SPI qty + tolerance %) now applies to every SPI, with or without an LC. A new shipment is rejected if another shipment with the same vessel name **and** IMO number is not `Discharged`. A shipment needs at least one contract.

Derived: total BL qty, total import permit qty, total CI amount, list of contract numbers and commodities, contract "pending / completed" (completed = PI, an LC for every SPI, a shipment, and BL no/qty + CI no/amount for every SPI).

- **List:** search, column filters, sorting, CSV export.

### 3.7 Reports and dashboard (all derived, no new tables)

| Field name | Where found | Sample value | Required? | Notes |
|---|---|---|---|---|
| Vessel report row | backend `reports` | 1 per shipment + contract | Derived | Contracts without a shipment also appear ("Not Assigned"). |
| vesselName, imoNo, shipper, consignee, notifyParty, vesselStatus, eta, etc, sld | `VesselReportPage.jsx` | | Derived | From shipment. |
| contractNo, createdByName, commodity, origin, shipmentFrom/To, contractQty, unit, currency | same | | Derived | From contract. |
| buyerName, buyerIrcNo, buyerTinNo, buyerBinNo, sellerName | same | | Derived | From masters. |
| lcNos, blNos | same | `LC-0526-3401, ...` | Derived | Comma list. |
| blQty, lcDoneQty, lcPendingQty | same | `55000` | Derived | Totals row at the bottom. |
| dischargeAgainst + status, dutyPaidQty, dischargePermissionQty, importPermitQty, remarks | same | `LOI - Received` | Derived | From shipment contract. |
| spiRows: spiNo, spiQty, lcNo, bank, lcDoneQty, current LC value, amendment count, cover note, BL no/date/qty, CI no/amount | `VesselDetailPage.jsx` | | Derived | Single vessel report. |
| Filters | `VesselReportPage.jsx` | | | Vessel status, commodity, ETA from, ETA to. |
| Active contracts, contracts without PI | `DashboardPage.jsx` | `3`, `1` | Derived | |
| Open LCs, SPIs without LC, LCs expiring in 15 days | same | | Derived | Sorted by expiry date. |
| Pending LC qty (active contracts), vessels by status, 5 upcoming arrivals (not `Discharged`, by ETA) | same | | Derived | |

### 3.8 Master data

All lists are plain text values today. Names are unique (not case sensitive). Renaming a value updates old records.

| Field name | Where found | Sample value | Required? | Notes |
|---|---|---|---|---|
| currencies | `schema.sql` seed | `USD, EUR, GBP, BDT, CNY, JPY, AED, SGD` | | Contract and LC currency. |
| incoterms | same | `FOB, CFR, CIF, CIP, CPT, DAP, DDP, EXW, FAS, FCA` | | |
| banks | same | `Sonali Bank PLC` (9 values) | | LC bank. |
| insuranceCompanies | same | `Green Delta Insurance PLC` (4 values) | | |
| lcAmendmentReasons | same | `Value increase, Value decrease, Qty change, Shipment date change, Expiry date change, Other` | | |
| ports | same | `Chattogram, Bangladesh` (11 values) | | One text "City, Country". |
| countries | same | `Bangladesh, Brazil, Bulgaria, Canada, India, Romania, Russia, Ukraine` | | New. Contract country. |
| packagingTypes | same | `Bulk, Container` | | New. Contract packaging. |
| transportationMethods | same | `Sea, Air, Road, Rail` | | New. Contract transportation method. |
| vesselTypes | same | `Bulk Carrier, Handysize, Supramax, Ultramax, Panamax, Kamsarmax, Container Ship, General Cargo` | | |
| vesselStatuses | same | `Not Start Yet, On Loading, Loading Complete, Sailed, Arrived, Discharging, Discharged` | | Order matters. |
| dischargeStatuses | same | `Pending, Received, Not Required` | | LOI / OBL status. Old codes `PENDING/YES/NO` are mapped to these. |
| shipmentDocuments | same | 14 values, from `Vessel Nomination` to `Hold Cleaning Cert` | | Order matters. |
| buyers.name | `SettingsPage.jsx` | `NGI Foods Ltd.` | Yes | Unique. |
| buyers.ircNo | same | `260326110012345` (Assumption: sample is invented) | No | Import Registration Certificate no. |
| buyers.tinNo | same | `123456789012` (Assumption: invented) | No | Tax ID. |
| buyers.binNo | same | `000123456-0101` (Assumption: invented) | No | Business ID. |
| sellers (name) | same | `Santos Grain Trading S.A.` | Yes | Name only. |
| settings.spiTolerancePct | | | Removed | Tolerance comes from the contract. |

**Remove:** removing a value hides it (`is_active = false`); a permanent delete (`?permanent=true`) works only for an unused value. A value used by a live contract (or its PI, LC or shipment) cannot be removed or deleted by anyone: 409, and the screen shows a warning that names the value and the contract. Adding an old name again makes it active. **Rename** (click a value to edit it) is new: it asks for confirmation and changes the value in the list **and** in every record that uses it (contracts, LCs, PIs, shipments); matching ignores case. Buyers and sellers rename the same way. Ports, sellers and insurance companies can also be added inline from the forms.

### 3.9 File attachments

| Field name | Where found | Sample value | Required? | Notes |
|---|---|---|---|---|
| id | `services/fileStore.js` | `f_lx2a...` | Auto | |
| name | same | `Sales Contract NGI-BW-001.pdf` | Yes | Original file name. |
| size | same | `245760` | Auto | Bytes. Max 20 MB. |
| type | same | `application/pdf` | Auto | MIME type. Allowed: pdf, jpg, jpeg, png, doc, docx, xls, xlsx. |
| uploadedAt | same | timestamp | Auto | |
| file content | `fileStore.js` | binary | Yes | Kept apart from the record, on the server disk (Q12). |

Files attach to: Sales Contract, PI, LC, LC amendment, shipment checklist document. A file is uploaded as soon as it is picked (staging folder) and moved to the contract folder when the record is saved. Uploaded-by is not shown on screen. Files of deleted records are erased from the disk by the cleanup job after 60 days (`BackendPlan.md` section 7).

### 3.10 Browser-only settings (not for the database)

Theme mode and menu collapsed state (`store/uiStore.js`), floating button position (`LCFormPage.jsx`).

---

## 4. Relationships

| Relationship | Type | Rule seen in code |
|---|---|---|
| User → Permissions | one to many | Module × action, per user. |
| User → Contract assignments | one to many | One active assignment per contract. |
| Contract → Assignment history | one to many | Kept after release or delete. |
| User → Contracts (created by) | one to many | |
| Buyer → Contracts | one to many | |
| Seller → Contracts | one to many | |
| Currency, Incoterm → Contracts | one to many | |
| Country, Packaging type, Transportation method → Contracts | one to many | Country and transportation are optional; packaging is required. |
| Contract → PI | **one to one** (PI optional) | |
| PI → SPIs | one to many (at least one) | |
| Port → PIs | one to many, twice | Loading port and discharge port. |
| SPI → LC | **one to one** (LC optional) | |
| Bank, Insurance company → LCs | one to many | LC currency comes from the contract. |
| LC → Amendments | one to many | Ordered. |
| Amendment ↔ Amendment reasons | **many to many** | Multi-select. |
| Shipment ↔ Contracts | one shipment has many contracts; a contract has **at most one** shipment | The link holds discharge and quantity data. |
| Shipment contract → SPI BL/CI rows | one to many | One row per SPI; one BL and one CI per SPI. |
| Vessel type, Vessel status → Shipments | one to many | |
| Shipment → Checklist documents | one to many | Unique per document type. |
| Document type → Checklist documents | one to many | |
| Contract, PI, LC, Amendment, Checklist document → Files | one to many | |

```
Buyer ─┐
Seller ┴─< Sales Contract ──1:0..1── PI ──< SPI ──1:0..1── LC ──< Amendment >──< Reason
                 │                           │
                 └──0..1:1── Shipment Contract ──< BL / CI (per SPI)
                                   │
                             >── Shipment ──< Checklist Document ──< File
```

---

## 5. Lookup tables and ENUMs (proposal)

### 5.1 Lookup tables (users can change them on screen)

| Values | Note |
|---|---|
| currencies, incoterms, banks, insurance companies, LC amendment reasons, ports, vessel types, **countries, packaging types, transportation methods** | Add, rename, remove in Master Data. |
| vessel statuses | Needs order, plus flags such as "is default" and "is final", because the code depends on `Not Start Yet` and `Discharged`. |
| discharge statuses (LOI / OBL) | Needs a default flag (`Pending`). |
| shipment document types | Needs order, plus a "pinned first" flag for Vessel Nomination. |
| buyers, sellers | Organization master tables. |
| roles, modules, permissions | Fixed in code now; tables make them easy to extend. |
| units | Fixed list `MT, KG, LTR, PCS` (**Assumption:** a small table, so new units need no schema change). |

### 5.2 ENUM or CHECK (fixed values that code logic depends on)

| Field | Values |
|---|---|
| contract status | `ACTIVE`, `CLOSED` |
| LC type | `SIGHT`, `UPAS` (Q5) |
| discharge against | `LOI`, `OBL`, or empty |
| assignment status | `active`, `released` |
| assignment action | `ASSIGN`, `TRANSFER`, `RELEASE`, `AUTO_UNASSIGN`, `MIGRATION` |
| document payment acceptance (only if kept, Q10) | `PENDING`, `ACCEPTED`, `PAID` |

### 5.3 Derived (never stored)

LC status, contract pending/completed, current LC value, totals, LC pending qty, `canModify`.

---

## 6. Questions and decisions

All questions are decided. **Section 6.1 is final.** Where it differs from a proposed default below (for example Q1, Q4 and Q6), the decision applies.

The table below keeps the original questions as asked.

| # | Question | Proposed default |
|---|---|---|
| Q1 | The old mock kept plain-text passwords and showed them to the System Administrator. Must the database do this? | ~~**No.** Store only a strong hash.~~ **Not chosen:** the owner decided on plain text (section 6.1). |
| Q2 | Do you need tables for login sessions or refresh tokens, and a login log? | Add a small `user_sessions` table and `last_login_at`. |
| Q3 | Should commodity and origin become master lists? | Keep as text, as in the UI. |
| Q4 | Must SPI No be unique only inside one PI, or in the whole system? | ~~Inside one PI.~~ **Not chosen:** unique across all PIs (section 6.1). |
| Q5 | LC type: the form saves `UPAS`, but the server check and sample data use `USANCE`. So the server never enforces payment days for UPAS. Which values are correct? | `SIGHT` and `UPAS` only. |
| Q6 | Can an LC currency differ from the contract currency? If yes, LC totals compared with contract value need an exchange rate. | ~~Allow it, no exchange rate.~~ **Not chosen:** the LC always uses the contract currency (section 6.1). |
| Q7 | When an amendment has a new expiry or shipment date, should it change the LC expiry (and status) or the contract shipment dates? Today it changes nothing. | Keep original dates; compute the "current expiry" from the latest amendment. Do not change contract dates. |
| Q8 | Should shipper, consignee and notify party link to the seller/buyer masters? | Keep as free text. |
| Q9 | Port of Registry: free text or from the port list? It is often not a trade port (e.g. Panama City). | Free text. |
| Q10 | Document payment acceptance/date and Shipping Date are hidden in the UI. Keep them in the database? | Keep as nullable columns for later use. |
| Q11 | Will a contract ever ship on more than one vessel (partial shipments), or an SPI have several BLs, CIs or LCs? This changes the keys a lot. | Keep current rules: one vessel per contract, one LC / BL / CI per SPI. I will design so these limits are single constraints that are easy to remove. |
| Q12 | Where will uploaded files be stored: server disk / cloud storage, or inside PostgreSQL (`bytea`)? | Disk or cloud storage; the database keeps metadata and a storage path. |
| Q13 | Should vessels be a master table (one row per IMO) separate from voyages/shipments? | Keep vessel details on the shipment, because name, flag and type can change between voyages. |
| Q14 | Delete behaviour: the UI says "permanently deleted". Do you want soft delete in the database? | Soft delete (`deleted_at`) for contracts, PIs, LCs, shipments and users; unique rules apply to non-deleted rows only (except contract no and user ID, which are primary keys). Master data uses `is_active`. |
| Q15 | Is this for one company only, or several companies / branches? | One company, no company column. |
| Q16 | Reports show the buyer's **current** IRC/TIN/BIN. Must old contracts keep the numbers as they were on the contract date? | Show current values (as today). |
| Q17 | BL/CI rows can now exist for an SPI **without an LC** (the lock was removed). Should the database allow that, and what happens if an LC is deleted while BL/CI data exists? | Allow BL/CI rows without an LC. LC delete is **not** blocked by BL/CI data. (This replaces the old proposal; `schema.sql` and `DataBaseTable.md` now follow it.) |
| Q18 | Is the list of units fixed, and are quantities always in one unit per contract? How many decimals do you need? | One unit per contract; quantity `NUMERIC(18,3)`, money `NUMERIC(18,2)`, unit price `NUMERIC(18,4)`. Note the UI rounds to 2 decimals today. |
| Q19 | Should the database also enforce cross-row rules (SPI total within tolerance, LC / BL limits) with triggers, or only the backend? | Backend enforces them; the database enforces keys, uniqueness and single-row checks. |
| Q20 | Do you have existing data to import? | No. Seed lookup values and roles only; you create the first admin user. |
| Q21 | A contract has both **Origin** (free text) and **Country** (master list, optional). Do they mean the same thing? | Keep both as in the UI: Country is a master FK, Origin stays text. Decide later if one should replace the other. |
| Q22 | Packaging is a master list now, but "needs per-container qty" works by finding "container" in the name. Should the packaging row carry an explicit flag? | Yes: add a `requires_container_qty` boolean on the packaging table. |

### 6.1 My decisions

Section numbers in this table (1.5, 1.7, 12) refer to [`DataBaseTable.md`](DataBaseTable.md).

| # | Decision | Effect on the design |
|---|---|---|
| Q1 | Passwords are stored as **plain text**. | `users.password` is plain text. See the warning in section 1.7. |
| Q2 | Add sessions and last login. | `user_sessions`, `users.last_login_at`. |
| Q3 | Commodity and origin stay as text. | Text columns on `sales_contracts`. |
| Q4 | SPI No is unique across all contracts. | Unique index on `spis.spi_no`. |
| Q5 | LC type is `SIGHT` or `UPAS`. | ENUM `lc_type`. |
| Q6 | LC currency cannot differ from contract currency. | LC has **no** currency column; it uses the contract currency. |
| Q7 | Amendments do not overwrite original dates. | Current expiry is calculated in view `v_lc_summary`. |
| Q8, Q9 | Shipper, consignee, notify party and port of registry stay as text. | Text columns on `shipments`. |
| Q10 | Keep hidden fields. | Nullable `doc_payment_acceptance`, `doc_payment_date`, `shipping_date`. |
| Q11 | One vessel carries many contracts; one contract is on one vessel; one LC, BL and CI per SPI. | Partial unique indexes (easy to drop later). |
| Q12 | Files are on local server storage. | `files` table keeps metadata and path. |
| Q13 | No separate vessel master. | Vessel details are on `shipments`. |
| Q14 | Soft delete. | `deleted_at` on main records; `is_active` on master data. A deleted contract number can be created again (see 1.5). |
| Q15 | Single company. | No company column. |
| Q16 | Show current buyer IRC/TIN/BIN. | Not copied to contracts. |
| Q17 | **Updated:** BL/CI can exist without an LC, so an LC delete is **not** blocked by BL/CI data. | The old trigger was removed. `bl_ci_records` has no link to the LC. |
| Q18 | One unit per contract. | `NUMERIC(18,3)` qty, `(18,2)` money, `(18,4)` unit price. |
| Q19 | Backend enforces cross-row rules. | See section 12. |
| Q20 | No data import. | Seeds for roles, permissions and lookups only. |
| Q21 | **New:** contract keeps free-text `origin` and also gets an optional master `country_id`. | Both columns on `sales_contracts`. |
| Q22 | **New:** packaging is a master list with an explicit flag. | `packaging_types.requires_container_qty`, checked by a trigger. |

---

## 7. Differences and possible bugs

Status on 2026-12-09, checked against `BackendPlan.md`.

| # | Finding | File | Status |
|---|---|---|---|
| 1 | LC type mismatch: `UPAS` in form, `USANCE` in service check and sample data. | `features/lc/schema.js`, backend `lc` | Fixed |
| 2 | Single vessel report had a "Doc Payment Acceptance" header without a cell. | `features/reports/VesselDetailPage.jsx` | Fixed |
| 3 | README mentioned an SPI tolerance setting in Master Data; no screen has it. Tolerance comes from the contract. | `README.md`, backend `master` | Fixed (README fixed, `spiTolerancePct` removed in step 12.3). |
| 4 | README put incoterms under Finance & Banking; the code shows them on the Shipment master page. | `README.md` | Fixed |
| 5 | Master values and buyers could be removed while still used. | `SettingsPage.jsx` | Fixed: the backend blocks it (409) and the screen shows a warning. |
| 6 | The rename rule for countries also renamed `pis.origin`, which a PI does not store. | old mock code | Gone with the mock. |
| 7 | The contract currency can be changed after an LC exists. | backend contracts | Not a bug: owner decision 2026-12-08 (qty and currency stay editable). |
| 8 | Deleting records did not remove their file contents. | `fileStore.js`, backend `files` | Fixed: contract delete erases the files from the disk; the cleanup job erases the rest after 60 days. |

---

## 8. Changes since the first version of this file

Commits `7f35cf0` to `27ca84e` (2026-12-02), plus gaps found while re-reading the code.

| Area | Change |
|---|---|
| All lists | Created By / Created At / Updated By / Updated At added (section 3.0). `deleted_by` added to the database design. |
| Contract | New optional fields `country`, `transportationMethod`. `packaging` is now a master list. Origin stays free text. |
| Master Data | New lists: countries, packaging types, transportation methods. Rename with cascade. Inline add for ports, sellers, insurance companies. |
| Shipment | `importPermitQty` documented (form, view, list, reports). BL/CI no longer locked for SPIs with a pending LC; the BL qty tolerance check applies to all SPIs. |
| LC | Amendment file is optional. |
| PI form | Quantity bar shows max qty with tolerance and remaining to max. |
| Not changed | Roles, permission model, document checklist, hidden fields (`spd`, `docPayment*`). |

Changes of 2026-12-08 to 2026-12-09 (backend built, frontend connected, see `BackendPlan.md` section 10):

| Area | Change |
|---|---|
| Whole app | Mock services, demo data, the Demo Data page and `VITE_API_MODE` removed. Everything goes through `services/http/` to the backend. |
| Contract | Total qty and currency stay editable after a PI or LC. The contract returns `piRemainingQty` and `lcRemainingQty`. A contract with qty remaining stays pending. |
| PI / LC | PI and its SPIs cannot move to another contract; an LC cannot move to another contract. SPI or PI with BL/CI data cannot be removed. An LC is never above its SPI (qty and amount, plus tolerance). |
| Master Data | A used value cannot be removed. Remove hides a value; permanent delete only when unused. Units come from the database. Packaging has the flag `requires_container_qty`. |
| Files | Staged upload, moved to the contract folder on save. Contract delete erases the files. Cleanup after 60 days. |
| Users | Session token (12 hours), shared between tabs of one browser. |

Changes after commit `d35e2f1` (2026-12-07):

| Area | Change |
|---|---|
| Contract | Delete also removes its PI, SPIs, LCs and shipment part. The contract no stays reserved for the assigned user. |
| PI | SPI No is unique across all PIs (Q4). |
| LC | Currency follows the contract (Q6). Amended expiry date drives the current expiry and status (Q7). `USANCE` renamed to `UPAS` (Q5). |
| Users | `userId` is the record key and can be renamed. Delete is a soft delete. |
