/**
 * 领域聚合工具 — 离线版
 *
 * 所有操作通过本地 SQLite Repository 完成，不依赖后端服务。
 * 工具 schema/description 保持不变，仅替换内部实现。
 */

import { DynamicStructuredTool } from "@langchain/core/tools";
import { z } from "zod";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { appEventEmitter, AppEvents } from "../../utils/eventEmitter";
import {
  transactionRepository,
  categoryRepository,
  paymentMethodRepository,
  ledgerRepository,
  budgetRepository,
  reportRepository,
} from "../../database/repositories";

/**
 * 获取当前账本ID
 */
async function getCurrentLedgerId(): Promise<number | null> {
  try {
    const ledgerStr = await AsyncStorage.getItem('currentLedger');
    if (ledgerStr) {
      const ledger = JSON.parse(ledgerStr);
      return ledger.id;
    }
    return null;
  } catch {
    return null;
  }
}

// ============ 交易领域工具 ============

const TransactionActionEnum = z.enum([
  "query", "get", "create", "update", "delete", "batch_create", "statistics"
]);

export const transactionDomainTool = new DynamicStructuredTool({
  name: "transaction",
  description: `交易记录管理工具，支持以下操作：
- query: 查询交易列表（支持时间范围、分类、关键词过滤）
- get: 获取单条交易详情
- create: 创建新交易（必须在 data 对象中提供 amount、type、categoryId）
- update: 更新已有交易
- delete: 删除交易
- batch_create: 批量创建交易
- statistics: 获取统计数据

【重要】create 操作必须提供 data 对象，包含：
- data.amount: 金额（必填）
- data.type: "EXPENSE"（支出）或 "INCOME"（收入）（必填）
- data.categoryId: 分类ID（必填）
- data.description: 交易描述（可选但建议填写）

【分类选择原则】
- 若用户指定的分类名称在上下文分类列表中存在，直接使用其ID
- 若用户指定的分类名称不存在（如"零食"、"健身"等），应先调用 category 工具创建该分类，再使用新ID`,
  schema: z.object({
    action: TransactionActionEnum.describe("操作类型"),
    filters: z.object({
      startTime: z.string().optional().describe("开始时间 YYYY-MM-DD 或 YYYY-MM-DDTHH:mm:ss"),
      endTime: z.string().optional().describe("结束时间 YYYY-MM-DD 或 YYYY-MM-DDTHH:mm:ss"),
      categoryId: z.number().optional().describe("分类ID"),
      categoryName: z.string().optional().describe("分类名称（模糊匹配）"),
      type: z.enum(["INCOME", "EXPENSE"]).optional().describe("类型"),
      keyword: z.string().optional().describe("搜索关键词"),
      limit: z.number().optional().describe("返回数量限制"),
    }).optional().describe("查询/统计过滤条件"),
    id: z.number().optional().describe("交易ID（get/update/delete时必填）"),
    data: z.object({
      description: z.string().optional().describe("交易描述"),
      amount: z.number().optional().describe("金额"),
      type: z.enum(["INCOME", "EXPENSE"]).optional().describe("类型"),
      categoryId: z.number().optional().describe("分类ID"),
      paymentMethodId: z.number().optional().describe("支付方式ID"),
      transactionDateTime: z.string().optional().describe("交易时间 ISO格式"),
    }).optional().describe("交易数据（create/update时使用）"),
    items: z.array(z.object({
      description: z.string().optional(),
      amount: z.number(),
      type: z.enum(["INCOME", "EXPENSE"]),
      categoryId: z.number(),
      paymentMethodId: z.number().optional(),
      transactionDateTime: z.string().optional(),
    })).optional().describe("批量创建时的交易列表"),
  }),
  func: async ({ action, filters, id, data, items }) => {
    const ledgerId = await getCurrentLedgerId();
    if (!ledgerId) {
      return JSON.stringify({ error: "请先选择账本" });
    }

    try {
      switch (action) {
        case "query": {
          // 如果有 categoryName 模糊匹配，先查分类ID
          let categoryId = filters?.categoryId;
          if (!categoryId && filters?.categoryName) {
            const matched = categoryRepository.search(filters.categoryName);
            if (matched.length > 0) categoryId = matched[0].id;
          }

          const result = transactionRepository.query({
            ledgerId,
            startTime: filters?.startTime,
            endTime: filters?.endTime,
            categoryId,
            type: filters?.type === 'INCOME' ? 1 : filters?.type === 'EXPENSE' ? 2 : undefined,
            keyword: filters?.keyword,
            size: filters?.limit || 20,
          });

          // 补充分类名称
          const categories = categoryRepository.getAll();
          const catMap = new Map(categories.map(c => [c.id, c]));

          const enriched = result.content.map(tx => ({
            id: tx.id,
            description: tx.description,
            amount: tx.amount,
            type: tx.type,
            categoryName: catMap.get(tx.categoryId)?.name ?? '未分类',
            categoryIcon: catMap.get(tx.categoryId)?.icon ?? '📦',
            transactionDateTime: tx.transactionDateTime,
          }));

          const previewTransactions = enriched.slice(0, 10);

          // 计算汇总
          const summary = transactionRepository.getMonthlySummary(
            ledgerId,
            filters?.startTime || '2000-01-01',
            filters?.endTime || '2099-12-31',
          );

          return JSON.stringify({
            success: true,
            transactions: previewTransactions,
            count: result.content.length,
            totalElements: result.totalElements,
            hasMore: result.content.length > 10,
            summary,
          });
        }

        case "get": {
          if (!id) return JSON.stringify({ error: "缺少交易ID" });
          const tx = transactionRepository.getById(id);
          if (!tx) return JSON.stringify({ error: "交易不存在" });
          return JSON.stringify({ success: true, data: tx });
        }

        case "create": {
          if (!data?.amount || !data?.type || !data?.categoryId) {
            return JSON.stringify({ error: "缺少必填字段：amount, type, categoryId" });
          }
          const created = transactionRepository.create({
            ledgerId,
            amount: data.amount,
            type: data.type,
            description: data.description ?? '',
            categoryId: data.categoryId,
            paymentMethodId: data.paymentMethodId,
            transactionDateTime: data.transactionDateTime || new Date().toISOString(),
            source: 'AI',
          });
          return JSON.stringify({ success: true, data: created, message: "交易创建成功" });
        }

        case "update": {
          if (!id) return JSON.stringify({ error: "缺少交易ID" });
          const updated = transactionRepository.update(id, {
            ...(data?.description !== undefined && { description: data.description }),
            ...(data?.amount !== undefined && { amount: data.amount }),
            ...(data?.type !== undefined && { type: data.type }),
            ...(data?.categoryId !== undefined && { categoryId: data.categoryId }),
            ...(data?.paymentMethodId !== undefined && { paymentMethodId: data.paymentMethodId }),
            ...(data?.transactionDateTime !== undefined && { transactionDateTime: data.transactionDateTime }),
          });
          return JSON.stringify({ success: true, data: updated, message: "交易更新成功" });
        }

        case "delete": {
          if (!id) return JSON.stringify({ error: "缺少交易ID" });
          transactionRepository.delete(id);
          return JSON.stringify({ success: true, message: "交易删除成功" });
        }

        case "batch_create": {
          if (!items || items.length === 0) {
            return JSON.stringify({ error: "缺少交易列表" });
          }
          const results = items.map(item =>
            transactionRepository.create({
              ledgerId,
              amount: item.amount,
              type: item.type,
              description: item.description ?? '',
              categoryId: item.categoryId,
              paymentMethodId: item.paymentMethodId,
              transactionDateTime: item.transactionDateTime || new Date().toISOString(),
              source: 'AI',
            }),
          );
          return JSON.stringify({ success: true, data: results, message: `批量创建完成，共${results.length}条` });
        }

        case "statistics": {
          let startTime = filters?.startTime;
          let endTime = filters?.endTime;
          if (!startTime || !endTime) {
            const now = new Date();
            endTime = now.toISOString().split('T')[0];
            startTime = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0];
          }

          const summary = transactionRepository.getMonthlySummary(ledgerId, startTime, endTime);
          const categorySummary = transactionRepository.getCategorySummary(
            ledgerId, startTime, endTime,
            filters?.type || 'EXPENSE',
          );

          return JSON.stringify({
            success: true,
            data: { ...summary, categories: categorySummary.categories },
          });
        }

        default:
          return JSON.stringify({ error: `不支持的操作: ${action}` });
      }
    } catch (error: any) {
      return JSON.stringify({ error: error.message || "操作失败", action });
    }
  },
});

