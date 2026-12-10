# CIMS: Database Design (Step 2)

PostgreSQL 15+. The script that creates everything is [`schema.sql`](schema.sql). The analysis behind this design is [`ProjectOverview.md`](ProjectOverview.md).

> **Updated 2026-12-10.** `schema.sql` now includes every later change, so one run on an empty database gives the current structure (41 tables): the users sign-in trigger fix (`cims-backend/prisma/sql/002_...sql`), the LC advising and discounting banks (`003_...sql`, new table `discounting_banks`) and the LC insurance details (`004_...sql`). The numbered SQL files in `cims-backend/prisma/sql/` stay as the upgrade steps for a database that already exists. `001_schema.sql` there is the first version of `schema.sql` and is not changed.

---

## 0. Your decisions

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

## 1. Design decisions

### 1.1 Naming
- `snake_case`, plural table names (`sales_contracts`, `spis`).
- Foreign keys: `<thing>_id` (user columns such as `created_by` hold a `users.user_id`); foreign keys to a contract are `contract_no` (or `linked_contract_no`). Unique indexes `uq_...`, other indexes `ix_...`, checks `ck_...`, triggers `trg_...`, views `v_...`.
- Some frontend names change for clarity: `userId` → `users.user_id`, `name` → `users.user_name`, `date` → `contract_date`, `spiDate` → `pi_date`, `etc` → `etc_date`, `sld` → `sailing_date`, `spd` → `shipping_date`.

### 1.2 Primary keys
`BIGINT GENERATED ALWAYS AS IDENTITY` on all entity tables except `sales_contracts`, whose primary key is `contract_no` (the business number, `VARCHAR(60)`), and `users`, whose primary key is `user_id` (the login ID, `VARCHAR(200)`). Junction tables use a composite key.

Because a contract number or login ID can be edited, every foreign key to `sales_contracts` or `users` uses `ON UPDATE CASCADE`.

Why: there is one database on one server, no data import, and no offline clients that must create IDs. BIGINT is small, fast to index and easy to read. UUID would add size without a benefit here. The string IDs in the mock (`sc_bw001`) are not kept.

**Assumption:** users may see record keys in URLs (`/contracts/NGI%2FBW%2F2026%2F001`; contract numbers contain `/`, so they must be URL encoded). Access is protected by permissions, not by hiding IDs.

### 1.3 Normalization (3NF)
- Master values are referenced by ID, so a rename needs no update of old records.
- Values that can be calculated are not stored. They come from queries or views: SPI amount, LC amendment value change, current LC value, current expiry, LC status, totals, pending flags, `canModify`.
- LC has only `spi_id`. Contract and PI come from the SPI. LC currency comes from the contract.

Deliberate exceptions:

| Column | Why it is stored |
|---|---|
| `sales_contracts.total_price` | Generated column. The database calculates it, so it cannot be wrong. |
| `letters_of_credit.amount` | The LC value is a bank document. It must not change if the PI price is edited. |
| `bl_ci_records.ci_amount` | Same reason: it is the invoice value. |
| `shipments.is_completed` | Set by trigger. Needed for the "one open voyage per vessel" unique index. |
| `contract_assignments.contract_no` | A number can be reserved before the contract exists, so it cannot be the foreign key. A trigger keeps it equal to `linked_contract_no`. |
| `contract_assignment_history.*_name` | History must show the names as they were. |

### 1.4 Standard columns

| Column | Type | Default | Meaning |
|---|---|---|---|
| `created_at` | TIMESTAMPTZ NOT NULL | `now()` | Row creation time. |
| `updated_at` | TIMESTAMPTZ NOT NULL | `now()` | Set by trigger on every update. |
| `created_by` | VARCHAR(200) NULL, FK `users.user_id` | none | Set by the backend. NULL for seed rows. |
| `updated_by` | VARCHAR(200) NULL, FK `users.user_id` | none | Set by the backend. |
| `deleted_by` | VARCHAR(200) NULL, FK `users.user_id` | none | Soft delete tables only. Set with `deleted_at` by the backend. **Database only**: no screen shows it. |

All these user FKs are `ON DELETE RESTRICT ON UPDATE CASCADE`: users are soft deleted, so their history stays.

In the column tables below, **"+ std"** means these four columns.

| Table group | Standard columns | Soft delete |
|---|---|---|
| `users`, `sales_contracts`, `proforma_invoices`, `spis`, `letters_of_credit`, `shipments`, `shipment_contracts`, `bl_ci_records`, `files` | all four | `deleted_at` + `deleted_by` |
| Master data | all four | `is_active` |
| `contract_assignments` | all four | `status = 'released'` |
| `lc_amendments`, `shipment_documents` | all four | none (removed with the form) |
| `roles`, `modules` | `created_at`, `updated_at` | none (fixed) |
| Junction, session and history tables | own time columns only | none |

### 1.5 Soft delete rules
- A deleted row has `deleted_at` set. **Every normal query must add `deleted_at IS NULL`.**
- Unique rules apply only to rows that are not deleted, so a number can be used again. **Exceptions** (primary keys): a deleted login ID (`users.user_id`) cannot be used again. A deleted contract number can: creating it again reuses the soft deleted row (the backend overwrites all its columns including `created_at` and `created_by`, clears `deleted_at` and `deleted_by`, and removes its old `sales_contract_files` rows). The old contract data is not kept; old soft deleted PI and shipment rows stay deleted.
- Triggers pass a soft delete down: contract → LCs, PI and shipment contracts (and a shipment with no contract left); PI → SPIs; shipment → shipment contracts → BL/CI rows.
- Restoring a deleted record is not part of the app. It would need the child rows restored too.

### 1.6 Delete and update actions
- `ON DELETE RESTRICT`: references to master data, users and parent business records. Data in use cannot disappear.
- `ON DELETE CASCADE`: rows that only exist as part of their parent (SPIs, amendments, checklist items, junction rows). This applies to permanent deletes only.
- `ON UPDATE RESTRICT` for identity keys: they never change.
- `ON UPDATE CASCADE` for foreign keys to `sales_contracts.contract_no` and `users.user_id`: renaming updates all referencing rows (their `updated_at` changes too).

### 1.7 Password warning
Plain-text passwords are your decision (Q1). Anyone who can read the database or a backup can read **every** password, and people often reuse passwords. Please:
- limit who can connect to PostgreSQL, and encrypt backups;
- never send `password` in API responses except to a `SYSTEM_ADMIN`, and never write it to logs.

To change this later, replace the column with a password hash. No other table is affected.

---

## 2. ER diagram

Standard columns and the `created_by` / `updated_by` links are left out to keep the diagram readable.

