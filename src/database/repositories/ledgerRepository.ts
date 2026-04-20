/**
 * 账本 Repository — 本地 SQLite CRUD
 *
 * 接口尽量对齐 ledgerAPI，上层 Context/Screen 可直接替换。
 */
import { execSQL } from '../connection';
import type { Ledger, CreateLedgerRequest, UpdateLedgerRequest } from '../../types/ledger';
import { LedgerType } from '../../types/ledger';

/** 将 SQLite 行映射为 Ledger 对象 */
function rowToLedger(row: any[]): Ledger {
  return {
    id: row[0] as number,
    name: row[1] as string,
    description: (row[2] as string) ?? '',
    ownerUserId: 0, // 离线版无用户概念
    type: LedgerType.PERSONAL,
    createTime: row[4] as string,
    updateTime: row[5] as string,
  };
}

export const ledgerRepository = {
  /** 获取所有账本 */
  getAll(): Ledger[] {
    const result = execSQL('SELECT id, name, description, currency, created_at, updated_at FROM ledgers ORDER BY id');
    return (result.rows ?? []).map(rowToLedger);
  },

  /** 根据 ID 获取账本 */
  getById(id: number): Ledger | null {
    const result = execSQL('SELECT id, name, description, currency, created_at, updated_at FROM ledgers WHERE id = ?', [id]);
    const rows = result.rows ?? [];
    return rows.length > 0 ? rowToLedger(rows[0] as any[]) : null;
  },

  /** 创建账本，返回新建的 Ledger */
  create(data: CreateLedgerRequest): Ledger {
    const result = execSQL(
      'INSERT INTO ledgers (name, description) VALUES (?, ?)',
      [data.name, data.description ?? ''],
    );
    const id = result.insertId!;
    return this.getById(id)!;
  },

  /** 更新账本 */
  update(id: number, data: UpdateLedgerRequest): Ledger {
    const sets: string[] = [];
    const params: any[] = [];

    if (data.name !== undefined) { sets.push('name = ?'); params.push(data.name); }
    if (data.description !== undefined) { sets.push('description = ?'); params.push(data.description); }

    if (sets.length > 0) {
      sets.push("updated_at = datetime('now', 'localtime')");
      params.push(id);
      execSQL(`UPDATE ledgers SET ${sets.join(', ')} WHERE id = ?`, params);
    }
    return this.getById(id)!;
  },

  /** 删除账本 */
  delete(id: number): void {
    execSQL('DELETE FROM ledgers WHERE id = ?', [id]);
  },

  /** 获取账本数量 */
  count(): number {
    const result = execSQL('SELECT COUNT(*) FROM ledgers');
    return (result.rows?.[0]?.[0] as number) ?? 0;
  },
};
