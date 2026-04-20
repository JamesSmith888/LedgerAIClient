/**
 * 默认数据填充
 *
 * 首次安装时填充：默认账本、系统分类、默认支付方式。
 * 数据与现有 EXPENSE_CATEGORIES / INCOME_CATEGORIES 预设保持一致。
 */
import type { DB } from '@op-engineering/op-sqlite';

/**
 * 填充所有默认数据（事务内执行）
 */
export function seedDefaultData(db: DB): void {
  db.executeSync('BEGIN TRANSACTION');
  try {
    seedDefaultLedger(db);
    seedDefaultCategories(db);
    seedDefaultPaymentMethods(db);
    db.executeSync('COMMIT');
  } catch (error) {
    db.executeSync('ROLLBACK');
    console.error('[Seed] 默认数据填充失败，已回滚:', error);
    throw error;
  }
}

// ── 默认账本 ──────────────────────────────────────────

function seedDefaultLedger(db: DB): void {
  db.executeSync(
    `INSERT INTO ledgers (name, description) VALUES (?, ?)`,
    ['默认账本', '我的日常记账'],
  );
}

// ── 默认分类 ──────────────────────────────────────────

interface SeedCategory {
  name: string;
  icon: string;
  color: string;
  type: 'EXPENSE' | 'INCOME';
}

const DEFAULT_EXPENSE_CATEGORIES: SeedCategory[] = [
  { name: '餐饮', icon: '🍜', color: '#FF9500', type: 'EXPENSE' },
  { name: '购物', icon: '🛍️', color: '#FF2D55', type: 'EXPENSE' },
  { name: '交通', icon: '🚗', color: '#5AC8FA', type: 'EXPENSE' },
  { name: '日用', icon: '🏠', color: '#34C759', type: 'EXPENSE' },
  { name: '娱乐', icon: '🎮', color: '#AF52DE', type: 'EXPENSE' },
  { name: '医疗', icon: '💊', color: '#FF3B30', type: 'EXPENSE' },
  { name: '教育', icon: '📚', color: '#007AFF', type: 'EXPENSE' },
  { name: '通讯', icon: '📱', color: '#5AC8FA', type: 'EXPENSE' },
  { name: '住房', icon: '🏡', color: '#8E8E93', type: 'EXPENSE' },
  { name: '服饰', icon: '👔', color: '#FF6B6B', type: 'EXPENSE' },
  { name: '美容', icon: '💄', color: '#FF69B4', type: 'EXPENSE' },
  { name: '社交', icon: '🤝', color: '#FFD60A', type: 'EXPENSE' },
  { name: '宠物', icon: '🐾', color: '#A0522D', type: 'EXPENSE' },
  { name: '其他', icon: '📦', color: '#999999', type: 'EXPENSE' },
];

const DEFAULT_INCOME_CATEGORIES: SeedCategory[] = [
  { name: '工资', icon: '💰', color: '#34C759', type: 'INCOME' },
  { name: '奖金', icon: '🎁', color: '#FF9500', type: 'INCOME' },
  { name: '理财', icon: '📈', color: '#FFD60A', type: 'INCOME' },
  { name: '兼职', icon: '💼', color: '#00C7BE', type: 'INCOME' },
  { name: '红包', icon: '🧧', color: '#FF2D55', type: 'INCOME' },
  { name: '退款', icon: '↩️', color: '#5AC8FA', type: 'INCOME' },
  { name: '其他', icon: '💵', color: '#999999', type: 'INCOME' },
];

function seedDefaultCategories(db: DB): void {
  const allCategories = [...DEFAULT_EXPENSE_CATEGORIES, ...DEFAULT_INCOME_CATEGORIES];

  for (let i = 0; i < allCategories.length; i++) {
    const c = allCategories[i];
    db.executeSync(
      `INSERT INTO categories (name, icon, color, type, is_system, sort_order) VALUES (?, ?, ?, ?, 1, ?)`,
      [c.name, c.icon, c.color, c.type, i],
    );
  }
}

// ── 默认支付方式 ──────────────────────────────────────

interface SeedPaymentMethod {
  name: string;
  icon: string;
  type: string;
  isDefault: boolean;
}

const DEFAULT_PAYMENT_METHODS: SeedPaymentMethod[] = [
  { name: '支付宝', icon: 'alipay', type: 'ALIPAY', isDefault: true },
  { name: '微信', icon: 'wechat', type: 'WECHAT', isDefault: false },
  { name: '现金', icon: 'cash', type: 'CASH', isDefault: false },
  { name: '银行卡', icon: 'bank-card', type: 'BANK_CARD', isDefault: false },
];

function seedDefaultPaymentMethods(db: DB): void {
  for (let i = 0; i < DEFAULT_PAYMENT_METHODS.length; i++) {
    const pm = DEFAULT_PAYMENT_METHODS[i];
    db.executeSync(
      `INSERT INTO payment_methods (name, icon, type, is_default, sort_order) VALUES (?, ?, ?, ?, ?)`,
      [pm.name, pm.icon, pm.type, pm.isDefault ? 1 : 0, i],
    );
  }
}
