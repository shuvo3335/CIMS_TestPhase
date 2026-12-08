# CIMS: Backend Plan (Step 3)

The database is designed (`schema.sql`, 40 tables, 3 views, database `CIMS_DB`, PostgreSQL 15+). This file is the build plan for the backend.

**Related files (read before coding):**
- [`DataBaseTable.md`](DataBaseTable.md): database design. Section 12 has the business rules, section 13 maps form fields to columns.
- [`schema.sql`](schema.sql): the source of truth for tables, triggers and views.
- `src/services/mock/*`: the behaviour the real API must copy.
- [`backendInstructions.md`](backendInstructions.md): the owner's notes (folder structure, `.env`).

---

## 0. How to work with this plan (rules for Claude)

Build **one phase at a time**. A request such as "do Phase 2" means Phase 2 only.

**For every phase:**
1. Read this file, the related section of `DataBaseTable.md` and the matching mock service.
2. Build the tasks of that phase only.
3. Write the tests of that phase (not later).
4. Run `npm run lint` and `npm test`. All tests, old and new, must pass.
5. Start the server and call the new endpoints for the **exit check**.
6. Report: what was built, test results (real output, including failures), exit check results, anything not done, any decision needed.
7. Tick the boxes and add one line to the progress log (section 10).
8. **Stop.** Wait for the owner to say go before the next phase.

**A phase is done only when** every task is ticked, tests pass, lint is clean and the exit check works. Do not skip, disable or weaken a test to pass.

**Always ask first:**
- changing `schema.sql` or the database structure;
- anything against the production server or database;
- deleting data or files that existed before the session;
- changing the frontend before Phase 12;
- committing or pushing to git.

**If this plan, `schema.sql`, `DataBaseTable.md` and the mock disagree:** the database wins for structure, section 6 of this file wins for rules. Tell the owner about the difference.

---

## 0.1 Owner preferences and current state (read in a new session)

**Where we are (2026-12-08):** Phases 0 to 6 are done. Frontend step 1 (sign-in, users, master data) is connected. **Next: Phase 7.**

**How the owner wants to work:**
- Reply in Banglish or English (no Bangla script).
- Do not change the frontend design. Connect modules through `src/services/http/`; ask before touching any screen file.
- Connect ready modules early. Next frontend step, after Phase 7: contracts, assignments and file upload together (with 12.1 file open and download).
- Master Data save errors show only "Save failed. Data not saved."; the real reason stays in the network response. The Users form keeps its field messages.
- After a phase, the owner often asks for a live HTTP test of all its APIs. Test on `CIMS_DB_TEST`, never with the owner's real accounts. For browser tests: backend with `CIMS_TEST_DB=1` on port 5077 and a second frontend on port 5174 (port 5060 is blocked by `fetch`).
- The owner commits to git. Do not commit.

**Open at this moment:**
- Git: the root `.gitignore` ignores the whole `cims-backend/` folder, so no backend file is in git. The `.env` lines in `cims-backend/.gitignore` are commented out: restore them before the folder is un-ignored.
- Phase 7 uses the two defaults of section 9 (rename to a deleted number is blocked; read access map). The owner was told and has not objected.
- Phase 7 or its frontend step must handle contract numbers with `/` in screen links.

---

## 1. Decisions

| Item | Choice |
|---|---|
| Runtime | Node.js 24 LTS |
| Web framework | Express 5 |
| Language | JavaScript, ES modules |
| Database | PostgreSQL 15+ |
| Database access | Prisma 7 with the `pg` driver adapter |
| Validation | Zod 4 |
| File upload | Multer 2 (disk storage) |
| Login | Random token, SHA-256 hash stored in `user_sessions`, sent as `Authorization: Bearer <token>` |
| Session length | 12 hours (`SESSION_HOURS`), then sign in again |
| Passwords | Plain text (decision Q1, see `DataBaseTable.md` 1.7). Never log them; return them only to `SYSTEM_ADMIN` |
| Backend folder | `D:\CIMS_TestPhase\cims-backend` |
| Uploaded files | `D:\CIMS_TestPhase\cims-files\uploads` (`UPLOAD_DIR`) |
| Hosting | Frontend and backend on the same server. CORS allows only the frontend address |
| Time zone | `Asia/Dhaka` (database setting; "today" in the backend uses the same zone) |

