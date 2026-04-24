# AI Test Agent 🤖

> **全自动 AI 测试系统** — 需求理解 → 用例生成 → 自动执行 → 失败分析 → 策略演进

[![Node](https://img.shields.io/badge/Node-20+-green)](https://nodejs.org)
[![Playwright](https://img.shields.io/badge/Playwright-1.52-blue)](https://playwright.dev)
[![Claude](https://img.shields.io/badge/AI-Claude%20Sonnet-purple)](https://anthropic.com)

---

## 架构总览

```
┌─────────────────────────────────────────────────────────────────┐
│                       AI Test Agent                             │
│                                                                 │
│  ┌──────────┐   ┌──────────┐   ┌──────────┐   ┌──────────┐    │
│  │  Phase 1 │   │  Phase 2 │   │  Phase 3 │   │  Phase 4 │    │
│  │  需求理解 │──▶│  用例生成 │──▶│  自动执行 │──▶│  失败分析 │    │
│  │  RAG+AI  │   │  AI+校验 │   │Playwright│   │  AI归因  │    │
│  └──────────┘   └──────────┘   │  +Axios  │   └──────────┘    │
│                                └──────────┘          │         │
│  ┌──────────┐   ┌──────────┐                         │         │
│  │  Phase 5 │   │  Reports │◀────────────────────────┘         │
│  │  策略演进 │──▶│ HTML/MD  │                                   │
│  │  RL学习  │   │Dashboard │                                   │
│  └──────────┘   └──────────┘                                   │
└─────────────────────────────────────────────────────────────────┘
```

## 核心 KPI 指标

| 指标 | 说明 | 目标 |
|------|------|------|
| **Test Coverage** | 被执行的功能路径 / 总路径 | ≥ 80% |
| **Defect Detection Rate** | 真实缺陷 / 总失败数 | ≥ 70% |
| **False Positive Rate** | 误报数 / 总失败数 | ≤ 15% |
| **Pass Rate** | 通过用例 / 总用例 | ≥ 80% |

---

## 安全设计原则

| 原则 | 实现方式 |
|------|----------|
| **Controlled Intelligence** | Tool 白名单机制 (`ALLOWED_TOOLS`) |
| **Verifiable Output** | 所有 AI 输出经过 JSON Schema 验证 |
| **Safe Execution** | 破坏性测试标记 + 自动回滚 (`AUTO_ROLLBACK`) |
| **Explainable AI** | 每次失败分析提供置信度 + 证据链 |
| **Graceful Degradation** | 任何阶段失败自动生成部分报告 |

---

## 快速开始

### 方式一：交互式脚本（推荐）

```bash
git clone <repo>
cd ai-test-agent
chmod +x quick-start.sh
./quick-start.sh
```

### 方式二：手动配置

```bash
# 1. 安装依赖
npm install
npx playwright install chromium

# 2. 配置环境
cp .env.example .env
# 编辑 .env 填入你的内网地址和账号密码

# 3. 运行完整 Agent
node src/index.js

# 4. 指定需求文件运行
node src/index.js --req ./specs/example-prd.md

# 5. 指定 OpenAPI Spec
node src/index.js --spec ./specs/openapi.yaml

# 6. 仅生成用例
node src/index.js --mode generate-only

# 7. 启动监控 Dashboard
node src/reporter/dashboard-server.js
# 浏览器访问 http://localhost:3399
```

### 方式三：Docker

```bash
# 配置环境变量
export TARGET_URL=http://your-app.internal
export TARGET_USERNAME=admin
export TARGET_PASSWORD=yourpass

# 运行 Agent
docker-compose up ai-test-agent

# 单独启动 Dashboard
docker-compose --profile dashboard up dashboard
```

---

## .env 配置说明

```bash
# ===== 目标应用 =====
TARGET_URL=http://your-internal-app.example.com    # 内网地址
TARGET_USERNAME=admin                               # 登录用户名
TARGET_PASSWORD=your_password_here                  # 登录密码
TARGET_API_BASE_URL=http://your-app.com/api         # API 基础路径

# ===== Agent 行为 =====
MAX_TEST_CASES_PER_RUN=50    # 每次最多生成多少个测试用例
PARALLEL_WORKERS=3            # 并行执行线程数
TEST_TIMEOUT_MS=30000         # 单个测试超时
RETRY_COUNT=2                 # 失败重试次数
COVERAGE_TARGET=80            # 覆盖率目标 %

# ===== 安全控制 =====
ALLOWED_TOOLS=playwright,axios,validator  # 工具白名单
READONLY_MODE=false           # 禁止数据修改操作
AUTO_ROLLBACK=true            # 失败自动回滚

# ===== 监控 =====
DASHBOARD_PORT=3399
```

---

## 项目结构

```
ai-test-agent/
├── src/
│   ├── agent/
│   │   ├── orchestrator.js      # 主编排器（5阶段流水线）
│   │   ├── requirement-parser.js # Phase 1: 需求理解
│   │   └── rag.js               # RAG 检索增强
│   ├── generator/
│   │   └── test-generator.js    # Phase 2: 用例生成
│   ├── executor/
│   │   ├── runner.js            # Phase 3: 测试执行器
│   │   ├── playwright-executor.js # UI 测试（智能等待+定位器回退）
│   │   ├── api-executor.js      # API 测试
│   │   └── snapshot-manager.js  # 状态快照（回滚支持）
│   ├── analyzer/
│   │   └── analyzer.js          # Phase 4: 失败分析+根因归因
│   ├── learner/
│   │   ├── adaptive-learner.js  # Phase 5: 策略演进
│   │   └── history-store.js     # 历史数据持久化
│   ├── reporter/
│   │   ├── generator.js         # 报告生成（HTML/MD/JSON）
│   │   └── dashboard-server.js  # 实时监控 Dashboard
│   ├── validator/
│   │   └── param-validator.js   # 参数校验层（AJV）
│   ├── config/
│   │   └── index.js             # 统一配置管理
│   ├── utils/
│   │   ├── ai-client.js         # Claude API 封装
│   │   └── logger.js            # 结构化日志
│   └── index.js                 # CLI 入口
├── specs/                       # 放入 PRD/OpenAPI 文件
│   ├── example-prd.md
│   └── openapi.yaml
├── reports/                     # 生成的报告（自动创建）
├── data/
│   ├── history/                 # 历史运行记录
│   └── snapshots/               # 页面快照（回滚用）
├── logs/                        # 运行日志
├── .env.example                 # 环境变量模板
├── .github/workflows/
│   └── ai-test.yml              # CI/CD 流水线
├── docker-compose.yml
├── Dockerfile
├── quick-start.sh               # 一键启动脚本
└── README.md
```

---

## 生成的输出文件

每次运行后，`reports/` 目录下会生成：

| 文件 | 内容 |
|------|------|
| `test-cases-{runId}.json` | 机器可读的测试用例（完整结构） |
| `test-cases-{runId}.md` | 人类可读的测试用例文档 |
| `report-{runId}.html` | 可视化测试报告（包含 KPI、失败分析、策略） |
| `report-{runId}.md` | Markdown 格式报告（适合 PR 评论） |
| `full-report-{runId}.json` | 完整机器可读报告（集成用） |

---

## 关键技术特性

### Playwright 智能定位器回退策略

```
优先级 1: [data-testid="xxx"]   ← 最稳定
优先级 2: [data-cy="xxx"]
优先级 3: getByRole('button', {name})
优先级 4: getByLabel("field name")
优先级 5: getByPlaceholder("hint")
优先级 6: getByText("content")
优先级 7: raw CSS selector      ← 最后手段
```

### RAG 检索增强流程

```
OpenAPI YAML / PRD Markdown
         ↓
    分块（Chunk）
         ↓
    关键词索引
         ↓
  查询时 TopK 检索
         ↓
  注入 AI Prompt
         ↓
  基于真实 Schema 生成测试用例
```

### 安全控制机制

- **Tool 白名单**：`isToolAllowed()` 在每个工具调用前校验
- **参数校验**：AJV JSON Schema 验证所有 AI 输出和工具输入
- **URL 防护**：`validateTargetURL()` 防止 SSRF 访问非目标主机
- **破坏性操作标记**：`isDestructive: true` + `rollbackSteps`
- **只读模式**：`READONLY_MODE=true` 禁止所有写操作

---

## 测试类型说明

| 类型 | 说明 | 比例 |
|------|------|------|
| `functional` | 功能正向测试（Happy Path） | 30% |
| `boundary` | 边界值测试（min/max/empty） | 20% |
| `exception` | 异常/错误处理测试 | 20% |
| `regression` | 基于历史失败的回归测试 | 15% |
| `api` | API 接口测试（含所有状态码） | 10% |
| `ui` | UI 交互测试（Playwright） | 5% |

---

## 自适应学习机制

Agent 在每次运行后自动：

1. **记录失败 Case** → `data/history/failures.json`
2. **分析失败模式** → 哪类测试最容易发现 Bug
3. **调整类型分布** → 增加高 DDR 类型的比例
4. **标记不稳定测试** → 降低 flaky 测试优先级
5. **更新焦点区域** → 历史上最脆弱的功能模块

策略版本每次演进时递增，并记录推理说明（Explainable）。

---

## CI/CD 集成

```yaml
# .github/workflows/ai-test.yml 已预配置
# 只需在 GitHub Secrets 中添加：
TARGET_URL: http://your-staging-app.com
TARGET_USERNAME: ci-user
TARGET_PASSWORD: ci-password
TARGET_API_BASE_URL: http://your-staging-app.com/api
```

自动触发：push 到 main/develop、PR、每日 2AM、手动触发

---

## 如何对接你的内网应用

1. 将内网 URL 填入 `.env` 的 `TARGET_URL`
2. 填入登录账号密码
3. （可选）将 OpenAPI/Swagger 文件放入 `specs/` 目录
4. （可选）将 PRD 文档放入 `specs/` 目录
5. 运行 `node src/index.js` 或 `./quick-start.sh`

Agent 会自动：
- 读取 specs 目录下的所有规范文件（RAG 索引）
- 理解应用结构并生成对应测试用例
- 登录应用执行 UI 和 API 测试
- 生成中文友好的测试报告

---

## License

MIT
