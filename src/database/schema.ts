/**
 * 数据库 Schema 定义
 *
 * 所有表结构的 DDL 语句集中管理。
 * 时间字段统一使用 ISO 8601 字符串存储，与现有前端类型保持一致。
 */

export const CREATE_LEDGERS_TABLE = `
  CREATE TABLE IF NOT EXISTS ledgers (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT    NOT NULL,
    description   TEXT    DEFAULT '',
    currency      TEXT    DEFAULT 'CNY',
    created_at    TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at    TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
  )
`;

export const CREATE_CATEGORIES_TABLE = `
  CREATE TABLE IF NOT EXISTS categories (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT    NOT NULL,
    icon          TEXT    NOT NULL DEFAULT '📦',
    color         TEXT    NOT NULL DEFAULT '#999999',
    type          TEXT    NOT NULL CHECK (type IN ('EXPENSE', 'INCOME')),
    is_system     INTEGER NOT NULL DEFAULT 0,
    is_frequent   INTEGER NOT NULL DEFAULT 0,
    parent_id     INTEGER,
    sort_order    INTEGER NOT NULL DEFAULT 0,
    ledger_id     INTEGER,
    created_at    TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at    TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (parent_id)  REFERENCES categories(id) ON DELETE SET NULL,
    FOREIGN KEY (ledger_id)  REFERENCES ledgers(id)     ON DELETE CASCADE
  )
`;

export const CREATE_PAYMENT_METHODS_TABLE = `
  CREATE TABLE IF NOT EXISTS payment_methods (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT    NOT NULL,
    icon          TEXT    NOT NULL DEFAULT '💳',
    type          TEXT    NOT NULL DEFAULT 'OTHER' CHECK (type IN ('CASH','ALIPAY','WECHAT','BANK_CARD','OTHER')),
    is_default    INTEGER NOT NULL DEFAULT 0,
    sort_order    INTEGER NOT NULL DEFAULT 0,
    created_at    TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at    TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
  )
`;

export const CREATE_TRANSACTIONS_TABLE = `
  CREATE TABLE IF NOT EXISTS transactions (
    id                    INTEGER PRIMARY KEY AUTOINCREMENT,
    ledger_id             INTEGER NOT NULL,
    amount                REAL    NOT NULL,
    type                  TEXT    NOT NULL CHECK (type IN ('EXPENSE', 'INCOME')),
    description           TEXT    DEFAULT '',
    category_id           INTEGER,
    payment_method_id     INTEGER,
    transaction_date_time TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    source                TEXT    DEFAULT 'MANUAL' CHECK (source IN ('MANUAL', 'AI')),
    parent_id             INTEGER,
    note                  TEXT    DEFAULT '',
    created_at            TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at            TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (ledger_id)         REFERENCES ledgers(id)          ON DELETE CASCADE,
    FOREIGN KEY (category_id)       REFERENCES categories(id)       ON DELETE SET NULL,
    FOREIGN KEY (payment_method_id) REFERENCES payment_methods(id)  ON DELETE SET NULL,
    FOREIGN KEY (parent_id)         REFERENCES transactions(id)     ON DELETE CASCADE
  )
`;

export const CREATE_TEMPLATES_TABLE = `
  CREATE TABLE IF NOT EXISTS templates (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    name                TEXT    NOT NULL,
    amount              REAL    NOT NULL DEFAULT 0,
    type                TEXT    NOT NULL CHECK (type IN ('EXPENSE', 'INCOME')),
    category_id         INTEGER,
    payment_method_id   INTEGER,
    description         TEXT    DEFAULT '',
    allow_amount_edit   INTEGER NOT NULL DEFAULT 1,
    show_in_quick_panel INTEGER NOT NULL DEFAULT 0,
    sort_order          INTEGER NOT NULL DEFAULT 0,
    icon                TEXT,
    color               TEXT,
    ledger_id           INTEGER,
    created_at          TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at          TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (category_id)       REFERENCES categories(id)      ON DELETE SET NULL,
    FOREIGN KEY (payment_method_id) REFERENCES payment_methods(id) ON DELETE SET NULL,
    FOREIGN KEY (ledger_id)         REFERENCES ledgers(id)         ON DELETE SET NULL
  )
`;

export const CREATE_BUDGETS_TABLE = `
  CREATE TABLE IF NOT EXISTS budgets (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    ledger_id     INTEGER NOT NULL,
    category_id   INTEGER,
    amount        REAL    NOT NULL DEFAULT 0,
    month         TEXT    NOT NULL,
    created_at    TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at    TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (ledger_id)   REFERENCES ledgers(id)    ON DELETE CASCADE,
    FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL,
    UNIQUE(ledger_id, category_id, month)
  )
`;

// 性能索引
export const CREATE_INDEXES = [
  'CREATE INDEX IF NOT EXISTS idx_transactions_ledger   ON transactions(ledger_id)',
  'CREATE INDEX IF NOT EXISTS idx_transactions_category ON transactions(category_id)',
  'CREATE INDEX IF NOT EXISTS idx_transactions_datetime ON transactions(transaction_date_time)',
  'CREATE INDEX IF NOT EXISTS idx_transactions_type     ON transactions(type)',
  'CREATE INDEX IF NOT EXISTS idx_transactions_parent   ON transactions(parent_id)',
  'CREATE INDEX IF NOT EXISTS idx_categories_type       ON categories(type)',
  'CREATE INDEX IF NOT EXISTS idx_categories_ledger     ON categories(ledger_id)',
  'CREATE INDEX IF NOT EXISTS idx_budgets_ledger_month  ON budgets(ledger_id, month)',
  'CREATE INDEX IF NOT EXISTS idx_templates_quick_panel ON templates(show_in_quick_panel)',
];