```mermaid
erDiagram
    roles ||--o{ users : has
    modules ||--o{ permissions : offers
    users ||--o{ user_permissions : receives
    permissions ||--o{ user_permissions : granted_in
    users ||--o{ user_sessions : opens

    users ||--o{ contract_assignments : owns
    sales_contracts |o--o{ contract_assignments : assigned_as
    sales_contracts |o--o{ contract_assignment_history : trail
    users |o--o{ contract_assignment_history : appears_in

    buyers ||--o{ sales_contracts : buys
    sellers ||--o{ sales_contracts : sells
    incoterms ||--o{ sales_contracts : term
    units ||--o{ sales_contracts : unit
    currencies ||--o{ sales_contracts : currency
    countries |o--o{ sales_contracts : country
    packaging_types ||--o{ sales_contracts : packaging
    transportation_methods |o--o{ sales_contracts : transport

    sales_contracts ||--o| proforma_invoices : has
    ports ||--o{ proforma_invoices : loading_port
    ports ||--o{ proforma_invoices : discharge_port
    ports |o--o{ shipments : load_port
    proforma_invoices ||--o{ spis : contains

    spis ||--o| letters_of_credit : covered_by
    banks ||--o{ letters_of_credit : issues
    banks |o--o{ letters_of_credit : advises
    discounting_banks |o--o{ letters_of_credit : discounts
    insurance_companies ||--o{ letters_of_credit : insures
    letters_of_credit ||--o{ lc_amendments : amended_by
    lc_amendments ||--o{ lc_amendment_reason_links : has
    lc_amendment_reasons ||--o{ lc_amendment_reason_links : used_in

    vessel_types ||--o{ shipments : type
    vessel_statuses ||--o{ shipments : status
    shipments ||--o{ shipment_contracts : carries
    sales_contracts ||--o| shipment_contracts : shipped_as
    discharge_statuses ||--o{ shipment_contracts : loi_status
    discharge_statuses ||--o{ shipment_contracts : obl_status
    shipment_contracts ||--o{ bl_ci_records : documents
    spis ||--o| bl_ci_records : bl_and_ci
    shipments ||--o{ shipment_documents : checklist
    document_types ||--o{ shipment_documents : type

    sales_contracts ||--o{ sales_contract_files : attaches
    proforma_invoices ||--o{ proforma_invoice_files : attaches
    letters_of_credit ||--o{ lc_files : attaches
    lc_amendments ||--o{ lc_amendment_files : attaches
    shipment_documents ||--o{ shipment_document_files : attaches
    files ||--o| sales_contract_files : linked
    files ||--o| proforma_invoice_files : linked
    files ||--o| lc_files : linked
    files ||--o| lc_amendment_files : linked
    files ||--o| shipment_document_files : linked
```

---

## 3. Lookup tables and ENUMs

**Rule used:** if users can add or rename the values on screen, it is a **lookup table**. If the program logic depends on the exact values, it is an **ENUM** (or CHECK).

| Field | Choice | Why |
|---|---|---|
| Contract status | ENUM `contract_status` | Fixed; logic depends on `ACTIVE`. |
| LC type | ENUM `lc_type` | Fixed; `UPAS` needs payment days. |
| Discharge against | ENUM `discharge_basis` | Fixed: `LOI`, `OBL`, or NULL. |
| Document payment acceptance | ENUM `payment_acceptance_status` | Fixed in code; hidden today. |
| Assignment status | ENUM `assignment_status` | Fixed; used by unique indexes. |
| Assignment action | ENUM `assignment_action` | Fixed list of events. |
| Permission action | CHECK | Four fixed values in one small table. |
| Vessel status | Lookup, with `is_default`, `is_final` | Editable; flags replace hard-coded names. |
| LOI / OBL status | Lookup, with `is_default` | Editable. |
| Shipment document type | Lookup, with `sort_order`, `is_pinned_first` | Editable and ordered. |
| Currency, incoterm, bank, discounting bank, port, insurance company, amendment reason, vessel type, country, transportation method | Lookup | Editable in Master Data. |
| Packaging type | Lookup, with `requires_container_qty` | Editable; the flag replaces the old fixed `BULK` / `CONTAINER` ENUM. |
| Unit | Lookup | **Assumption:** new units may be needed. |
| Buyer, seller | Master tables | Organizations with their own data. |
| Role, module | Lookup | Fixed codes, easy to extend. |
| LC status (expired / expiring / active) | Not stored | Depends on today's date; see `v_lc_summary`. |

An ENUM value can be added later with `ALTER TYPE ... ADD VALUE`. Removing one is harder.

---

## 4. Users, roles and permissions

### 4.1 `roles`
**Purpose:** the three user roles.

| Column | Data type | PK/FK | Nullable | Default | Unique | Check/Notes |
|---|---|---|---|---|---|---|
| id | BIGINT identity | PK | No | identity | Yes | |
| code | VARCHAR(30) | | No | | Yes | `SYSTEM_ADMIN`, `ADMIN`, `USER` |
| name | VARCHAR(60) | | No | | | Label |
| created_at, updated_at | TIMESTAMPTZ | | No | `now()` | | |

**Foreign keys:** none. **Indexes:** unique `code`.

### 4.2 `users`
**Purpose:** people who sign in.

| Column | Data type | PK/FK | Nullable | Default | Unique | Check/Notes |
|---|---|---|---|---|---|---|
| user_id | VARCHAR(200) | PK | No | | Yes (all rows, ignore case) | Login ID. Min 3: letters, numbers, `.`, `-`, `_`. Editable (cascades) |
| user_name | VARCHAR(200) | | No | | | Min 2 characters |
| password | VARCHAR(200) | | No | | | Min 6; **plain text** |
| role_id | BIGINT | FK | No | | | |
| is_active | BOOLEAN | | No | `TRUE` | | FALSE = cannot sign in |
| last_login_at | TIMESTAMPTZ | | Yes | | | |
| deleted_at | TIMESTAMPTZ | | Yes | | | Soft delete |
| deleted_by | VARCHAR(200) | FK | Yes | | | Who soft deleted it (database only, not shown in lists) |
| + std | | | | | | |

**Foreign keys:** `role_id` → `roles.id`, delete RESTRICT, update RESTRICT (a used role cannot be removed).
**Indexes:** primary key `user_id`; unique `lower(user_id)` (all rows); `role_id`.

### 4.3 `modules`
**Purpose:** modules shown in the permission grid.

| Column | Data type | PK/FK | Nullable | Default | Unique | Check/Notes |
|---|---|---|---|---|---|---|
| id | BIGINT identity | PK | No | identity | Yes | |
| code | VARCHAR(30) | | No | | Yes | `sales_contract`, `pi`, `lc`, `shipment`, `reports`, `settings` |
| name | VARCHAR(60) | | No | | | |
| sort_order | SMALLINT | | No | `0` | | |
| created_at, updated_at | TIMESTAMPTZ | | No | `now()` | | |

**Foreign keys:** none. **Indexes:** unique `code`.

### 4.4 `permissions`
**Purpose:** valid module + action pairs (21 rows; `reports` has `view` only).

| Column | Data type | PK/FK | Nullable | Default | Unique | Check/Notes |
|---|---|---|---|---|---|---|
| id | BIGINT identity | PK | No | identity | Yes | |
| module_id | BIGINT | FK | No | | With `action` | |
| action | VARCHAR(10) | | No | | With `module_id` | `view`, `create`, `edit`, `delete` |
| created_at | TIMESTAMPTZ | | No | `now()` | | |

**Foreign keys:** `module_id` → `modules.id`, delete CASCADE (a permission has no meaning without its module), update RESTRICT.
**Indexes:** unique (`module_id`, `action`).

### 4.5 `user_permissions` (junction: users ↔ permissions)
**Purpose:** permissions given to each user.

| Column | Data type | PK/FK | Nullable | Default | Unique | Check/Notes |
|---|---|---|---|---|---|---|
| user_id | VARCHAR(200) | PK, FK | No | | With `permission_id` | |
| permission_id | BIGINT | PK, FK | No | | With `user_id` | |
| created_at | TIMESTAMPTZ | | No | `now()` | | |
| created_by | VARCHAR(200) | FK | Yes | | | Who granted it |

**Foreign keys:** `user_id` → `users.user_id` and `permission_id` → `permissions.id`, delete CASCADE (grants go with either side); `created_by` → `users.user_id`, delete RESTRICT. Update CASCADE for user columns, RESTRICT for `permission_id`.
**Indexes:** primary key; `permission_id`.

### 4.6 `user_sessions`
**Purpose:** login sessions.

