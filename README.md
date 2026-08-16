# SkillForge

一款面向 AI Agent 开发者的桌面端 Skill 生成与质量评测工具。用户只需描述需求，SkillForge 即可完成需求结构化、Skill 编写、前向测试、质量评分、自动修复和多平台导出。

![SkillForge 新建 Skill 页面](docs/images/create-skill.png)

## 项目简介

传统的 Agent Skill 编写依赖人工设计触发条件、执行流程、参考资料和测试用例，产物质量难以量化，也容易出现“格式正确但实际不可用”的问题。SkillForge 将这套过程组织为可重复执行的桌面工作流：

1. 将自然语言需求转换为可验证的 Requirement Contract。
2. 调用大模型生成标准化 Skill 包及其测试资源。
3. 在新上下文中执行正向、反向和功能用例，减少上下文泄漏导致的虚假通过。
4. 对需求覆盖、触发精度、清晰度、安全性等维度进行量化评分。
5. 根据失败门禁和评测证据生成修复版本，保留原始版本不变。
6. 导出到 Codex、Claude、Cursor、AGENTS.md 和 DeepSeek 等目标平台。

## 核心能力

- **多模型接入**：支持豆包、DeepSeek 及本地 OpenAI-compatible 服务，可配置独立模型和 API 地址。
- **中文与英文需求**：自动识别需求主要语言，并约束需求契约、Skill 正文和测试内容保持语言一致。
- **结构化生成**：生成 `SKILL.md`、需求契约、参考资料、验证脚本、测试用例、元数据和质量报告。
- **质量门禁**：对格式、需求、语言、触发、运行、安全和兼容性进行七类门禁检查。
- **量化评分**：使用 100 分制报告需求覆盖度、触发准确性、说明清晰度、上下文经济性、资源组织、脚本可靠性、安全性和跨平台兼容性。
- **一键修复**：根据失败门禁、评分明细及模型评语生成新修订版本，并重新测试与评分。
- **故障恢复**：区分 API 限流、无效 JSON、超时和评测暂不可用等状态，支持保留生成产物后重试待完成评测。
- **桌面端交付**：提供 API 配置、生成、评测、Skill 仓库和导出中心等完整操作界面，可打包为 Windows 便携版或安装包。

## 生成流程

```mermaid
flowchart LR
    A["用户需求"] --> B["需求契约"]
    B --> C["Skill 编写"]
    C --> D["新上下文前向测试"]
    D --> E["独立质量评测"]
    E --> F{"七项质量门禁"}
    F -->|通过| G["多平台导出"]
    F -->|未通过| H["证据驱动修复"]
    H --> D
```

完整 Skill 包通常包含：

```text
generated_skills/<skill-name>/
├── SKILL.md
├── skill.meta.json
├── score.json
├── quality_report.md
├── references/
│   ├── requirement-contract.md
│   └── platform-adapters.md
├── scripts/
│   └── verify_contract.py
└── evals/
    ├── trigger_positive.json
    ├── trigger_negative.json
    └── functional_cases.json
```

## 质量体系

| 门禁 | 检查内容 |
| --- | --- |
| Format Gate | Frontmatter、正文结构、文件完整性与行数限制 |
| Requirement Gate | 原始需求术语、约束条件和输出模板覆盖情况 |
| Language Gate | Skill、契约和测试是否使用需求的主要语言 |
| Trigger Gate | 正向触发与反向不触发用例的通过情况 |
| Runtime Gate | 功能用例是否具有新上下文前向运行证据 |
| Security Gate | 危险命令、敏感信息和高风险行为检查 |
| Compatibility Gate | 目标平台适配文件和导出结果检查 |

发布条件不是只看总分。当前版本要求模型阶段成功、总分不低于 85、七项门禁全部通过，并且不存在严重问题，才会标记为 `publishable`。

![质量报告](docs/images/quality-report.png)

## 系统架构

```mermaid
flowchart TB
    UI["React Renderer\n页面与状态展示"]
    PRELOAD["Electron Preload\ncontextBridge API"]
    MAIN["Electron Main\nIPC 与任务生命周期"]
    ENGINE["Skill Engine\n生成、评测、修复与导出"]
    PROVIDER["Provider APIs\n豆包 / DeepSeek / OpenAI-compatible"]
    WORKSPACE["Local Workspace\nSkill、报告与导出文件"]

    UI --> PRELOAD --> MAIN --> ENGINE
    ENGINE --> PROVIDER
    ENGINE --> WORKSPACE
    MAIN --> UI
```