### Packages

| Purpose | Package |
|---|---|
| Server | `express@5` |
| Database | `prisma@7.10.1` (dev), `@prisma/client@7.10.1`, `@prisma/adapter-pg@7.10.1`, `pg` |
| Validation | `zod@4` |
| File upload | `multer@2` |
| Config | `dotenv` |
| Security | `helmet`, `cors`, `express-rate-limit` (login only) |
| Logging | `pino`, `pino-http` |
| Dev | `eslint`, `prettier`, `node --watch` |
| Tests | `vitest`, `supertest` |

> **Pin the Prisma versions exactly.** When this plan was written, the npm `latest` tag of `prisma` pointed to an 8.0 release candidate while `@prisma/client` pointed to 7.10.1, so a plain `npm install` would mix major versions.

The frontend uses Zod 3. Its rules can be reused, with small syntax changes for Zod 4.

---

## 2. Folder structure

```
cims-backend/
├── prisma/
│   ├── schema.prisma          # written by scripts/pull-schema.js; never edit by hand
│   ├── sql/                   # 001_schema.sql (copy of schema.sql), later 002_..., 003_...
│   └── seed.js                # first SYSTEM_ADMIN only (lookups are seeded by the SQL)
├── prisma.config.js
├── scripts/
│   ├── pull-schema.js         # npm run db:pull: rewrites schema.prisma from the database
│   └── reset-test-db.js       # rebuilds the test database from prisma/sql
├── src/
│   ├── app.js                 # express app: middleware and routes
│   ├── server.js              # starts the server
│   ├── config/
│   │   ├── env.js             # reads and validates .env, picks DEV or PROD database
│   │   └── directories.js     # upload and staging folders
│   ├── database/
│   │   └── prisma.js          # one PrismaClient
│   ├── generated/prisma/      # Prisma client output (not in git)
│   ├── middleware/
│   │   ├── authenticate.js    # token -> req.user
│   │   ├── authorize.js       # module + action permission, role checks
│   │   ├── validate.js        # zod
│   │   ├── upload.js          # multer
│   │   ├── notFound.js
│   │   └── errorHandler.js    # one error format
│   ├── modules/
│   │   ├── auth/              # auth.routes.js, auth.controller.js, auth.service.js, auth.schema.js
│   │   ├── users/             # same four files in every module (+ x.mapper.js when needed)
│   │   ├── master/
│   │   ├── files/
│   │   ├── assignments/
│   │   ├── contracts/
│   │   ├── pi/
│   │   ├── lc/
│   │   ├── shipments/
│   │   ├── reports/
│   │   └── dashboard/         # only if needed, see Phase 11
│   ├── mappers/
│   │   └── common.mapper.js   # BigInt, Decimal, date and audit name conversion
│   └── utils/
│       ├── AppError.js
│       ├── response.js
│       ├── logger.js
│       ├── tokens.js
│       ├── permissions.js
│       ├── contractAccess.js
│       ├── softDelete.js
│       ├── audit.js
│       └── calculations.js
├── tests/
│   ├── helpers/               # test app, sign-in, test data
│   └── <module>.test.js       # one or more per module
├── .env
├── .env.example
├── .gitignore
├── eslint.config.js
├── package.json
└── README.md

cims-files/                    # next to cims-backend, not inside it
└── uploads/
    ├── _staging/              # uploaded, not yet saved to a record
    └── <contract-folder>/     # one folder per contract
```

**Layer rule:** `routes` (URL and middleware) → `controller` (reads `req`, sends the response) → `service` (business rules and database; never sees `req` or `res`). `schema` holds the Zod rules.

---

## 3. Environment (`.env`)

One switch, `ENVIRONMENT`, selects the database.

