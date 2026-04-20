/**
 * Context Tools — 离线版
 * 提供前端运行时上下文数据（本地用户、本地账本）
 */

import { DynamicStructuredTool } from "@langchain/core/tools";
import { z } from "zod";

interface AppContext {
  user: {
    id: string | number;
    username: string;
    email?: string;
  } | null;
  currentLedger: {
    id: number;
    name: string;
    description?: string;
  } | null;
  defaultLedgerId: number | null;
  allLedgers: Array<{
    id: number;
    name: string;
    description?: string;
  }>;
}

let globalContext: AppContext = {
  user: null,
  currentLedger: null,
  defaultLedgerId: null,
  allLedgers: [],
};

export const updateAgentContext = (context: Partial<AppContext>) => {
  globalContext = { ...globalContext, ...context };
};

export const getUserInfoTool = new DynamicStructuredTool({
  name: "get_user_info",
  description: "获取当前用户的信息。",
  schema: z.object({}),
  func: async () => {
    if (!globalContext.user) return JSON.stringify({ id: 1, username: '本地用户' });
    return JSON.stringify({
      id: globalContext.user.id,
      username: globalContext.user.username,
      email: globalContext.user.email,
    });
  },
});

export const getCurrentLedgerTool = new DynamicStructuredTool({
  name: "get_current_ledger",
  description: "获取用户当前选中的账本信息。",
  schema: z.object({}),
  func: async () => {
    if (!globalContext.currentLedger) return "用户没有选中账本";
    return JSON.stringify({
      id: globalContext.currentLedger.id,
      name: globalContext.currentLedger.name,
      description: globalContext.currentLedger.description,
      isDefault: globalContext.currentLedger.id === globalContext.defaultLedgerId,
    });
  },
});

export const getAllLedgersTool = new DynamicStructuredTool({
  name: "get_all_ledgers",
  description: "获取用户的所有账本列表。",
  schema: z.object({}),
  func: async () => {
    if (!globalContext.allLedgers || globalContext.allLedgers.length === 0) return "用户没有任何账本";
    return JSON.stringify({
      total: globalContext.allLedgers.length,
      defaultLedgerId: globalContext.defaultLedgerId,
      ledgers: globalContext.allLedgers.map(l => ({
        id: l.id,
        name: l.name,
        description: l.description,
        isDefault: l.id === globalContext.defaultLedgerId,
      })),
    });
  },
});

export const getFullContextTool = new DynamicStructuredTool({
  name: "get_full_context",
  description: "一次性获取所有可用的上下文信息(用户、账本等)。",
  schema: z.object({}),
  func: async () => {
    return JSON.stringify({
      user: globalContext.user ? {
        id: globalContext.user.id,
        username: globalContext.user.username,
        email: globalContext.user.email,
      } : { id: 1, username: '本地用户' },
      currentLedger: globalContext.currentLedger,
      defaultLedgerId: globalContext.defaultLedgerId,
      allLedgers: globalContext.allLedgers,
    }, null, 2);
  },
});

export const contextTools = [
  getUserInfoTool,
  getCurrentLedgerTool,
  getAllLedgersTool,
  getFullContextTool,
];
