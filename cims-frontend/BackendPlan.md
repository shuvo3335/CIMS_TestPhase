# CIMS: Backend Plan (Step 3)

The database is designed (`schema.sql`, 40 tables, 3 views, database `CIMS_DB`, PostgreSQL 15+). This file is the build plan for the backend.

**Related files (read before coding):**
- [`DataBaseTable.md`](DataBaseTable.md): database design. Section 12 has the business rules, section 13 maps form fields to columns.
- [`schema.sql`](schema.sql): the source of truth for tables, triggers and views.
- The mock services that the API copied were removed in step 12.8 (they are in git history).
- [`backendInstructions.md`](backendInstructions.md): the owner's notes (folder structure, `.env`).

---

## 0. How to work with this plan (rules for Claude)

Build **one phase at a time**. A request such as "do Phase 2" means Phase 2 only.

**For every phase:**
1. Read this file and the related section of `DataBaseTable.md`.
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

**Where we are (2026-12-09):** Phases 0 to 11 are done. Frontend connected: sign-in, users, master data, contracts, assignments, files, PI, LC, shipments, reports (every module). Steps 12.7 and 12.8 are done: no mock data is left. **Phase 13, local part (rule tests, cleanup job, backup and restore, README, daily backup task) is done. LAN test setup (other PCs on the network) and the new-tab sign-in sharing are also done: see the progress log (2026-12-09) and the README section "Use from other computers on the network". Left: only the server tasks of Phase 13 (HTTPS, auto start, production database role, proxy `%2F` check, daily backup task on the server). Do them only when the owner gives the server details. Until then there is nothing planned: the owner brings new feature requests (frontend and backend) one by one, as in the LC banks update of 2026-12-09/10 (see the last lines of the progress log). Ask the owner what the next task is.**

**How a feature request is done (worked well for LC banks):** (1) ask only the questions that change the result; (2) if the database must change, say so and wait for the owner's yes; (3) backend first: new SQL file `cims-backend/prisma/sql/NNN_*.sql` (next number is 004; `npm run db:reset-test` applies all of them in name order to `CIMS_DB_TEST`), then `npm run db:pull` and `npm run db:generate` (never edit `schema.prisma` by hand), then master group (`master.groups.js`, `master.usage.js`), zod schema, mapper, service and tests; (4) apply the SQL to the real `CIMS_DB` only after the owner says so; (5) frontend through `src/services/http/*` and the hooks; touch screen files only for what the owner asked; (6) lint, build, `npm test` (now 529 tests), a browser test as below, then report and stop. Some files use CRLF line endings: keep them (multi-line edits by script must normalise and restore CRLF). Python is not installed: use node for scripts.

**How the owner wants to work:**
- Reply in Banglish or English (no Bangla script).
- Do not change the frontend design. Connect modules through `src/services/http/`; ask before touching any screen file.
- Connect ready modules early.
- Master Data save errors show only "Save failed. Data not saved."; the real reason stays in the network response. Exception: a value that a contract uses shows a warning that names it and the contract. The Users form keeps its field messages.
- After a phase, the owner often asks for a live HTTP test of all its APIs. Test on `CIMS_DB_TEST`, never with the owner's real accounts. For browser tests: backend with `CIMS_TEST_DB=1` on port 5077 and a second frontend on port 5174 (port 5060 is blocked by `fetch`).
- The owner commits to git. Do not commit.