```ini
ENVIRONMENT=DEVELOPMENT          # DEVELOPMENT or PRODUCTION
PORT=5000

# DEVELOPMENT database (local)
DEV_DB_HOST=localhost
DEV_DB_PORT=5433
DEV_DB_NAME=CIMS_DB
DEV_DB_USER=nayem
DEV_DB_PASS=                     # typed by the owner in .env only

# PRODUCTION database (no server yet: leave empty)
PROD_DB_HOST=
PROD_DB_PORT=5432
PROD_DB_NAME=CIMS_DB
PROD_DB_USER=
PROD_DB_PASS=

# Tests (development only; this database is wiped by the tests)
# Same server as development: DEV_DB_HOST and DEV_DB_PORT (localhost:5433)
TEST_DB_NAME=CIMS_DB_TEST
TEST_DB_ADMIN_USER=nayem
TEST_DB_ADMIN_PASS=              # typed by the owner in .env only

UPLOAD_DIR=../cims-files/uploads # resolved from the cims-backend folder
CORS_ORIGIN=http://localhost:5173
SESSION_HOURS=12
```

Rules:
- `config/env.js` checks every value with Zod. A missing or unknown `ENVIRONMENT` stops the server.
- The connection URL is built in code from the parts, with `encodeURIComponent` on user and password (characters such as `@` or `#` would break the URL). `prisma.config.js` uses the same function.
- The server prints the environment, database host and database name at start (never the password).
- Tests refuse to run when `ENVIRONMENT=PRODUCTION` or when `TEST_DB_NAME` equals a real database name.
- Real passwords go only into `.env`. `.env.example` and all documents keep them empty.
- A development machine should leave the `PROD_` values empty.

---

## 4. Database and Prisma notes

The tables already exist. Use **`npm run db:pull`** (runs `prisma db pull` and cleans the result), never `prisma migrate` or `prisma db push`. A later change is a new numbered file in `prisma/sql/`, run by hand, then `db pull` again.

| Item | What to do |
|---|---|
| Generator | `prisma-client` (writes TypeScript, which Node 24 runs directly). Checked in Phase 1. Import from `src/generated/prisma/client.ts`. |
| Partial, trigram and `lower()` indexes | They stay in the database. `db:pull` removes partial unique keys from the Prisma schema, so a contract has a **list** of PIs, an SPI a list of LCs, and so on: filter with `notDeleted` and take the first. Turn unique errors into 409 with a clear message (`DUPLICATES` in `errorHandler.js`). |
| Database errors | Map unique (`23505` / `P2002`), foreign key (`23503` / `P2003`) and check (`23514`, also raised by the container qty trigger) in one place. Test each, because the driver adapter changes the error shape. |
| Triggers | `updated_at`, soft delete cascade, `is_completed`. They run by themselves. |
| Default statuses | The database fills them when NULL, but Prisma requires a value for a non-null column. The service reads the default status and sends it. |
| Generated column `total_price` | Read only. |
| Views | `v_spi_details`, `v_lc_amendments`, `v_lc_summary`: read with `$queryRaw` (always the tagged template, never string joining). |
| `BIGINT`, `NUMERIC` | Convert `BigInt` and `Decimal` to `Number` in `common.mapper.js`. |
| `DATE` | `"YYYY-MM-DD"` in and out. No time zone shift. |
| `TIMESTAMPTZ` | The app connection runs in **UTC** (`database/prisma.js`). With `Asia/Dhaka` the driver adapter read and wrote timestamps 6 hours wrong. Do not remove this. |
| "Today" | Because of UTC, `CURRENT_DATE` on the app connection is yesterday between 00:00 and 06:00 Dhaka time. Use `today()` from `common.mapper.js`. In Phase 9, do not trust `expiry_status` of `v_lc_summary` as it is: calculate it with the office date (pass the date in, or `SET LOCAL TimeZone` inside the transaction). Always send `contract_date` and `pi_date`; do not rely on their database default. |
| Soft delete | **Explicit, no hidden extension.** Every query on a soft-delete table uses the `notDeleted` helper (`utils/softDelete.js`), including nested `include`, `select`, `_count` and raw SQL. A Prisma extension does not filter nested reads, so it would leak deleted rows. |
| Soft delete write | Set `deleted_at`, `deleted_by` **and** `updated_by` together (the cascade triggers copy all three). |
| Hard delete | Only for `lc_amendments`, `shipment_documents`, junction rows and `user_permissions`. |
| Audit columns | `utils/audit.js` sets `created_by` and `updated_by` from the session. Never from the request body. |
| Transactions | Every save is one `prisma.$transaction`. Inside it, do not load two or more relations in one query (Prisma runs them at the same time on the one connection): read the full record after the transaction. |
| Concurrent saves | Rules that add up other rows (SPI total, LC limits, BL limits, last admin) can be broken by two saves at the same time. Lock the parent row first with `SELECT ... FOR UPDATE` (the contract row, or the admin user rows). |

