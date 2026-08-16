import { useEffect, useMemo, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  Boxes,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  CircleX,
  ClipboardCheck,
  Copy,
  Cpu,
  Download,
  FileText,
  FolderOpen,
  Gauge,
  Hammer,
  KeyRound,
  Library,
  Play,
  RefreshCw,
  ShieldCheck,
  TestTube2,
  Wrench,
} from 'lucide-react'
import './App.css'
import type {
  AppState,
  GenerateSkillResult,
  ProviderConfig,
  SkillProject,
} from './electron'

type Page = 'dashboard' | 'create' | 'tutorial' | 'providers' | 'evals' | 'library' | 'exports'

const navItems: Array<{ id: Page; label: string; icon: typeof Hammer }> = [
  { id: 'dashboard', label: 'Dashboard（总览）', icon: Gauge },
  { id: 'create', label: 'Create Skill（新建 Skill）', icon: Hammer },
  { id: 'tutorial', label: 'Tutorial（教程）', icon: BookOpen },
  { id: 'providers', label: 'API Settings（API 配置）', icon: KeyRound },
  { id: 'evals', label: 'Eval Center（评测中心）', icon: TestTube2 },
  { id: 'library', label: 'Skill Library（Skill 仓库）', icon: Library },
  { id: 'exports', label: 'Export Center（导出中心）', icon: Download },
]

const platformLabels: Record<string, string> = {
  codex: 'Codex',
  claude: 'Claude',
  cursor: 'Cursor',
  'agents-md': 'AGENTS.md',
  deepseek: 'DeepSeek',
}

const defaultRequest =
  '创建一个高质量的 AI Agent Skill：根据用户需求生成具体领域工作流，自动测试可用性和需求一致性，并导出到 Codex、Claude、Cursor、AGENTS.md 和 DeepSeek 兼容格式。'

function displayError(error: unknown, fallback: string) {
  const message = error instanceof Error ? error.message : fallback
  return message.replace(/^Error invoking remote method '[^']+': Error:\s*/i, '')
}

const pipeline = [
  'Requirement Contract（需求契约）',
  'Research（资料检索）',
  'Skill Architecture（Skill 架构）',
  'File Generation（文件生成）',
  'Security Scan（安全扫描）',
  'Eval Test（Eval 测试）',
  'Auto Repair（自动修复）',
  'Platform Export（平台导出）',
]

const quickStartSteps = [
  {
    title: 'Configure Model API（配置模型 API）',
    text: 'Open API Settings（进入 API 配置），choose OpenAI、DeepSeek、Anthropic or Local OpenAI-compatible Provider（选择本地 OpenAI 兼容服务商），fill API Base URL（API 基础地址）、Default Model（默认模型） and API Key, then run Test Connection（连接测试）。',
  },
  {
    title: 'Choose Output Directory（选择生成目录）',
    text: 'Click Change Directory（更改目录） in the sidebar or Create Skill page（新建 Skill 页面），then choose where generated Skills are stored（选择保存目录）。Default path（默认路径） is Documents/SkillForge Workspace/generated_skills。',
  },
  {
    title: 'Describe and Generate（输入需求并生成）',
    text: 'In Create Skill（新建 Skill），describe the goal（目标）、inputs（输入材料）、must-not-do items（禁止事项） and acceptance criteria（验收标准），choose target platforms（目标平台），then click Generate and Evaluate Skill（生成并评测 Skill）。',
  },
  {
    title: 'Review Quality Report（查看质量报告）',
    text: 'After generation（生成完成后），open Eval Center（评测中心） and review Requirement Coverage（需求覆盖度）、Trigger Precision（触发准确性）、Security（安全性）、Compatibility（跨平台兼容性） and Quality Gates（质量门禁）。',
  },
  {
    title: 'Export and Install（导出并安装）',
    text: 'Open Export Center（导出中心），select target platforms（选择目标平台），then place exported files according to each client install method（按各客户端安装方式放置文件）。',
  },
]

const requirementFields = [
  {
    title: '1. Goal and Users（目标与用户）',
    text: 'Write who will use the Skill, the concrete task it completes, and the result it should improve（写清谁会使用、完成什么具体任务、希望改善什么结果）。Avoid using only “high quality” or “similar to a product”（不要只写“高质量”或“类似某产品”）。',
  },
  {
    title: '2. Trigger Boundary（触发边界）',
    text: 'Provide at least 3 realistic requests that should trigger the Skill and 3 that should not（至少提供 3 条应触发和 3 条不应触发的真实用户说法）。This directly improves description and Trigger Gate quality（这会直接提高 description 和触发门禁质量）。',
  },
  {
    title: '3. Inputs and Preconditions（输入与前置条件）',
    text: 'List required files, text, URLs, parameters, environment, and missing-input behavior（列出文件、文本、链接、参数、运行环境，以及缺少输入时应该怎么处理）。Do not put real secrets in the requirement（不要写入真实密钥）。',
  },
  {
    title: '4. Workflow（工作流程）',
    text: 'Describe the important execution stages and decisions in order（按顺序写出关键执行阶段和判断）。For fragile tasks, specify exact commands or tools; for flexible tasks, state decision rules（易出错任务写明工具或命令，开放任务写明判断规则）。',
  },
  {
    title: '5. Output Contract（输出契约）',
    text: 'State the deliverable, format, required fields, file name or save location, and error output（写明交付物、格式、必需字段、文件名或保存位置，以及失败时输出什么）。Structured output should include a concrete example or schema（结构化输出应给出示例或字段结构）。',
  },
  {
    title: '6. Tools and Resources（工具与资料）',
    text: 'Name the real API, command, library, files, references, or assets the Skill may use（写明实际 API、命令、库、文件、参考资料或素材）。A model used to author the Skill is not automatically its runtime tool（负责生成 Skill 的模型不等于 Skill 的运行工具）。',
  },
  {
    title: '7. Safety and Prohibitions（安全与禁止事项）',
    text: 'List actions the Skill must not take, data it must protect, and operations requiring confirmation（列出禁止行为、需保护的数据和必须先确认的操作），such as deleting files, publishing, spending money, or changing production（例如删除、发布、付费或修改生产环境）。',
  },
  {
    title: '8. Acceptance Tests（验收测试）',
    text: 'Write 3-5 observable test cases in “given input, must produce result” form（写 3-5 条“给定输入，必须产生什么结果”的可观察用例）。Do not use vague criteria such as “works well” or “looks professional”（不要使用“效果好”“很专业”等模糊标准）。',
  },
]

