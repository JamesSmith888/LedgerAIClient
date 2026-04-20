/**
 * 报表 Repository — 本地 SQLite 聚合查询
 *
 * 对齐 reportAPI 接口，提供分类统计和趋势统计。
 */
import { execSQL } from '../connection';
import type {
  ReportQueryParams,
  CategoryStatistics,
  TrendStatistics,
  StatisticsItem,
  TrendDataPoint,
} from '../../types/report';

export const reportRepository = {
  /**
   * 按分类统计
   */
  getStatisticsByCategory(params: ReportQueryParams): CategoryStatistics {
    const { where, args } = buildReportWhere(params);

    const result = execSQL(
      `SELECT c.id, c.name, c.icon,
              SUM(t.amount) as amount,
              COUNT(*) as count
       FROM transactions t
       LEFT JOIN categories c ON t.category_id = c.id
       WHERE ${where}
       GROUP BY c.id
       ORDER BY amount DESC`,
      args,
    );

    const rows = result.rows ?? [];
    const totalAmount = rows.reduce((s: number, r: any[]) => s + (r[3] as number), 0);
    const totalCount = rows.reduce((s: number, r: any[]) => s + (r[4] as number), 0);

    const items: StatisticsItem[] = rows.map((row: any[]) => ({
      key: String(row[0]),
      label: (row[1] as string) ?? '未分类',
      icon: (row[2] as string) ?? '📦',
      amount: row[3] as number,
      count: row[4] as number,
      percentage: totalAmount > 0 ? Math.round(((row[3] as number) / totalAmount) * 10000) / 100 : 0,
    }));

    return {
      items,
      totalAmount,
      totalCount,
      timeRange: { startTime: params.startTime, endTime: params.endTime },
    };
  },

  /**
   * 趋势统计
   */
  getTrendStatistics(params: ReportQueryParams): TrendStatistics {
    const { where, args } = buildReportWhere(params);
    const dateFormat = groupByToDateFormat(params.groupBy);

    const result = execSQL(
      `SELECT strftime('${dateFormat}', t.transaction_date_time) as period,
              COALESCE(SUM(CASE WHEN t.type='INCOME' THEN t.amount ELSE 0 END), 0) as income,
              COALESCE(SUM(CASE WHEN t.type='EXPENSE' THEN t.amount ELSE 0 END), 0) as expense,
              COUNT(*) as count
       FROM transactions t
       WHERE ${where}
       GROUP BY period
       ORDER BY period`,
      args,
    );

    let totalIncome = 0, totalExpense = 0, totalCount = 0;
    const dataPoints: TrendDataPoint[] = (result.rows ?? []).map((row: any[]) => {
      const income = row[1] as number;
      const expense = row[2] as number;
      totalIncome += income;
      totalExpense += expense;
      totalCount += row[3] as number;
      return {
        date: row[0] as string,
        income,
        expense,
        balance: income - expense,
        count: row[3] as number,
      };
    });

    const periods = dataPoints.length || 1;
    return {
      dataPoints,
      summary: {
        totalIncome,
        totalExpense,
        netBalance: totalIncome - totalExpense,
        totalCount,
        avgIncome: Math.round((totalIncome / periods) * 100) / 100,
        avgExpense: Math.round((totalExpense / periods) * 100) / 100,
      },
      groupBy: params.groupBy,
    };
  },
};

// ── 辅助函数 ───────────────────────────────────────────

function buildReportWhere(params: ReportQueryParams): { where: string; args: any[] } {
  const conditions = ['t.parent_id IS NULL', 't.transaction_date_time >= ?', 't.transaction_date_time <= ?'];
  const args: any[] = [params.startTime, params.endTime];

  if (params.ledgerId) {
    conditions.push('t.ledger_id = ?');
    args.push(params.ledgerId);
  }
  if (params.type) {
    conditions.push('t.type = ?');
    args.push(params.type === 1 ? 'INCOME' : 'EXPENSE');
  }
  if (params.categoryIds && params.categoryIds.length > 0) {
    const placeholders = params.categoryIds.map(() => '?').join(',');
    conditions.push(`t.category_id IN (${placeholders})`);
    args.push(...params.categoryIds);
  }

  return { where: conditions.join(' AND '), args };
}

function groupByToDateFormat(groupBy: string): string {
  switch (groupBy) {
    case 'day': return '%Y-%m-%d';
    case 'week': return '%Y-W%W';
    case 'month': return '%Y-%m';
    case 'year': return '%Y';
    default: return '%Y-%m-%d';
  }
}