---

## 5. API conventions

- Base path `/api/v1`. JSON in, JSON out. Files use `multipart/form-data`.
- **Same field names as the mock** (`contractNo`, `piNo`, `lcType`, `spiDate`, `etc`, `sld` ...). The mapper translates to column names (`DataBaseTable.md` 1.1 and 13).
- Master values: requests send IDs (`buyerId`); responses return ID **and** name (`buyerId`, `buyer`).
- Records use numeric `id`. Contracts use `contractNo`, URL encoded in paths. Users use `userId`.
- Same extra fields as the mock: `canModify`, `isPending`, `piNo`, `spiCount`, `lcCount`, `vesselName`, `createdByName`, `updatedByName`, `assignedToName`.
- Success returns the object or array itself (the frontend expects this). Delete returns 204.
- Errors: `{ "message": "...", "field": "contractNo" }` (`field` optional). Status: 400 invalid, 401 not signed in, 403 no permission, 404 not found, 409 duplicate or in use, 422 business rule, 429 too many requests, 500 unexpected (no internal details).
- Lists return all rows. Add paging only if the data grows large.
- Express 5: `req.query` is read only, so `validate` stores parsed data in `req.validated`.
- Logs never contain passwords, tokens or the `Authorization` header.

---

## 6. Business rules

All rules in `DataBaseTable.md` section 12 apply. The points below add what was missing. The database does **not** check them.

### Numbers
- Quantity: 3 decimals. Money: 2 decimals. Unit price: 4 decimals.
- Do **not** copy the frontend `round2` for quantities. Compare quantities at 3 decimals.
- The server calculates SPI amount, LC amount and CI amount (`qty × PI unit price`). It ignores amounts sent by the client.
- A saved LC or CI amount changes only when its quantity or SPI changes, not when the PI price is edited later.

### Access
- A change needs the module permission **and** access to the contract (assigned user, `ADMIN` or `SYSTEM_ADMIN`). `create`, `edit`, `delete` include `view`.
- When a save moves a record to another contract, check the old **and** the new contract. A shipment needs access to **all** its contracts (old and new).
- Reading: screens use each other's data (the PI form lists contracts), so read access follows this map in `utils/permissions.js`:

| Data | Readable with `view` on any of |
|---|---|
| Contracts, PI, LC, shipments | `sales_contract`, `pi`, `lc`, `shipment`, `reports` |
| Reports | `reports` |
| Master data lists | any signed-in user |

### Users and sessions
- The user list is for `SYSTEM_ADMIN` (with passwords) and `ADMIN` (without passwords, needed to assign contracts). Create, edit and delete are `SYSTEM_ADMIN` only.
- Disabling, deleting or changing the password of a user ends that user's sessions.

### Contract number changes
- A number reserved for someone else cannot be used. A `USER` can rename only to a number reserved for them.
- Renaming to a number reserved for the same owner: release that reservation **before** the rename, or the unique index fails.
- Creating a soft deleted number again reuses the row (`DataBaseTable.md` 1.5). Match it ignoring case.

### SPI changes
- Update SPIs by `id`. Never delete and insert them again (LC and BL/CI point to the id).
- Save order: soft delete removed rows, update, then insert. For swapped SPI numbers, set temporary numbers first.
- An SPI with an LC cannot be removed. An SPI or PI with BL/CI data cannot be removed either: return 409 ("remove BL/CI first"). The mock allows it; the backend does not (owner decision).

---

## 7. File handling

The frontend uploads a file **as soon as it is picked**, often before the record or even the contract exists. So files are saved in two steps.

1. **Upload:** `POST /files` saves into `UPLOAD_DIR/_staging/` and inserts a `files` row. It returns `{ id, name, size, type, uploadedAt }`, the same shape as the mock `saveFile`.
2. **Save the record:** the request sends the file IDs. The service moves each new file into the contract folder, updates `storage_path` and writes the link row. If the transaction fails, the files are moved back.

