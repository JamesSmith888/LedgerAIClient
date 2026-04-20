# AGENTS.md

## Project Overview

LedgerAI 是一个完全离线的 React Native 智能记账应用（Android/iOS），所有数据存储在用户手机本地 SQLite 数据库中，不依赖任何后端服务。应用内置 AI Agent（基于 LangChain ReAct 模式），通过用户自配的 LLM API Key 调用大语言模型，实现自然语言记账、智能分析等功能。

**技术栈：** React Native 0.82 · React 19 · TypeScript 5.8 · op-sqlite · LangChain · Zod

## Setup Commands

```bash
# 安装依赖
npm install

# iOS Pod 安装
cd ios && pod install && cd ..

# 启动 Metro bundler
npx react-native start

# 运行 Android
npx react-native run-android

# 运行 iOS
npx react-native run-ios

# 构建 Android Release APK
bash build-release.sh
```

## Testing

```bash
# 运行全部测试
npm test

# 运行单个测试文件
npx jest --testPathPattern="<pattern>"

# 类型检查
npx tsc --noEmit
```

## Project Structure

```
src/
├── agent/              # AI Agent 核心
│   ├── statefulAgent.ts     # 状态机驱动的 Agent（Planning + ReAct + HiL）
│   ├── intentRewriter.ts    # 用户意图改写
│   ├── reflector.ts         # 执行后反思评估
│   ├── modelFactory.ts      # LLM 模型工厂（多 Provider 支持）
│   ├── tools/
│   │   ├── domainTools.ts       # 领域聚合工具（交易/分类/支付方式/上下文/分析）
│   │   ├── budgetTools.ts       # 预算管理工具
│   │   ├── memoryTools.ts       # 用户偏好记忆工具（本地）
│   │   └── renderTools.ts       # UI 渲染工具（本地）
│   └── utils/
├── database/           # 本地 SQLite 数据层
│   ├── connection.ts        # 数据库连接单例（WAL 模式）
│   ├── schema.ts            # 表结构定义（6 张表 + 索引）
│   ├── migrations.ts        # 版本化迁移
│   ├── seed.ts              # 默认数据种子
│   └── repositories/       # Repository 模式数据访问
│       ├── transactionRepository.ts
│       ├── categoryRepository.ts
│       ├── paymentMethodRepository.ts
│       ├── ledgerRepository.ts
│       ├── templateRepository.ts
│       ├── budgetRepository.ts
│       └── reportRepository.ts
├── context/            # React Context 状态管理
│   ├── AuthContext.tsx       # 本地用户（始终已认证）
│   ├── LedgerContext.tsx     # 账本管理
│   ├── CategoryContext.tsx   # 分类管理
│   ├── PaymentMethodContext.tsx
│   ├── TemplateContext.tsx
│   └── AgentContext.tsx      # AI Agent 生命周期管理
├── screens/            # 页面组件
├── components/         # 可复用 UI 组件
├── hooks/              # 自定义 Hooks
├── services/           # 本地服务（API Key 管理、音频、补全等）
├── types/              # TypeScript 类型定义
└── utils/              # 工具函数
```

## Code Style

- **UI 风格**：参考 Google Material / Telegram，简洁现代
- **屏幕适配**：所有 UI 必须动态适应不同手机屏幕尺寸
- **TypeScript**：严格模式，利用新特性（satisfies、const type parameters 等）
- **组件模式**：函数式组件 + Hooks，禁止 Class 组件
- **状态管理**：React Context + useReducer/useState，不使用 Redux
- **数据访问**：Repository 模式，同步方法调用，不使用 ORM
- **ID 策略**：SQLite AUTOINCREMENT INTEGER
- **时间格式**：ISO 8601 TEXT（`datetime('now', 'localtime')`）

## Architecture Conventions

- **完全离线**：所有业务数据存储在本地 SQLite，无后端 API 调用
- **AI Agent**：LangChain ReAct 模式，工具自描述，禁止在 system prompt 中硬编码业务逻辑
- **领域工具聚合**：同一领域的操作聚合为单个工具（如 `transaction` 工具包含 query/create/update/delete/statistics），通过 `action` 参数区分
- **Provider 树**：SafeArea → Keyboard → Auth → Ledger → Category → PaymentMethod → Template → Agent → Navigation
- **事件总线**：分类变更等跨 Context 通知使用 `appEventEmitter`
- **数据库初始化**：App 启动时调用 `initDatabase()`，完成迁移和种子数据后才渲染 UI

## Performance Guidelines

- 禁止 N+1 查询，批量操作使用事务
- SQLite 启用 WAL 模式
- 交易查询索引覆盖：ledger_id、category_id、datetime、type
- 列表渲染使用 FlatList + keyExtractor，避免 ScrollView 渲染全部数据
- Agent 工具返回数据做分页/截断处理，避免 token 溢出

## Security Notes

- 用户 LLM API Key 仅存储在本地 AsyncStorage，不会传输到任何第三方服务器
- 所有数据仅存在于用户设备本地 SQLite 数据库
- SQL 查询使用参数化绑定，防止注入

## Important Notes

- 不要修改 `src/agent/tools/memoryTools.ts` 和 `renderTools.ts`，这些已经是纯本地实现
- 不要引入任何对后端服务器的 HTTP 调用（`axios`、`fetch` 到业务 API）
- 修改数据库 schema 时必须递增 `CURRENT_SCHEMA_VERSION` 并添加对应迁移
- 代码改动无需生成 Markdown 文档