// ============ 分类领域工具 ============

const CategoryActionEnum = z.enum(["list", "search", "create", "delete"]);

export const categoryDomainTool = new DynamicStructuredTool({
  name: "category",
  description: `分类管理工具，支持以下操作：
- list: 获取所有分类列表
- search: 按名称搜索分类
- create: 创建新分类
- delete: 删除分类（需要分类ID）

【使用场景】
当用户描述的交易涉及特定分类名称（如"零食"、"健身"、"宠物"等），而上下文分类列表中不存在适合的分类：
1. 应先使用 create 操作创建该分类
2. 然后使用新创建的分类ID记录交易

删除分类时：
1. 先使用 search 操作查找分类获取ID
2. 然后使用 delete 操作配合 id 参数删除

避免将用户明确的分类意图归类到不精确的通用分类（如将"零食"归为"餐饮"）。`,
  schema: z.object({
    action: CategoryActionEnum.describe("操作类型"),
    keyword: z.string().optional().describe("搜索关键词（search时使用）"),
    type: z.enum(["INCOME", "EXPENSE"]).optional().describe("分类类型过滤"),
    id: z.number().optional().describe("分类ID（delete时必填）"),
    data: z.object({
      name: z.string().describe("分类名称"),
      type: z.enum(["INCOME", "EXPENSE"]).describe("分类类型"),
      icon: z.string().optional().describe("图标emoji"),
      parentId: z.number().optional().describe("父分类ID"),
    }).optional().describe("创建分类的数据"),
  }),
  func: async ({ action, keyword, type, data, id }) => {
    try {
      switch (action) {
        case "list": {
          const categories = type ? categoryRepository.getByType(type) : categoryRepository.getAll();
          return JSON.stringify({ success: true, data: categories, count: categories.length });
        }

        case "search": {
          const results = categoryRepository.search(keyword || '', type);
          return JSON.stringify({ success: true, data: results, count: results.length });
        }

        case "create": {
          if (!data?.name || !data?.type) {
            return JSON.stringify({ error: "缺少必填字段：name, type" });
          }
          // 自动推断颜色
          const colorMap: Record<string, string> = {
            EXPENSE: '#FF6B6B', INCOME: '#34C759',
          };
          const created = categoryRepository.create({
            name: data.name,
            type: data.type,
            icon: data.icon || '📁',
            color: colorMap[data.type] || '#999999',
          });
          appEventEmitter.emit(AppEvents.CATEGORY_CHANGED);
          return JSON.stringify({ success: true, data: created, message: "分类创建成功" });
        }

        case "delete": {
          if (!id) return JSON.stringify({ error: "缺少分类ID" });
          categoryRepository.delete(id);
          appEventEmitter.emit(AppEvents.CATEGORY_CHANGED);
          return JSON.stringify({ success: true, message: "分类删除成功" });
        }

        default:
          return JSON.stringify({ error: `不支持的操作: ${action}` });
      }
    } catch (error: any) {
      return JSON.stringify({ error: error.message || "操作失败" });
    }
  },
});