**Backup, cleanup and restore (all done, local machine):**
- **Daily backup:** Windows Task Scheduler task **"CIMS Daily Backup"**, every day 10:00 (office time). It runs `node scripts\backup.js` in `D:\CIMS_TestPhase\cims-backend` and appends to `D:\CIMS_Backup\backup.log`. It needs only PostgreSQL and the disk, not the backend or frontend. It runs as the owner's Windows user (who must be logged on), and a missed run starts as soon as the computer is on. Change or remove it in Task Scheduler (or `Unregister-ScheduledTask`).
- **Backups:** one folder a day, `D:\CIMS_Backup\cims_<date>_<time>` (`database.dump`, `uploads`, `manifest.json`). The code never deletes them, so they pile up. Offered, not answered: delete backups older than 30 days.
- **Cleanup:** runs inside the backend (at start, then daily) and by hand with `npm run cleanup [-- --dry-run]`. Rules in section 7. It is not part of the Task Scheduler task (a stopped backend does not clean up).
- **Restore:** `npm run restore -- <backup folder> [--db NAME] [--uploads DIR]`; only into an empty database and an empty upload folder. Tested on the real `CIMS_DB` into a scratch database.
- Backups hold every password in plain text (decision Q1): keep `D:\CIMS_Backup` private. `.env` has `BACKUP_DIR=D:/CIMS_Backup` and an empty `PG_BIN` (PostgreSQL 18 is found by itself).
- `npm test` (529 tests) wipes `CIMS_DB_TEST` only; the backup test uses a temporary folder.

**Browser test, how to:**
- Backend: a small script in the scratchpad that sets `CIMS_TEST_DB=1`, `PORT=5077`, `CORS_ORIGIN=http://localhost:5174`, calls `resetTestDatabase()`, creates users and data with `tests/helpers/`, then imports `src/server.js`.
- Frontend: `VITE_API_URL=http://localhost:5077/api/v1 node node_modules/vite/bin/vite.js --port 5174 --strictPort` (run with `node`, not `npx`: an `npx` child keeps the port after the task is stopped).
- Stop both and run `npm run db:reset-test` afterwards. The owner's own servers use ports 5000 and 5173: leave them.

**State of the repositories:** Phases 7 to 11, the frontend steps and the owner corrections are in the working tree. The owner commits.
- Root repository `D:\CIMS_TestPhase`: frontend and documents.
- `cims-backend/`: its own **private** repository. `.env` is committed in it; the owner knows and accepts this. Do not raise it again.

**Offered to the owner, not answered (do not do without a yes):**
- Screens show quantities with 2 decimals; the database keeps 3 (`150.125` shows as `150.13`).
- Master Data has no card for units (the contract form reads them from the database).
- The Master Data screens check only `settings.edit`; adding and removing need `settings.create` and `settings.delete`.
- A contract with qty left inside its tolerance stays pending; it could count as complete instead (current rule: pending).

---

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

### Owner decisions of 2026-12-08 (they replace older rules)
- Total qty and currency of a contract stay editable, also after a PI or LC. A PI or LC total that then differs from the contract is normal: show the remaining qty, no mismatch warning. SPI total may be less than the contract qty, never above it plus tolerance. Contracts return `piRemainingQty` and `lcRemainingQty`, shown on the contract list and view. A contract with PI or LC qty remaining stays pending (`contracts.status.js`), even within tolerance.
- Deleting a contract also erases its uploaded files from the disk (contract, PI, LC, amendments, and shipments deleted with it). A shipment that carries other contracts keeps its files. The rows stay soft deleted.
- A master value used by a live contract (or its PI, LC or shipment) cannot be removed or deleted by anyone: 409, "USD is being used by sales contract ..." (`master.usage.js`). Later saves must take new master values with `lockActiveValue`.
- An LC is never bigger than its SPI: every LC save checks qty and amount against SPI plus tolerance, as the LC form does (this replaces the earlier answer that allowed it). An LC left above a lowered SPI or price must be corrected before anything else is saved.
- An amendment's new expiry date must be after the LC issue date: 422. The amendment value has no upper limit.
- Removing a contract from a vessel also removes its BL/CI data, without a block (confirmed; keep as it is).
- An SPI qty can still be lowered below its LC qty from the PI (asked again, no block). The LC must then be corrected before it can be saved.
- An LC cannot be moved to another contract: 409. It can change to a free SPI of the same contract (this replaces the move rule of section 6 for LC).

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
- **Contract delete:** erase the files of the contract after the save (section 6); the folder goes when it is empty.
- **Removing a file** from a record removes the link and soft deletes the `files` row.
- **Cleanup job** (Phase 13, done): works from the `files` table, file by file. It erases staged files older than 24 hours, files removed from a record more than 60 days ago, and the files of a PI, LC or vessel deleted more than 60 days ago (their rows are soft deleted; rows are never removed). It also deletes expired sessions. It never removes a folder.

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
- [x] `GET /contracts`, `GET /contracts/:contractNo`, `POST`, `PATCH`, `DELETE`.
- [x] Create: a `USER` needs a reserved number; link reservation and history; reuse a soft deleted row.
- [x] On create, also set `linked_contract_no` on the earlier history rows of that number (so the history follows a later rename). `completedContractNos` (`contracts.status.js`) gives `isPending`.
- [x] Edit: rename rules (section 6) including the folder; container qty rule. (`total_qty` and `currency_id` stay editable: owner decision.)
- [x] Delete: soft delete (trigger cascades); keep the assignment as a reservation.
- [x] Files; enrichment fields. Load them with a fixed number of queries, not one query per row.