const requirementTemplate = `请创建一个【Skill 名称或领域】Skill。

1. 目标与用户
- 目标用户：【谁会使用】
- 核心目标：【帮助用户完成什么具体任务】
- 典型场景：【在什么情况下使用】

2. 触发边界
- 应触发的用户说法（至少 3 条）：
  1. 【真实请求示例】
  2. 【真实请求示例】
  3. 【真实请求示例】
- 不应触发的用户说法（至少 3 条）：
  1. 【相近但不属于本 Skill 的请求】
  2. 【相近但不属于本 Skill 的请求】
  3. 【相近但不属于本 Skill 的请求】

3. 输入与前置条件
- 必需输入：【文件、文本、URL、参数等】
- 可选输入：【可省略的内容及默认值】
- 运行环境：【操作系统、项目类型、客户端等】
- 缺少信息时：【先询问 / 使用明确默认值 / 停止并说明】

4. 工作流程
1. 【读取并检查输入】
2. 【执行核心处理和关键判断】
3. 【验证结果】
4. 【输出或保存交付物】

5. 输出要求
- 交付物：【报告、代码、图片、文档等】
- 格式或必需字段：【给出字段结构或简短示例】
- 文件名或保存位置：【如适用】
- 失败时输出：【明确错误原因和下一步】

6. 工具、API 与资料
- 必须使用：【真实工具、API、命令或库；不需要则写“无”】
- 可读取资料：【文档、规范、模板、数据等】
- 工具不可用时：【停止并说明 / 使用指定替代方案；不得伪造结果】

7. 安全与禁止事项
- 禁止：【不能做的操作】
- 必须先确认：【高风险或外部变更操作】
- 隐私要求：【敏感信息处理方式】

8. 验收测试（3-5 条）
1. 给定【具体输入】，必须【可观察结果】。
2. 给定【具体输入】，必须【可观察结果】。
3. 当【异常或缺失条件】时，必须【明确处理结果】。`

const weakRequirementExample = '创建一个高质量的 AI Agent Skill：跟某个图像产品类似。'

const strongRequirementExample = `请创建一个图像生成 Skill。

- 目标用户：需要在 Agent 中生成和编辑项目配图的设计师与开发者。
- 应触发：文生图、根据参考图生成变体、按遮罩修改局部区域。
- 不应触发：只分析图片内容、只查找网络图片、只解释提示词写法。
- 输入：提示词；可选参考图、遮罩、尺寸和数量。缺少提示词时先询问。
- 工作流：校验输入 -> 调用宿主提供的 generate_image 工具 -> 检查返回文件 -> 保存并报告参数。
- 输出：图片文件、绝对保存路径、尺寸、使用参数；调用失败时返回真实错误，不伪造图片。
- 禁止：不覆盖原图，不上传未获授权的私人图片，不在需求中保存 API Key。
- 验收：给定提示词和尺寸时产生可打开的图片文件；给定参考图时保留指定主体；工具不可用时明确停止并说明缺少 generate_image 工具。`