// ============ 支付方式领域工具 ============

const PaymentMethodActionEnum = z.enum(["list", "create"]);

export const paymentMethodDomainTool = new DynamicStructuredTool({
  name: "payment_method",
  description: `支付方式/账户管理工具，支持以下操作：
- list: 获取所有支付方式列表
- create: 创建新支付方式`,
  schema: z.object({
    action: PaymentMethodActionEnum.describe("操作类型"),
    name: z.string().optional().describe("支付方式名称（create时必填）"),
    icon: z.string().optional().describe("图标emoji（create时可选，默认💳）"),
  }),
  func: async ({ action, name, icon }) => {
    try {
      switch (action) {
        case "list": {
          const methods = paymentMethodRepository.getAll();
          return JSON.stringify({ success: true, data: methods, count: methods.length });
        }

        case "create": {
          if (!name) return JSON.stringify({ error: "缺少必填字段：name" });
          const created = paymentMethodRepository.create({
            name,
            icon: icon || '💳',
            type: 'OTHER',
          });
          return JSON.stringify({ success: true, data: created, message: "支付方式创建成功" });
        }

        default:
          return JSON.stringify({ error: `不支持的操作: ${action}` });
      }
    } catch (error: any) {
      return JSON.stringify({ error: error.message || "操作失败" });
    }
  },
});

