/**
 * SQLite 数据库连接管理（单例模式）
 *
 * 使用 @op-engineering/op-sqlite 提供高性能本地数据库。
 * 应用启动时调用 initDatabase() 完成建表 + 数据迁移 + 默认数据填充。
 */
import { open, type DB, type Scalar } from '@op-engineering/op-sqlite';
import { runMigrations, CURRENT_SCHEMA_VERSION } from './migrations';
import { seedDefaultData } from './seed';

const DB_NAME = 'ledgerai.db';

let db: DB | null = null;

/**
 * 获取数据库实例（懒初始化）
 */
export function getDB(): DB {
  if (!db) {
    db = open({ name: DB_NAME });
    // 启用 WAL 模式以提升并发读写性能
    db.executeSync('PRAGMA journal_mode = WAL');
    db.executeSync('PRAGMA foreign_keys = ON');
  }
  return db;
}

/**
 * 同步执行 SQL，将 named rows 转为位置数组以兼容 Repository 层的列访问方式。
 */
export interface ExecResult {
  rows: any[][];
  insertId?: number;
  rowsAffected: number;
}

export function execSQL(query: string, params?: Scalar[]): ExecResult {
  const result = getDB().executeSync(query, params);
  return {
    rows: result.rows.map(row => Object.values(row)),
    insertId: result.insertId,
    rowsAffected: result.rowsAffected,
  };
}

/**
 * 应用启动时调用：执行迁移 + 填充默认数据
 */
export async function initDatabase(): Promise<void> {
  const database = getDB();

  // 获取当前 schema 版本
  const versionResult = database.executeSync('PRAGMA user_version');
  const currentVersion = (Object.values(versionResult.rows?.[0] ?? {})[0] as number) ?? 0;

  console.log(`[Database] 当前 schema 版本: ${currentVersion}, 目标版本: ${CURRENT_SCHEMA_VERSION}`);

  if (currentVersion < CURRENT_SCHEMA_VERSION) {
    runMigrations(database, currentVersion);
    console.log('[Database] 迁移完成');
  }

  // 检查是否需要填充默认数据（首次安装）
  const ledgerCount = database.executeSync('SELECT COUNT(*) FROM ledgers');
  const count = (Object.values(ledgerCount.rows?.[0] ?? {})[0] as number) ?? 0;
  if (count === 0) {
    seedDefaultData(database);
    console.log('[Database] 默认数据填充完成');
  }
}

/**
 * 关闭数据库连接（应用退出时调用）
 */
export function closeDatabase(): void {
  if (db) {
    db.close();
    db = null;
  }
}
