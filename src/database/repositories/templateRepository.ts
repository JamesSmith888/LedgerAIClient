/**
 * 模板 Repository — 本地 SQLite CRUD
 */
import { getDB, execSQL } from '../connection';
import type { TransactionTemplate, TransactionTemplateRequest } from '../../types/template';
import type { Transaction, TransactionType } from '../../types/transaction';

function rowToTemplate(row: any[]): TransactionTemplate {
  return {
    id: row[0] as number,
    userId: 0, // 离线版无用户概念
    name: row[1] as string,
    amount: row[2] as number,
    type: row[3] as TransactionType,
    categoryId: row[4] as number | undefined,
    paymentMethodId: row[5] as number | undefined,
    description: (row[6] as string) ?? '',
    allowAmountEdit: (row[7] as number) === 1,
    showInQuickPanel: (row[8] as number) === 1,
    sortOrder: row[9] as number,
    icon: row[10] as string | undefined,
    color: row[11] as string | undefined,
    ledgerId: row[12] as number | undefined,
    createTime: row[13] as string | undefined,
    updateTime: row[14] as string | undefined,
  };
}

const SELECT_COLS = `id, name, amount, type, category_id, payment_method_id, description,
  allow_amount_edit, show_in_quick_panel, sort_order, icon, color, ledger_id, created_at, updated_at`;

export const templateRepository = {
  /** 获取所有模板 */
  getAll(): TransactionTemplate[] {
    const result = execSQL(`SELECT ${SELECT_COLS} FROM templates ORDER BY sort_order, id`);
    return (result.rows ?? []).map(rowToTemplate);
  },

  /** 获取快捷面板模板 */
  getQuickPanelTemplates(): TransactionTemplate[] {
    const result = execSQL(
      `SELECT ${SELECT_COLS} FROM templates WHERE show_in_quick_panel = 1 ORDER BY sort_order, id`,
    );
    return (result.rows ?? []).map(rowToTemplate);
  },

  /** 根据 ID 获取 */
  getById(id: number): TransactionTemplate | null {
    const result = execSQL(`SELECT ${SELECT_COLS} FROM templates WHERE id = ?`, [id]);
    const rows = result.rows ?? [];
    return rows.length > 0 ? rowToTemplate(rows[0] as any[]) : null;
  },

  /** 创建模板 */
  create(data: TransactionTemplateRequest): TransactionTemplate {
    const typeStr = data.type === 1 ? 'EXPENSE' : 'INCOME';
    const maxOrder = execSQL('SELECT COALESCE(MAX(sort_order), 0) FROM templates');
    const nextOrder = ((maxOrder.rows?.[0]?.[0] as number) ?? 0) + 1;

    const result = execSQL(
      `INSERT INTO templates
        (name, amount, type, category_id, payment_method_id, description,
         allow_amount_edit, show_in_quick_panel, sort_order, icon, color, ledger_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        data.name, data.amount, typeStr,
        data.categoryId ?? null, data.paymentMethodId ?? null,
        data.description ?? '',
        data.allowAmountEdit !== false ? 1 : 0,
        data.showInQuickPanel ? 1 : 0,
        data.sortOrder ?? nextOrder,
        data.icon ?? null, data.color ?? null,
        data.ledgerId ?? null,
      ],
    );
    return this.getById(result.insertId!)!;
  },

  /** 更新模板 */
  update(id: number, data: TransactionTemplateRequest): TransactionTemplate {
    const typeStr = data.type === 1 ? 'EXPENSE' : 'INCOME';
    execSQL(
      `UPDATE templates SET
        name = ?, amount = ?, type = ?, category_id = ?, payment_method_id = ?,
        description = ?, allow_amount_edit = ?, show_in_quick_panel = ?,
        sort_order = ?, icon = ?, color = ?, ledger_id = ?,
        updated_at = datetime('now', 'localtime')
       WHERE id = ?`,
      [
        data.name, data.amount, typeStr,
        data.categoryId ?? null, data.paymentMethodId ?? null,
        data.description ?? '',
        data.allowAmountEdit !== false ? 1 : 0,
        data.showInQuickPanel ? 1 : 0,
        data.sortOrder ?? 0,
        data.icon ?? null, data.color ?? null,
        data.ledgerId ?? null,
        id,
      ],
    );
    return this.getById(id)!;
  },

  /** 删除模板 */
  delete(id: number): void {
    execSQL('DELETE FROM templates WHERE id = ?', [id]);
  },

  /** 批量更新排序 */
  updateSortOrder(templateIds: number[]): void {
    const db = getDB();
    db.executeSync('BEGIN TRANSACTION');
    try {
      for (let i = 0; i < templateIds.length; i++) {
        execSQL('UPDATE templates SET sort_order = ? WHERE id = ?', [i, templateIds[i]]);
      }
      db.executeSync('COMMIT');
    } catch (error) {
      db.executeSync('ROLLBACK');
      throw error;
    }
  },

  /** 根据模板快速创建交易 */
  quickCreateTransaction(
    templateId: number,
    overrides?: { amount?: number; description?: string; transactionDateTime?: string },
  ): Transaction {
    const template = this.getById(templateId);
    if (!template) throw new Error(`Template ${templateId} not found`);

    // 延迟导入避免循环依赖
    const { transactionRepository } = require('./transactionRepository');

    return transactionRepository.create({
      ledgerId: template.ledgerId ?? 1,
      amount: overrides?.amount ?? template.amount,
      type: template.type,
      description: overrides?.description ?? template.description ?? template.name,
      categoryId: template.categoryId ?? 0,
      paymentMethodId: template.paymentMethodId,
      transactionDateTime: overrides?.transactionDateTime ?? new Date().toISOString(),
      source: 'MANUAL' as const,
    });
  },
};
