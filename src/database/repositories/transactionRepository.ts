/**
 * 交易 Repository — 本地 SQLite CRUD + 聚合查询
 *
 * 接口对齐 transactionAPI，支持分页、筛选、排序、统计。
 */
import { execSQL } from '../connection';
import type { Transaction, TransactionType, AggregatedTransaction, ChildTransaction } from '../../types/transaction';

// ── 查询参数 & 响应类型（对齐 transactionAPI）──────────

export interface TransactionQueryParams {
  ledgerId?: number | null;
  type?: number | null; // 1=INCOME, 2=EXPENSE
  categoryId?: number | null;
  startTime?: string | null;
  endTime?: string | null;
  page?: number;
  size?: number;
  sortBy?: 'transactionDateTime' | 'amount' | 'createTime';
  sortDirection?: 'ASC' | 'DESC';
  keyword?: string | null;
}

export interface TransactionPageResponse {
  content: Transaction[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  first: boolean;
  last: boolean;
  hasNext: boolean;
  hasPrevious: boolean;
}

export interface DailyStatisticsResponse {
  date: string;
  income: number;
  expense: number;
  count: number;
}

export interface MonthlySummaryResponse {
  totalIncome: number;
  totalExpense: number;
  balance: number;
  totalCount: number;
}

export interface CategorySummaryItem {
  categoryId: number;
  categoryName: string;
  icon: string;
  color: string;
  amount: number;
  count: number;
  percentage: number;
}

export interface CategorySummaryResponse {
  totalAmount: number;
  totalCount: number;
  categories: CategorySummaryItem[];
}

// ── 行映射 ─────────────────────────────────────────────

function rowToTransaction(row: any[]): Transaction {
  return {
    id: row[0] as number,
    ledgerId: row[1] as number,
    amount: row[2] as number,
    type: row[3] as TransactionType,
    description: (row[4] as string) ?? '',
    categoryId: row[5] as number,
    paymentMethodId: row[6] as number | undefined,
    transactionDateTime: row[7] as string,
    source: (row[8] as 'MANUAL' | 'AI') ?? 'MANUAL',
    parentId: row[9] as number | undefined,
  };
}

// ── 查询条件构建 ───────────────────────────────────────

function buildWhereClause(params: TransactionQueryParams): { where: string; args: any[] } {
  const conditions: string[] = ['t.parent_id IS NULL']; // 默认排除子交易
  const args: any[] = [];

  if (params.ledgerId) {
    conditions.push('t.ledger_id = ?');
    args.push(params.ledgerId);
  }
  if (params.type) {
    conditions.push('t.type = ?');
    args.push(params.type === 1 ? 'INCOME' : 'EXPENSE');
  }
  if (params.categoryId) {
    conditions.push('t.category_id = ?');
    args.push(params.categoryId);
  }
  if (params.startTime) {
    conditions.push('t.transaction_date_time >= ?');
    args.push(params.startTime);
  }
  if (params.endTime) {
    conditions.push('t.transaction_date_time <= ?');
    args.push(params.endTime);
  }
  if (params.keyword) {
    conditions.push('(t.description LIKE ? OR t.note LIKE ?)');
    const kw = `%${params.keyword}%`;
    args.push(kw, kw);
  }

  return { where: conditions.join(' AND '), args };
}

// ── Repository ─────────────────────────────────────────

export const transactionRepository = {
  /**
   * 创建交易，返回新建记录
   */
  create(data: Omit<Transaction, 'id'>): Transaction {
    const result = execSQL(
      `INSERT INTO transactions
        (ledger_id, amount, type, description, category_id, payment_method_id, transaction_date_time, source, parent_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        data.ledgerId ?? 1,
        data.amount,
        data.type,
        data.description ?? '',
        data.categoryId,
        data.paymentMethodId ?? null,
        data.transactionDateTime,
        data.source ?? 'MANUAL',
        data.parentId ?? null,
      ],
    );
    const id = result.insertId!;
    return this.getById(id)!;
  },

  /** 根据 ID 获取 */
  getById(id: number): Transaction | null {
    const result = execSQL(
      `SELECT id, ledger_id, amount, type, description, category_id, payment_method_id,
              transaction_date_time, source, parent_id
       FROM transactions WHERE id = ?`,
      [id],
    );
    const rows = result.rows ?? [];
    return rows.length > 0 ? rowToTransaction(rows[0] as any[]) : null;
  },

  /**
   * 分页查询（对齐 transactionAPI.query）
   */
  query(params: TransactionQueryParams = {}): TransactionPageResponse {
    const { where, args } = buildWhereClause(params);
    const page = params.page ?? 0;
    const size = params.size ?? 20;

    const sortCol = params.sortBy === 'amount' ? 't.amount'
      : params.sortBy === 'createTime' ? 't.created_at'
      : 't.transaction_date_time';
    const sortDir = params.sortDirection === 'ASC' ? 'ASC' : 'DESC';

    // 子查询聚合子交易数量和金额
    const countResult = execSQL(`SELECT COUNT(*) FROM transactions t WHERE ${where}`, args);
    const totalElements = (countResult.rows?.[0]?.[0] as number) ?? 0;
    const totalPages = Math.ceil(totalElements / size);

    const dataResult = execSQL(
      `SELECT t.id, t.ledger_id, t.amount, t.type, t.description, t.category_id,
              t.payment_method_id, t.transaction_date_time, t.source, t.parent_id
       FROM transactions t
       WHERE ${where}
       ORDER BY ${sortCol} ${sortDir}
       LIMIT ? OFFSET ?`,
      [...args, size, page * size],
    );

    const content = (dataResult.rows ?? []).map((row: any[]) => {
      const tx = rowToTransaction(row);
      // 查询子交易统计
      const childResult = execSQL(
        'SELECT COUNT(*), COALESCE(SUM(amount), 0) FROM transactions WHERE parent_id = ?',
        [tx.id],
      );
      const childCount = (childResult.rows?.[0]?.[0] as number) ?? 0;
      const childSum = (childResult.rows?.[0]?.[1] as number) ?? 0;
      if (childCount > 0) {
        tx.childCount = childCount;
        tx.aggregatedAmount = tx.amount + childSum;
      }
      return tx;
    });

    return {
      content,
      page,
      size,
      totalElements,
      totalPages,
      first: page === 0,
      last: page >= totalPages - 1,
      hasNext: page < totalPages - 1,
      hasPrevious: page > 0,
    };
  },

  /** 获取 Top N 交易 */
  getTop(params: TransactionQueryParams = {}): Transaction[] {
    const { where, args } = buildWhereClause(params);
    const size = params.size ?? 3;
    const result = execSQL(
      `SELECT id, ledger_id, amount, type, description, category_id,
              payment_method_id, transaction_date_time, source, parent_id
       FROM transactions t
       WHERE ${where}
       ORDER BY t.transaction_date_time DESC
       LIMIT ?`,
      [...args, size],
    );
    return (result.rows ?? []).map(rowToTransaction);
  },

  /** 更新交易 */
  update(id: number, data: Partial<Omit<Transaction, 'id'>>): Transaction {
    const sets: string[] = [];
    const params: any[] = [];

    if (data.amount !== undefined) { sets.push('amount = ?'); params.push(data.amount); }
    if (data.type !== undefined) { sets.push('type = ?'); params.push(data.type); }
    if (data.description !== undefined) { sets.push('description = ?'); params.push(data.description); }
    if (data.categoryId !== undefined) { sets.push('category_id = ?'); params.push(data.categoryId); }
    if (data.paymentMethodId !== undefined) { sets.push('payment_method_id = ?'); params.push(data.paymentMethodId); }
    if (data.transactionDateTime !== undefined) { sets.push('transaction_date_time = ?'); params.push(data.transactionDateTime); }
    if (data.ledgerId !== undefined) { sets.push('ledger_id = ?'); params.push(data.ledgerId); }

    if (sets.length > 0) {
      sets.push("updated_at = datetime('now', 'localtime')");
      params.push(id);
      execSQL(`UPDATE transactions SET ${sets.join(', ')} WHERE id = ?`, params);
    }
    return this.getById(id)!;
  },

  /** 删除交易（含子交易级联删除由 FK 保证）*/
  delete(id: number): void {
    execSQL('DELETE FROM transactions WHERE id = ?', [id]);
  },

  /** 移动交易到另一个账本 */
  moveToLedger(id: number, targetLedgerId: number): void {
    execSQL(
      "UPDATE transactions SET ledger_id = ?, updated_at = datetime('now', 'localtime') WHERE id = ?",
      [targetLedgerId, id],
    );
  },

  /** 追加子交易 */
  appendTransaction(parentId: number, amount: number, description?: string, transactionDateTime?: string): number {
    const parent = this.getById(parentId);
    if (!parent) throw new Error(`Parent transaction ${parentId} not found`);

    const result = execSQL(
      `INSERT INTO transactions
        (ledger_id, amount, type, description, category_id, payment_method_id, transaction_date_time, source, parent_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        parent.ledgerId ?? null,
        amount,
        parent.type,
        description ?? '',
        parent.categoryId,
        parent.paymentMethodId ?? null,
        transactionDateTime ?? new Date().toISOString(),
        parent.source ?? 'MANUAL',
        parentId,
      ],
    );
    return result.insertId!;
  },

  /** 获取聚合交易（父 + 子交易列表）*/
  getAggregatedTransaction(id: number): AggregatedTransaction | null {
    const parent = this.getById(id);
    if (!parent) return null;

    const childResult = execSQL(
      `SELECT id, description, amount, type, transaction_date_time, ledger_id,
              category_id, payment_method_id, source, parent_id, created_at
       FROM transactions WHERE parent_id = ? ORDER BY transaction_date_time`,
      [id],
    );
    const children: ChildTransaction[] = (childResult.rows ?? []).map((row: any[]) => ({
      id: row[0] as number,
      description: (row[1] as string) ?? '',
      amount: row[2] as number,
      type: row[3] as TransactionType,
      transactionDateTime: row[4] as string,
      ledgerId: row[5] as number,
      categoryId: row[6] as number,
      paymentMethodId: row[7] as number | undefined,
      source: (row[8] as 'MANUAL' | 'AI') ?? 'MANUAL',
      parentId: row[9] as number,
      createTime: row[10] as string,
    }));

    const childSum = children.reduce((sum, c) => sum + c.amount, 0);
    return {
      ...parent,
      aggregatedAmount: parent.amount + childSum,
      latestDateTime: children.length > 0
        ? children[children.length - 1].transactionDateTime
        : parent.transactionDateTime,
      children,
    };
  },

  // ── 统计查询 ─────────────────────────────────────────

  /** 每日统计（热力图/日历） */
  getDailyStatistics(ledgerId: number | null, startTime: string, endTime: string): DailyStatisticsResponse[] {
    const conditions = ['parent_id IS NULL', 'transaction_date_time >= ?', 'transaction_date_time <= ?'];
    const args: any[] = [startTime, endTime];
    if (ledgerId) { conditions.push('ledger_id = ?'); args.push(ledgerId); }

    const result = execSQL(
      `SELECT DATE(transaction_date_time) as date,
              COALESCE(SUM(CASE WHEN type='INCOME' THEN amount ELSE 0 END), 0) as income,
              COALESCE(SUM(CASE WHEN type='EXPENSE' THEN amount ELSE 0 END), 0) as expense,
              COUNT(*) as count
       FROM transactions
       WHERE ${conditions.join(' AND ')}
       GROUP BY DATE(transaction_date_time)
       ORDER BY date`,
      args,
    );
    return (result.rows ?? []).map((row: any[]) => ({
      date: row[0] as string,
      income: row[1] as number,
      expense: row[2] as number,
      count: row[3] as number,
    }));
  },

  /** 月度汇总 */
  getMonthlySummary(ledgerId: number | null, startTime: string, endTime: string): MonthlySummaryResponse {
    const conditions = ['parent_id IS NULL', 'transaction_date_time >= ?', 'transaction_date_time <= ?'];
    const args: any[] = [startTime, endTime];
    if (ledgerId) { conditions.push('ledger_id = ?'); args.push(ledgerId); }

    const result = execSQL(
      `SELECT
         COALESCE(SUM(CASE WHEN type='INCOME' THEN amount ELSE 0 END), 0),
         COALESCE(SUM(CASE WHEN type='EXPENSE' THEN amount ELSE 0 END), 0),
         COUNT(*)
       FROM transactions
       WHERE ${conditions.join(' AND ')}`,
      args,
    );
    const row = result.rows?.[0] ?? [0, 0, 0];
    const totalIncome = row[0] as number;
    const totalExpense = row[1] as number;
    return {
      totalIncome,
      totalExpense,
      balance: totalIncome - totalExpense,
      totalCount: row[2] as number,
    };
  },

  /** 分类汇总 */
  getCategorySummary(
    ledgerId: number | null,
    startTime: string,
    endTime: string,
    type: 'EXPENSE' | 'INCOME',
  ): CategorySummaryResponse {
    const conditions = ['t.parent_id IS NULL', 't.type = ?', 't.transaction_date_time >= ?', 't.transaction_date_time <= ?'];
    const args: any[] = [type, startTime, endTime];
    if (ledgerId) { conditions.push('t.ledger_id = ?'); args.push(ledgerId); }

    const result = execSQL(
      `SELECT c.id, c.name, c.icon, c.color,
              SUM(t.amount) as amount,
              COUNT(*) as count
       FROM transactions t
       LEFT JOIN categories c ON t.category_id = c.id
       WHERE ${conditions.join(' AND ')}
       GROUP BY c.id
       ORDER BY amount DESC`,
      args,
    );

    const rows = result.rows ?? [];
    const totalAmount = rows.reduce((sum: number, r: any[]) => sum + (r[4] as number), 0);
    const totalCount = rows.reduce((sum: number, r: any[]) => sum + (r[5] as number), 0);

    const categories: CategorySummaryItem[] = rows.map((row: any[]) => ({
      categoryId: row[0] as number,
      categoryName: (row[1] as string) ?? '未分类',
      icon: (row[2] as string) ?? '📦',
      color: (row[3] as string) ?? '#999999',
      amount: row[4] as number,
      count: row[5] as number,
      percentage: totalAmount > 0 ? Math.round(((row[4] as number) / totalAmount) * 10000) / 100 : 0,
    }));

    return { totalAmount, totalCount, categories };
  },
};
