-- =====================================================================
-- CIMS (Contract & Import Management System) - PostgreSQL schema
-- Target: PostgreSQL 15 or newer
--
-- How to run (on a NEW, EMPTY database; here: database "CIMS_DB", user "nayem"):
--   pgAdmin 4: right click the CIMS_DB database > Query Tool, open this file
--              (folder icon) and press Execute (F5).
--   or psql:   psql -U nayem -d "CIMS_DB" -v ON_ERROR_STOP=1 -f schema.sql
-- The script has no database name or user inside, so it runs on any database.
--
-- The whole script runs in one transaction. If anything fails, nothing
-- is created. Design notes are in DataBaseTable.md.
--
-- Current version (2026-12-10): includes the later changes that are also kept as
-- upgrade steps in cims-backend/prisma/sql/ (002 users trigger, 003 advising and
-- discounting banks, 004 LC insurance details). A new database needs only this file.
-- =====================================================================

BEGIN;

SET client_encoding = 'UTF8';

-- Used for fast "contains" search (ILIKE '%text%').
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ---------------------------------------------------------------------
-- 1. ENUM types (fixed values that the application logic depends on)
-- ---------------------------------------------------------------------
CREATE TYPE contract_status           AS ENUM ('ACTIVE', 'CLOSED');
CREATE TYPE lc_type                   AS ENUM ('SIGHT', 'UPAS');
CREATE TYPE discharge_basis           AS ENUM ('LOI', 'OBL');
CREATE TYPE payment_acceptance_status AS ENUM ('PENDING', 'ACCEPTED', 'PAID');
CREATE TYPE assignment_status         AS ENUM ('active', 'released');
CREATE TYPE assignment_action         AS ENUM ('ASSIGN', 'TRANSFER', 'RELEASE', 'AUTO_UNASSIGN', 'MIGRATION');

-- ---------------------------------------------------------------------
-- 2. Users, roles and permissions
-- ---------------------------------------------------------------------
CREATE TABLE roles (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code        VARCHAR(30)  NOT NULL,
    name        VARCHAR(60)  NOT NULL,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT uq_roles_code UNIQUE (code)
);

