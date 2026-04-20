/**
 * 支付方式 Repository — 本地 SQLite CRUD
 */
import { getDB, execSQL } from '../connection';
import type { PaymentMethod, PaymentMethodReq } from '../../types/paymentMethod';

function rowToPaymentMethod(row: any[]): PaymentMethod {
  return {
    id: row[0] as number,
    name: row[1] as string,
    icon: row[2] as string,
    type: row[3] as PaymentMethod['type'],
    isDefault: (row[4] as number) === 1,
    sortOrder: row[5] as number,
  };
}

const SELECT_COLS = 'id, name, icon, type, is_default, sort_order';

export const paymentMethodRepository = {
  /** 获取全部支付方式 */
  getAll(): PaymentMethod[] {
    const result = execSQL(`SELECT ${SELECT_COLS} FROM payment_methods ORDER BY sort_order, id`);
    return (result.rows ?? []).map(rowToPaymentMethod);
  },

  /** 根据 ID 获取 */
  getById(id: number): PaymentMethod | null {
    const result = execSQL(`SELECT ${SELECT_COLS} FROM payment_methods WHERE id = ?`, [id]);
    const rows = result.rows ?? [];
    return rows.length > 0 ? rowToPaymentMethod(rows[0] as any[]) : null;
  },

  /** 创建支付方式 */
  create(data: PaymentMethodReq): PaymentMethod {
    const maxOrder = execSQL('SELECT COALESCE(MAX(sort_order), 0) FROM payment_methods');
    const nextOrder = ((maxOrder.rows?.[0]?.[0] as number) ?? 0) + 1;

    const result = execSQL(
      'INSERT INTO payment_methods (name, icon, type, is_default, sort_order) VALUES (?, ?, ?, ?, ?)',
      [data.name, data.icon, data.type, data.isDefault ? 1 : 0, data.sortOrder ?? nextOrder],
    );
    return this.getById(result.insertId!)!;
  },

  /** 更新支付方式 */
  update(id: number, data: PaymentMethodReq): PaymentMethod {
    execSQL(
      "UPDATE payment_methods SET name = ?, icon = ?, type = ?, is_default = ?, sort_order = ?, updated_at = datetime('now', 'localtime') WHERE id = ?",
      [data.name, data.icon, data.type, data.isDefault ? 1 : 0, data.sortOrder ?? 0, id],
    );
    return this.getById(id)!;
  },

  /** 设置默认支付方式（互斥） */
  setDefault(id: number): void {
    const db = getDB();
    db.executeSync('BEGIN TRANSACTION');
    try {
      execSQL('UPDATE payment_methods SET is_default = 0');
      execSQL('UPDATE payment_methods SET is_default = 1 WHERE id = ?', [id]);
      db.executeSync('COMMIT');
    } catch (error) {
      db.executeSync('ROLLBACK');
      throw error;
    }
  },

  /** 删除支付方式 */
  delete(id: number): void {
    execSQL('DELETE FROM payment_methods WHERE id = ?', [id]);
  },

  /** 重置为默认支付方式 */
  initDefaults(): void {
    const db = getDB();
    db.executeSync('BEGIN TRANSACTION');
    try {
      execSQL('DELETE FROM payment_methods');
      const defaults = [
        { name: '支付宝', icon: 'alipay', type: 'ALIPAY', isDefault: true },
        { name: '微信', icon: 'wechat', type: 'WECHAT', isDefault: false },
        { name: '现金', icon: 'cash', type: 'CASH', isDefault: false },
        { name: '银行卡', icon: 'bank-card', type: 'BANK_CARD', isDefault: false },
      ];
      defaults.forEach((pm, i) => {
        execSQL(
          'INSERT INTO payment_methods (name, icon, type, is_default, sort_order) VALUES (?, ?, ?, ?, ?)',
          [pm.name, pm.icon, pm.type, pm.isDefault ? 1 : 0, i],
        );
      });
      db.executeSync('COMMIT');
    } catch (error) {
      db.executeSync('ROLLBACK');
      throw error;
    }
  },
};