Rules:
- A staged file can be linked only by the user who uploaded it. A linked file cannot be linked again.
- One folder per contract, no sub folders: `UPLOAD_DIR/<contract-folder>/<file>`.
- Folder name: `toFolderName(contractNo)` replaces `/ \ : * ? " < > |` and other unsafe characters with `-`, trims spaces and dots, blocks `..` and names starting with `_` (`CIMS/2025/001` → `CIMS-2025-001`).
- Two contract numbers must not give the same folder name (`A/1` and `A-1`). Compare ignoring case (Windows), include soft deleted contracts, and return 409 on create or rename.
- File name: `<PREFIX>_<yyyymmddHHmmss>_<random 6>_<clean original name>`. Prefixes: `SC_`, `PI_`, `LC_`, `AMD_`, `DOC_`. Clean name: letters, digits, `.`, `-`, `_`, about 100 characters.
- `files.original_name` keeps the real name (read it as UTF-8). `storage_path` is relative, with `/`.
- Allowed: pdf, jpg, jpeg, png, doc, docx, xls, xlsx. Maximum 20 MB. Check the extension and the MIME type.
- Every final path must stay inside `UPLOAD_DIR`. No static folder: files are served only by the API, to users who may read the parent record.
- **Shipment checklist files** (saved per shipment): with one contract, that contract's folder; with several, the folder of the shipment's first contract (the first one added). Files do not move if the shipment's contracts change later.
- **Contract rename:** rename the folder and change the `storage_path` of **every** file under the old folder. Move the folder back if the transaction fails.
- **Contract delete:** keep folder and files.
- **Removing a file** from a record removes the link and soft deletes the `files` row.
- **Cleanup job** (Phase 13): works from the `files` table, file by file. It removes staged files older than 24 hours and files soft deleted long ago. It never deletes a whole contract folder.

---

## 8. Phases

Order matters: files come before contracts, because contracts, PI, LC and shipments all attach files.

### Phase 0: Prerequisites (owner and Claude)
- [x] `CIMS_DB` has 40 tables, 3 views, triggers and seed rows.
- [x] `ALTER DATABASE "CIMS_DB" SET timezone = 'Asia/Dhaka';`
- [x] Local development uses the existing role `nayem` on `localhost:5433`. A limited role (`SELECT, INSERT, UPDATE, DELETE` only) is created later for the server (Phase 13).
- [x] Owner creates an empty database `CIMS_DB_TEST` (`localhost:5433`, user `nayem`). The tests wipe it.
- [x] Owner types the password into `.env` (`DEV_DB_PASS`, `TEST_DB_ADMIN_PASS`) after Phase 1 creates the file. (Done by Claude with the password the owner gave.)

**Exit check:** the owner can sign in to `CIMS_DB` and `CIMS_DB_TEST` as `nayem`.

### Phase 1: Project skeleton
- [x] Folder structure of section 2, `package.json`, ESLint, Prettier, `.gitignore` (`.env`, `node_modules`, `src/generated`). Add `cims-files/` to the root `.gitignore`.
- [x] `config/env.js`, `.env.example`, `directories.js`.
- [x] Copy `schema.sql` to `prisma/sql/001_schema.sql` (from now on, the source of truth).
- [x] `prisma db pull`, clean model names, generate, smoke test (see section 4).
- [x] `app.js`: helmet, CORS, JSON limit, request log, `notFound`, `errorHandler` with database error mapping, `AppError`, `common.mapper.js`.
- [x] `GET /health` (checks the database).
- [x] `scripts/reset-test-db.js` and the test setup.

**Tests:** env validation, health, 404 format, `BigInt`/`Decimal`/date mapping, timestamp round trip.
**Exit check:** `npm run dev` starts; `/api/v1/health` shows the database is reachable; `npm test` passes on the test database.

### Phase 2: Authentication
- [x] `POST /auth/login`: user not deleted, login ID ignoring case, wrong password → 401, disabled → 403. Create token, store hash, expiry, IP, user agent; set `last_login_at`. Rate limit.
- [x] `POST /auth/logout` (sets `revoked_at`), `GET /auth/me`.
- [x] `authenticate`, `authorize(module, action)`, `utils/permissions.js`.
- [x] `prisma/seed.js`: first `SYSTEM_ADMIN` (password typed by the owner, not written in code).

User shape (as the mock): `{ id, userId, name, role, active, permissions: { module: { view, create, edit, delete } } }` where `id` equals `userId`.