CREATE TABLE users (
    user_id        VARCHAR(200) PRIMARY KEY,
    user_name      VARCHAR(200) NOT NULL,
    password       VARCHAR(200) NOT NULL,
    role_id        BIGINT       NOT NULL REFERENCES roles (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    is_active      BOOLEAN      NOT NULL DEFAULT TRUE,
    last_login_at  TIMESTAMPTZ,
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by     VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    updated_by     VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    deleted_at     TIMESTAMPTZ,
    deleted_by     VARCHAR(200) REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_users_user_id CHECK (user_id ~ '^[A-Za-z0-9._-]{3,}$'),
    CONSTRAINT ck_users_user_name CHECK (char_length(btrim(user_name)) >= 2),
    CONSTRAINT ck_users_password CHECK (char_length(password) >= 6)
);
-- user_id is the primary key: unique ignoring case, and a deleted user_id stays taken.
CREATE UNIQUE INDEX uq_users_user_id_lower ON users (lower(user_id));
CREATE INDEX ix_users_role_id ON users (role_id);

CREATE TABLE modules (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code        VARCHAR(30)  NOT NULL,
    name        VARCHAR(60)  NOT NULL,
    sort_order  SMALLINT     NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT uq_modules_code UNIQUE (code)
);

CREATE TABLE permissions (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    module_id   BIGINT       NOT NULL REFERENCES modules (id) ON DELETE CASCADE ON UPDATE RESTRICT,
    action      VARCHAR(10)  NOT NULL,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT uq_permissions_module_action UNIQUE (module_id, action),
    CONSTRAINT ck_permissions_action CHECK (action IN ('view', 'create', 'edit', 'delete'))
);

CREATE TABLE user_permissions (
    user_id        VARCHAR(200)      NOT NULL REFERENCES users (user_id) ON DELETE CASCADE ON UPDATE CASCADE,
    permission_id  BIGINT      NOT NULL REFERENCES permissions (id) ON DELETE CASCADE ON UPDATE RESTRICT,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by     VARCHAR(200)      REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    PRIMARY KEY (user_id, permission_id)
);
CREATE INDEX ix_user_permissions_permission_id ON user_permissions (permission_id);

CREATE TABLE user_sessions (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id       VARCHAR(200)       NOT NULL REFERENCES users (user_id) ON DELETE CASCADE ON UPDATE CASCADE,
    token_hash    VARCHAR(255) NOT NULL,
    ip_address    INET,
    user_agent    VARCHAR(500),
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
    last_seen_at  TIMESTAMPTZ,
    expires_at    TIMESTAMPTZ  NOT NULL,
    revoked_at    TIMESTAMPTZ,
    CONSTRAINT uq_user_sessions_token_hash UNIQUE (token_hash),
    CONSTRAINT ck_user_sessions_expiry CHECK (expires_at > created_at)
);
CREATE INDEX ix_user_sessions_user_id ON user_sessions (user_id);
CREATE INDEX ix_user_sessions_expires_at ON user_sessions (expires_at);

-- ---------------------------------------------------------------------
-- 3. Master data (lookup tables)
-- ---------------------------------------------------------------------
CREATE TABLE currencies (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code        VARCHAR(5)   NOT NULL,
    sort_order  INTEGER      NOT NULL DEFAULT 0,
    is_active   BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by  VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    updated_by  VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_currencies_code CHECK (btrim(code) <> '')
);
CREATE UNIQUE INDEX uq_currencies_code ON currencies (lower(code));

CREATE TABLE units (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code        VARCHAR(10)  NOT NULL,
    sort_order  INTEGER      NOT NULL DEFAULT 0,
    is_active   BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by  VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    updated_by  VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_units_code CHECK (btrim(code) <> '')
);
CREATE UNIQUE INDEX uq_units_code ON units (lower(code));

CREATE TABLE incoterms (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code        VARCHAR(10)  NOT NULL,
    sort_order  INTEGER      NOT NULL DEFAULT 0,
    is_active   BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by  VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    updated_by  VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_incoterms_code CHECK (btrim(code) <> '')
);
CREATE UNIQUE INDEX uq_incoterms_code ON incoterms (lower(code));

CREATE TABLE ports (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name        VARCHAR(200) NOT NULL,
    sort_order  INTEGER      NOT NULL DEFAULT 0,
    is_active   BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by  VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    updated_by  VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_ports_name CHECK (btrim(name) <> '')
);
CREATE UNIQUE INDEX uq_ports_name ON ports (lower(name));

CREATE TABLE countries (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name        VARCHAR(200) NOT NULL,
    sort_order  INTEGER      NOT NULL DEFAULT 0,
    is_active   BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by  VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    updated_by  VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_countries_name CHECK (btrim(name) <> '')
);
CREATE UNIQUE INDEX uq_countries_name ON countries (lower(name));

-- Packaging types are editable in Master Data. requires_container_qty replaces
-- the old "name contains container" rule of the frontend (open question Q22).
CREATE TABLE packaging_types (
    id                      BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name                    VARCHAR(200) NOT NULL,
    requires_container_qty  BOOLEAN      NOT NULL DEFAULT FALSE,
    sort_order              INTEGER      NOT NULL DEFAULT 0,
    is_active               BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at              TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at              TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by              VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    updated_by              VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_packaging_types_name CHECK (btrim(name) <> '')
);
CREATE UNIQUE INDEX uq_packaging_types_name ON packaging_types (lower(name));

CREATE TABLE transportation_methods (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name        VARCHAR(200) NOT NULL,
    sort_order  INTEGER      NOT NULL DEFAULT 0,
    is_active   BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by  VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    updated_by  VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_transportation_methods_name CHECK (btrim(name) <> '')
);
CREATE UNIQUE INDEX uq_transportation_methods_name ON transportation_methods (lower(name));

CREATE TABLE banks (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name        VARCHAR(200) NOT NULL,
    sort_order  INTEGER      NOT NULL DEFAULT 0,
    is_active   BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by  VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    updated_by  VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_banks_name CHECK (btrim(name) <> '')
);
CREATE UNIQUE INDEX uq_banks_name ON banks (lower(name));

-- Banks that discount UPAS LCs (own list, separate from banks).
CREATE TABLE discounting_banks (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name        VARCHAR(200) NOT NULL,
    sort_order  INTEGER      NOT NULL DEFAULT 0,
    is_active   BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by  VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    updated_by  VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_discounting_banks_name CHECK (btrim(name) <> '')
);
CREATE UNIQUE INDEX uq_discounting_banks_name ON discounting_banks (lower(name));

CREATE TABLE insurance_companies (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name        VARCHAR(120) NOT NULL,
    sort_order  INTEGER      NOT NULL DEFAULT 0,
    is_active   BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by  VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    updated_by  VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_insurance_companies_name CHECK (btrim(name) <> '')
);
CREATE UNIQUE INDEX uq_insurance_companies_name ON insurance_companies (lower(name));

CREATE TABLE lc_amendment_reasons (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name        VARCHAR(200) NOT NULL,
    sort_order  INTEGER      NOT NULL DEFAULT 0,
    is_active   BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by  VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    updated_by  VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_lc_amendment_reasons_name CHECK (btrim(name) <> '')
);
CREATE UNIQUE INDEX uq_lc_amendment_reasons_name ON lc_amendment_reasons (lower(name));

CREATE TABLE vessel_types (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name        VARCHAR(200) NOT NULL,
    sort_order  INTEGER      NOT NULL DEFAULT 0,
    is_active   BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by  VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    updated_by  VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_vessel_types_name CHECK (btrim(name) <> '')
);
CREATE UNIQUE INDEX uq_vessel_types_name ON vessel_types (lower(name));

CREATE TABLE vessel_statuses (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name        VARCHAR(200) NOT NULL,
    sort_order  INTEGER      NOT NULL DEFAULT 0,
    is_default  BOOLEAN      NOT NULL DEFAULT FALSE,
    is_final    BOOLEAN      NOT NULL DEFAULT FALSE,
    is_active   BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by  VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    updated_by  VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_vessel_statuses_name CHECK (btrim(name) <> ''),
    CONSTRAINT ck_vessel_statuses_default_active CHECK (NOT is_default OR is_active)
);
CREATE UNIQUE INDEX uq_vessel_statuses_name ON vessel_statuses (lower(name));
CREATE UNIQUE INDEX uq_vessel_statuses_one_default ON vessel_statuses (is_default) WHERE is_default;

CREATE TABLE discharge_statuses (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name        VARCHAR(200) NOT NULL,
    sort_order  INTEGER      NOT NULL DEFAULT 0,
    is_default  BOOLEAN      NOT NULL DEFAULT FALSE,
    is_active   BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by  VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    updated_by  VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_discharge_statuses_name CHECK (btrim(name) <> ''),
    CONSTRAINT ck_discharge_statuses_default_active CHECK (NOT is_default OR is_active)
);
CREATE UNIQUE INDEX uq_discharge_statuses_name ON discharge_statuses (lower(name));
CREATE UNIQUE INDEX uq_discharge_statuses_one_default ON discharge_statuses (is_default) WHERE is_default;

CREATE TABLE document_types (
    id               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name             VARCHAR(200) NOT NULL,
    sort_order       INTEGER      NOT NULL DEFAULT 0,
    is_pinned_first  BOOLEAN      NOT NULL DEFAULT FALSE,
    is_active        BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by       VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    updated_by       VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_document_types_name CHECK (btrim(name) <> '')
);
CREATE UNIQUE INDEX uq_document_types_name ON document_types (lower(name));
CREATE UNIQUE INDEX uq_document_types_one_pinned ON document_types (is_pinned_first) WHERE is_pinned_first;

CREATE TABLE buyers (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name        VARCHAR(200) NOT NULL,
    irc_no      VARCHAR(50),
    tin_no      VARCHAR(50),
    bin_no      VARCHAR(50),
    is_active   BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by  VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    updated_by  VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_buyers_name CHECK (btrim(name) <> '')
);
CREATE UNIQUE INDEX uq_buyers_name ON buyers (lower(name));

CREATE TABLE sellers (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name        VARCHAR(200) NOT NULL,
    is_active   BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by  VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    updated_by  VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_sellers_name CHECK (btrim(name) <> '')
);
CREATE UNIQUE INDEX uq_sellers_name ON sellers (lower(name));

-- ---------------------------------------------------------------------
-- 4. Files (content is stored on the local server disk)
-- ---------------------------------------------------------------------
CREATE TABLE files (
    id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    original_name  VARCHAR(255) NOT NULL,
    storage_path   VARCHAR(500) NOT NULL,
    mime_type      VARCHAR(150),
    size_bytes     BIGINT       NOT NULL,
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by     VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    updated_by     VARCHAR(200)       REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    deleted_at     TIMESTAMPTZ,
    deleted_by     VARCHAR(200) REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT uq_files_storage_path UNIQUE (storage_path),
    CONSTRAINT ck_files_size CHECK (size_bytes >= 0 AND size_bytes <= 20971520),
    CONSTRAINT ck_files_extension CHECK (lower(original_name) ~ '\.(pdf|jpg|jpeg|png|doc|docx|xls|xlsx)$')
);

-- ---------------------------------------------------------------------
-- 5. Sales contracts and assignment
-- ---------------------------------------------------------------------
-- contract_no is the primary key. Child tables use ON UPDATE CASCADE, so a
-- contract can still be renamed. To create a soft deleted number again, the
-- backend reuses (overwrites and undeletes) that row.
CREATE TABLE sales_contracts (
    contract_no        VARCHAR(60)     PRIMARY KEY,
    contract_date      DATE            NOT NULL DEFAULT CURRENT_DATE,
    status             contract_status NOT NULL DEFAULT 'ACTIVE',
    buyer_id           BIGINT          NOT NULL REFERENCES buyers (id)     ON DELETE RESTRICT ON UPDATE RESTRICT,
    seller_id          BIGINT          NOT NULL REFERENCES sellers (id)    ON DELETE RESTRICT ON UPDATE RESTRICT,
    tolerance_pct      NUMERIC(5,2)    NOT NULL DEFAULT 10,
    incoterm_id        BIGINT          NOT NULL REFERENCES incoterms (id)  ON DELETE RESTRICT ON UPDATE RESTRICT,
    commodity          VARCHAR(200)    NOT NULL,
    origin             VARCHAR(200)    NOT NULL,
    country_id         BIGINT          REFERENCES countries (id)             ON DELETE RESTRICT ON UPDATE RESTRICT,
    transportation_method_id BIGINT    REFERENCES transportation_methods (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    total_qty         NUMERIC(18,3)   NOT NULL,
    unit_id            BIGINT          NOT NULL REFERENCES units (id)      ON DELETE RESTRICT ON UPDATE RESTRICT,
    unit_price         NUMERIC(18,4)   NOT NULL,
    currency_id        BIGINT          NOT NULL REFERENCES currencies (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    total_price        NUMERIC(18,2)   GENERATED ALWAYS AS (round(total_qty * unit_price, 2)) STORED,
    packaging_type_id  BIGINT          NOT NULL REFERENCES packaging_types (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    per_container_qty  NUMERIC(18,3),
    shipment_from      DATE            NOT NULL,
    shipment_to        DATE            NOT NULL,
    remarks            VARCHAR(1000),
    created_at         TIMESTAMPTZ     NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ     NOT NULL DEFAULT now(),
    created_by         VARCHAR(200)          REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    updated_by         VARCHAR(200)          REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    deleted_at         TIMESTAMPTZ,
    deleted_by         VARCHAR(200) REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_sales_contracts_contract_no CHECK (btrim(contract_no) <> ''),
    CONSTRAINT ck_sales_contracts_tolerance CHECK (tolerance_pct >= 0 AND tolerance_pct <= 100),
    CONSTRAINT ck_sales_contracts_total_qty CHECK (total_qty > 0),
    CONSTRAINT ck_sales_contracts_unit_price CHECK (unit_price > 0),
    -- Whether per_container_qty is required depends on packaging_types.requires_container_qty
    -- (checked by trigger trg_sales_contracts_container_qty, because a CHECK cannot read another table).
    CONSTRAINT ck_sales_contracts_per_container CHECK (per_container_qty IS NULL OR per_container_qty > 0),
    CONSTRAINT ck_sales_contracts_shipment_period CHECK (shipment_to >= shipment_from)
);
CREATE UNIQUE INDEX uq_sales_contracts_contract_no ON sales_contracts (lower(contract_no));
CREATE INDEX ix_sales_contracts_buyer_id      ON sales_contracts (buyer_id);
CREATE INDEX ix_sales_contracts_seller_id     ON sales_contracts (seller_id);
CREATE INDEX ix_sales_contracts_incoterm_id   ON sales_contracts (incoterm_id);
CREATE INDEX ix_sales_contracts_unit_id       ON sales_contracts (unit_id);
CREATE INDEX ix_sales_contracts_currency_id   ON sales_contracts (currency_id);
CREATE INDEX ix_sales_contracts_country_id    ON sales_contracts (country_id);
CREATE INDEX ix_sales_contracts_transport_id  ON sales_contracts (transportation_method_id);
CREATE INDEX ix_sales_contracts_packaging_id  ON sales_contracts (packaging_type_id);
CREATE INDEX ix_sales_contracts_created_by    ON sales_contracts (created_by);
CREATE INDEX ix_sales_contracts_status        ON sales_contracts (status) WHERE deleted_at IS NULL;
CREATE INDEX ix_sales_contracts_contract_date ON sales_contracts (contract_date DESC) WHERE deleted_at IS NULL;
CREATE INDEX ix_sales_contracts_no_trgm       ON sales_contracts USING gin (contract_no gin_trgm_ops);
CREATE INDEX ix_sales_contracts_commodity_trgm ON sales_contracts USING gin (commodity gin_trgm_ops);

CREATE TABLE contract_assignments (
    id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    contract_no  VARCHAR(60)       NOT NULL,
    linked_contract_no VARCHAR(60) REFERENCES sales_contracts (contract_no) ON DELETE RESTRICT ON UPDATE CASCADE,
    assigned_to  VARCHAR(200)            NOT NULL REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    assigned_by  VARCHAR(200)            REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    assigned_at  TIMESTAMPTZ       NOT NULL DEFAULT now(),
    status       assignment_status NOT NULL DEFAULT 'active',
    created_at   TIMESTAMPTZ       NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ       NOT NULL DEFAULT now(),
    created_by   VARCHAR(200)            REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    updated_by   VARCHAR(200)            REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_contract_assignments_contract_no CHECK (btrim(contract_no) <> '')
);
CREATE UNIQUE INDEX uq_contract_assignments_active_no
    ON contract_assignments (lower(contract_no)) WHERE status = 'active';
CREATE UNIQUE INDEX uq_contract_assignments_active_contract
    ON contract_assignments (linked_contract_no) WHERE status = 'active' AND linked_contract_no IS NOT NULL;
CREATE INDEX ix_contract_assignments_linked_no ON contract_assignments (linked_contract_no);
CREATE INDEX ix_contract_assignments_assigned_to ON contract_assignments (assigned_to, status);
CREATE INDEX ix_contract_assignments_assigned_by ON contract_assignments (assigned_by);

CREATE TABLE contract_assignment_history (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    contract_no     VARCHAR(60)       NOT NULL,
    linked_contract_no VARCHAR(60)    REFERENCES sales_contracts (contract_no) ON DELETE RESTRICT ON UPDATE CASCADE,
    action          assignment_action NOT NULL,
    from_user_id    VARCHAR(200)            REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    from_user_name  VARCHAR(200),
    to_user_id      VARCHAR(200)            REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    to_user_name    VARCHAR(200),
    done_by_id      VARCHAR(200)            REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    done_by_name    VARCHAR(200)      NOT NULL DEFAULT 'System',
    done_at         TIMESTAMPTZ       NOT NULL DEFAULT now()
);
CREATE INDEX ix_assignment_history_contract    ON contract_assignment_history (linked_contract_no, done_at DESC);
CREATE INDEX ix_assignment_history_contract_no ON contract_assignment_history (lower(contract_no), done_at DESC);
CREATE INDEX ix_assignment_history_from_user   ON contract_assignment_history (from_user_id);
CREATE INDEX ix_assignment_history_to_user     ON contract_assignment_history (to_user_id);
CREATE INDEX ix_assignment_history_done_by     ON contract_assignment_history (done_by_id);

-- ---------------------------------------------------------------------
-- 6. Proforma invoices (PI) and SPIs
-- ---------------------------------------------------------------------
CREATE TABLE proforma_invoices (
    id                 BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    contract_no        VARCHAR(60)   NOT NULL REFERENCES sales_contracts (contract_no) ON DELETE RESTRICT ON UPDATE CASCADE,
    pi_no              VARCHAR(60)   NOT NULL,
    pi_date            DATE          NOT NULL DEFAULT CURRENT_DATE,
    pi_validity        DATE          NOT NULL,
    unit_price         NUMERIC(18,4) NOT NULL,
    loading_port_id    BIGINT        NOT NULL REFERENCES ports (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    discharge_port_id  BIGINT        NOT NULL REFERENCES ports (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    created_at         TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ   NOT NULL DEFAULT now(),
    created_by         VARCHAR(200)        REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    updated_by         VARCHAR(200)        REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    deleted_at         TIMESTAMPTZ,
    deleted_by         VARCHAR(200) REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_proforma_invoices_pi_no CHECK (btrim(pi_no) <> ''),
    CONSTRAINT ck_proforma_invoices_validity CHECK (pi_validity >= pi_date),
    CONSTRAINT ck_proforma_invoices_unit_price CHECK (unit_price > 0)
);
-- One PI per contract.
CREATE UNIQUE INDEX uq_proforma_invoices_contract ON proforma_invoices (contract_no) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX uq_proforma_invoices_pi_no    ON proforma_invoices (lower(pi_no)) WHERE deleted_at IS NULL;
CREATE INDEX ix_proforma_invoices_contract_no       ON proforma_invoices (contract_no);
CREATE INDEX ix_proforma_invoices_loading_port_id   ON proforma_invoices (loading_port_id);
CREATE INDEX ix_proforma_invoices_discharge_port_id ON proforma_invoices (discharge_port_id);
CREATE INDEX ix_proforma_invoices_pi_no_trgm        ON proforma_invoices USING gin (pi_no gin_trgm_ops);

CREATE TABLE spis (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    pi_id       BIGINT        NOT NULL REFERENCES proforma_invoices (id) ON DELETE CASCADE ON UPDATE RESTRICT,
    seq_no      SMALLINT      NOT NULL,
    spi_no      VARCHAR(60)   NOT NULL,
    qty         NUMERIC(18,3) NOT NULL,
    created_at  TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ   NOT NULL DEFAULT now(),
    created_by  VARCHAR(200)        REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    updated_by  VARCHAR(200)        REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    deleted_at  TIMESTAMPTZ,
    deleted_by  VARCHAR(200) REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_spis_seq_no CHECK (seq_no > 0),
    CONSTRAINT ck_spis_spi_no CHECK (btrim(spi_no) <> ''),
    CONSTRAINT ck_spis_qty CHECK (qty > 0)
);
-- SPI No is unique across all contracts.
CREATE UNIQUE INDEX uq_spis_spi_no ON spis (lower(spi_no)) WHERE deleted_at IS NULL;
CREATE INDEX ix_spis_pi_id       ON spis (pi_id, seq_no);
CREATE INDEX ix_spis_spi_no_trgm ON spis USING gin (spi_no gin_trgm_ops);

-- ---------------------------------------------------------------------
-- 7. Letters of credit and amendments
-- ---------------------------------------------------------------------
CREATE TABLE letters_of_credit (
    id                       BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    spi_id                   BIGINT        NOT NULL REFERENCES spis (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    lc_no                    VARCHAR(60)   NOT NULL,
    lc_type                  lc_type       NOT NULL,
    payment_duration_days    INTEGER,
    bank_id                  BIGINT        NOT NULL REFERENCES banks (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    issue_date               DATE          NOT NULL,
    expiry_date              DATE          NOT NULL,
    done_qty                 NUMERIC(18,3) NOT NULL,
    amount                   NUMERIC(18,2) NOT NULL,
    insurance_cover_note_no  VARCHAR(60)   NOT NULL,
    insurance_company_id     BIGINT        NOT NULL REFERENCES insurance_companies (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    created_at               TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at               TIMESTAMPTZ   NOT NULL DEFAULT now(),
    created_by               VARCHAR(200)        REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    updated_by               VARCHAR(200)        REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    deleted_at               TIMESTAMPTZ,
    deleted_by               VARCHAR(200) REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    -- Optional banks (bank_id above is the issuing bank).
    advising_bank_id         BIGINT        REFERENCES banks (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    discounting_bank_id      BIGINT        REFERENCES discounting_banks (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    -- Optional insurance details (NULL when not entered). The amounts are calculated by the backend.
    insurance_valid_from     DATE,
    insurance_valid_to       DATE,
    insurance_spi_amount     NUMERIC(18,2),
    insurance_tolerance_pct  NUMERIC(5,2),
    insurance_amount         NUMERIC(18,2),
    insurance_dollar_rate    NUMERIC(18,4),
    insured_amount_bdt       NUMERIC(18,2),
    CONSTRAINT ck_letters_of_credit_lc_no CHECK (btrim(lc_no) <> ''),
    CONSTRAINT ck_letters_of_credit_duration CHECK (payment_duration_days IS NULL OR payment_duration_days >= 0),
    CONSTRAINT ck_letters_of_credit_upas CHECK (
        lc_type <> 'UPAS' OR (payment_duration_days IS NOT NULL AND payment_duration_days > 0)
    ),
    CONSTRAINT ck_letters_of_credit_dates CHECK (expiry_date > issue_date),
    CONSTRAINT ck_letters_of_credit_done_qty CHECK (done_qty > 0),
    CONSTRAINT ck_letters_of_credit_amount CHECK (amount > 0),
    CONSTRAINT ck_letters_of_credit_cover_note CHECK (btrim(insurance_cover_note_no) <> ''),
    CONSTRAINT ck_letters_of_credit_insurance_period CHECK (
        insurance_valid_from IS NULL OR insurance_valid_to IS NULL
        OR insurance_valid_to >= insurance_valid_from),
    CONSTRAINT ck_letters_of_credit_insurance_spi_amount CHECK (
        insurance_spi_amount IS NULL OR insurance_spi_amount > 0),
    CONSTRAINT ck_letters_of_credit_insurance_tolerance CHECK (
        insurance_tolerance_pct IS NULL OR (insurance_tolerance_pct >= 0 AND insurance_tolerance_pct <= 100)),
    CONSTRAINT ck_letters_of_credit_insurance_amount CHECK (
        insurance_amount IS NULL OR insurance_amount > 0),
    CONSTRAINT ck_letters_of_credit_insurance_rate CHECK (
        insurance_dollar_rate IS NULL OR insurance_dollar_rate > 0),
    CONSTRAINT ck_letters_of_credit_insured_bdt CHECK (
        insured_amount_bdt IS NULL OR insured_amount_bdt > 0)
);
-- One LC per SPI.
CREATE UNIQUE INDEX uq_letters_of_credit_spi   ON letters_of_credit (spi_id) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX uq_letters_of_credit_lc_no ON letters_of_credit (lower(lc_no)) WHERE deleted_at IS NULL;
CREATE INDEX ix_letters_of_credit_spi_id       ON letters_of_credit (spi_id);
CREATE INDEX ix_letters_of_credit_bank_id      ON letters_of_credit (bank_id);
CREATE INDEX ix_letters_of_credit_insurer_id   ON letters_of_credit (insurance_company_id);
CREATE INDEX ix_letters_of_credit_advising_bank_id    ON letters_of_credit (advising_bank_id);
CREATE INDEX ix_letters_of_credit_discounting_bank_id ON letters_of_credit (discounting_bank_id);
CREATE INDEX ix_letters_of_credit_expiry_date  ON letters_of_credit (expiry_date) WHERE deleted_at IS NULL;
CREATE INDEX ix_letters_of_credit_lc_no_trgm   ON letters_of_credit USING gin (lc_no gin_trgm_ops);

CREATE TABLE lc_amendments (
    id                 BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    lc_id              BIGINT        NOT NULL REFERENCES letters_of_credit (id) ON DELETE CASCADE ON UPDATE RESTRICT,
    seq_no             SMALLINT      NOT NULL,
    amendment_date     DATE          NOT NULL,
    new_value          NUMERIC(18,2) NOT NULL,
    new_shipment_date  DATE,
    new_expiry_date    DATE,
    charge             NUMERIC(18,2),
    remarks            VARCHAR(500),
    created_at         TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ   NOT NULL DEFAULT now(),
    created_by         VARCHAR(200)        REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    updated_by         VARCHAR(200)        REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT uq_lc_amendments_lc_seq UNIQUE (lc_id, seq_no) DEFERRABLE INITIALLY IMMEDIATE,
    CONSTRAINT ck_lc_amendments_seq_no CHECK (seq_no > 0),
    CONSTRAINT ck_lc_amendments_new_value CHECK (new_value > 0),
    CONSTRAINT ck_lc_amendments_charge CHECK (charge IS NULL OR charge >= 0)
);

CREATE TABLE lc_amendment_reason_links (
    amendment_id  BIGINT      NOT NULL REFERENCES lc_amendments (id) ON DELETE CASCADE ON UPDATE RESTRICT,
    reason_id     BIGINT      NOT NULL REFERENCES lc_amendment_reasons (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (amendment_id, reason_id)
);
CREATE INDEX ix_lc_amendment_reason_links_reason_id ON lc_amendment_reason_links (reason_id);

-- ---------------------------------------------------------------------
-- 8. Shipments
-- ---------------------------------------------------------------------
CREATE TABLE shipments (
    id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    vessel_name       VARCHAR(100)  NOT NULL,
    vessel_type_id    BIGINT        NOT NULL REFERENCES vessel_types (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    imo_no            VARCHAR(7)    NOT NULL,
    flag              VARCHAR(200)  NOT NULL,
    shipper           VARCHAR(100),
    consignee         VARCHAR(150),
    notify_party      VARCHAR(150),
    port_of_registry  VARCHAR(200)  NOT NULL,
    load_port_id      BIGINT        REFERENCES ports (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    hold_hatch        VARCHAR(30),
    demurrage_rate    NUMERIC(18,2),
    vessel_status_id  BIGINT        NOT NULL REFERENCES vessel_statuses (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    is_completed      BOOLEAN       NOT NULL DEFAULT FALSE,
    eta               DATE          NOT NULL,
    etc_date          DATE,
    sailing_date      DATE,
    shipping_date     DATE,
    created_at        TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ   NOT NULL DEFAULT now(),
    created_by        VARCHAR(200)        REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    updated_by        VARCHAR(200)        REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    deleted_at        TIMESTAMPTZ,
    deleted_by        VARCHAR(200) REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_shipments_vessel_name CHECK (btrim(vessel_name) <> ''),
    CONSTRAINT ck_shipments_imo_no CHECK (imo_no ~ '^[0-9]{7}$'),
    CONSTRAINT ck_shipments_demurrage CHECK (demurrage_rate IS NULL OR demurrage_rate >= 0)
);
-- Only one unfinished voyage for the same vessel name + IMO number.
CREATE UNIQUE INDEX uq_shipments_open_vessel
    ON shipments (lower(vessel_name), imo_no) WHERE deleted_at IS NULL AND NOT is_completed;
CREATE INDEX ix_shipments_vessel_type_id   ON shipments (vessel_type_id);
CREATE INDEX ix_shipments_vessel_status_id ON shipments (vessel_status_id);
CREATE INDEX ix_shipments_load_port_id     ON shipments (load_port_id);
CREATE INDEX ix_shipments_eta              ON shipments (eta) WHERE deleted_at IS NULL;
CREATE INDEX ix_shipments_imo_no           ON shipments (imo_no);
CREATE INDEX ix_shipments_vessel_name_trgm ON shipments USING gin (vessel_name gin_trgm_ops);

CREATE TABLE shipment_contracts (
    id                       BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    shipment_id              BIGINT        NOT NULL REFERENCES shipments (id) ON DELETE CASCADE ON UPDATE RESTRICT,
    contract_no              VARCHAR(60)   NOT NULL REFERENCES sales_contracts (contract_no) ON DELETE RESTRICT ON UPDATE CASCADE,
    discharge_against        discharge_basis,
    loi_status_id            BIGINT        NOT NULL REFERENCES discharge_statuses (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    obl_status_id            BIGINT        NOT NULL REFERENCES discharge_statuses (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    duty_paid_qty            NUMERIC(18,3),
    discharge_permission_qty NUMERIC(18,3),
    import_permit_qty        NUMERIC(18,3),
    remarks                  VARCHAR(1000),
    doc_payment_acceptance   payment_acceptance_status,
    doc_payment_date         DATE,
    created_at               TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at               TIMESTAMPTZ   NOT NULL DEFAULT now(),
    created_by               VARCHAR(200)        REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    updated_by               VARCHAR(200)        REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    deleted_at               TIMESTAMPTZ,
    deleted_by               VARCHAR(200) REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_shipment_contracts_duty_qty CHECK (duty_paid_qty IS NULL OR duty_paid_qty >= 0),
    CONSTRAINT ck_shipment_contracts_permission_qty CHECK (discharge_permission_qty IS NULL OR discharge_permission_qty >= 0),
    CONSTRAINT ck_shipment_contracts_import_permit_qty CHECK (import_permit_qty IS NULL OR import_permit_qty >= 0)
);
-- A contract can be on only one vessel. Drop this index to allow partial shipments later.
CREATE UNIQUE INDEX uq_shipment_contracts_contract ON shipment_contracts (contract_no) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX uq_shipment_contracts_pair     ON shipment_contracts (shipment_id, contract_no) WHERE deleted_at IS NULL;
CREATE INDEX ix_shipment_contracts_shipment_id   ON shipment_contracts (shipment_id);
CREATE INDEX ix_shipment_contracts_contract_no   ON shipment_contracts (contract_no);
CREATE INDEX ix_shipment_contracts_loi_status_id ON shipment_contracts (loi_status_id);
CREATE INDEX ix_shipment_contracts_obl_status_id ON shipment_contracts (obl_status_id);

CREATE TABLE bl_ci_records (
    id                    BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    shipment_contract_id  BIGINT        NOT NULL REFERENCES shipment_contracts (id) ON DELETE CASCADE ON UPDATE RESTRICT,
    spi_id                BIGINT        NOT NULL REFERENCES spis (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    bl_no                 VARCHAR(60),
    bl_date               DATE,
    bl_qty                NUMERIC(18,3),
    ci_no                 VARCHAR(60),
    ci_date               DATE,
    ci_amount             NUMERIC(18,2),
    created_at            TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at            TIMESTAMPTZ   NOT NULL DEFAULT now(),
    created_by            VARCHAR(200)        REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    updated_by            VARCHAR(200)        REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    deleted_at            TIMESTAMPTZ,
    deleted_by            VARCHAR(200) REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_bl_ci_records_bl_no CHECK (bl_no IS NULL OR btrim(bl_no) <> ''),
    CONSTRAINT ck_bl_ci_records_ci_no CHECK (ci_no IS NULL OR btrim(ci_no) <> ''),
    CONSTRAINT ck_bl_ci_records_bl_qty CHECK (bl_qty IS NULL OR bl_qty >= 0),
    CONSTRAINT ck_bl_ci_records_ci_amount CHECK (ci_amount IS NULL OR ci_amount >= 0)
);
-- One BL and one CI per SPI.
CREATE UNIQUE INDEX uq_bl_ci_records_spi ON bl_ci_records (spi_id) WHERE deleted_at IS NULL;
CREATE INDEX ix_bl_ci_records_shipment_contract_id ON bl_ci_records (shipment_contract_id);
CREATE INDEX ix_bl_ci_records_spi_id               ON bl_ci_records (spi_id);
CREATE INDEX ix_bl_ci_records_bl_no_trgm           ON bl_ci_records USING gin (bl_no gin_trgm_ops);

CREATE TABLE shipment_documents (
    id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    shipment_id       BIGINT      NOT NULL REFERENCES shipments (id) ON DELETE CASCADE ON UPDATE RESTRICT,
    document_type_id  BIGINT      NOT NULL REFERENCES document_types (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by        VARCHAR(200)      REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    updated_by        VARCHAR(200)      REFERENCES users (user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT uq_shipment_documents_type UNIQUE (shipment_id, document_type_id)
);
CREATE INDEX ix_shipment_documents_document_type_id ON shipment_documents (document_type_id);

-- ---------------------------------------------------------------------
-- 9. File link tables (one file belongs to one record)
-- ---------------------------------------------------------------------
CREATE TABLE sales_contract_files (
    contract_no  VARCHAR(60) NOT NULL REFERENCES sales_contracts (contract_no) ON DELETE CASCADE ON UPDATE CASCADE,
    file_id      BIGINT      NOT NULL REFERENCES files (id) ON DELETE CASCADE ON UPDATE RESTRICT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (contract_no, file_id),
    CONSTRAINT uq_sales_contract_files_file UNIQUE (file_id)
);

CREATE TABLE proforma_invoice_files (
    pi_id       BIGINT      NOT NULL REFERENCES proforma_invoices (id) ON DELETE CASCADE ON UPDATE RESTRICT,
    file_id     BIGINT      NOT NULL REFERENCES files (id) ON DELETE CASCADE ON UPDATE RESTRICT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (pi_id, file_id),
    CONSTRAINT uq_proforma_invoice_files_file UNIQUE (file_id)
);

CREATE TABLE lc_files (
    lc_id       BIGINT      NOT NULL REFERENCES letters_of_credit (id) ON DELETE CASCADE ON UPDATE RESTRICT,
    file_id     BIGINT      NOT NULL REFERENCES files (id) ON DELETE CASCADE ON UPDATE RESTRICT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (lc_id, file_id),
    CONSTRAINT uq_lc_files_file UNIQUE (file_id)
);

CREATE TABLE lc_amendment_files (
    amendment_id  BIGINT      NOT NULL REFERENCES lc_amendments (id) ON DELETE CASCADE ON UPDATE RESTRICT,
    file_id       BIGINT      NOT NULL REFERENCES files (id) ON DELETE CASCADE ON UPDATE RESTRICT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (amendment_id, file_id),
    CONSTRAINT uq_lc_amendment_files_file UNIQUE (file_id)
);

CREATE TABLE shipment_document_files (
    shipment_document_id  BIGINT      NOT NULL REFERENCES shipment_documents (id) ON DELETE CASCADE ON UPDATE RESTRICT,
    file_id               BIGINT      NOT NULL REFERENCES files (id) ON DELETE CASCADE ON UPDATE RESTRICT,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (shipment_document_id, file_id),
    CONSTRAINT uq_shipment_document_files_file UNIQUE (file_id)
);

-- ---------------------------------------------------------------------
-- 10. Trigger functions and triggers
-- ---------------------------------------------------------------------

-- 10.1 Keep updated_at current.
CREATE FUNCTION set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;

DO $$
DECLARE
    t record;
BEGIN
    FOR t IN
        SELECT c.table_name
        FROM information_schema.columns c
        JOIN information_schema.tables tb
          ON tb.table_schema = c.table_schema AND tb.table_name = c.table_name
        WHERE c.table_schema = current_schema()
          AND c.column_name = 'updated_at'
          AND tb.table_type = 'BASE TABLE'
    LOOP
        EXECUTE format(
            'CREATE TRIGGER trg_%s_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()',
            t.table_name, t.table_name);
    END LOOP;
END;
$$;

-- 10.1b A sign-in saves users.last_login_at. That is not an edit of the user, so it must
-- not change users.updated_at: the trigger is skipped only when last_login_at is the
-- only column that changes.
DROP TRIGGER trg_users_updated_at ON users;
CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW
    WHEN (
        OLD.last_login_at IS NOT DISTINCT FROM NEW.last_login_at
        OR (to_jsonb(OLD) - 'last_login_at') IS DISTINCT FROM (to_jsonb(NEW) - 'last_login_at')
    )
    EXECUTE FUNCTION set_updated_at();

-- 10.2 Shipment: fill the default vessel status and keep is_completed correct.
CREATE FUNCTION shipments_apply_status() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.vessel_status_id IS NULL THEN
        SELECT id INTO NEW.vessel_status_id FROM vessel_statuses WHERE is_default;
    END IF;
    NEW.is_completed := COALESCE(
        (SELECT is_final FROM vessel_statuses WHERE id = NEW.vessel_status_id), FALSE);
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_shipments_apply_status
    BEFORE INSERT OR UPDATE OF vessel_status_id, is_completed ON shipments
    FOR EACH ROW EXECUTE FUNCTION shipments_apply_status();

CREATE FUNCTION vessel_statuses_resync_shipments() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    UPDATE shipments SET is_completed = NEW.is_final WHERE vessel_status_id = NEW.id;
    RETURN NULL;
END;
$$;

CREATE TRIGGER trg_vessel_statuses_resync
    AFTER UPDATE OF is_final ON vessel_statuses
    FOR EACH ROW WHEN (OLD.is_final IS DISTINCT FROM NEW.is_final)
    EXECUTE FUNCTION vessel_statuses_resync_shipments();

-- 10.3 Shipment contract: fill the default LOI / OBL status.
CREATE FUNCTION shipment_contracts_apply_defaults() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.loi_status_id IS NULL THEN
        SELECT id INTO NEW.loi_status_id FROM discharge_statuses WHERE is_default;
    END IF;
    IF NEW.obl_status_id IS NULL THEN
        SELECT id INTO NEW.obl_status_id FROM discharge_statuses WHERE is_default;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_shipment_contracts_defaults
    BEFORE INSERT OR UPDATE OF loi_status_id, obl_status_id ON shipment_contracts
    FOR EACH ROW EXECUTE FUNCTION shipment_contracts_apply_defaults();

-- 10.4 Soft delete of a parent also soft deletes its child rows,
--      so that the "one per ..." unique indexes become free again.
CREATE FUNCTION proforma_invoices_cascade_soft_delete() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    UPDATE spis SET deleted_at = NEW.deleted_at, deleted_by = NEW.deleted_by, updated_by = NEW.updated_by
    WHERE pi_id = NEW.id AND deleted_at IS NULL;
    RETURN NULL;
END;
$$;

CREATE TRIGGER trg_proforma_invoices_soft_delete
    AFTER UPDATE OF deleted_at ON proforma_invoices
    FOR EACH ROW WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
    EXECUTE FUNCTION proforma_invoices_cascade_soft_delete();

CREATE FUNCTION shipments_cascade_soft_delete() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    UPDATE shipment_contracts SET deleted_at = NEW.deleted_at, deleted_by = NEW.deleted_by, updated_by = NEW.updated_by
    WHERE shipment_id = NEW.id AND deleted_at IS NULL;
    RETURN NULL;
END;
$$;

CREATE TRIGGER trg_shipments_soft_delete
    AFTER UPDATE OF deleted_at ON shipments
    FOR EACH ROW WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
    EXECUTE FUNCTION shipments_cascade_soft_delete();

CREATE FUNCTION shipment_contracts_cascade_soft_delete() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    UPDATE bl_ci_records SET deleted_at = NEW.deleted_at, deleted_by = NEW.deleted_by, updated_by = NEW.updated_by
    WHERE shipment_contract_id = NEW.id AND deleted_at IS NULL;
    RETURN NULL;
END;
$$;

CREATE TRIGGER trg_shipment_contracts_soft_delete
    AFTER UPDATE OF deleted_at ON shipment_contracts
    FOR EACH ROW WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
    EXECUTE FUNCTION shipment_contracts_cascade_soft_delete();

-- Soft delete of a contract soft deletes its LCs, PI (SPIs follow) and its
-- shipment rows (BL/CI follow). A shipment with no contract left is deleted too.
CREATE FUNCTION sales_contracts_cascade_soft_delete() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    ship_ids BIGINT[];
BEGIN
    UPDATE letters_of_credit l SET deleted_at = NEW.deleted_at, deleted_by = NEW.deleted_by, updated_by = NEW.updated_by
    FROM spis s JOIN proforma_invoices p ON p.id = s.pi_id
    WHERE l.spi_id = s.id AND p.contract_no = NEW.contract_no AND l.deleted_at IS NULL;

    UPDATE proforma_invoices SET deleted_at = NEW.deleted_at, deleted_by = NEW.deleted_by, updated_by = NEW.updated_by
    WHERE contract_no = NEW.contract_no AND deleted_at IS NULL;

    SELECT array_agg(shipment_id) INTO ship_ids FROM shipment_contracts
    WHERE contract_no = NEW.contract_no AND deleted_at IS NULL;

    UPDATE shipment_contracts SET deleted_at = NEW.deleted_at, deleted_by = NEW.deleted_by, updated_by = NEW.updated_by
    WHERE contract_no = NEW.contract_no AND deleted_at IS NULL;

    UPDATE shipments sh SET deleted_at = NEW.deleted_at, deleted_by = NEW.deleted_by, updated_by = NEW.updated_by
    WHERE sh.id = ANY (ship_ids) AND sh.deleted_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM shipment_contracts sc WHERE sc.shipment_id = sh.id AND sc.deleted_at IS NULL);
    RETURN NULL;
END;
$$;

CREATE TRIGGER trg_sales_contracts_soft_delete
    AFTER UPDATE OF deleted_at ON sales_contracts
    FOR EACH ROW WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
    EXECUTE FUNCTION sales_contracts_cascade_soft_delete();

-- 10.5 per_container_qty is required (> 0) when the packaging type needs it, and must be empty otherwise.
--      (An LC may now be deleted while BL/CI data exists: BL/CI no longer depends on an open LC.)
CREATE FUNCTION sales_contracts_check_container_qty() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    needs_qty BOOLEAN;
BEGIN
    SELECT requires_container_qty INTO needs_qty FROM packaging_types WHERE id = NEW.packaging_type_id;
    IF needs_qty AND (NEW.per_container_qty IS NULL OR NEW.per_container_qty <= 0) THEN
        RAISE EXCEPTION 'Per container qty is required for this packaging type'
            USING ERRCODE = 'check_violation';
    END IF;
    IF NOT needs_qty AND NEW.per_container_qty IS NOT NULL THEN
        RAISE EXCEPTION 'Per container qty must be empty for this packaging type'
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sales_contracts_container_qty
    BEFORE INSERT OR UPDATE OF packaging_type_id, per_container_qty ON sales_contracts
    FOR EACH ROW EXECUTE FUNCTION sales_contracts_check_container_qty();

-- 10.6 A linked assignment always shows the number of its contract
--      (this also covers a rename, which arrives through ON UPDATE CASCADE).
CREATE FUNCTION contract_assignments_sync_no() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.linked_contract_no IS NOT NULL THEN
        NEW.contract_no := NEW.linked_contract_no;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_contract_assignments_sync_no
    BEFORE INSERT OR UPDATE OF contract_no, linked_contract_no ON contract_assignments
    FOR EACH ROW EXECUTE FUNCTION contract_assignments_sync_no();

-- ---------------------------------------------------------------------
-- 11. Views for calculated values (never stored in tables)
-- ---------------------------------------------------------------------
CREATE VIEW v_spi_details AS
SELECT s.id                                 AS spi_id,
       s.pi_id,
       p.contract_no,
       s.seq_no,
       s.spi_no,
       s.qty,
       round(s.qty * p.unit_price, 2)       AS amount,
       l.id                                 AS lc_id,
       l.lc_no
FROM spis s
JOIN proforma_invoices p ON p.id = s.pi_id AND p.deleted_at IS NULL
LEFT JOIN letters_of_credit l ON l.spi_id = s.id AND l.deleted_at IS NULL
WHERE s.deleted_at IS NULL;

CREATE VIEW v_lc_amendments AS
SELECT a.id                                 AS amendment_id,
       a.lc_id,
       a.seq_no,
       a.amendment_date,
       a.new_value,
       a.new_value - COALESCE(
           lag(a.new_value) OVER (PARTITION BY a.lc_id ORDER BY a.seq_no),
           l.amount)                        AS value_change,
       a.new_shipment_date,
       a.new_expiry_date,
       a.charge,
       a.remarks
FROM lc_amendments a
JOIN letters_of_credit l ON l.id = a.lc_id AND l.deleted_at IS NULL;

CREATE VIEW v_lc_summary AS
SELECT x.*,
       CASE
           WHEN x.current_expiry_date < CURRENT_DATE       THEN 'EXPIRED'
           WHEN x.current_expiry_date - CURRENT_DATE <= 15 THEN 'EXPIRING'
           ELSE 'ACTIVE'
       END                                  AS expiry_status
FROM (
    SELECT l.id                             AS lc_id,
           l.lc_no,
           p.contract_no,
           s.pi_id,
           l.spi_id,
           c.currency_id,
           cur.code                         AS currency_code,
           l.done_qty,
           l.amount                         AS original_amount,
           COALESCE(
               (SELECT a.new_value FROM lc_amendments a
                 WHERE a.lc_id = l.id ORDER BY a.seq_no DESC LIMIT 1),
               l.amount)                    AS current_value,
           l.issue_date,
           l.expiry_date                    AS original_expiry_date,
           COALESCE(
               (SELECT a.new_expiry_date FROM lc_amendments a
                 WHERE a.lc_id = l.id AND a.new_expiry_date IS NOT NULL
                 ORDER BY a.seq_no DESC LIMIT 1),
               l.expiry_date)               AS current_expiry_date,
           (SELECT count(*) FROM lc_amendments a WHERE a.lc_id = l.id) AS amendment_count
    FROM letters_of_credit l
    JOIN spis s              ON s.id = l.spi_id
    JOIN proforma_invoices p ON p.id = s.pi_id
    JOIN sales_contracts c   ON c.contract_no = p.contract_no
    JOIN currencies cur      ON cur.id = c.currency_id
    WHERE l.deleted_at IS NULL
) x;

-- ---------------------------------------------------------------------
-- 12. Seed data (roles, permissions and lookup values only)
-- ---------------------------------------------------------------------
INSERT INTO roles (code, name) VALUES
    ('SYSTEM_ADMIN', 'System Administrator'),
    ('ADMIN',        'Admin'),
    ('USER',         'User');

INSERT INTO modules (code, name, sort_order) VALUES
    ('sales_contract', 'Sales Contract',        1),
    ('pi',             'Proforma Invoice (PI)', 2),
    ('lc',             'Letter of Credit (LC)', 3),
    ('shipment',       'Shipment',              4),
    ('reports',        'Reports',               5),
    ('settings',       'Master Data',           6);

INSERT INTO permissions (module_id, action)
SELECT m.id, a.action
FROM modules m
CROSS JOIN (VALUES ('view'), ('create'), ('edit'), ('delete')) AS a (action)
WHERE m.code <> 'reports' OR a.action = 'view';

INSERT INTO currencies (code, sort_order) VALUES
    ('USD', 1), ('EUR', 2), ('GBP', 3), ('BDT', 4),
    ('CNY', 5), ('JPY', 6), ('AED', 7), ('SGD', 8);

INSERT INTO units (code, sort_order) VALUES
    ('MT', 1), ('KG', 2), ('LTR', 3), ('PCS', 4);

INSERT INTO incoterms (code, sort_order) VALUES
    ('FOB', 1), ('CFR', 2), ('CIF', 3), ('CIP', 4), ('CPT', 5),
    ('DAP', 6), ('DDP', 7), ('EXW', 8), ('FAS', 9), ('FCA', 10);

INSERT INTO countries (name, sort_order) VALUES
    ('Bangladesh', 1), ('Brazil', 2), ('Bulgaria', 3), ('Canada', 4),
    ('India', 5), ('Romania', 6), ('Russia', 7), ('Ukraine', 8);

INSERT INTO packaging_types (name, requires_container_qty, sort_order) VALUES
    ('Bulk', FALSE, 1), ('Container', TRUE, 2);

INSERT INTO transportation_methods (name, sort_order) VALUES
    ('Sea', 1), ('Air', 2), ('Road', 3), ('Rail', 4);

INSERT INTO banks (name, sort_order) VALUES
    ('Sonali Bank PLC', 1),
    ('Janata Bank PLC', 2),
    ('Agrani Bank PLC', 3),
    ('Dutch-Bangla Bank PLC', 4),
    ('BRAC Bank PLC', 5),
    ('Eastern Bank PLC', 6),
    ('City Bank PLC', 7),
    ('Standard Chartered Bank', 8),
    ('HSBC', 9);

INSERT INTO ports (name, sort_order) VALUES
    ('Chattogram, Bangladesh', 1),
    ('Mongla, Bangladesh', 2),
    ('Payra, Bangladesh', 3),
    ('Constanta, Romania', 4),
    ('Varna, Bulgaria', 5),
    ('Odesa, Ukraine', 6),
    ('Novorossiysk, Russia', 7),
    ('Santos, Brazil', 8),
    ('Paranagua, Brazil', 9),
    ('Vancouver, Canada', 10),
    ('Kandla, India', 11);

INSERT INTO insurance_companies (name, sort_order) VALUES
    ('Green Delta Insurance PLC', 1),
    ('Pragati Insurance PLC', 2),
    ('Reliance Insurance PLC', 3),
    ('Pioneer Insurance PLC', 4);

INSERT INTO lc_amendment_reasons (name, sort_order) VALUES
    ('Value increase', 1),
    ('Value decrease', 2),
    ('Qty change', 3),
    ('Shipment date change', 4),
    ('Expiry date change', 5),
    ('Other', 6);

INSERT INTO vessel_types (name, sort_order) VALUES
    ('Bulk Carrier', 1),
    ('Handysize', 2),
    ('Supramax', 3),
    ('Ultramax', 4),
    ('Panamax', 5),
    ('Kamsarmax', 6),
    ('Container Ship', 7),
    ('General Cargo', 8);

INSERT INTO vessel_statuses (name, sort_order, is_default, is_final) VALUES
    ('Not Start Yet',    1, TRUE,  FALSE),
    ('On Loading',       2, FALSE, FALSE),
    ('Loading Complete', 3, FALSE, FALSE),
    ('Sailed',           4, FALSE, FALSE),
    ('Arrived',          5, FALSE, FALSE),
    ('Discharging',      6, FALSE, FALSE),
    ('Discharged',       7, FALSE, TRUE);

INSERT INTO discharge_statuses (name, sort_order, is_default) VALUES
    ('Pending',      1, TRUE),
    ('Received',     2, FALSE),
    ('Not Required', 3, FALSE);

INSERT INTO document_types (name, sort_order, is_pinned_first) VALUES
    ('Vessel Nomination',              1,  TRUE),
    ('Commercial Invoice (CI)',        2,  FALSE),
    ('Original Bill of Lading (OBL)',  3,  FALSE),
    ('Health Certificate',             4,  FALSE),
    ('Fumigation Cert',                5,  FALSE),
    ('Certificate of Origin',          6,  FALSE),
    ('Packing List',                   7,  FALSE),
    ('Weight & Quality Cert',          8,  FALSE),
    ('Phytosanitary Cert',             9,  FALSE),
    ('Radiation Cert',                 10, FALSE),
    ('Vessel Cert',                    11, FALSE),
    ('Import Permit',                  12, FALSE),
    ('Beneficiary Cert',               13, FALSE),
    ('Hold Cleaning Cert',             14, FALSE);

-- ---------------------------------------------------------------------
-- 13. Comments
-- ---------------------------------------------------------------------
COMMENT ON TABLE roles IS 'User roles: SYSTEM_ADMIN, ADMIN, USER. The application code depends on these codes.';
COMMENT ON TABLE users IS 'Application users. Soft deleted with deleted_at.';
COMMENT ON COLUMN users.user_id IS 'Primary key and login ID (userId in the frontend). Unique, not case sensitive.';
COMMENT ON COLUMN users.password IS 'PLAIN TEXT by owner decision, so the System Administrator can read it. Never return it to other roles and protect database access and backups.';
COMMENT ON COLUMN users.is_active IS 'FALSE = user cannot sign in. The backend must also release the user''s assignments.';
COMMENT ON TABLE modules IS 'Application modules used by the permission grid.';
COMMENT ON TABLE permissions IS 'Valid module + action pairs.';
COMMENT ON TABLE user_permissions IS 'Permissions given to each user. SYSTEM_ADMIN needs no rows.';
COMMENT ON TABLE user_sessions IS 'Login sessions. Store only a hash of the session token.';

COMMENT ON TABLE buyers IS 'Buyer organizations. IRC/TIN/BIN shown on contracts and reports are the current values.';
COMMENT ON TABLE sellers IS 'Seller organizations.';
COMMENT ON COLUMN vessel_statuses.is_default IS 'Status given to a new shipment.';
COMMENT ON COLUMN vessel_statuses.is_final IS 'A shipment with this status is finished (Discharged).';
COMMENT ON COLUMN document_types.is_pinned_first IS 'Always listed first in the checklist (Vessel Nomination).';

COMMENT ON TABLE files IS 'Metadata of uploaded files. The content is on the local server disk.';
COMMENT ON COLUMN files.storage_path IS 'Path relative to the upload root folder of the server.';

COMMENT ON TABLE sales_contracts IS 'Sales contracts, the start of the import process.';
COMMENT ON COLUMN sales_contracts.tolerance_pct IS 'Allowed +/- percent for SPI total, LC qty/amount and BL qty. Save 0 if the form field is empty.';
COMMENT ON COLUMN sales_contracts.total_price IS 'Calculated by the database: total_qty x unit_price. Do not insert or update it.';
COMMENT ON COLUMN sales_contracts.currency_id IS 'Currency of the contract and of all its LCs. Do not change it after an LC exists.';
COMMENT ON TABLE contract_assignments IS 'Which user owns a contract or a reserved contract number.';
COMMENT ON COLUMN contract_assignments.linked_contract_no IS 'NULL while the contract number is only reserved.';
COMMENT ON TABLE contract_assignment_history IS 'Append-only trail of assignment actions. Names are saved as they were at that time.';

COMMENT ON TABLE proforma_invoices IS 'Proforma invoice (PI). One per sales contract.';
COMMENT ON TABLE spis IS 'SPI lines of a PI. Amount = qty x PI unit price (see view v_spi_details).';

COMMENT ON TABLE letters_of_credit IS 'Letter of credit. One per SPI. Currency comes from the sales contract.';
COMMENT ON COLUMN letters_of_credit.amount IS 'Original LC value saved when the LC is opened (done_qty x PI unit price).';
COMMENT ON COLUMN letters_of_credit.bank_id IS 'Issuing bank.';
COMMENT ON COLUMN letters_of_credit.advising_bank_id IS 'Optional advising bank (from banks).';
COMMENT ON COLUMN letters_of_credit.discounting_bank_id IS 'Optional discounting bank (from discounting_banks). Used by UPAS LCs only.';
COMMENT ON COLUMN letters_of_credit.insurance_spi_amount IS 'Base for the insurance amount: the SPI amount by default, editable. In the contract currency.';
COMMENT ON COLUMN letters_of_credit.insurance_tolerance_pct IS 'Tolerance % added to the base: the contract tolerance by default, editable.';
COMMENT ON COLUMN letters_of_credit.insurance_amount IS 'Calculated by the backend: insurance_spi_amount + tolerance %. In the contract currency.';
COMMENT ON COLUMN letters_of_credit.insurance_dollar_rate IS 'BDT for 1 unit of the contract currency. 1 when the contract currency is BDT.';
COMMENT ON COLUMN letters_of_credit.insured_amount_bdt IS 'Calculated by the backend: insurance_amount x insurance_dollar_rate, in BDT.';
COMMENT ON COLUMN letters_of_credit.expiry_date IS 'Original expiry date. The current expiry date is in view v_lc_summary.';
COMMENT ON TABLE lc_amendments IS 'LC amendments in order of seq_no. Each needs at least one reason and one file (checked by the backend).';
COMMENT ON COLUMN lc_amendments.new_value IS 'New TOTAL LC value after this amendment.';

COMMENT ON TABLE shipments IS 'One vessel voyage. It can carry several sales contracts.';
COMMENT ON COLUMN shipments.is_completed IS 'Set by trigger from vessel_statuses.is_final.';
COMMENT ON COLUMN shipments.demurrage_rate IS 'USD per day.';
COMMENT ON COLUMN shipments.shipping_date IS 'Not used by the current screens. Kept for later.';
COMMENT ON TABLE shipment_contracts IS 'Contracts carried by a shipment. A contract is on at most one shipment.';
COMMENT ON COLUMN shipment_contracts.doc_payment_acceptance IS 'Not used by the current screens. Kept for later.';
COMMENT ON COLUMN shipment_contracts.doc_payment_date IS 'Not used by the current screens. Kept for later.';
COMMENT ON TABLE bl_ci_records IS 'Bill of Lading and Commercial Invoice of one SPI on a shipment.';
COMMENT ON TABLE shipment_documents IS 'Document checklist items of a shipment that have at least one file.';

COMMENT ON VIEW v_spi_details IS 'SPIs with calculated amount and linked LC.';
COMMENT ON VIEW v_lc_amendments IS 'LC amendments with the calculated change in value.';
COMMENT ON VIEW v_lc_summary IS 'LCs with current value, current expiry date and expiry status.';

COMMIT;

-- =====================================================================
-- AFTER RUNNING THIS SCRIPT: create the first System Administrator.
-- Change the password, then run:
--
-- INSERT INTO users (user_id, user_name, password, role_id)
-- SELECT 'admin', 'System Administrator', 'ChangeMe#123', id
-- FROM roles WHERE code = 'SYSTEM_ADMIN';
-- =====================================================================