**Tests:** create, duplicate, rename (with PI/LC test data), delete cascade, create again, access by role, folder collision.
**Exit check:** create with a file, rename, see the folder and `storage_path` change, delete, create again.

Requests send `buyerId`, `sellerId`, `incotermId`, `countryId`, `transportationMethodId`, `unitId`, `currencyId`, `packagingTypeId`, `tolerance`, `date` and `files`; responses add the names (`buyer`, `seller`, `incoterms`, `country`, `transportationMethod`, `unit`, `currency`, `packaging`). `PATCH` changes only the fields that are sent.

How later phases use it (`utils/contractAccess.js`): inside the transaction, `lockContract(tx, contractNo)`, then `assertCanModifyContract(tx, user, contractNo)`.

### Phase 8: PI and SPI
- [x] `GET /pis`, `GET /pis/:id`, `POST`, `PATCH`, `DELETE`.
- [x] One PI per contract; new PI only for `ACTIVE`; at least one SPI; SPI numbers unique across all contracts; SPI total not above contract qty plus tolerance (less is allowed, the rest shows as remaining: owner decision); LC and BL/CI blocks; SPI save order (section 6); files.
- [x] A PI and its SPIs cannot be moved or added to another contract: 409 (owner decision; it replaces the old "move the files with the PI" task and the move rule of section 6 for PI).

**Tests:** every error the mock gives, 3 decimal totals, SPI swap, removal blocks, two saves at once.
**Exit check:** create a PI with two SPIs, edit it, see amounts from `v_spi_details`.

Requests send `contractNo`, `piNo`, `spiDate`, `spiValidity`, `unitPrice`, `polId`, `podId`, `files` and `spis: [{ id?, spiNo, qty }]`; responses add `pol`, `pod` and the contract data. A new PI needs an `ACTIVE` contract. The SPI total is checked when `spis` is sent. An SPI qty may be lowered below the qty of its LC (owner decision). Deleting a PI keeps its files until the contract is deleted.

For Phase 9 and 10: lock the contract (`lockContract`) before saving an LC or BL/CI, so that its SPI cannot be removed at the same moment.

### Phase 9: LC and amendments
- [x] `GET /lcs`, `GET /lcs/:id`, `POST /lcs` (`{ header, items }`, several LCs in one transaction), `PATCH /lcs/:id`, `DELETE`.
- [x] One LC per SPI; qty and amount within SPI plus tolerance; `UPAS` needs payment days; expiry after issue; currency from the contract.
- [x] Amendments: match by `id`; add, update, remove; renumber `seq_no` after `SET CONSTRAINTS uq_lc_amendments_lc_seq DEFERRED`; at least one reason; file optional.
- [x] Current value, expiry and status from the views.

**Tests:** limits, duplicates, all-or-nothing create, amendment reorder, current value and expiry.
**Exit check:** open two LCs on one contract, amend one, see current value and expiry.