Renderer 进程不直接访问 Node.js 或 API 密钥，所有本地文件操作和模型请求均通过 `contextBridge` 暴露的受限 IPC 接口进入主进程。项目还对输出路径做边界检查，并在系统支持时使用 Electron `safeStorage` 保存 API Key。

## 技术栈

| 分类 | 技术 |
| --- | --- |
| 桌面框架 | Electron 43 |
| 前端 | React 19、TypeScript 6、Vite 8 |
| UI | 原生 CSS、Lucide React |
| Agent 编排 | Electron Main Process、结构化 Prompt、OpenAI-compatible API |
| 质量工程 | Requirement Contract、Fresh-context Forward Run、Quality Gates |
| 测试与检查 | Playwright、TypeScript、Oxlint、回归脚本 |
| 构建发布 | electron-builder、Windows Portable、NSIS |

## 页面预览

| 总览 | 新手教程 |
| --- | --- |
| ![总览页面](docs/images/dashboard.png) | ![新手教程](docs/images/tutorial.png) |

| 质量评测 | 导出中心 |
| --- | --- |
| ![质量评测](docs/images/quality-report.png) | ![导出中心](docs/images/exports.png) |

## 本地运行

### 环境要求

- Windows 10/11
- Node.js 20 或更高版本
- npm 10 或更高版本
- 至少一个可用的大模型 API，或本地 OpenAI-compatible 服务

### 安装与启动

```bash
npm install
npm run desktop:dev
```

首次启动后，在 **API Settings** 页面填写服务地址、模型名称和 API Key，并使用连接测试确认配置有效。API Key 不应写入源码或提交到 Git。

默认运行数据目录：

```text
Documents/SkillForge Workspace/
├── generated_skills/
└── exports/
```

## 开发命令

```bash
# 浏览器开发模式
npm run dev

# Electron 桌面开发模式
npm run desktop:dev

# 类型检查并构建前端
npm run build

# 静态检查
npm run lint

# Playwright 桌面视觉检查
npm run visual:check

# Windows 便携版
npm run dist

# Windows NSIS 安装包
npm run dist:installer
```

## 目录结构

```text
SkillForge/
├── electron/        # 主进程、Preload 和 Skill Engine
├── src/             # React 页面、组件与类型
├── public/          # 静态资源
├── scripts/         # 视觉检查和回归脚本
├── docs/images/     # README 截图
├── package.json
└── vite.config.ts
```

## 设计与可靠性处理

- API 连接测试会实际携带已保存的密钥请求模型，避免“未填写密钥却显示成功”。
- 对豆包等服务的基础地址进行端点规范化，兼容 `/responses` 与 `/chat/completions` 配置差异。
- 对模型返回的 Markdown 代码块、夹杂说明文字和部分非标准 JSON 做分层解析与有限恢复。
- 对无效 JSON、HTTP 429、模型额度限制和超时给出不同错误信息，避免将供应商故障误判为 Skill 质量问题。
- 生成成功但评测暂时失败时保留 Skill，并支持后续重试评测。
- 修复流程创建新版本，不直接覆盖用户的原始 Skill。

## 当前边界

- 前向测试目前是大模型在全新上下文中的模拟执行证据，不等同于在 Codex、Claude 或 Cursor 宿主中的真实沙箱运行。
- 生成和评测可使用同一服务商，当前结果不能替代跨模型盲评。
- `safeStorage` 不可用时仅提供兼容性存储，不应将该模式视为强加密。
- 危险命令检查采用规则扫描，不能替代完整的系统级沙箱和权限隔离。
- 当前使用本地文件保存任务与报告，尚未引入数据库和多任务队列。

这些限制会在界面和质量报告中保留，避免将模型生成结果包装成未经验证的真实运行结论。

## 安全说明

请勿提交真实 API Key、个人工作区、生成产物或构建目录。详细说明见 [SECURITY.md](SECURITY.md)。

---

SkillForge 聚焦桌面端 Agent 工程、结构化生成、质量评测、故障恢复和多平台交付，持续围绕真实宿主执行、跨模型评测和任务持久化演进。