**Tests:** good login, wrong password, disabled and deleted user, expired and revoked token, `me`, permission allow and deny.
**Exit check:** sign in, call `me`, sign out, and the same token gives 401.

### Phase 3: Users and permissions
- [x] `GET /users`, `POST /users`, `PATCH /users/:userId`, `DELETE /users/:userId`. Permissions are saved with the user (`user_permissions`), as in the mock.
- [x] Rules: at least one active `SYSTEM_ADMIN`; no deleting yourself; a deleted login ID stays taken; rename cascades; sessions end as in section 6; `reports` has `view` only.
- [x] Release of assignments on disable or delete (`AUTO_UNASSIGN` with history).
- [x] A Prisma validation error prints the query data, which for users includes the password. Hide it before it is logged, and test that.

**Tests:** every rule above, and that `password` is returned to `SYSTEM_ADMIN` only.
**Exit check:** create a user with some permissions, sign in as that user, get 403 on a forbidden action.

### Phase 4: Master data
- [x] `GET /lookups`: all groups in one response, each item `{ id, name, isActive, ...flags }`.
- [x] `POST /lookups/:group`, `PATCH /lookups/:group/:id`, `DELETE /lookups/:group/:id` (`settings` create, edit, delete). One generic service; the group names come from a fixed list, never from raw input into SQL.
- [x] Remove = `is_active = FALSE`. Permanent delete only if unused. Adding an old name reactivates it. Names unique ignoring case.
- [x] Quick add: `POST /lookups/ports/quick` (PI or shipment rights), `/sellers/quick` (contract rights), `/insuranceCompanies/quick` (LC rights).
- [x] Flags: one default vessel status and discharge status, one pinned document type. Block changing `requires_container_qty` on a packaging type in use. Changing `is_final` can clash with the open voyage rule → 409.

**Tests:** add, rename, deactivate, reactivate, delete unused and used, quick add rights, flag rules.
**Exit check:** manage a bank and a vessel status end to end.

### Phase 5: File service
- [x] `upload.js`, `POST /files` (staging), `GET /files/:id`, `GET /files/:id/download`.
- [x] Service functions used by later phases: `attach`, `detach`, `moveToContractFolder`, `renameContractFolder`, `toFolderName`.

**Tests:** type and size limits, path traversal names (`../`), non ASCII names, foreign staged file refused, move and rollback.
**Exit check:** upload a file, see it in `_staging`, open and download it.

How later phases use it: wrap the save in `withFileMoves((moves) => prisma.$transaction(...))`, call `syncFiles(tx, moves, { type, parentId, contractNo, fileIds, actor })` with `fileIdsSchema` for the request, and `renameContractFolder` on a contract rename.

### Phase 6: Contract assignments
- [x] `GET /assignments/mine`, `GET /assignments/history`, and for admins: `GET /assignments?userId=`, `GET /assignments/assignable`, `POST /assignments`, `POST /assignments/:id/release`.
- [x] Assign, transfer, release; only active users; history for every action (append only).

**Tests:** reserve a new number, transfer, release, duplicate, disabled user, non admin refused.
**Exit check:** reserve a number for a `USER`; it appears in their `mine` list.

### Phase 7: Sales contracts
- [ ] `GET /contracts`, `GET /contracts/:contractNo`, `POST`, `PATCH`, `DELETE`.
- [ ] Create: a `USER` needs a reserved number; link reservation and history; reuse a soft deleted row.
- [ ] On create, also set `linked_contract_no` on the earlier history rows of that number (so the history follows a later rename). `completedContractNos` (`contracts.status.js`) gives `isPending`.
- [ ] Edit: rename rules (section 6) including the folder; lock `total_qty` and `currency_id` once a PI or LC exists; container qty rule.
- [ ] Delete: soft delete (trigger cascades); keep the assignment as a reservation.
- [ ] Files; enrichment fields. Load them with a fixed number of queries, not one query per row.

**Tests:** create, duplicate, rename (with PI/LC test data), delete cascade, create again, access by role, folder collision.
**Exit check:** create with a file, rename, see the folder and `storage_path` change, delete, create again.