const installGuides = [
  {
    platform: 'Codex',
    output: 'exports/<skill-name>/codex/<skill-name>',
    steps: [
      'Select Codex in Export Center（在导出中心勾选 Codex） and export.',
      'Copy the full exported Skill folder（复制完整导出的 Skill 文件夹） into the Codex skills directory, usually %USERPROFILE%\\.codex\\skills on Windows（Windows 通常为该目录）。',
      'Keep SKILL.md、references、scripts and evals together（保留完整目录结构），do not copy only SKILL.md（不要只复制 SKILL.md）。',
      'Restart the Codex session（重新打开 Codex 会话），then trigger the Skill with a task close to its description（用接近 description 的任务触发）。',
    ],
  },
  {
    platform: 'Claude / Claude Code',
    output: 'exports/<skill-name>/claude/<skill-name>',
    steps: [
      'Select Claude in Export Center（在导出中心勾选 Claude） and export.',
      'Import the exported Skill folder（导入导出的 Skill 文件夹） into a Claude Skills-compatible client or its configured skills directory（支持 Claude Skills 的客户端目录）。',
      'Ensure SKILL.md is directly under the Skill root（确认 SKILL.md 位于 Skill 根目录），and keep directory name aligned with frontmatter name（目录名与 frontmatter name 一致）。',
      'Start a new session（新开会话） and test triggering with a real task（用真实任务测试触发效果）。',
    ],
  },
  {
    platform: 'Cursor',
    output: 'exports/<skill-name>/cursor/.cursor/rules/<skill-name>.mdc',
    steps: [
      'Select Cursor in Export Center（在导出中心勾选 Cursor） and export.',
      'Copy .cursor/rules to the target project root（复制到目标项目根目录），or merge the generated .mdc file into an existing .cursor/rules directory（合并到已有规则目录）。',
      'Reload the Cursor window（重新加载 Cursor 窗口） or reopen the project（重新打开项目）。',
      'Run a matching task inside the project（在项目内发起匹配任务），and confirm Cursor uses the rule（确认规则生效）。',
    ],
  },
  {
    platform: 'Copilot / AGENTS.md / Generic Coding Agent（通用 Coding Agent）',
    output: 'exports/<skill-name>/agents-md/AGENTS.md',
    steps: [
      'Select AGENTS.md in Export Center（在导出中心勾选 AGENTS.md） and export.',
      'Place AGENTS.md at the target project root（放到目标项目根目录）；if one already exists, merge manually（如已有文件请手动合并） to avoid overwriting team rules（避免覆盖团队规则）。',
      'Place references and scripts where the project Agent can access them（把 references 和 scripts 放到 Agent 可访问位置） when needed.',
      'Reload instructions in an AGENTS.md-compatible Agent（让支持 AGENTS.md 的 Agent 重新读取指令）。',
    ],
  },
  {
    platform: 'DeepSeek-compatible / OpenAI-compatible API（DeepSeek 兼容 / OpenAI 兼容 API）',
    output: 'exports/<skill-name>/deepseek-compatible/<skill-name>.prompt.md',
    steps: [
      'Select DeepSeek in Export Center（在导出中心勾选 DeepSeek） and export.',
      'Large models usually cannot install Skills directly（大模型本身通常不能直接安装 Skill）；the client, Agent framework, or your app should inject prompt.md into system/developer context（由客户端或框架注入上下文）。',
      'Inject only when the user task matches the Skill description（仅任务匹配时注入），so every request does not carry long context（避免所有请求加载长上下文）。',
      'Expose references and scripts only when the client supports tool/file access（仅在客户端支持工具或文件读取时暴露 references/scripts）。',
    ],
  },
]

const cautionItems = [
  'Do not put API Key, private tokens, or production passwords（不要把 API Key、私有令牌、生产密码） into user requirements, references, or eval examples（写进用户需求、references 或测试样例）。',
  'Review quality_report.md after generation（生成后先看质量报告）；do not install low-score Skills into team environments（低于发布阈值不要装入团队环境）。',
  'Re-run validation and export after changing SKILL.md, description, scripts, or references（修改核心文件后重新验证和导出）。',
  'Before installing Cursor rules or AGENTS.md（安装 Cursor 或 AGENTS.md 前），check whether existing project rules will be overwritten（检查是否覆盖已有规则）。',
  'DeepSeek、OpenAI and Claude APIs are inference APIs（模型 API 是推理接口）；Skill installation depends on the client or Agent framework（是否能安装取决于客户端或 Agent 框架）。',
  'Inspect scripts before first use（首次使用前检查 scripts 内容），especially for destructive file operations, downloads, or production changes（避免危险文件、下载或生产变更操作）。',
]

function statusLabel(status: string) {
  if (status === 'ready') return 'Ready（可发布）'
  if (status === 'needs-repair') return 'Needs Repair（需修复）'
  return status
}