// ============ 上下文信息工具 ============

const ContextActionEnum = z.enum(["full", "user", "ledger", "ledgers"]);

export const contextDomainTool = new DynamicStructuredTool({
  name: "context",
  description: `获取当前上下文信息，支持以下操作：
- full: 获取完整上下文（用户、账本、分类、支付方式）
- user: 仅获取用户信息
- ledger: 仅获取当前账本信息
- ledgers: 获取所有账本列表`,
  schema: z.object({
    action: ContextActionEnum.describe("获取范围"),
  }),
  func: async ({ action }) => {
    try {
      const userStr = await AsyncStorage.getItem('local_user_profile');
      const user = userStr ? JSON.parse(userStr) : { id: 1, nickname: '本地用户' };
      const ledgerStr = await AsyncStorage.getItem('currentLedger');
      const currentLedger = ledgerStr ? JSON.parse(ledgerStr) : null;
      const allLedgers = ledgerRepository.getAll();

      switch (action) {
        case "full": {
          const categories = categoryRepository.getAll();
          const paymentMethods = paymentMethodRepository.getAll();
          return JSON.stringify({
            user: { id: user.userId || user.id || 1, nickname: user.nickname || '本地用户' },
            currentLedger,
            categories: categories.map(c => ({ id: c.id, name: c.name, type: c.type, icon: c.icon })),
            paymentMethods: paymentMethods.map(p => ({ id: p.id, name: p.name, icon: p.icon, isDefault: p.isDefault })),
            allLedgers: allLedgers.map(l => ({ id: l.id, name: l.name })),
          });
        }

        case "user":
          return JSON.stringify({ id: user.userId || user.id || 1, nickname: user.nickname || '本地用户' });

        case "ledger":
          return JSON.stringify(currentLedger || { error: "未选择账本" });

        case "ledgers":
          return JSON.stringify(allLedgers.map(l => ({ id: l.id, name: l.name })));

        default:
          return JSON.stringify({ error: `不支持的操作: ${action}` });
      }
    } catch (error: any) {
      return JSON.stringify({ error: error.message || "获取上下文失败" });
    }
  },
});

// ============ 数据分析工具 ============

const AnalysisTypeEnum = z.enum(["summary", "trend", "category_breakdown", "comparison", "ranking"]);
const GroupByEnum = z.enum(["day", "week", "month", "category", "payment_method"]);