`POST /lcs` sends `header: { contractNo, lcType, paymentDurationDays, bankId }` and `items: [{ spiId, lcNo, issueDate, expiryDate, doneQty, insuranceCoverNoteNo, insuranceCompanyId, files, amendments }]`. `PATCH` takes the same fields flat and changes only what is sent. An amendment is `{ id?, date, value, reasonIds, newShipmentDate, newExpiryDate, charge, remarks, files }`, in order (the order is the number). Responses add the names (`bank`, `insuranceCompany`, `reasons`), `amount`, `currency`, `currentValue`, `currentExpiryDate`, `expiryStatus`, `valueChange` and the PI, SPI and contract data. The server ignores a sent amount or currency.

The frontend uses these through `services/http/lcs.js`.

### Phase 10: Shipments, BL/CI and checklist
- [x] `GET /shipments`, `GET /shipments/:id`, `POST`, `PATCH`, `DELETE`.
- [x] At least one contract, no contract twice; one vessel per contract; one open voyage per vessel name and IMO.
- [x] BL/CI: SPI belongs to that contract's PI; BL qty within SPI qty plus tolerance; duty paid and discharge permission qty not above total BL qty; empty → `NULL`; with or without LC.
- [x] LOI/OBL default when not chosen. Checklist item saved only with a file.
- [x] Update children by `id`; soft delete removed contracts.

**Tests:** every rule, final status frees the vessel name, checklist file folder with one and two contracts.
**Exit check:** create a vessel with two contracts, add BL/CI and a checklist file, finish the voyage, create a new voyage with the same name.

Requests send `vesselName`, `vesselTypeId`, `imoNo`, `flag`, `shipper`, `consignee`, `notifyParty`, `portOfRegistry`, `loadPortId`, `holdHatch`, `demurrageRate`, `vesselStatusId`, `eta`, `etc`, `sld`, `contracts: [{ contractNo, dischargeAgainst, loiStatusId, oblStatusId, dutyPaidQty, dischargePermissionQty, importPermitQty, remarks, spiDocs: [{ spiId, blNo, blDate, blQty, ciNo, ciDate, ciAmount }] }]` and `documents: [{ documentTypeId, files }]`. Responses add the names (`vesselType`, `status`, `loadPort`, `loi`, `obl`, `docType`). A contract is matched by its number and a BL/CI row by its SPI. The server calculates the CI amount; a sent `ciAmount` only says that the form recalculated it.

The frontend uses these through `services/http/shipments.js`. The form checks the BL limit on save only for SPIs with an LC; the backend checks every SPI.

### Phase 11: Reports and dashboard
- [x] `GET /reports/vessel-rows`, `GET /reports/vessels/:shipmentId`: same row shape as `services/mock/reports.js`; contracts with no vessel included.
- [x] The mock has no dashboard service (the screen uses the list endpoints). Build `dashboard/` only if those lists become slow.

**Tests:** totals against known test data; deleted rows never appear.
**Exit check:** report totals equal the contract, LC and BL figures.

Both need `reports` view. Rows have `contractNo` (no `contractId`); `id` is `<shipmentId>:<contractNo>` or `unassigned:<contractNo>`. No dashboard API was built.

The frontend uses these through `services/http/reports.js`.