| Column | Data type | PK/FK | Nullable | Default | Unique | Check/Notes |
|---|---|---|---|---|---|---|
| id | BIGINT identity | PK | No | identity | Yes | |
| user_id | VARCHAR(200) | FK | No | | | |
| token_hash | VARCHAR(255) | | No | | Yes | Hash of the token |
| ip_address | INET | | Yes | | | |
| user_agent | VARCHAR(500) | | Yes | | | |
| created_at | TIMESTAMPTZ | | No | `now()` | | |
| last_seen_at | TIMESTAMPTZ | | Yes | | | |
| expires_at | TIMESTAMPTZ | | No | | | Must be after `created_at` |
| revoked_at | TIMESTAMPTZ | | Yes | | | Set on logout |

**Foreign keys:** `user_id` → `users.user_id`, delete CASCADE (sessions are temporary), update CASCADE.
**Indexes:** unique `token_hash`; `user_id`; `expires_at` (clean-up).

---

## 5. Master data

All tables here have: `id` BIGINT identity PK, `is_active` BOOLEAN NOT NULL default `TRUE`, and + std.

"Remove" on screen should set `is_active = FALSE`. Show only active rows in dropdowns, but keep showing the saved value on old records. A permanent delete works only if no record uses the row. Names are unique ignoring case, including inactive rows: adding an old name again should reactivate it.

### 5.1 Simple lists

| Table | Purpose | Name column | Seed rows |
|---|---|---|---|
| `currencies` | Contract currency | `code` VARCHAR(5) | 8 |
| `units` | Quantity unit | `code` VARCHAR(10) | 4 |
| `incoterms` | Delivery term | `code` VARCHAR(10) | 10 |
| `ports` | Loading and discharge ports ("City, Country") | `name` VARCHAR(200) | 11 |
| `banks` | LC issuing and advising banks | `name` VARCHAR(200) | 9 |
| `discounting_banks` | Discounting banks of UPAS LCs | `name` VARCHAR(200) | 0 |
| `insurance_companies` | LC insurers | `name` VARCHAR(120) | 4 |
| `lc_amendment_reasons` | Amendment reasons | `name` VARCHAR(200) | 6 |
| `vessel_types` | Vessel types | `name` VARCHAR(200) | 8 |
| `countries` | Contract country | `name` VARCHAR(200) | 8 |
| `transportation_methods` | Contract transportation method | `name` VARCHAR(200) | 4 |

Columns of each:

| Column | Data type | PK/FK | Nullable | Default | Unique | Check/Notes |
|---|---|---|---|---|---|---|
| id | BIGINT identity | PK | No | identity | Yes | |
| code **or** name | see above | | No | | Yes (ignore case) | Not blank |
| sort_order | INTEGER | | No | `0` | | List order |
| is_active | BOOLEAN | | No | `TRUE` | | |
| + std | | | | | | |

**Foreign keys:** only `created_by`, `updated_by`. **Indexes:** unique `lower(code/name)`.

### 5.1a `packaging_types`
**Purpose:** contract packaging (`Bulk`, `Container`). Same columns as the simple lists, plus one flag.

| Column | Data type | PK/FK | Nullable | Default | Unique | Check/Notes |
|---|---|---|---|---|---|---|
| id | BIGINT identity | PK | No | identity | Yes | |
| name | VARCHAR(200) | | No | | Yes (ignore case) | Not blank |
| requires_container_qty | BOOLEAN | | No | `FALSE` | | TRUE for `Container`: the contract must then give `per_container_qty` |
| sort_order | INTEGER | | No | `0` | | |
| is_active | BOOLEAN | | No | `TRUE` | | |
| + std | | | | | | |

**Indexes:** unique `lower(name)`. The frontend today finds container packaging by looking for "container" in the name; the flag makes this explicit (Q22).

### 5.2 `vessel_statuses`
**Purpose:** ordered voyage statuses.

| Column | Data type | PK/FK | Nullable | Default | Unique | Check/Notes |
|---|---|---|---|---|---|---|
| id | BIGINT identity | PK | No | identity | Yes | |
| name | VARCHAR(200) | | No | | Yes (ignore case) | Not blank |
| sort_order | INTEGER | | No | `0` | | |
| is_default | BOOLEAN | | No | `FALSE` | Only one TRUE | "Not Start Yet"; must be active |
| is_final | BOOLEAN | | No | `FALSE` | | "Discharged" |
| is_active | BOOLEAN | | No | `TRUE` | | |
| + std | | | | | | |

**Indexes:** unique `lower(name)`; one default.

### 5.3 `discharge_statuses`
**Purpose:** LOI / OBL status values (`Pending`, `Received`, `Not Required`).

| Column | Data type | PK/FK | Nullable | Default | Unique | Check/Notes |
|---|---|---|---|---|---|---|
| id | BIGINT identity | PK | No | identity | Yes | |
| name | VARCHAR(200) | | No | | Yes (ignore case) | Not blank |
| sort_order | INTEGER | | No | `0` | | |
| is_default | BOOLEAN | | No | `FALSE` | Only one TRUE | "Pending"; must be active |
| is_active | BOOLEAN | | No | `TRUE` | | |
| + std | | | | | | |

**Indexes:** unique `lower(name)`; one default.

### 5.4 `document_types`
**Purpose:** shipment checklist documents (14 seed rows).

| Column | Data type | PK/FK | Nullable | Default | Unique | Check/Notes |
|---|---|---|---|---|---|---|
| id | BIGINT identity | PK | No | identity | Yes | |
| name | VARCHAR(200) | | No | | Yes (ignore case) | Not blank |
| sort_order | INTEGER | | No | `0` | | Checklist order |
| is_pinned_first | BOOLEAN | | No | `FALSE` | Only one TRUE | "Vessel Nomination" |
| is_active | BOOLEAN | | No | `TRUE` | | |
| + std | | | | | | |

**Indexes:** unique `lower(name)`; one pinned. Order by `is_pinned_first DESC, sort_order`.

### 5.5 `buyers`
**Purpose:** buyer organizations.

| Column | Data type | PK/FK | Nullable | Default | Unique | Check/Notes |
|---|---|---|---|---|---|---|
| id | BIGINT identity | PK | No | identity | Yes | |
| name | VARCHAR(200) | | No | | Yes (ignore case) | Not blank |
| irc_no | VARCHAR(50) | | Yes | | | **Assumption:** max length 50 |
| tin_no | VARCHAR(50) | | Yes | | | Same |
| bin_no | VARCHAR(50) | | Yes | | | Same |
| is_active | BOOLEAN | | No | `TRUE` | | |
| + std | | | | | | |

**Indexes:** unique `lower(name)`.

### 5.6 `sellers`
**Purpose:** seller organizations.

| Column | Data type | PK/FK | Nullable | Default | Unique | Check/Notes |
|---|---|---|---|---|---|---|
| id | BIGINT identity | PK | No | identity | Yes | |
| name | VARCHAR(200) | | No | | Yes (ignore case) | Not blank |
| is_active | BOOLEAN | | No | `TRUE` | | |
| + std | | | | | | |

**Indexes:** unique `lower(name)`.

---

## 6. Sales contracts and assignment

### 6.1 `sales_contracts`
**Purpose:** the sales contract.

