/**
 * 数据库版本迁移
 *
 * 采用版本号驱动的 schema migration。
 * 每个版本对应一个迁移函数，按顺序执行。
 */
import type { DB } from '@op-engineering/op-sqlite';
import {
  CREATE_LEDGERS_TABLE,
  CREATE_CATEGORIES_TABLE,
  CREATE_PAYMENT_METHODS_TABLE,
  CREATE_TRANSACTIONS_TABLE,
  CREATE_TEMPLATES_TABLE,
  CREATE_BUDGETS_TABLE,
  CREATE_INDEXES,
} from './schema';

/** 当前最新 schema 版本 */
export const CURRENT_SCHEMA_VERSION = 2;

type Migration = (db: DB) => void;

/**
 * 迁移注册表：版本号 → 迁移函数
 * 从 version 0（空库）到 version N 逐步执行
 */
const migrations: Record<number, Migration> = {
  1: (db: DB) => {
    // V1: 初始 schema —— 全部建表 + 索引
    db.executeSync(CREATE_LEDGERS_TABLE);
    db.executeSync(CREATE_CATEGORIES_TABLE);
    db.executeSync(CREATE_PAYMENT_METHODS_TABLE);
    db.executeSync(CREATE_TRANSACTIONS_TABLE);
    db.executeSync(CREATE_TEMPLATES_TABLE);
    db.executeSync(CREATE_BUDGETS_TABLE);

    for (const idx of CREATE_INDEXES) {
      db.executeSync(idx);
    }
  },
  2: (db: DB) => {
    // V2: 给分类表添加 is_frequent 字段
    db.executeSync('ALTER TABLE categories ADD COLUMN is_frequent INTEGER NOT NULL DEFAULT 0');
  },
};

/**
 * 从 fromVersion 开始执行到最新版本的所有迁移
 */
export function runMigrations(db: DB, fromVersion: number): void {
  db.executeSync('BEGIN TRANSACTION');
  try {
    for (let v = fromVersion + 1; v <= CURRENT_SCHEMA_VERSION; v++) {
      const migrate = migrations[v];
      if (migrate) {
        console.log(`[Migration] 执行迁移 v${v}`);
        migrate(db);
      }
    }
    db.executeSync(`PRAGMA user_version = ${CURRENT_SCHEMA_VERSION}`);
    db.executeSync('COMMIT');
  } catch (error) {
    db.executeSync('ROLLBACK');
    console.error('[Migration] 迁移失败，已回滚:', error);
    throw error;
  }
}