### Phase 12: Connect the frontend
Do it module by module. Each step has its own check, and the owner confirms each.
**The owner decided to connect ready modules early, without changing screen files.** Only `services/` changes (`services/http/`). Step 1 (sign-in, users, master data) is done; connect the next ones after their backend phase.
- [x] 12.1 `services/http/` client (token, errors, file open and download with the token); switch by `VITE_API_MODE`; keep the same function names.
- [x] 12.2 Login and users.
- [x] 12.3 Master data. `lookups.update` saves one whole object today; the Settings screens must use the per item calls. `settings.spiTolerancePct` is not used (tolerance comes from the contract): remove it.
- [x] 12.3b Master data calls: groups use the mock names; `DELETE` hides a value (`?permanent=true` deletes); quick add returns one item. The Settings screens check only `settings.edit`; add and remove need `settings.create` and `settings.delete`.
- [x] 12.4 Assignments and contracts (`contractId` → `contractNo`, see `DataBaseTable.md` 12.2).
- [x] 12.4b Assignment calls: done in `services/http/assignments.js`, no screen change.
- [x] 12.4c Contract ids in screen links: the id is the number made address safe (`services/http/contractIds.js`, `CIMS/2026/001` → `CIMS~2F2026~2F001`). Every module is connected.
- [x] 12.5 PI and LC (`services/http/pis.js`, `services/http/lcs.js`, no screen change). The LC form does not keep amendment ids: `lcs.js` matches them by files, then values, then order.
- [x] 12.6 Shipments, reports, dashboard (`services/http/shipments.js`, `services/http/reports.js`, no screen change). `shipments.js` adds the empty BL/CI rows the view page shows; `reports.js` gives an empty list without `reports` view, for the dashboard.
- [x] 12.7 Small gaps: packaging `requires_container_qty` checkbox, units from master data, vessel status flags instead of the name "Discharged" (also the default statuses and the pinned document), tolerance maximum 100, input length limits, whole number payment days.
- [x] 12.8 Remove mock services and demo data (also the Demo Data page, the demo accounts on the sign-in page, the preview texts, `VITE_API_MODE` and the `localforage` package).

**Exit check:** every screen works (create, view, edit, delete) with `SYSTEM_ADMIN`, `ADMIN` and `USER`. (Browser tests so far used `SYSTEM_ADMIN`; `ADMIN` and `USER` rules are covered by the backend tests, not yet clicked through.)

### Phase 13: Hardening and release
There is no server yet. Do the first three tasks and the `README.md` on the local machine; do the server tasks when the owner gives the server details.
- [x] Every rule of section 6 and `DataBaseTable.md` section 12 has a test. (Checked rule by rule: the module tests cover almost all; `tests/rules.test.js` adds the read-access map, the System Administrator and the user ID letter case.)
- [x] Cleanup job (files, expired sessions). `src/modules/maintenance/cleanup.service.js`; runs when the server starts and daily; `npm run cleanup [-- --dry-run]`. Owner decision 2026-12-09: files deleted long ago are erased after **60 days**.
- [x] Backup and a **tested restore**: `pg_dump` and `cims-files/uploads` together. `npm run backup` / `npm run restore` (`scripts/lib/backup.js`), folder `D:/CIMS_Backup` (`BACKUP_DIR`). Restore only into an empty database and an empty upload folder.
- [ ] Production: HTTPS, Windows service or PM2, `ENVIRONMENT=PRODUCTION`, limited database role (a restore needs `CREATE EXTENSION pg_trgm`, which the database owner can do), restricted PostgreSQL access, the daily backup task, and a copy of the backups on another disk or machine.
- [ ] If a reverse proxy is used, check that `%2F` in contract numbers reaches the backend unchanged.
- [x] `README.md`: install, configure, run, update, restore, backup, cleanup. (Server details still to add.)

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
| 13 | Rename a contract to the number of a deleted contract | Blocked with 409 |
| 14 | Read access map in section 6 | As written |
| 15 | Files of a deleted record, and files removed from a record | Erased from the disk **60 days** later by the cleanup job (2026-12-09) |
| 16 | Backup folder | `D:/CIMS_Backup` (`BACKUP_DIR`) |
| 17 | Backup time on the local machine | Every day 10:00 (task "CIMS Daily Backup") |

### Open