| Column | Data type | PK/FK | Nullable | Default | Unique | Check/Notes |
|---|---|---|---|---|---|---|
| contract_no | VARCHAR(60) | PK | No | | Yes (all rows, ignore case) | Not blank; editable (cascades to child tables) |
| contract_date | DATE | | No | `CURRENT_DATE` | | |
| status | `contract_status` | | No | `'ACTIVE'` | | |
| buyer_id | BIGINT | FK | No | | | |
| seller_id | BIGINT | FK | No | | | |
| tolerance_pct | NUMERIC(5,2) | | No | `10` | | 0 to 100 (**Assumption:** upper limit). Empty field = save 0 |
| incoterm_id | BIGINT | FK | No | | | Form default CFR |
| commodity | VARCHAR(200) | | No | | | Saved in upper case by the app |
| origin | VARCHAR(200) | | No | | | Free text |
| country_id | BIGINT | FK | Yes | | | Optional; Country master list |
| transportation_method_id | BIGINT | FK | Yes | | | Optional; Transportation Method master list |
| total_qty | NUMERIC(18,3) | | No | | | > 0 |
| unit_id | BIGINT | FK | No | | | |
| unit_price | NUMERIC(18,4) | | No | | | > 0 |
| currency_id | BIGINT | FK | No | | | |
| total_price | NUMERIC(18,2) | | | generated | | `round(total_qty * unit_price, 2)`; read only |
| packaging_type_id | BIGINT | FK | No | | | Packaging master list |
| per_container_qty | NUMERIC(18,3) | | Yes | | | > 0 when set. Trigger: required when `packaging_types.requires_container_qty`, must be NULL otherwise |
| shipment_from | DATE | | No | | | |
| shipment_to | DATE | | No | | | >= `shipment_from` |
| remarks | VARCHAR(1000) | | Yes | | | |
| deleted_at | TIMESTAMPTZ | | Yes | | | Soft delete |
| deleted_by | VARCHAR(200) | FK | Yes | | | Who soft deleted it (database only, not shown in lists) |
| + std | | | | | | `created_by` = "Created By" in reports |

**Foreign keys:** `buyer_id` → `buyers`, `seller_id` → `sellers`, `incoterm_id` → `incoterms`, `unit_id` → `units`, `currency_id` → `currencies`, `country_id` → `countries`, `transportation_method_id` → `transportation_methods`, `packaging_type_id` → `packaging_types`. All delete RESTRICT (master data in use), update RESTRICT.

**Indexes**

| Index | Used for |
|---|---|
| primary key `contract_no` | Joins from child tables |
| unique `lower(contract_no)` (all rows) | Duplicate check, ignoring case |
| `buyer_id`, `seller_id`, `incoterm_id`, `unit_id`, `currency_id`, `country_id`, `transportation_method_id`, `packaging_type_id`, `created_by` | Joins and filters |
| `status` | Active contracts, dashboard |
| `contract_date DESC` | Sorting |
| trigram on `contract_no`, `commodity` | Search |

### 6.2 `contract_assignments`
**Purpose:** which user owns a contract, or a reserved contract number.

| Column | Data type | PK/FK | Nullable | Default | Unique | Check/Notes |
|---|---|---|---|---|---|---|
| id | BIGINT identity | PK | No | identity | Yes | |
| contract_no | VARCHAR(60) | | No | | One active per number (ignore case) | Not blank |
| linked_contract_no | VARCHAR(60) | FK | Yes | | One active per contract | NULL while only reserved |
| assigned_to | VARCHAR(200) | FK | No | | | |
| assigned_by | VARCHAR(200) | FK | Yes | | | NULL = System |
| assigned_at | TIMESTAMPTZ | | No | `now()` | | Updated on transfer |
| status | `assignment_status` | | No | `'active'` | | |
| + std | | | | | | |

The frontend field `transferredTo` is not stored: after a transfer it equals `assigned_to`, and the history shows the transfer.

**Foreign keys:** `linked_contract_no` → `sales_contracts.contract_no`, delete RESTRICT, update CASCADE; `assigned_to` and `assigned_by` → `users`, delete RESTRICT, update CASCADE. (Contracts and users are soft deleted. On contract delete the backend keeps the assignment active and sets `linked_contract_no` to NULL, so the number stays reserved; on user delete it releases the assignment.)
**Indexes:** partial unique on `lower(contract_no)` and on `linked_contract_no` (status active); `linked_contract_no`; (`assigned_to`, `status`); `assigned_by`.

### 6.3 `contract_assignment_history`
**Purpose:** append-only trail. The app must not update or delete rows. (A contract rename updates `linked_contract_no` only; `contract_no` keeps the old number.)

| Column | Data type | PK/FK | Nullable | Default | Unique | Check/Notes |
|---|---|---|---|---|---|---|
| id | BIGINT identity | PK | No | identity | Yes | |
| contract_no | VARCHAR(60) | | No | | | |
| linked_contract_no | VARCHAR(60) | FK | Yes | | | Filled when a reserved number becomes a contract |
| action | `assignment_action` | | No | | | |
| from_user_id | VARCHAR(200) | FK | Yes | | | |
| from_user_name | VARCHAR(200) | | Yes | | | Snapshot |
| to_user_id | VARCHAR(200) | FK | Yes | | | |
| to_user_name | VARCHAR(200) | | Yes | | | Snapshot |
| done_by_id | VARCHAR(200) | FK | Yes | | | |
| done_by_name | VARCHAR(200) | | No | `'System'` | | Snapshot |
| done_at | TIMESTAMPTZ | | No | `now()` | | |

**Foreign keys:** `linked_contract_no` → `sales_contracts.contract_no`, update CASCADE; three user columns → `users`, update CASCADE. Delete RESTRICT (history must stay).
**Indexes:** (`linked_contract_no`, `done_at DESC`); (`lower(contract_no)`, `done_at DESC`); `from_user_id`; `to_user_id`; `done_by_id`.

---

## 7. Proforma invoices

### 7.1 `proforma_invoices`
**Purpose:** the PI of a contract.

| Column | Data type | PK/FK | Nullable | Default | Unique | Check/Notes |
|---|---|---|---|---|---|---|
| id | BIGINT identity | PK | No | identity | Yes | |
| contract_no | VARCHAR(60) | FK | No | | Yes (not deleted) | One PI per contract |
| pi_no | VARCHAR(60) | | No | | Yes (not deleted, ignore case) | Not blank |
| pi_date | DATE | | No | `CURRENT_DATE` | | |
| pi_validity | DATE | | No | | | >= `pi_date` |
| unit_price | NUMERIC(18,4) | | No | | | > 0 |
| loading_port_id | BIGINT | FK | No | | | |
| discharge_port_id | BIGINT | FK | No | | | |
| deleted_at | TIMESTAMPTZ | | Yes | | | Soft delete |
| deleted_by | VARCHAR(200) | FK | Yes | | | Who soft deleted it (database only, not shown in lists) |
| + std | | | | | | |

**Foreign keys:** `contract_no` → `sales_contracts` (no hard delete while a PI row exists; a soft delete cascades by trigger), update CASCADE; both port columns → `ports`, update RESTRICT. Delete RESTRICT.
**Indexes:** partial unique `contract_no`, `lower(pi_no)`; `contract_no`; both port IDs; trigram on `pi_no`.

### 7.2 `spis`
**Purpose:** SPI lines of a PI.

| Column | Data type | PK/FK | Nullable | Default | Unique | Check/Notes |
|---|---|---|---|---|---|---|
| id | BIGINT identity | PK | No | identity | Yes | |
| pi_id | BIGINT | FK | No | | | |
| seq_no | SMALLINT | | No | | | > 0; screen order. Not unique, so rows can be reordered |
| spi_no | VARCHAR(60) | | No | | Yes, **all contracts** (not deleted, ignore case) | Not blank |
| qty | NUMERIC(18,3) | | No | | | > 0 |
| deleted_at | TIMESTAMPTZ | | Yes | | | Soft delete |
| deleted_by | VARCHAR(200) | FK | Yes | | | Who soft deleted it (database only, not shown in lists) |
| + std | | | | | | |