### Phase 8: PI and SPI
- [ ] `GET /pis`, `GET /pis/:id`, `POST`, `PATCH`, `DELETE`.
- [ ] One PI per contract; new PI only for `ACTIVE`; at least one SPI; SPI numbers unique across all contracts; total equals contract qty within tolerance; LC and BL/CI blocks; SPI save order (section 6); files.
- [ ] When a PI moves to another contract, move its files to the new contract folder.

**Tests:** every error the mock gives, 3 decimal totals, SPI swap, removal blocks, two saves at once.
**Exit check:** create a PI with two SPIs, edit it, see amounts from `v_spi_details`.

### Phase 9: LC and amendments
- [ ] `GET /lcs`, `GET /lcs/:id`, `POST /lcs` (`{ header, items }`, several LCs in one transaction), `PATCH /lcs/:id`, `DELETE`.
- [ ] One LC per SPI; qty and amount within SPI plus tolerance; `UPAS` needs payment days; expiry after issue; currency from the contract.
- [ ] Amendments: match by `id`; add, update, remove; renumber `seq_no` after `SET CONSTRAINTS uq_lc_amendments_lc_seq DEFERRED`; at least one reason; file optional.
- [ ] Current value, expiry and status from the views.

**Tests:** limits, duplicates, all-or-nothing create, amendment reorder, current value and expiry.
**Exit check:** open two LCs on one contract, amend one, see current value and expiry.

### Phase 10: Shipments, BL/CI and checklist
- [ ] `GET /shipments`, `GET /shipments/:id`, `POST`, `PATCH`, `DELETE`.
- [ ] At least one contract, no contract twice; one vessel per contract; one open voyage per vessel name and IMO.
- [ ] BL/CI: SPI belongs to that contract's PI; BL qty within SPI qty plus tolerance; duty paid and discharge permission qty not above total BL qty; empty → `NULL`; with or without LC.
- [ ] LOI/OBL default when not chosen. Checklist item saved only with a file.
- [ ] Update children by `id`; soft delete removed contracts.

**Tests:** every rule, final status frees the vessel name, checklist file folder with one and two contracts.
**Exit check:** create a vessel with two contracts, add BL/CI and a checklist file, finish the voyage, create a new voyage with the same name.

### Phase 11: Reports and dashboard
- [ ] `GET /reports/vessel-rows`, `GET /reports/vessels/:shipmentId`: same row shape as `services/mock/reports.js`; contracts with no vessel included.
- [ ] The mock has no dashboard service (the screen uses the list endpoints). Build `dashboard/` only if those lists become slow.

**Tests:** totals against known test data; deleted rows never appear.
**Exit check:** report totals equal the contract, LC and BL figures.

### Phase 12: Connect the frontend
Do it module by module. Each step has its own check, and the owner confirms each.
**The owner decided to connect ready modules early, without changing screen files.** Only `services/` changes (`services/http/`). Step 1 (sign-in, users, master data) is done; connect the next ones after their backend phase.
- [ ] 12.1 `services/http/` client (token, errors, file open and download with the token); switch by `VITE_API_MODE`; keep the same function names.
- [x] 12.2 Login and users.
- [x] 12.3 Master data. `lookups.update` saves one whole object today; the Settings screens must use the per item calls. `settings.spiTolerancePct` is not used (tolerance comes from the contract): remove it.
- [x] 12.3b Master data calls: groups use the mock names; `DELETE` hides a value (`?permanent=true` deletes); quick add returns one item. The Settings screens check only `settings.edit`; add and remove need `settings.create` and `settings.delete`.
- [ ] 12.4 Assignments and contracts (`contractId` → `contractNo`, see `DataBaseTable.md` 12.2).
- [ ] 12.4b Assignment calls: the dialog sends `linkedContractNo` (not `contractId`); history takes `contractNo` only; release returns 204.
- [ ] 12.5 PI and LC.
- [ ] 12.6 Shipments, reports, dashboard.
- [ ] 12.7 Small gaps: packaging `requires_container_qty` checkbox, units from master data, vessel status flags instead of the name "Discharged", tolerance maximum 100, input length limits, whole number payment days.
- [ ] 12.8 Remove mock services and demo data.

**Exit check:** every screen works (create, view, edit, delete) with `SYSTEM_ADMIN`, `ADMIN` and `USER`.