None.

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
| 2026-12-08 | 7 | Done, 329 tests and the live exit check pass | Assigning a number now takes the same lock as creating a contract, so a reservation cannot stay unlinked beside its new contract. A rename also links the history of the new number. |
| 2026-12-08 | 7 (owner corrections) | 335 tests pass | No qty or currency lock; contract delete erases its files; used master values cannot be removed, with a warning on the Master Data screen (checked in the browser). |
| 2026-12-08 | 12, step 2 | Contracts, assignments and files connected; 336 backend tests pass | Browser test: create with a file, preview, download, edit, rename, transfer, delete. No screen file changed. |
| 2026-12-08 | 8 | Done, 388 tests and the live exit check pass | Owner: lowering an SPI qty below its LC qty stays allowed; a PI cannot move to another contract. |
| 2026-12-08 | 12, step 3 | PI connected | Browser test: create with two SPIs and a file, view, edit, list, delete, server error messages. |
| 2026-12-08 | 9 | Done, 432 tests and the live exit check pass | Owner: an LC cannot move to another contract, and cannot be above its SPI (changed later the same day). Expiry status uses the office date, not the view's. |
| 2026-12-08 | 12, step 4 | LC connected | Browser test: create with LC and amendment files, date check error on its field, view, add and remove an amendment, delete, list. No screen file changed. |
| 2026-12-08 | 10 | Done, 473 tests and the live exit check pass | BL qty is checked for every SPI on every save. Not connected to the frontend yet. |
| 2026-12-08 | 12, step 5 | Shipments connected | Browser test: create with two contracts, BL/CI and a checklist file, server limit error, view, edit to Discharged, list, dashboard, contract view, delete. No screen file changed. |
| 2026-12-08 | 11 | Done, 486 tests and the live exit check pass | No dashboard API needed. Not connected to the frontend yet. |
| 2026-12-08 | 12, step 6 | Reports connected; every module now uses the backend | Browser test: report rows and totals, commodity filter, single vessel report, dashboard, a user without `reports` view. Print not tested. No screen file changed. |
| 2026-12-08 | 12.7 and 12.8 | Done | Footer preview texts removed. Lint, build, 486 backend tests and a browser test (master data flag and rename, contract, shipment defaults) pass. |
| 2026-12-09 | 13 (local part) | 519 tests and lint pass | Cleanup job (60 days), backup to `D:/CIMS_Backup` and restore (checked on the real `CIMS_DB` into a scratch database: all 40 tables, every row, 4 files byte for byte, time zone), README. Restore refuses a non-empty database or folder. Server tasks wait for the server details. |
| 2026-12-09 | 13 (backup task) | Done | Task Scheduler task "CIMS Daily Backup", 10:00 daily, log `D:/CIMS_Backup/backup.log`; run once by hand, result 0. |
| 2026-12-09 | LAN test and tab sign-in | Done | Backend `CORS_ORIGIN` is now a comma-separated list (`env.corsOrigins`, used by `cors({ origin })`); `.env` allows `http://localhost:5173` and `http://<this PC IP>:5173`. Frontend `.env` `VITE_API_URL` points to the PC IP; `npm run dev:lan` (`vite --host`) opens the port; Windows Firewall rule "CIMS test" (TCP 5173, 5000; needs the testers on the same subnet, otherwise widen `RemoteAddress`). Sign-in stays per tab (`sessionStorage`); `authStore.js` shares it between tabs of one browser with a BroadcastChannel (`cims:auth`), so "open in new tab" no longer asks to sign in, and logout in one tab signs out the others; `main.jsx` waits up to 250 ms (`adoptSessionFromOtherTab`) before the first render. Tests: `health` and `env` pass. Test data from LAN testers goes into the real `CIMS_DB`; at deploy both `.env` addresses change to the server address. |
| 2026-12-09 | LC banks (backend) | 529 tests and lint pass | `prisma/sql/003_lc_advising_and_discounting_bank.sql` (owner approved): table `discounting_banks`; `letters_of_credit.advising_bank_id` (Banks list) and `discounting_bank_id`, both optional. API: lookup group `discountingBanks` (CRUD, quick add with lc permission); LC header takes `advisingBankId`, `discountingBankId` and returns `advisingBank`, `discountingBank`; discounting bank is stored only for UPAS (SIGHT clears it); Banks and Discounting Banks cannot be removed while an LC uses them. Applied to `CIMS_DB_TEST` and the real `CIMS_DB` (7 old LCs unchanged). |
| 2026-12-10 | LC banks (frontend) | Done, build and lint pass, owner tested on screen | LC form: "Bank Name" is now "Issuing Bank"; new optional "Advising Bank" (Banks list); "Discounting Bank" appears only for UPAS, with an "Add" option for a new name (quick add, `lookups.addDiscountingBank`). SIGHT hides and clears it. LC view, LC list (search too) and contract LC table show the banks. Master Data > Finance & Banking has a "Discounting Banks" card (add, rename, delete; in-use warning names the contract). Files: `LCFormPage`, `LCViewPage`, `LCListPage`, `LCContractViewPage`, `features/lc/schema.js`, `SettingsPage`, `hooks/useApi.js`, `services/http/lcs.js`, `services/http/lookups.js`. Owner approved these screen changes. Not changed: Vessel report (`VesselDetailPage.jsx`, `lcBank`) still says "Bank". |