**Foreign keys:** `pi_id` → `proforma_invoices`, delete CASCADE (an SPI is part of its PI; an LC still blocks it), update RESTRICT.
**Indexes:** partial unique `lower(spi_no)`; (`pi_id`, `seq_no`); trigram on `spi_no`.

---

## 8. Letters of credit

### 8.1 `letters_of_credit`
**Purpose:** the LC of one SPI.

| Column | Data type | PK/FK | Nullable | Default | Unique | Check/Notes |
|---|---|---|---|---|---|---|
| id | BIGINT identity | PK | No | identity | Yes | |
| spi_id | BIGINT | FK | No | | Yes (not deleted) | One LC per SPI |
| lc_no | VARCHAR(60) | | No | | Yes (not deleted, ignore case) | Not blank |
| lc_type | `lc_type` | | No | | | |
| payment_duration_days | INTEGER | | Yes | | | >= 0; required > 0 for UPAS |
| bank_id | BIGINT | FK | No | | | Issuing bank |
| issue_date | DATE | | No | | | |
| expiry_date | DATE | | No | | | > `issue_date`; original |
| done_qty | NUMERIC(18,3) | | No | | | > 0 |
| amount | NUMERIC(18,2) | | No | | | > 0; original value |
| insurance_cover_note_no | VARCHAR(60) | | No | | | Not blank |
| insurance_company_id | BIGINT | FK | No | | | |
| deleted_at | TIMESTAMPTZ | | Yes | | | Soft delete (BL/CI data does not block it) |
| deleted_by | VARCHAR(200) | FK | Yes | | | Who soft deleted it (database only, not shown in lists) |
| advising_bank_id | BIGINT | FK | Yes | | | Optional advising bank (`banks`) |
| discounting_bank_id | BIGINT | FK | Yes | | | Optional discounting bank (`discounting_banks`); used by UPAS LCs only (the backend clears it for SIGHT) |
| insurance_valid_from | DATE | | Yes | | | Insurance validity period |
| insurance_valid_to | DATE | | Yes | | | >= `insurance_valid_from` when both are set |
| insurance_spi_amount | NUMERIC(18,2) | | Yes | | | > 0. Base amount: the SPI amount by default, editable. Contract currency |
| insurance_tolerance_pct | NUMERIC(5,2) | | Yes | | | 0 to 100. The contract tolerance by default, editable |
| insurance_amount | NUMERIC(18,2) | | Yes | | | > 0. **Calculated by the backend:** `insurance_spi_amount` + tolerance %. Contract currency |
| insurance_dollar_rate | NUMERIC(18,4) | | Yes | | | > 0. BDT for 1 unit of the contract currency; 1 when the contract currency is BDT |
| insured_amount_bdt | NUMERIC(18,2) | | Yes | | | > 0. **Calculated by the backend:** `insurance_amount` × `insurance_dollar_rate`, in BDT |
| + std | | | | | | |

The insurance columns are all optional: old LCs and LCs without insurance figures have NULL. Example: SPI amount 2,528,000 USD, tolerance 10 % gives insurance amount 2,780,800 USD; at rate 123 the insured amount is 342,038,400 BDT. The columns are listed after `deleted_by` because they were added later.

**Foreign keys:** `spi_id` → `spis` (an SPI with an LC cannot be removed); `bank_id`, `advising_bank_id` → `banks`; `discounting_bank_id` → `discounting_banks`; `insurance_company_id` → `insurance_companies`. Delete RESTRICT, update RESTRICT.
**Indexes:** partial unique `spi_id`, `lower(lc_no)`; `spi_id`; `bank_id`; `advising_bank_id`; `discounting_bank_id`; `insurance_company_id`; `expiry_date`; trigram on `lc_no`.

### 8.2 `lc_amendments`
**Purpose:** amendments of an LC, in order.

| Column | Data type | PK/FK | Nullable | Default | Unique | Check/Notes |
|---|---|---|---|---|---|---|
| id | BIGINT identity | PK | No | identity | Yes | |
| lc_id | BIGINT | FK | No | | With `seq_no` | |
| seq_no | SMALLINT | | No | | With `lc_id` (deferrable) | > 0; 1st, 2nd, ... |
| amendment_date | DATE | | No | | | |
| new_value | NUMERIC(18,2) | | No | | | > 0; new **total** LC value |
| new_shipment_date | DATE | | Yes | | | NULL = no change |
| new_expiry_date | DATE | | Yes | | | NULL = no change |
| charge | NUMERIC(18,2) | | Yes | | | >= 0; LC currency |
| remarks | VARCHAR(500) | | Yes | | | |
| + std | | | | | | |

**Foreign keys:** `lc_id` → `letters_of_credit`, delete CASCADE, update RESTRICT.
**Indexes:** unique (`lc_id`, `seq_no`), which also serves the FK. To renumber amendments, run `SET CONSTRAINTS uq_lc_amendments_lc_seq DEFERRED` inside the transaction.

### 8.3 `lc_amendment_reason_links` (junction: amendments ↔ reasons)

| Column | Data type | PK/FK | Nullable | Default | Unique | Check/Notes |
|---|---|---|---|---|---|---|
| amendment_id | BIGINT | PK, FK | No | | With `reason_id` | |
| reason_id | BIGINT | PK, FK | No | | With `amendment_id` | |
| created_at | TIMESTAMPTZ | | No | `now()` | | |

**Foreign keys:** `amendment_id` → `lc_amendments`, delete CASCADE; `reason_id` → `lc_amendment_reasons`, delete RESTRICT (reason in use). Update RESTRICT.
**Indexes:** primary key; `reason_id`.

---

## 9. Shipments

### 9.1 `shipments`
**Purpose:** one vessel voyage.

| Column | Data type | PK/FK | Nullable | Default | Unique | Check/Notes |
|---|---|---|---|---|---|---|
| id | BIGINT identity | PK | No | identity | Yes | |
| vessel_name | VARCHAR(100) | | No | | One open voyage per name + IMO | Not blank; upper case by the app |
| vessel_type_id | BIGINT | FK | No | | | |
| imo_no | VARCHAR(7) | | No | | See `vessel_name` | Exactly 7 digits |
| flag | VARCHAR(200) | | No | | | |
| shipper | VARCHAR(100) | | Yes | | | |
| consignee | VARCHAR(150) | | Yes | | | |
| notify_party | VARCHAR(150) | | Yes | | | |
| port_of_registry | VARCHAR(200) | | No | | | |
| load_port_id | BIGINT | FK | Yes | | | |
| hold_hatch | VARCHAR(30) | | Yes | | | |
| demurrage_rate | NUMERIC(18,2) | | Yes | | | >= 0; USD per day |
| vessel_status_id | BIGINT | FK | No | default status (trigger) | | |
| is_completed | BOOLEAN | | No | `FALSE` | | Set by trigger |
| eta | DATE | | No | | | |
| etc_date | DATE | | Yes | | | |
| sailing_date | DATE | | Yes | | | |
| shipping_date | DATE | | Yes | | | Hidden field |
| deleted_at | TIMESTAMPTZ | | Yes | | | Soft delete |
| deleted_by | VARCHAR(200) | FK | Yes | | | Who soft deleted it (database only, not shown in lists) |
| + std | | | | | | |

