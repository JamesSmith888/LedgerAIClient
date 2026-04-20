/**
 * 预算 Repository — 本地 SQLite CRUD
 */
import { getDB, execSQL } from '../connection';
import type { BudgetOverview, BudgetSettingReq, CategoryBudget } from '../../types/budget';

export const budgetRepository = {
  /**
   * 设置预算（先删后插，事务保证）
   */
  setBudget(req: BudgetSettingReq): void {
    const month = this._currentMonth();

    getDB().executeSync('BEGIN TRANSACTION');
    try {
      // 删除该账本该月的旧预算
      execSQL('DELETE FROM budgets WHERE ledger_id = ? AND month = ?', [req.ledgerId, month]);

      // 插入总预算（category_id 为 NULL 代表总预算）
      execSQL(
        'INSERT INTO budgets (ledger_id, category_id, amount, month) VALUES (?, NULL, ?, ?)',
        [req.ledgerId, req.totalAmount, month],
      );

      // 插入分类预算
      for (const cb of req.categoryBudgets) {
        if (cb.amount > 0) {
          execSQL(
            'INSERT INTO budgets (ledger_id, category_id, amount, month) VALUES (?, ?, ?, ?)',
            [req.ledgerId, cb.categoryId, cb.amount, month],
          );
        }
      }
      getDB().executeSync('COMMIT');
    } catch (error) {
      getDB().executeSync('ROLLBACK');
      throw error;
    }
  },

  /**
   * 获取预算概览（含分类明细 + 已支出计算）
   */
  getBudgetOverview(ledgerId: number, year?: number, month?: number): BudgetOverview | null {
    const targetMonth = year && month
      ? `${year}-${String(month).padStart(2, '0')}`
      : this._currentMonth();

    // 查询总预算
    const totalResult = execSQL(
      'SELECT amount FROM budgets WHERE ledger_id = ? AND month = ? AND category_id IS NULL',
      [ledgerId, targetMonth],
    );
    if (!totalResult.rows || totalResult.rows.length === 0) return null;
    const totalBudget = totalResult.rows[0][0] as number;

    // 查询分类预算
    const categoryBudgetResult = execSQL(
      `SELECT b.category_id, c.name, c.icon, b.amount
       FROM budgets b
       LEFT JOIN categories c ON b.category_id = c.id
       WHERE b.ledger_id = ? AND b.month = ? AND b.category_id IS NOT NULL`,
      [ledgerId, targetMonth],
    );

    // 计算本月时间范围
    const monthStart = `${targetMonth}-01T00:00:00`;
    const monthEnd = `${targetMonth}-31T23:59:59`;

    // 查询本月实际支出（总）
    const expenseResult = execSQL(
      `SELECT COALESCE(SUM(amount), 0)
       FROM transactions
       WHERE ledger_id = ? AND type = 'EXPENSE' AND parent_id IS NULL
         AND transaction_date_time >= ? AND transaction_date_time <= ?`,
      [ledgerId, monthStart, monthEnd],
    );
    const totalExpense = (expenseResult.rows?.[0]?.[0] as number) ?? 0;

    // 构建分类预算明细
    const categoryBudgets: CategoryBudget[] = (categoryBudgetResult.rows ?? []).map((row: any[]) => {
      const categoryId = row[0] as number;
      const budgetAmount = row[3] as number;

      // 查询该分类本月支出
      const catExpense = execSQL(
        `SELECT COALESCE(SUM(amount), 0) FROM transactions
         WHERE ledger_id = ? AND category_id = ? AND type = 'EXPENSE' AND parent_id IS NULL
           AND transaction_date_time >= ? AND transaction_date_time <= ?`,
        [ledgerId, categoryId, monthStart, monthEnd],
      );
      const expenseAmount = (catExpense.rows?.[0]?.[0] as number) ?? 0;
      const remaining = budgetAmount - expenseAmount;
      const progress = budgetAmount > 0 ? Math.round((expenseAmount / budgetAmount) * 100) : 0;

      return {
        categoryId,
        categoryName: (row[1] as string) ?? '未分类',
        categoryIcon: (row[2] as string) ?? '📦',
        budgetAmount,
        expenseAmount,
        remainingAmount: remaining,
        progress,
        status: progress >= 100 ? 'EXCEEDED' : progress >= 80 ? 'WARNING' : 'NORMAL',
      } satisfies CategoryBudget;
    });

    const remainingBudget = totalBudget - totalExpense;
    const progress = totalBudget > 0 ? Math.round((totalExpense / totalBudget) * 100) : 0;

    return {
      ledgerId,
      totalBudget,
      totalExpense,
      remainingBudget,
      progress,
      status: progress >= 100 ? 'EXCEEDED' : progress >= 80 ? 'WARNING' : 'NORMAL',
      categoryBudgets,
    };
  },

  /** 辅助：获取当前月份字符串 yyyy-MM */
  _currentMonth(): string {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  },
};