export const analysisDomainTool = new DynamicStructuredTool({
  name: "analyze",
  description: `财务数据分析工具，支持多种分析类型：
- summary: 汇总统计（收支总额、分类占比、日均数据）
- trend: 趋势分析（按日/周/月查看收支变化趋势）
- category_breakdown: 分类明细（各分类的详细统计和占比）
- comparison: 对比分析（当前期间与上期对比，查看变化）
- ranking: 排行榜（消费/收入分类排行）`,
  schema: z.object({
    analysisType: AnalysisTypeEnum.describe("分析类型"),
    startTime: z.string().describe("开始时间 YYYY-MM-DD"),
    endTime: z.string().describe("结束时间 YYYY-MM-DD"),
    groupBy: GroupByEnum.optional().describe("分组维度"),
    type: z.enum(["INCOME", "EXPENSE"]).optional().describe("交易类型过滤"),
    categoryIds: z.array(z.number()).optional(),
    compareStartTime: z.string().optional(),
    compareEndTime: z.string().optional(),
    topN: z.number().optional().describe("返回前N个结果"),
  }),
  func: async ({ analysisType, startTime, endTime, groupBy, type, categoryIds, compareStartTime, compareEndTime, topN }) => {
    const ledgerId = await getCurrentLedgerId();
    if (!ledgerId) return JSON.stringify({ error: "请先选择账本" });

    try {
      switch (analysisType) {
        case "summary": {
          const summary = transactionRepository.getMonthlySummary(ledgerId, startTime, endTime);
          const catSummary = transactionRepository.getCategorySummary(ledgerId, startTime, endTime, type || 'EXPENSE');
          const daily = transactionRepository.getDailyStatistics(ledgerId, startTime, endTime);
          const days = daily.length || 1;
          return JSON.stringify({
            success: true,
            data: {
              ...summary,
              avgDailyExpense: Math.round((summary.totalExpense / days) * 100) / 100,
              avgDailyIncome: Math.round((summary.totalIncome / days) * 100) / 100,
              topCategories: catSummary.categories.slice(0, 5),
              days,
            },
          });
        }

        case "trend": {
          const trendData = reportRepository.getTrendStatistics({
            ledgerId,
            startTime,
            endTime,
            groupBy: (groupBy === 'category' || groupBy === 'payment_method') ? 'day' : (groupBy || 'day'),
            type: type === 'INCOME' ? 1 : type === 'EXPENSE' ? 2 : null,
            dimension: 'category',
          });
          return JSON.stringify({ success: true, data: trendData });
        }

        case "category_breakdown": {
          const breakdown = transactionRepository.getCategorySummary(ledgerId, startTime, endTime, type || 'EXPENSE');
          return JSON.stringify({ success: true, data: breakdown });
        }

        case "comparison": {
          // 计算上一期时间范围
          const start = new Date(startTime);
          const end = new Date(endTime);
          const diff = end.getTime() - start.getTime();
          const prevEnd = new Date(start.getTime() - 1);
          const prevStart = new Date(prevEnd.getTime() - diff);

          const cStart = compareStartTime || prevStart.toISOString().split('T')[0];
          const cEnd = compareEndTime || prevEnd.toISOString().split('T')[0];

          const current = transactionRepository.getMonthlySummary(ledgerId, startTime, endTime);
          const previous = transactionRepository.getMonthlySummary(ledgerId, cStart, cEnd);

          return JSON.stringify({
            success: true,
            data: {
              current: { ...current, period: `${startTime} ~ ${endTime}` },
              previous: { ...previous, period: `${cStart} ~ ${cEnd}` },
              changes: {
                expense: current.totalExpense - previous.totalExpense,
                income: current.totalIncome - previous.totalIncome,
                expenseChangePercent: previous.totalExpense > 0
                  ? Math.round(((current.totalExpense - previous.totalExpense) / previous.totalExpense) * 10000) / 100
                  : null,
                incomeChangePercent: previous.totalIncome > 0
                  ? Math.round(((current.totalIncome - previous.totalIncome) / previous.totalIncome) * 10000) / 100
                  : null,
              },
            },
          });
        }

        case "ranking": {
          const ranking = transactionRepository.getCategorySummary(ledgerId, startTime, endTime, type || 'EXPENSE');
          const limited = ranking.categories.slice(0, topN || 10);
          return JSON.stringify({ success: true, data: { ...ranking, categories: limited } });
        }

        default:
          return JSON.stringify({ error: `不支持的分析类型: ${analysisType}` });
      }
    } catch (error: any) {
      return JSON.stringify({ error: error.message || "分析失败", analysisType });
    }
  },
});

// ============ 导出 ============

export const domainTools = [
  transactionDomainTool,
  categoryDomainTool,
  paymentMethodDomainTool,
  contextDomainTool,
  analysisDomainTool,
];
