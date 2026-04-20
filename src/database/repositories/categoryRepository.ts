/**
 * 分类 Repository — 本地 SQLite CRUD
 */
import { execSQL } from '../connection';
import type { Category, TransactionType } from '../../types/transaction';

function rowToCategory(row: any[]): Category {
  return {
    id: row[0] as number,
    name: row[1] as string,
    icon: row[2] as string,
    color: row[3] as string,
    type: row[4] as TransactionType,
    isSystem: (row[5] as number) === 1,
    isFrequent: (row[6] as number) === 1,
  };
}

const SELECT_COLS = 'id, name, icon, color, type, is_system, is_frequent';

export const categoryRepository = {
  /** 获取所有分类 */
  getAll(): Category[] {
    const result = execSQL(`SELECT ${SELECT_COLS} FROM categories ORDER BY sort_order, id`);
    return (result.rows ?? []).map(rowToCategory);
  },

  /** 根据类型获取分类 */
  getByType(type: TransactionType): Category[] {
    const result = execSQL(
      `SELECT ${SELECT_COLS} FROM categories WHERE type = ? ORDER BY sort_order, id`,
      [type],
    );
    return (result.rows ?? []).map(rowToCategory);
  },

  /** 根据账本获取分类（系统分类 + 指定账本自定义分类）*/
  getByLedgerId(ledgerId: number): Category[] {
    const result = execSQL(
      `SELECT ${SELECT_COLS} FROM categories
       WHERE is_system = 1 OR ledger_id = ? OR ledger_id IS NULL
       ORDER BY sort_order, id`,
      [ledgerId],
    );
    return (result.rows ?? []).map(rowToCategory);
  },

  /** 根据 ID 获取 */
  getById(id: number): Category | null {
    const result = execSQL(`SELECT ${SELECT_COLS} FROM categories WHERE id = ?`, [id]);
    const rows = result.rows ?? [];
    return rows.length > 0 ? rowToCategory(rows[0] as any[]) : null;
  },

  /** 创建分类 */
  create(data: { name: string; icon: string; color: string; type: TransactionType; ledgerId?: number }): Category {
    const maxOrder = execSQL('SELECT COALESCE(MAX(sort_order), 0) FROM categories WHERE type = ?', [data.type]);
    const nextOrder = ((maxOrder.rows?.[0]?.[0] as number) ?? 0) + 1;

    const result = execSQL(
      'INSERT INTO categories (name, icon, color, type, is_system, sort_order, ledger_id) VALUES (?, ?, ?, ?, 0, ?, ?)',
      [data.name, data.icon, data.color, data.type, nextOrder, data.ledgerId ?? null],
    );
    return this.getById(result.insertId!)!;
  },

  /** 更新分类 */
  update(id: number, data: { name?: string; icon?: string; color?: string; type?: TransactionType }): Category {
    const sets: string[] = [];
    const params: any[] = [];

    if (data.name !== undefined) { sets.push('name = ?'); params.push(data.name); }
    if (data.icon !== undefined) { sets.push('icon = ?'); params.push(data.icon); }
    if (data.color !== undefined) { sets.push('color = ?'); params.push(data.color); }
    if (data.type !== undefined) { sets.push('type = ?'); params.push(data.type); }

    if (sets.length > 0) {
      sets.push("updated_at = datetime('now', 'localtime')");
      params.push(id);
      execSQL(`UPDATE categories SET ${sets.join(', ')} WHERE id = ?`, params);
    }
    return this.getById(id)!;
  },

  /** 删除分类 */
  delete(id: number): void {
    execSQL('DELETE FROM categories WHERE id = ?', [id]);
  },

  /** 标记为常用 */
  markAsFrequent(id: number): void {
    execSQL("UPDATE categories SET is_frequent = 1, updated_at = datetime('now', 'localtime') WHERE id = ?", [id]);
  },

  /** 取消常用 */
  unmarkAsFrequent(id: number): void {
    execSQL("UPDATE categories SET is_frequent = 0, updated_at = datetime('now', 'localtime') WHERE id = ?", [id]);
  },

  /** 模糊搜索分类 */
  search(keyword: string, type?: TransactionType): Category[] {
    const conditions = ['name LIKE ?'];
    const args: any[] = [`%${keyword}%`];
    if (type) { conditions.push('type = ?'); args.push(type); }

    const result = execSQL(
      `SELECT ${SELECT_COLS} FROM categories WHERE ${conditions.join(' AND ')} ORDER BY sort_order, id`,
      args,
    );
    return (result.rows ?? []).map(rowToCategory);
  },
};