function App() {
  const [page, setPage] = useState<Page>('dashboard')
  const [state, setState] = useState<AppState | null>(null)
  const [selectedProjectId, setSelectedProjectId] = useState<string>('')
  const [request, setRequest] = useState(defaultRequest)
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>([
    'codex',
    'claude',
    'cursor',
    'agents-md',
    'deepseek',
  ])
  const [selectedProvider, setSelectedProvider] = useState('openai')
  const [activeProvider, setActiveProvider] = useState<ProviderConfig | null>(null)
  const [providerDraft, setProviderDraft] = useState<ProviderConfig | null>(null)
  const [isGenerating, setIsGenerating] = useState(false)
  const [isRepairing, setIsRepairing] = useState(false)
  const [lastResult, setLastResult] = useState<GenerateSkillResult | null>(null)
  const [logs, setLogs] = useState<string[]>([])
  const [notice, setNotice] = useState('')
  const [exportTargets, setExportTargets] = useState<string[]>([
    'codex',
    'claude',
    'cursor',
    'agents-md',
    'deepseek',
  ])

  useEffect(() => {
    window.skillforge.getState().then((next) => {
      setState(next)
      setSelectedProjectId(next.projects[0]?.id || '')
      setActiveProvider(next.providers[0] || null)
      setProviderDraft(next.providers[0] || null)
    })
  }, [])

  const selectedProject = useMemo(() => {
    if (!state) return null
    return state.projects.find((project) => project.id === selectedProjectId) || state.projects[0] || null
  }, [selectedProjectId, state])

  const activeEvalResult = useMemo(() => (
    lastResult?.project.id === selectedProject?.id ? lastResult : null
  ), [lastResult, selectedProject])

  useEffect(() => {
    if (page !== 'evals' || !selectedProject || activeEvalResult) return
    let cancelled = false
    window.skillforge.getProjectResult(selectedProject.path)
      .then((result) => {
        if (!cancelled) setLastResult(result)
      })
      .catch((error) => {
        if (!cancelled) {
          setNotice(displayError(error, 'Failed to load quality report（质量报告加载失败）。'))
        }
      })
    return () => {
      cancelled = true
    }
  }, [activeEvalResult, page, selectedProject])

  const bestScore = useMemo(() => {
    if (!state?.projects.length) return 0
    return Math.max(...state.projects.map((project) => project.qualityScore || 0))
  }, [state])

  async function refreshState() {
    const next = await window.skillforge.getState()
    setState(next)
    if (!selectedProjectId && next.projects[0]) {
      setSelectedProjectId(next.projects[0].id)
    }
    return next
  }

  function togglePlatform(id: string, mode: 'create' | 'export') {
    const setter = mode === 'create' ? setSelectedPlatforms : setExportTargets
    const list = mode === 'create' ? selectedPlatforms : exportTargets
    setter(list.includes(id) ? list.filter((item) => item !== id) : [...list, id])
  }

  async function generateSkill() {
    if (!request.trim()) {
      setNotice('Please enter a requirement first（请输入需求后再生成）。')
      return
    }
    setIsGenerating(true)
    setNotice('')
    setLogs(['Start generation task（启动生成任务）。', ...pipeline.map((item) => `${item}：Waiting（等待中）`)]);
    try {
      const result = await window.skillforge.generateSkill({
        request,
        platforms: selectedPlatforms,
        providerId: selectedProvider,
      })
      setLastResult(result)
      setLogs(result.logs)
      const next = await refreshState()
      setSelectedProjectId(result.project.id)
      setState(next)
      setPage('evals')
    } catch (error) {
      const message = displayError(error, 'Generation failed（生成失败）。')
      setNotice(message)
      setLogs((current) => [...current, `Generation failed（生成失败）：${message}`])
    } finally {
      setIsGenerating(false)
    }
  }

  async function repairSelectedSkill() {
    const target = activeEvalResult?.project || selectedProject
    if (!target || target.status !== 'needs-repair') return
    const evaluationOnly = target.resumeStage === 'quality-evaluation' || target.evaluationMode === 'pending-provider'
    setIsRepairing(true)
    setNotice(evaluationOnly
      ? `Retrying quality evaluation for ${target.name}（正在复用修复草稿，仅重试质量评测）...`
      : `Repairing ${target.name}（正在读取失败门禁并生成修复版本）...`)
    setLogs([evaluationOnly
      ? 'Quality evaluation retry started（质量评测重试已启动）。'
      : 'One-click repair started（一键修复已启动）。'])
    try {
      const result = await window.skillforge.repairSkill({ projectPath: target.path })
      setLastResult(result)
      setLogs(result.logs)
      const next = await refreshState()
      setSelectedProjectId(result.project.id)
      setState(next)
      setPage('evals')
      setNotice(result.project.resumeStage === 'quality-evaluation'
        ? `Repair draft saved（修复草稿已保存）：${result.quality.total}/100。Provider evaluation is still pending; click Retry Quality Evaluation again（服务商评测仍待完成，可再次点击重试质量评测）。`
        : result.project.status === 'ready'
        ? `Repair completed（修复完成）：${result.quality.total}/100，all release gates passed（全部发布门禁通过）。`
        : `Repair attempt completed（本轮修复完成）：${result.quality.total}/100，remaining failed gates are shown below（剩余失败门禁见下方）。`)
    } catch (error) {
      setNotice(displayError(error, 'One-click repair failed（一键修复失败）。'))
    } finally {
      setIsRepairing(false)
    }
  }

  async function saveProvider() {
    if (!providerDraft) return
    const providers = await window.skillforge.saveProvider(providerDraft)
    setState((current) => (current ? { ...current, providers } : current))
    const saved = providers.find((item) => item.id === providerDraft.id) || providers[0]
    setActiveProvider(saved)
    setProviderDraft(saved)
    setNotice('API settings saved（API 配置已保存）。')
  }

  async function testProvider() {
    if (!providerDraft) return
    await saveProvider()
    const result = await window.skillforge.testProvider(providerDraft.id)
    setNotice(result.message)
  }

  async function exportSelectedSkill() {
    if (!selectedProject) return
    const result = await window.skillforge.exportSkill({
      projectPath: selectedProject.path,
      targets: exportTargets,
    })
    setNotice(`Exported to（已导出到）：${result.exportRoot}`)
    await window.skillforge.revealPath(result.exportRoot)
  }

  async function chooseSkillDirectory() {
    const directory = await window.skillforge.selectSkillDirectory()
    if (!directory) return
    const next = await window.skillforge.saveSettings({ skillDirectory: directory })
    setState(next)
    setSelectedProjectId(next.projects[0]?.id || '')
    setNotice(`Skill output directory updated（Skill 生成目录已更新）：${directory}`)
  }

  if (!state) {
    return (
      <main className="boot">
        <RefreshCw className="spin" size={24} />
        <span>SkillForge is initializing（正在初始化）</span>
      </main>
    )
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <Boxes size={22} />
          </div>
          <div>
            <strong>SkillForge</strong>
            <span>Desktop Skill Factory（桌面端 Skill 工厂）</span>
          </div>
        </div>

        <nav>
          {navItems.map((item) => {
            const Icon = item.icon
            return (
              <button
                key={item.id}
                type="button"
                className={page === item.id ? 'active' : ''}
                onClick={() => setPage(item.id)}
                title={item.label}
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </button>
            )
          })}
        </nav>

        <div className="workspace">
          <span>Workspace（工作区）</span>
          <button type="button" onClick={() => window.skillforge.revealPath(state.workspacePath)} title="Open Workspace（打开工作区）">
            <FolderOpen size={16} />
          </button>
          <code>{state.workspacePath}</code>
          <span>Output Directory（生成目录）</span>
          <div className="workspace-actions">
            <button type="button" onClick={chooseSkillDirectory} title="Choose Skill Output Directory（选择 Skill 生成目录）">
              <FolderOpen size={16} />
            </button>
            <button type="button" onClick={() => window.skillforge.revealPath(state.skillDirectory)} title="Open Output Directory（打开生成目录）">
              <ChevronRight size={16} />
            </button>
          </div>
          <code>{state.skillDirectory}</code>
        </div>
      </aside>

      <main className="content">
        <header className="topbar">
          <div>
            <p className="eyebrow">Skill Compiler + Eval Agent（Skill 编译器 + 评测 Agent）</p>
            <h1>{navItems.find((item) => item.id === page)?.label}</h1>
          </div>
          <div className="topbar-actions">
            <span className="status-dot" />
            <span>Ready（就绪）</span>
          </div>
        </header>

        {notice && (
          <div className="notice" role="status">
            <Activity size={16} />
            <span>{notice}</span>
          </div>
        )}

        {page === 'dashboard' && (
          <section className="page-grid">
            <div className="metric-strip">
              <Metric label="Skills（Skill 数量）" value={state.projects.length.toString()} />
              <Metric label="Best Score（最高质量分）" value={`${bestScore}/100`} />
              <Metric label="Configured APIs（已配置 API）" value={state.providers.filter((item) => item.apiKeySet).length.toString()} />
              <Metric label="Targets（目标平台）" value={state.platforms.length.toString()} />
            </div>

            <section className="panel wide">
              <PanelTitle icon={ShieldCheck} title="Quality Gates（质量门禁）" />
              <div className="gate-row">
                {pipeline.map((item, index) => (
                  <div className="gate-step" key={item}>
                    <span>{index + 1}</span>
                    <strong>{item}</strong>
                  </div>
                ))}
              </div>
            </section>

            <section className="panel">
              <PanelTitle icon={Cpu} title="Provider Status（API 服务商状态）" />
              <div className="list">
                {state.providers.map((provider) => (
                  <button
                    className="list-row"
                    key={provider.id}
                    type="button"
                    onClick={() => {
                      setActiveProvider(provider)
                      setProviderDraft(provider)
                      setPage('providers')
                    }}
                  >
                    <span>
                      <strong>{provider.name}</strong>
                      <small>{provider.defaultModel}</small>
                    </span>
                    <Badge tone={provider.enabled ? 'green' : 'gray'}>{provider.enabled ? 'Enabled（启用）' : 'Disabled（停用）'}</Badge>
                  </button>
                ))}
              </div>
            </section>

            <section className="panel">
              <PanelTitle icon={Library} title="Recent Skills（最近 Skill）" />
              <ProjectList
                projects={state.projects}
                selectedProjectId={selectedProjectId}
                onSelect={(project) => {
                  setSelectedProjectId(project.id)
                  setPage('evals')
                }}
              />
            </section>
          </section>
        )}

        {page === 'create' && (
          <section className="two-column">
            <section className="panel main-panel">
              <PanelTitle icon={Hammer} title="Requirement Input（需求输入）" />
              <label className="field">
                <span>User Requirement（用户需求）</span>
                <textarea value={request} onChange={(event) => setRequest(event.target.value)} />
              </label>

              <div className="field">
                <span>Target Platforms（目标平台）</span>
                <div className="segmented">
                  {state.platforms.map((platform) => (
                    <button
                      key={platform}
                      type="button"
                      className={selectedPlatforms.includes(platform) ? 'selected' : ''}
                      onClick={() => togglePlatform(platform, 'create')}
                    >
                      {platformLabels[platform] || platform}
                    </button>
                  ))}
                </div>
              </div>

              <label className="field">
                <span>Generation Provider（生成服务商）</span>
                <select value={selectedProvider} onChange={(event) => setSelectedProvider(event.target.value)}>
                  {state.providers.map((provider) => (
                    <option key={provider.id} value={provider.id}>
                      {provider.name} · {provider.defaultModel}
                    </option>
                  ))}
                </select>
              </label>

              <div className="directory-box">
                <span>Skill will be generated to（Skill 将生成到）</span>
                <code>{state.skillDirectory}</code>
                <button type="button" className="secondary-action" onClick={chooseSkillDirectory}>
                  <FolderOpen size={17} />
                  <span>Change Directory（更改目录）</span>
                </button>
              </div>

              <button className="primary-action" type="button" onClick={generateSkill} disabled={isGenerating}>
                {isGenerating ? <RefreshCw className="spin" size={18} /> : <Play size={18} />}
                <span>{isGenerating ? 'Generating（生成中）' : 'Generate and Evaluate Skill（生成并评测 Skill）'}</span>
              </button>
            </section>

            <section className="panel">
              <PanelTitle icon={FileText} title="Generation Logs（生成日志）" />
              <div className="log-list">
                {logs.length ? logs.map((item) => <code key={item}>{item}</code>) : pipeline.map((item) => <code key={item}>{item}：Pending（待启动）</code>)}
              </div>
            </section>
          </section>
        )}

        {page === 'tutorial' && (
          <TutorialPage />
        )}

        {page === 'providers' && (
          <section className="two-column">
            <section className="panel">
              <PanelTitle icon={KeyRound} title="Provider Profiles（API 服务商配置）" />
              <div className="list">
                {state.providers.map((provider) => (
                  <button
                    className={`list-row ${activeProvider?.id === provider.id ? 'selected-row' : ''}`}
                    key={provider.id}
                    type="button"
                    onClick={() => {
                      setActiveProvider(provider)
                      setProviderDraft(provider)
                    }}
                  >
                    <span>
                      <strong>{provider.name}</strong>
                      <small>{provider.baseUrl}</small>
                    </span>
                    <ChevronRight size={16} />
                  </button>
                ))}
              </div>
            </section>

            <section className="panel main-panel">
              <PanelTitle icon={Cpu} title={providerDraft?.name || 'Provider（服务商）'} />
              {providerDraft && (
                <div className="form-grid">
                  <label className="field">
                    <span>Name（名称）</span>
                    <input
                      value={providerDraft.name}
                      onChange={(event) => setProviderDraft({ ...providerDraft, name: event.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span>API Base URL（API 基础地址）</span>
                    <input
                      value={providerDraft.baseUrl}
                      onChange={(event) => setProviderDraft({ ...providerDraft, baseUrl: event.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span>Default Model（默认模型）</span>
                    <input
                      value={providerDraft.defaultModel}
                      onChange={(event) => setProviderDraft({ ...providerDraft, defaultModel: event.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span>API Key（密钥）</span>
                    <input
                      type="password"
                      placeholder={providerDraft.apiKeySet ? 'Saved, enter a new key to overwrite（已保存，输入新 Key 可覆盖）' : 'Not configured（未配置）'}
                      onChange={(event) => setProviderDraft({ ...providerDraft, apiKey: event.target.value })}
                    />
                  </label>
                  <label className="toggle-line">
                    <input
                      type="checkbox"
                      checked={providerDraft.enabled}
                      onChange={(event) => setProviderDraft({ ...providerDraft, enabled: event.target.checked })}
                    />
                    <span>Enable this Provider（启用此服务商）</span>
                  </label>
                  <div className="role-chips">
                    {providerDraft.roles.map((role) => (
                      <Badge key={role} tone="blue">{role}</Badge>
                    ))}
                  </div>
                  <div className="button-row">
                    <button type="button" className="secondary-action" onClick={saveProvider}>
                      <CheckCircle2 size={17} />
                      <span>Save（保存）</span>
                    </button>
                    <button type="button" className="secondary-action" onClick={testProvider}>
                      <Activity size={17} />
                      <span>Test Connection（连接测试）</span>
                    </button>
                  </div>
                </div>
              )}
            </section>
          </section>
        )}

        {page === 'evals' && (
          <section className="two-column">
            <section className="panel main-panel">
              <PanelTitle icon={TestTube2} title="Quality Report（质量报告）" />
              {activeEvalResult ? (
                <QualityReport result={activeEvalResult} />
              ) : selectedProject ? (
                <StoredProjectSummary project={selectedProject} />
              ) : (
                <EmptyState text="No eval results yet（暂无评测结果）" />
              )}
              {(activeEvalResult?.project || selectedProject)?.status === 'needs-repair' && (
                <div className="repair-actions">
                  <button
                    className="primary-action"
                    type="button"
                    onClick={repairSelectedSkill}
                    disabled={isRepairing || isGenerating}
                  >
                    {isRepairing ? <RefreshCw className="spin" size={18} /> : <Wrench size={18} />}
                    <span>{isRepairing
                      ? ((activeEvalResult?.project || selectedProject)?.resumeStage === 'quality-evaluation'
                          ? 'Retrying Evaluation（正在重试评测）'
                          : 'Repairing Skill（正在修复）')
                      : ((activeEvalResult?.project || selectedProject)?.resumeStage === 'quality-evaluation'
                          ? 'Retry Quality Evaluation（重试质量评测）'
                          : 'One-click Repair Skill（一键修复 Skill）')}</span>
                  </button>
                  <small>{(activeEvalResult?.project || selectedProject)?.resumeStage === 'quality-evaluation'
                    ? 'Reuse the saved Skill and forward-test evidence; only retry provider evaluation（复用已保存的 Skill 和前向测试证据，仅重试服务商评测）。'
                    : 'A repaired revision is created; the original project remains unchanged（生成修复版本，原项目保持不变）。'}</small>
                </div>
              )}
            </section>

            <section className="panel">
              <PanelTitle icon={ShieldCheck} title="Quality Gate Status（质量门禁状态）" />
              <GateList result={activeEvalResult} />
            </section>
          </section>
        )}

        {page === 'library' && (
          <section className="panel main-panel">
            <PanelTitle icon={Library} title="Local Skill Library（本地 Skill 仓库）" />
            <ProjectList
              projects={state.projects}
              selectedProjectId={selectedProjectId}
              onSelect={(project) => setSelectedProjectId(project.id)}
            />
          </section>
        )}

        {page === 'exports' && (
          <section className="two-column">
            <section className="panel">
              <PanelTitle icon={Library} title="Select Skill（选择 Skill）" />
              <ProjectList
                projects={state.projects}
                selectedProjectId={selectedProjectId}
                onSelect={(project) => setSelectedProjectId(project.id)}
              />
            </section>
            <section className="panel main-panel">
              <PanelTitle icon={Download} title="Cross-platform Export（跨平台导出）" />
              {selectedProject ? (
                <>
                  <div className="selected-skill">
                    <strong>{selectedProject.displayName}</strong>
                    <code>{selectedProject.path}</code>
                  </div>
                  <div className="field">
                    <span>Export Targets（导出目标）</span>
                    <div className="segmented">
                      {state.platforms.map((platform) => (
                        <button
                          key={platform}
                          type="button"
                          className={exportTargets.includes(platform) ? 'selected' : ''}
                          onClick={() => togglePlatform(platform, 'export')}
                        >
                          {platformLabels[platform] || platform}
                        </button>
                      ))}
                    </div>
                  </div>
                  <button className="primary-action" type="button" onClick={exportSelectedSkill}>
                    <Download size={18} />
                    <span>Export and Open Folder（导出并打开目录）</span>
                  </button>
                </>
              ) : (
                <EmptyState text="No exportable Skill yet（暂无可导出的 Skill）" />
              )}
            </section>
          </section>
        )}
      </main>
    </div>
  )
}

function PanelTitle({ icon: Icon, title }: { icon: typeof Hammer; title: string }) {
  return (
    <div className="panel-title">
      <Icon size={18} />
      <h2>{title}</h2>
    </div>
  )
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="metric">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  )
}

function Badge({ children, tone }: { children: React.ReactNode; tone: 'green' | 'gray' | 'blue' | 'amber' }) {
  return <span className={`badge ${tone}`}>{children}</span>
}

function ProjectList({
  projects,
  selectedProjectId,
  onSelect,
}: {
  projects: SkillProject[]
  selectedProjectId: string
  onSelect: (project: SkillProject) => void
}) {
  if (!projects.length) return <EmptyState text="No Skills generated yet（还没有生成 Skill）" />
  return (
    <div className="project-list">
      {projects.map((project) => (
        <button
          className={`project-row ${selectedProjectId === project.id ? 'selected-row' : ''}`}
          key={project.id}
          type="button"
          onClick={() => onSelect(project)}
        >
          <span>
            <strong>{project.displayName}</strong>
            <small>{project.name}</small>
          </span>
          <span className="project-meta">
            <Badge tone={project.status === 'ready' ? 'green' : 'amber'}>{project.qualityScore}/100</Badge>
            <small>{statusLabel(project.status)}</small>
          </span>
        </button>
      ))}
    </div>
  )
}

function QualityReport({ result }: { result: GenerateSkillResult }) {
  return (
    <div className="quality-report">
      <div className="score-block">
        <strong>{result.quality.total}</strong>
        <span>{result.quality.grade}</span>
      </div>
      <div className="metric-bars">
        {result.quality.metrics.map((metric) => (
          <div className="bar-row" key={metric.id}>
            <span>{metric.label}</span>
            <div className="bar">
              <div style={{ width: `${(metric.score / metric.max) * 100}%` }} />
            </div>
            <strong>
              {metric.score}/{metric.max}
            </strong>
          </div>
        ))}
      </div>
      <div className="contract-preview">
        <h3>Requirement Contract（需求契约）</h3>
        <pre>{JSON.stringify(result.contract, null, 2)}</pre>
      </div>
      {result.quality.issues.length > 0 && (
        <div className="quality-issues">
          <h3>Issues to Repair（待修复问题）</h3>
          {result.quality.issues.map((issue, index) => (
            <div className={`quality-issue issue-${issue.severity}`} key={`${issue.severity}-${index}`}>
              <strong>{issue.severity.toUpperCase()} · {issue.message}</strong>
              <small>{issue.evidence}</small>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function StoredProjectSummary({ project }: { project: SkillProject }) {
  return (
    <div className="stored-summary">
      <div className="score-block">
        <strong>{project.qualityScore}</strong>
        <span>{statusLabel(project.status)}</span>
      </div>
      <dl>
        <dt>Name（名称）</dt>
        <dd>{project.name}</dd>
        <dt>Target Platforms（目标平台）</dt>
        <dd>{project.targetPlatforms.map((item) => platformLabels[item] || item).join('、')}</dd>
        <dt>Path（路径）</dt>
        <dd>{project.path}</dd>
        {project.repairedFrom && (
          <>
            <dt>Repaired From（修复来源）</dt>
            <dd>{project.repairedFrom.name} · {project.repairedFrom.score}/100</dd>
          </>
        )}
      </dl>
    </div>
  )
}

function GateList({ result }: { result: GenerateSkillResult | null }) {
  const gates = result?.quality.gates || [
    { name: 'Format Gate（格式门禁）', status: 'waiting', detail: 'Waiting for generation（等待生成任务）。' },
    { name: 'Requirement Gate（需求门禁）', status: 'waiting', detail: 'Waiting for generation（等待生成任务）。' },
    { name: 'Language Gate（语言一致性门禁）', status: 'waiting', detail: 'Waiting for generation（等待生成任务）。' },
    { name: 'Trigger Gate（触发门禁）', status: 'waiting', detail: 'Waiting for generation（等待生成任务）。' },
    { name: 'Runtime Gate（运行门禁）', status: 'waiting', detail: 'Waiting for generation（等待生成任务）。' },
    { name: 'Security Gate（安全门禁）', status: 'waiting', detail: 'Waiting for generation（等待生成任务）。' },
    { name: 'Compatibility Gate（兼容门禁）', status: 'waiting', detail: 'Waiting for generation（等待生成任务）。' },
  ]
  return (
    <div className="gate-list">
      {gates.map((gate) => (
        <div className={`gate-item gate-${gate.status}`} key={gate.name}>
          {gate.status === 'failed' ? <CircleX size={17} /> : <CheckCircle2 size={17} />}
          <span>
            <strong>{gate.name}</strong>
            <small>{gate.status.toUpperCase()} · {gate.detail}</small>
          </span>
        </div>
      ))}
    </div>
  )
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="empty-state">
      <FileText size={22} />
      <span>{text}</span>
    </div>
  )
}

function TutorialPage() {
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'error'>('idle')

  async function copyTemplate() {
    try {
      await navigator.clipboard.writeText(requirementTemplate)
      setCopyStatus('copied')
    } catch {
      setCopyStatus('error')
    }
  }

  return (
    <section className="tutorial-layout">
      <section className="panel tutorial-hero">
        <div>
          <p className="eyebrow">Beginner Guide（新手指南）</p>
          <h2>From API Setup to Skill Installation（从配置 API 到安装 Skill 的完整流程）</h2>
          <p>
            Follow the flow below（按下面顺序操作）：先配置 Provider（API 服务商），再生成并评测 skill，最后导出到目标 AI Agent 客户端。生成出来的是一个标准 skill 包，真正的安装位置取决于你使用的客户端。
          </p>
        </div>
        <div className="tutorial-kpis">
          <Metric label="Recommended Score（建议质量分）" value="85+" />
          <Metric label="Core File（核心文件）" value="SKILL.md" />
        </div>
      </section>

      <section className="panel tutorial-section">
        <PanelTitle icon={ClipboardCheck} title="Quick Start（快速上手）" />
        <div className="tutorial-steps">
          {quickStartSteps.map((step, index) => (
            <div className="tutorial-step" key={step.title}>
              <span>{index + 1}</span>
              <div>
                <strong>{step.title}</strong>
                <p>{step.text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="panel tutorial-section requirement-guide">
        <div className="tutorial-section-header">
          <div>
            <PanelTitle icon={FileText} title="Write a High-quality Requirement（高质量用户需求写法）" />
            <p>
              You do not need prompt-engineering experience（不需要懂提示词工程）。Fill in the eight parts below with concrete facts. If an item is undecided, write “no preference, let the Skill choose and explain”（不确定的项目可写“无指定，由 Skill 选择并说明理由”），but do not omit runtime tools or acceptance results.
            </p>
          </div>
          <button className="secondary-action template-copy" type="button" onClick={copyTemplate}>
            {copyStatus === 'copied' ? <CheckCircle2 size={17} /> : <Copy size={17} />}
            {copyStatus === 'copied'
              ? 'Copied（已复制）'
              : copyStatus === 'error'
                ? 'Copy failed（复制失败）'
                : 'Copy Template（复制模板）'}
          </button>
        </div>

        <div className="requirement-field-grid">
          {requirementFields.map((field) => (
            <GuideCard key={field.title} title={field.title} text={field.text} />
          ))}
        </div>

        <div className="requirement-template-layout">
          <article className="requirement-template">
            <div className="example-heading">
              <strong>Fill-in Template（可直接填写的模板）</strong>
              <span>Replace text inside 【 】（替换【】内文字）</span>
            </div>
            <pre>{requirementTemplate}</pre>
          </article>

          <div className="requirement-examples">
            <article className="requirement-example weak-example">
              <div className="example-heading">
                <strong>Too Vague（信息不足）</strong>
                <span>Cannot establish tools or acceptance evidence（无法确定工具和验收证据）</span>
              </div>
              <pre>{weakRequirementExample}</pre>
            </article>
            <article className="requirement-example strong-example">
              <div className="example-heading">
                <strong>Recommended Example（推荐示例）</strong>
                <span>Bounded, executable, and testable（边界明确、可执行、可测试）</span>
              </div>
              <pre>{strongRequirementExample}</pre>
            </article>
          </div>
        </div>

        <div className="tool-requirement-note">
          <AlertTriangle size={18} />
          <p>
            <strong>Tool-based Skills（工具型 Skill）：</strong> image generation, web search, email, databases, and external APIs（图像生成、联网检索、邮件、数据库和外部 API） require a real runtime tool or API. Name that executor and define unavailable-tool behavior（必须写明真实执行器及其不可用时的处理方式）。The generation Provider only authors and evaluates the Skill; it does not automatically provide those capabilities（生成服务商只负责编写和评测 Skill，不会自动提供这些运行能力）。
          </p>
        </div>
      </section>

      <section className="panel tutorial-section">
        <PanelTitle icon={FileText} title="Post-generation Checks（生成 Skill 后检查什么）" />
        <div className="tutorial-grid">
          <GuideCard
            title="Check File Structure（检查文件结构）"
            text="A deliverable Skill（可交付 Skill） should at least include SKILL.md、skill.meta.json、score.json and quality_report.md（至少包含这些核心文件）。Complex Skills（复杂 Skill） may also include references、scripts and evals。"
          />
          <GuideCard
            title="Check description（检查 description）"
            text="description controls trigger behavior in many clients（很多客户端会根据 description 判断是否触发）。It should describe concrete use cases（具体使用场景），not a universal assistant（不要写成万能助手）。"
          />
          <GuideCard
            title="Check Quality Report（检查质量报告）"
            text="Focus on Requirement Coverage（需求覆盖度）、Trigger Precision（触发准确性）、Security（安全性） and Compatibility（兼容性）。Fix low-score items before export（低分项先修复再导出）。"
          />
          <GuideCard
            title="Run Verification Script（运行验证脚本）"
            text="If scripts/verify_contract.py exists（如果存在验证脚本），run it from the Skill root（在 Skill 根目录运行） to confirm required files and frontmatter match（确认必需文件和 frontmatter 匹配）。"
          />
        </div>
      </section>

      <section className="panel tutorial-section">
        <PanelTitle icon={Download} title="Install into AI Agent Clients（安装到 AI Agent 客户端）" />
        <div className="install-list">
          {installGuides.map((guide) => (
            <article className="install-card" key={guide.platform}>
              <div className="install-card-header">
                <strong>{guide.platform}</strong>
                <code>{guide.output}</code>
              </div>
              <ol>
                {guide.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </article>
          ))}
        </div>
      </section>

      <section className="panel tutorial-section">
        <PanelTitle icon={AlertTriangle} title="Cautions（注意事项）" />
        <div className="caution-list">
          {cautionItems.map((item) => (
            <div className="caution-item" key={item}>
              <AlertTriangle size={16} />
              <span>{item}</span>
            </div>
          ))}
        </div>
      </section>
    </section>
  )
}

function GuideCard({ title, text }: { title: string; text: string }) {
  return (
    <article className="guide-card">
      <strong>{title}</strong>
      <p>{text}</p>
    </article>
  )
}

export default App