### Phase 13: Hardening and release
There is no server yet. Do the first three tasks and the `README.md` on the local machine; do the server tasks when the owner gives the server details.
- [ ] Every rule of section 6 and `DataBaseTable.md` section 12 has a test.
- [ ] Cleanup job (files, expired sessions).
- [ ] Backup and a **tested restore**: `pg_dump` and `cims-files/uploads` together.
- [ ] Production: HTTPS, Windows service or PM2, `ENVIRONMENT=PRODUCTION`, limited database role, restricted PostgreSQL access.
- [ ] If a reverse proxy is used, check that `%2F` in contract numbers reaches the backend unchanged.
- [ ] `README.md`: install, configure, run, update, restore.

**Exit check:** a fresh install on the server works by following the README only.

---

## 9. Points

### Decided

| # | Question | Decision |
|---|---|---|
| 1 | Backend folder | `D:\CIMS_TestPhase\cims-backend` |
| 2 | Language | JavaScript |
| 3 | Session length | 12 hours |
| 4 | Upload folder | `D:\CIMS_TestPhase\cims-files\uploads` |
| 5 | Same server for frontend and backend | Yes |
| 6 | Files of a shipment with several contracts | Contract files go to their own contract folder; checklist files go to the first contract's folder |
| 7 | `/` in a contract number | Replaced by `-` in the folder name |
| 8 | Database for development | PostgreSQL on this machine: `localhost:5433`, database `CIMS_DB`, user `nayem` |
| 9 | Server | None yet. The values in `backendInstructions.md` were examples only. The owner will give the details later |
| 10 | Remove an SPI or PI that has BL/CI data | Blocked with 409 |
| 11 | Database for tests | `localhost:5433`, database `CIMS_DB_TEST`, user `nayem` (created by the owner) |
| 12 | A sign-in must not change the user's `updated_at` | Fixed by `prisma/sql/002_users_last_login_keeps_updated_at.sql` |

### Open (the default is used unless the owner decides otherwise)

| # | Question | Default | Needed by |
|---|---|---|---|
| 1 | Rename a contract to the number of a deleted contract? The deleted row still holds that number. | Block with 409 | Phase 7 |
| 2 | Read access map in section 6 | As written | Phase 7 |

---

## 10. Progress log

| Date | Phase | Result | Notes |
|---|---|---|---|
| 2026-12-07 | 0 | Done | PostgreSQL 18.6. `CIMS_DB` matches `schema.sql` exactly. |
| 2026-12-07 | 1 | Done, 35 tests pass | `prisma-client` generator kept. App connection set to UTC (see section 4). `npm audit`: 3 high in the Prisma CLI (dev only), no safe fix yet. |
| 2026-12-07 | 2 | Done, 73 tests pass | Login limit: 20 failed attempts per 15 minutes per address. `CIMS_DB` already has two System Administrators (`nayem`, `s.admin`). |
| 2026-12-07 | 2 (fix) | 78 tests pass | SQL file 002: tested on `CIMS_DB_TEST`. Run on `CIMS_DB` and verified (owner confirmed). |
| 2026-12-07 | 2 (API test) | 81 tests and 65 live HTTP checks pass | Fixed: zero byte and unknown request encoding gave 500; the query string was written to the log. |
| 2026-12-07 | 3 | Done, 132 tests pass | Changing your own password keeps the current session and ends the others. `releaseAllForUser` is in `assignments.service.js`, ready for Phase 6. |
| 2026-12-07 | 3 (API test) | 134 tests and 90 live HTTP checks pass | Fixed: a broken % code in the address gave 500. |
| 2026-12-08 | 4 | Done, 189 tests pass | Fixed: simultaneous quick add of one name gave 409. Master data tests reset the test database when they finish. |
| 2026-12-08 | 4 (API test) | 189 tests and 333 live HTTP checks pass | No bugs found. |
| 2026-12-08 | 5 | Done, 236 tests pass | Added a content check (first bytes must fit the extension). Tests use a temporary upload folder. |
| 2026-12-08 | 6 | Done, 273 tests pass | Fixed two problems in the Phase 3 user changes: a deleted user could keep a contract assigned at the same moment, and a deadlock between assigning and disabling. |
| 2026-12-08 | 12, step 1 | Sign-in, users, master data connected | 23 service checks and a browser test pass. `services/http/` has the client (file open and download not done yet: 12.1). Switch back with `VITE_API_MODE=mock`. |