**Foreign keys:** `vessel_type_id` → `vessel_types`; `vessel_status_id` → `vessel_statuses`. Delete RESTRICT, update RESTRICT.
**Indexes:** partial unique (`lower(vessel_name)`, `imo_no`) for open voyages; `vessel_type_id`; `vessel_status_id`; `eta`; `imo_no`; trigram on `vessel_name`.

### 9.2 `shipment_contracts` (junction: shipments ↔ contracts, with data)
**Purpose:** contracts carried by a shipment. Today each contract appears once (unique `contract_no`). Dropping that index would allow many-to-many.

| Column | Data type | PK/FK | Nullable | Default | Unique | Check/Notes |
|---|---|---|---|---|---|---|
| id | BIGINT identity | PK | No | identity | Yes | |
| shipment_id | BIGINT | FK | No | | With `contract_no` | |
| contract_no | VARCHAR(60) | FK | No | | Yes (not deleted) | One vessel per contract |
| discharge_against | `discharge_basis` | | Yes | | | `LOI`, `OBL`, NULL |
| loi_status_id | BIGINT | FK | No | default status (trigger) | | |
| obl_status_id | BIGINT | FK | No | default status (trigger) | | |
| duty_paid_qty | NUMERIC(18,3) | | Yes | | | >= 0 |
| discharge_permission_qty | NUMERIC(18,3) | | Yes | | | >= 0 |
| import_permit_qty | NUMERIC(18,3) | | Yes | | | >= 0 |
| remarks | VARCHAR(1000) | | Yes | | | |
| doc_payment_acceptance | `payment_acceptance_status` | | Yes | | | Hidden field |
| doc_payment_date | DATE | | Yes | | | Hidden field |
| deleted_at | TIMESTAMPTZ | | Yes | | | Set when removed from the shipment |
| deleted_by | VARCHAR(200) | FK | Yes | | | Who soft deleted it (database only, not shown in lists) |
| + std | | | | | | |

**Foreign keys:** `shipment_id` → `shipments`, delete CASCADE; `contract_no` → `sales_contracts`, delete RESTRICT (shipped contract), update CASCADE; both status columns → `discharge_statuses`, RESTRICT. Other updates RESTRICT.
**Indexes:** partial unique `contract_no`, (`shipment_id`, `contract_no`); `shipment_id`; `contract_no`; both status IDs.

### 9.3 `bl_ci_records`
**Purpose:** Bill of Lading and Commercial Invoice of one SPI on a shipment. A row may exist while the SPI's LC is still pending (no link to the LC).

| Column | Data type | PK/FK | Nullable | Default | Unique | Check/Notes |
|---|---|---|---|---|---|---|
| id | BIGINT identity | PK | No | identity | Yes | |
| shipment_contract_id | BIGINT | FK | No | | | |
| spi_id | BIGINT | FK | No | | Yes (not deleted) | One BL and CI per SPI |
| bl_no | VARCHAR(60) | | Yes | | No (the app has no such rule) | Not blank |
| bl_date | DATE | | Yes | | | |
| bl_qty | NUMERIC(18,3) | | Yes | | | >= 0 |
| ci_no | VARCHAR(60) | | Yes | | | Not blank |
| ci_date | DATE | | Yes | | | |
| ci_amount | NUMERIC(18,2) | | Yes | | | >= 0; `bl_qty × PI unit price` at save time |
| deleted_at | TIMESTAMPTZ | | Yes | | | Soft delete |
| deleted_by | VARCHAR(200) | FK | Yes | | | Who soft deleted it (database only, not shown in lists) |
| + std | | | | | | |

Save empty form fields as `NULL`, not as empty text.

**Foreign keys:** `shipment_contract_id` → `shipment_contracts`, delete CASCADE; `spi_id` → `spis`, delete RESTRICT. Update RESTRICT.
**Indexes:** partial unique `spi_id`; `shipment_contract_id`; `spi_id`; trigram on `bl_no`.

### 9.4 `shipment_documents`
**Purpose:** checklist items that have files. A type with no row shows as "Pending".

| Column | Data type | PK/FK | Nullable | Default | Unique | Check/Notes |
|---|---|---|---|---|---|---|
| id | BIGINT identity | PK | No | identity | Yes | |
| shipment_id | BIGINT | FK | No | | With `document_type_id` | |
| document_type_id | BIGINT | FK | No | | With `shipment_id` | |
| + std | | | | | | |

**Foreign keys:** `shipment_id` → `shipments`, delete CASCADE; `document_type_id` → `document_types`, delete RESTRICT. Update RESTRICT.
**Indexes:** unique (`shipment_id`, `document_type_id`); `document_type_id`.

---

## 10. Files

### 10.1 `files`
**Purpose:** metadata of uploaded files. Content is on the local server disk.

| Column | Data type | PK/FK | Nullable | Default | Unique | Check/Notes |
|---|---|---|---|---|---|---|
| id | BIGINT identity | PK | No | identity | Yes | |
| original_name | VARCHAR(255) | | No | | | pdf, jpg, jpeg, png, doc, docx, xls, xlsx |
| storage_path | VARCHAR(500) | | No | | Yes | Relative to the upload folder |
| mime_type | VARCHAR(150) | | Yes | | | |
| size_bytes | BIGINT | | No | | | 0 to 20 MB |
| deleted_at | TIMESTAMPTZ | | Yes | | | Soft delete |
| deleted_by | VARCHAR(200) | FK | Yes | | | Who soft deleted it (database only, not shown in lists) |
| + std | | | | | | `created_at` = uploaded time, `created_by` = uploader |

**Foreign keys:** only `created_by`, `updated_by`. **Indexes:** unique `storage_path`.