| 2026-12-10 | LC insurance details, backend part (waiting for the owner's go for the real `CIMS_DB` and the frontend) | New `cims-backend/prisma/sql/004_lc_insurance_details.sql` (applied to `CIMS_DB_TEST` only): 7 optional columns on `letters_of_credit`: `insurance_valid_from/to`, `insurance_spi_amount`, `insurance_tolerance_pct`, `insurance_amount` (= base x (1 + tolerance/100), contract currency), `insurance_dollar_rate`, `insured_amount_bdt` (= amount x rate). The backend always works out the two calculated values (sent ones are ignored); BDT contract: rate = 1; tolerance blank = 0; rate or tolerance without the SPI amount: 422. LC API returns/accepts `insuranceValidFrom`, `insuranceValidTo`, `insuranceSpiAmount`, `insuranceTolerancePct`, `insuranceDollarRate` and returns `insuranceAmount`, `insuredAmountBdt`; the vessel report row has `insuranceAmount` (unit = `lcCurrency`). 17 new tests, `npm test` 546 pass, lint clean. Run `CIMS_TEST_DB=1 npm run db:pull` (plain `db:pull` reads the real DB). |
| 2026-12-10 | LC insurance details: SQL applied to real `CIMS_DB` (backup first), frontend done | 004 applied to `CIMS_DB`; service-level check on the real DB (create, edit, get; test LC deleted again). Frontend (owner approved): LC form card has Insurance Valid From/To, Insurance SPI Amount and Tolerance % (editable, filled from the SPI and the contract when an SPI is picked), gray Insurance Amount (with currency), Dollar Rate (disabled for a BDT contract) and gray Insured Amount (BDT); the same figures show on the LC form summary, LC view, LC list (new columns) and the Vessel report (Insurance Amount with `lcCurrency`, footer colSpan 5). Old LCs show empty fields and are filled by an edit. Files: `LCFormPage`, `LCViewPage`, `LCListPage`, `features/lc/schema.js`, `services/http/lcs.js`, `VesselDetailPage`. Browser test on test DB: create (rate 123 -> 20,295,000 BDT), view and edit reload OK. Not changed: `LCContractViewPage`. Owner's server (port 5000) must be restarted. |
| 2026-12-10 | `schema.sql` and `DataBaseTable.md` brought up to date | `schema.sql` now holds 001 to 004 in one file (41 tables): `discounting_banks`, the LC advising/discounting bank and insurance columns, the users sign-in trigger. Checked: run on an empty scratch database, then columns, constraints, indexes, triggers, views and seed counts compared with `CIMS_DB_TEST` (001 to 004): all the same; scratch database dropped. `DataBaseTable.md`: ER diagram, lookup list, section 8.1, field mapping 13.6, 13.8, 13.9. `cims-backend/prisma/sql/001_schema.sql` is left as the first version (002 to 004 apply on top of it). Comments on the new columns exist only in `schema.sql`, not in the real `CIMS_DB`. |