**Assumption:** the server saves each file under a new unique name (never the user's file name), outside the public web folder. Back up the upload folder together with the database.

### 10.2 File junction tables

| Table | Parent column → table |
|---|---|
| `sales_contract_files` | `contract_no` → `sales_contracts` |
| `proforma_invoice_files` | `pi_id` → `proforma_invoices` |
| `lc_files` | `lc_id` → `letters_of_credit` |
| `lc_amendment_files` | `amendment_id` → `lc_amendments` |
| `shipment_document_files` | `shipment_document_id` → `shipment_documents` |

| Column | Data type | PK/FK | Nullable | Default | Unique | Check/Notes |
|---|---|---|---|---|---|---|
| parent column | BIGINT (`VARCHAR(60)` for `contract_no`) | PK, FK | No | | With `file_id` | |
| file_id | BIGINT | PK, FK | No | | Yes | One file belongs to one record |
| created_at | TIMESTAMPTZ | | No | `now()` | | |

**Foreign keys:** both delete CASCADE (removes only the link), update RESTRICT, except `contract_no`, which is update CASCADE.
**Indexes:** primary key (serves the parent column); unique `file_id`.

---

## 11. Views and triggers

### 11.1 Views

| View | Gives |
|---|---|
| `v_spi_details` | SPI with `amount` and linked LC |
| `v_lc_amendments` | Amendment with `value_change` |
| `v_lc_summary` | Contract, currency, original and current value, original and current expiry, amendment count, `expiry_status` (`EXPIRED`, `EXPIRING` = 15 days or less, `ACTIVE`) |

`expiry_status` uses the database date. **Assumption:** set the database time zone to your office time zone, for example `ALTER DATABASE cims SET timezone = 'Asia/Dhaka';`.

### 11.2 Triggers

| Trigger | Job |
|---|---|
| `trg_<table>_updated_at` | Sets `updated_at`. On `users` it is skipped when only `last_login_at` changes (`cims-backend/prisma/sql/002_...sql`) |
| `trg_shipments_apply_status` | Default vessel status; sets `is_completed` |
| `trg_vessel_statuses_resync` | Re-sets `is_completed` if a status changes `is_final` |
| `trg_shipment_contracts_defaults` | Default LOI / OBL status |
| `trg_sales_contracts_soft_delete` | Soft deletes the contract's LCs, PI, shipment contracts and any shipment left with no contract |
| `trg_proforma_invoices_soft_delete` | Soft deletes SPIs |
| `trg_shipments_soft_delete` | Soft deletes shipment contracts |
| `trg_shipment_contracts_soft_delete` | Soft deletes BL/CI rows |
| `trg_sales_contracts_container_qty` | Checks `per_container_qty` against `packaging_types.requires_container_qty` |
| `trg_contract_assignments_sync_no` | Keeps `contract_assignments.contract_no` equal to the linked contract number |

---

## 12. Rules the backend must enforce

The database does **not** check these (Q19). Do each save in one transaction.

| Area | Rule |
|---|---|
| Users | The login ID of a soft deleted user cannot be used again; save user references with the stored letter case. At least one active `SYSTEM_ADMIN`; no deleting your own account; disabling or deleting a user releases assignments (`AUTO_UNASSIGN`). |
| Permissions | Check module permission **and** contract assignment on every change; create/edit/delete include view; `SYSTEM_ADMIN` always allowed. |
| Assignment | Only active users; a `USER` creates a contract only with a reserved number; link the reservation and its history on create; on contract delete keep the assignment as a reservation (`linked_contract_no` NULL); write history for every action. |
| Contract | A number of a soft deleted contract can be used again (also for reservations): creating it again reuses the soft deleted row (see 1.5). Deleting a contract also deletes its PI, SPIs, LCs, shipment rows and BL/CI, and a shipment left with no contract (trigger `trg_sales_contracts_soft_delete`); it needs only `sales_contract` delete permission and the contract assignment. The uploaded files of the contract are erased from the disk. Warn the user before deleting. `total_qty` and `currency_id` stay editable. |
| PI | New PI only for an `ACTIVE` contract; at least one SPI; SPI total ≤ contract qty + tolerance (less is allowed); a PI never changes its contract; no PI delete while LCs exist; no SPI removal while it has an LC. |
| LC | `done_qty` and `amount` within SPI qty / amount + tolerance; `amount` = qty × PI unit price. |
| Amendment | At least one reason. The file is optional. |
| Shipment | At least one contract; BL/CI `spi_id` must belong to that contract's PI; BL/CI allowed for any SPI, with or without an LC; `bl_qty` ≤ SPI qty + tolerance for every SPI; duty paid and discharge permission qty ≤ total BL qty; reset LOI/OBL status to default when not chosen; save a checklist item only with a file. |
| Master data | A value used by a live contract, or its PI, LC or shipment, cannot be removed or deleted. |
| Soft delete | Soft deleted rows must not be shown or used. Foreign keys do not know about `deleted_at`. |

### 12.1 Frontend changes needed later
Items 1, 2, 3, 4, 6 and 7 are done in the mock frontend. Item 5 will be done while developing the backend (plan in 12.2):
1. Use `UPAS` instead of `USANCE` in `services/mock` logic and data.
2. Check SPI No across all contracts, not only inside one PI.
3. Make LC currency read only (from the contract).
4. Use `current_expiry_date` for LC status.
5. Send master data as IDs, and show numeric record IDs. Contracts are identified by `contract_no`: replace `contractId` with it, URL encode it in routes and API paths, and reload by the new number after a rename.
6. A deleted contract number can be created again, and stays reserved for its assigned user.
7. Users are identified by `userId` (`users.user_id`): there is no separate numeric user ID. The duplicate login ID check must include soft deleted users.

### 12.2 Item 5 plan (do with the backend)

Not started. The mock frontend still saves names and uses `contractId`.

**a. Master data saved as IDs**
- Lookup API returns `{ id, name, isActive }` instead of plain strings (buyers, sellers and all lists in section 5).
- Forms save the ID and show the name. Example: `buyer: "NGI Foods Ltd."` becomes `buyerId: 3`.
- API responses also return the name, so lists, views, reports and CSV export keep showing text.
- A rename changes only the master row: remove the `CASCADE` map and `renameLookup` copying in `services/mock/lookups.js`.
- Replace name based checks with a flag or ID, for example packaging (`requires_container_qty`) and vessel status (`is_final`).
- Screens: Settings, contract, PI, LC and shipment forms and views, vessel reports.

**b. Numeric record IDs**
- The database creates the IDs; remove `uid()` for saved records.
- Route and query parameters are text: convert them before comparing (`"12"` is not `12`).

**c. Contracts identified by `contract_no`**
- Replace `contractId` with `contractNo` in PI, LC, shipment contracts, reports and forms; replace `salesContractId` with `linkedContractNo` in assignments and history.
- Encode it in routes and API paths with `encodeURIComponent`: `/contracts/NGI%2FBW%2F2026%2F001`. This includes `/lc/contract/:contractNo` and `?contract=`.
- After a rename, go to the new URL and reload by the new number.
- Files: `services/mock/*`, `app/router.jsx`, `hooks/useApi.js` and the contracts, PI, LC, shipments, reports, dashboard and assignments screens.

**Check after the change:** create, edit, view and delete on every screen; rename a contract that has a PI, LCs and a shipment; rename a buyer.

---

## 13. Field-to-column mapping

"→ name" means the screen shows the name from the referenced table.

### 13.1 Login (`/login`)

| Form field | Table.column |
|---|---|
| userId | `users.user_id` |
| password | `users.password` |
| (session) | `user_sessions.token_hash`, `expires_at`; `users.last_login_at` |

### 13.2 User dialog and permission grid (`/admin/users`)

| Form field | Table.column |
|---|---|
| name | `users.user_name` |
| userId | `users.user_id` |
| password | `users.password` |
| role | `users.role_id` → `roles.code` |
| active | `users.is_active` |
| Created | `users.created_at` |
| (all lists) Created By / At, Updated By / At | `created_by`, `created_at`, `updated_by`, `updated_at` → `users.user_name` |
| permissions[module][action] | `user_permissions` → `permissions.action`, `modules.code` |
| activeContracts | count of `contract_assignments` (active) |

### 13.3 Assign contracts dialog and ownership block

| Field | Table.column |
|---|---|
| contract / new contract no | `contract_assignments.linked_contract_no`, `contract_no` |
| user | `contract_assignments.assigned_to` |
| assigned by / at | `assigned_by`, `assigned_at` |
| release | `status` |
| history rows | `contract_assignment_history.*` |

### 13.4 Sales contract form (`/contracts/new`, `/edit`)

| Form field | Table.column |
|---|---|
| contractNo | `sales_contracts.contract_no` |
| date | `contract_date` |
| status | `status` |
| buyer | `buyer_id` → `buyers.name` |
| IRC / TIN / BIN (read only) | `buyers.irc_no`, `tin_no`, `bin_no` |
| seller | `seller_id` → `sellers.name` |
| tolerance | `tolerance_pct` |
| incoterms | `incoterm_id` → `incoterms.code` |
| commodity, origin | `commodity`, `origin` |
| country | `country_id` → `countries.name` |
| transportationMethod | `transportation_method_id` → `transportation_methods.name` |
| totalQty | `total_qty` |
| unit | `unit_id` → `units.code` |
| unitPrice | `unit_price` |
| currency | `currency_id` → `currencies.code` |
| totalPrice | `total_price` |
| packaging | `packaging_type_id` → `packaging_types.name` |
| perContainerQty | `per_container_qty` |
| shipmentFrom / To | `shipment_from`, `shipment_to` |
| remarks | `remarks` |
| files | `sales_contract_files` → `files` |

### 13.5 PI form (`/pi/new`, `/edit`)

| Form field | Table.column |
|---|---|
| contractId | `proforma_invoices.contract_no` |
| piNo | `pi_no` |
| spiDate (PI Date) | `pi_date` |
| spiValidity (PI Validity) | `pi_validity` |
| unitPrice | `unit_price` |
| pol, pod | `loading_port_id`, `discharge_port_id` → `ports.name` |
| files | `proforma_invoice_files` → `files` |
| spis[].spiNo, qty, order | `spis.spi_no`, `qty`, `seq_no` |
| spis[].amount | `v_spi_details.amount` |

### 13.6 LC form (`/lc/new`, `/edit`)

| Form field | Table.column |
|---|---|
| contractId | through `spis` → `proforma_invoices.contract_no` |
| spiId | `letters_of_credit.spi_id` |
| lcType, paymentDurationDays | `lc_type`, `payment_duration_days` (saved on each LC) |
| bank (Issuing Bank) | `bank_id` → `banks.name` |
| advisingBank | `advising_bank_id` → `banks.name` (optional) |
| discountingBank | `discounting_bank_id` → `discounting_banks.name` (UPAS only, optional) |
| lcNo | `lc_no` |
| issueDate, expiryDate | `issue_date`, `expiry_date` |
| doneQty | `done_qty` |
| amount | `amount` |
| currency | `sales_contracts.currency_id` (read only) |
| insuranceCoverNoteNo | `insurance_cover_note_no` |
| insuranceCompany | `insurance_company_id` → `insurance_companies.name` |
| insuranceValidFrom, insuranceValidTo | `insurance_valid_from`, `insurance_valid_to` |
| insuranceSpiAmount, insuranceTolerancePct | `insurance_spi_amount`, `insurance_tolerance_pct` |
| insuranceDollarRate | `insurance_dollar_rate` |
| insuranceAmount (gray, calculated) | `insurance_amount` |
| insuredAmountBdt (gray, calculated) | `insured_amount_bdt` |
| files | `lc_files` → `files` |
| amendments[].seq, date | `lc_amendments.seq_no`, `amendment_date` |
| amendments[].value | `new_value` |
| amendments[].valueChange | `v_lc_amendments.value_change` |
| amendments[].reasons | `lc_amendment_reason_links` → `lc_amendment_reasons.name` |
| amendments[].newShipmentDate, newExpiryDate | `new_shipment_date`, `new_expiry_date` |
| amendments[].charge, remarks | `charge`, `remarks` |
| amendments[].files | `lc_amendment_files` → `files` |

### 13.7 Shipment form (`/shipments/new`, `/edit`)

| Form field | Table.column |
|---|---|
| vesselName | `shipments.vessel_name` |
| vesselType | `vessel_type_id` → `vessel_types.name` |
| imoNo, flag | `imo_no`, `flag` |
| shipper, consignee, notifyParty | `shipper`, `consignee`, `notify_party` |
| portOfRegistry | `port_of_registry` |
| loadPort | `load_port_id` → `ports.name` |
| holdHatch | `hold_hatch` |
| demurrageRate | `demurrage_rate` |
| status | `vessel_status_id` → `vessel_statuses.name` |
| eta, etc, sld | `eta`, `etc_date`, `sailing_date` |
| (hidden) spd | `shipping_date` |
| document checklist type, files | `shipment_documents.document_type_id`; `shipment_document_files` → `files` |
| contracts[].contractId | `shipment_contracts.contract_no` |
| contracts[].dischargeAgainst | `discharge_against` |
| contracts[].loi, obl | `loi_status_id`, `obl_status_id` → `discharge_statuses.name` |
| contracts[].dutyPaidQty, dischargePermissionQty, importPermitQty | `duty_paid_qty`, `discharge_permission_qty`, `import_permit_qty` |
| contracts[].remarks | `remarks` |
| (hidden) docPaymentAcceptance, docPaymentDate | `doc_payment_acceptance`, `doc_payment_date` |
| spiDocs[].spiId | `bl_ci_records.spi_id` |
| spiDocs[].blNo, blDate, blQty | `bl_no`, `bl_date`, `bl_qty` |
| spiDocs[].ciNo, ciDate, ciAmount | `ci_no`, `ci_date`, `ci_amount` |

### 13.8 Master Data screens

| Screen list | Table.column |
|---|---|
| Currencies, Incoterms | `currencies.code`, `incoterms.code` |
| Banks, Discounting banks, Insurance companies, Amendment reasons | `banks.name`, `discounting_banks.name`, `insurance_companies.name`, `lc_amendment_reasons.name` |
| Ports, Vessel types | `ports.name`, `vessel_types.name` |
| Countries, Packaging, Transportation methods | `countries.name`, `packaging_types.name` (+ `requires_container_qty`), `transportation_methods.name` |
| Vessel statuses, LOI/OBL statuses | `vessel_statuses.name`, `discharge_statuses.name` (`sort_order`) |
| Document types (ordered) | `document_types.name`, `sort_order` |
| Buyers | `buyers.name`, `irc_no`, `tin_no`, `bin_no` |
| Sellers | `sellers.name` |
| Demo Data | none (mock phase only) |

### 13.9 List, report and dashboard screens (read only)

| Screen field | Source |
|---|---|
| Contract list: PI no, SPI count, vessel | `proforma_invoices`, `spis`, `shipment_contracts` → `shipments` |
| Vessel report row | `sales_contracts` LEFT JOIN `shipment_contracts` → `shipments` (no shipment = "Not Assigned") |
| createdByName | `sales_contracts.created_by` → `users.user_name` |
| lcNos, lcDoneQty, current LC value | `v_lc_summary` |
| Vessel report: insurance amount | `letters_of_credit.insurance_amount`, shown with the contract currency |
| lcPendingQty | `total_qty − SUM(v_lc_summary.done_qty)`, not below 0 |
| blNos, blQty, CI amount | `bl_ci_records` (aggregate per contract) |
| Report filters | `shipments.vessel_status_id`, `sales_contracts.commodity`, `shipments.eta` |
| Dashboard: vessels by status, upcoming arrivals | `shipments` (`is_completed`, `eta`) |
| Dashboard: expiring LCs | `v_lc_summary` where `expiry_status = 'EXPIRING'` |
| SPIs without LC | `v_spi_details` where `lc_id IS NULL` |
| Contracts without PI | `sales_contracts` with no live PI |
| Contract pending | PI exists, every SPI has an LC, a shipment exists, every SPI has BL no/qty and CI no/amount; and no qty remains (SPI total and LC done qty not below the contract qty) |

Lists also search by buyer, seller, bank and port names. These master tables are small, so they need no extra search index. `created_by` and `updated_by` have no index (except `sales_contracts.created_by`), because users are never permanently deleted and no screen filters by them.

---

## 14. How to install

1. Create an empty database (here: `CIMS_DB`, owner `nayem`, made in pgAdmin 4).
2. Run `schema.sql` on it: in pgAdmin 4, open the Query Tool on `CIMS_DB`, load the file and press Execute; or `psql -U nayem -d "CIMS_DB" -v ON_ERROR_STOP=1 -f schema.sql`.
3. `ALTER DATABASE "CIMS_DB" SET timezone = 'Asia/Dhaka';` (**Assumption**)
4. Create the first administrator with the `INSERT` at the end of `schema.sql` (change the password first).
5. **Recommended:** connect the backend with its own database role (not `postgres`) that has only `SELECT, INSERT, UPDATE, DELETE`.

The user who runs the script must be allowed to create the `pg_trgm` extension (the database owner can).
