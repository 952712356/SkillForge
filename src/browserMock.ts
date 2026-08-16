import type {
  AppState,
  GenerateSkillPayload,
  GenerateSkillResult,
  ProviderConfig,
  SkillProject,
} from './electron'

const providers: ProviderConfig[] = [
  {
    id: 'openai',
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-5.6',
    roles: ['generation（生成）', 'critic（评审）', 'eval（评测）'],
    enabled: true,
    apiKeySet: false,
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com',
    defaultModel: 'deepseek-chat',
    roles: ['generation（生成）', 'compatibility-test（兼容性测试）'],
    enabled: false,
    apiKeySet: false,
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    baseUrl: 'https://api.anthropic.com',
    defaultModel: 'claude-sonnet-4-5',
    roles: ['critic（评审）', 'long-context-review（长上下文审查）'],
    enabled: false,
    apiKeySet: false,
  },
  {
    id: 'local',
    name: 'Local OpenAI-compatible（本地 OpenAI 兼容）',
    baseUrl: 'http://127.0.0.1:11434/v1',
    defaultModel: 'local-model',
    roles: ['private-data（私有数据）', 'offline-draft（离线草稿）'],
    enabled: false,
    apiKeySet: false,
  },
]

const projects: SkillProject[] = []
const platforms = ['codex', 'claude', 'cursor', 'agents-md', 'deepseek']

function slugify(value: string) {
  if (/发版|发布|release/i.test(value)) return 'release-workflow'
  if (/skill|技能/i.test(value)) return 'skill-generator'
  return `custom-skill-${Math.random().toString(16).slice(2, 8)}`
}

function score() {
  const metrics = [
    { id: 'requirementCoverage', label: 'Requirement Coverage（需求覆盖度）', max: 20, score: 19 },
    { id: 'triggerPrecision', label: 'Trigger Precision（触发准确性）', max: 15, score: 14 },
    { id: 'clarity', label: 'Clarity（说明清晰度）', max: 15, score: 14 },
    { id: 'contextEconomy', label: 'Context Economy（上下文经济性）', max: 10, score: 9 },
    { id: 'resourceOrganization', label: 'Resource Organization（资源组织）', max: 10, score: 10 },
    { id: 'scriptReliability', label: 'Script Reliability（脚本可靠性）', max: 10, score: 9 },
    { id: 'security', label: 'Security（安全性）', max: 10, score: 10 },
    { id: 'compatibility', label: 'Compatibility（跨平台兼容性）', max: 10, score: 9 },
  ]
  return {
    total: 94,
    grade: 'High Quality, Ready to Publish（高质量，可发布）',
    publishable: true,
    contractMode: 'browser-mock',
    generationMode: 'browser-mock',
    forwardMode: 'browser-mock',
    evaluationMode: 'browser-mock',
    metrics,
    gates: [
      { name: 'Format Gate（格式门禁）', status: 'passed', detail: 'Frontmatter and required files generated（已生成 frontmatter 和必需文件）。' },
      { name: 'Requirement Gate（需求门禁）', status: 'passed', detail: 'Requirement contract is bundled and referenced（已打包并引用需求契约）。' },
      { name: 'Language Gate（语言一致性门禁）', status: 'passed', detail: 'Skill, contract, and forward tests use the requirement language（正文、契约和前向测试均使用需求主要语言）。' },
      { name: 'Trigger Gate（触发门禁）', status: 'passed', detail: 'Positive and negative trigger tests generated（已生成正向和反向触发测试）。' },
      { name: 'Runtime Gate（运行门禁）', status: 'passed', detail: 'Verification script generated for local execution（已生成本地验证脚本）。' },
      { name: 'Security Gate（安全门禁）', status: 'passed', detail: 'No dangerous command pattern detected（未发现危险命令模式）。' },
      { name: 'Compatibility Gate（兼容门禁）', status: 'passed', detail: 'Adapters prepared for all selected targets（已为选中平台准备适配输出）。' },
    ],
    issues: [],
  }
}

export function installBrowserMock() {
  if (window.skillforge) return

  window.skillforge = {
    async getState(): Promise<AppState> {
      return {
        workspacePath: 'Browser Preview（浏览器预览）',
        skillDirectory: 'Browser Preview（浏览器预览）/generated_skills',
        exportDirectory: 'Browser Preview（浏览器预览）/exports',
        providers,
        projects,
        platforms,
      }
    },
    async saveProvider(provider: ProviderConfig) {
      const index = providers.findIndex((item) => item.id === provider.id)
      const next = { ...provider, apiKeySet: provider.apiKeySet || Boolean(provider.apiKey), apiKey: undefined }
      if (index >= 0) providers[index] = next
      return providers
    },
    async testProvider(providerId: string) {
      const provider = providers.find((item) => item.id === providerId)
      return { ok: Boolean(provider), message: provider ? 'Browser Preview（浏览器预览）：configuration format is valid（配置格式正常）。' : 'Provider not found（服务商不存在）。' }
    },
    async saveSettings() {
      return {
        workspacePath: 'Browser Preview（浏览器预览）',
        skillDirectory: 'Browser Preview（浏览器预览）/generated_skills',
        exportDirectory: 'Browser Preview（浏览器预览）/exports',
        providers,
        projects,
        platforms,
      }
    },
    async selectSkillDirectory() {
      return 'Browser Preview（浏览器预览）/custom-generated-skills'
    },
    async generateSkill(payload: GenerateSkillPayload): Promise<GenerateSkillResult> {
      const name = slugify(payload.request)
      const now = new Date().toISOString()
      const project: SkillProject = {
        id: crypto.randomUUID(),
        name,
        displayName: name
          .split('-')
          .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
          .join(' '),
        createdAt: now,
        updatedAt: now,
        path: `Browser Preview（浏览器预览）/${name}`,
        qualityScore: 94,
        targetPlatforms: payload.platforms,
        providerId: payload.providerId,
        status: 'ready',
        originalRequest: payload.request,
      }
      projects.unshift(project)
      return {
        project,
        contract: {
          name,
          originalRequest: payload.request,
          targetPlatforms: payload.platforms,
          mustSupport: ['Requirement Contract（需求契约）', 'High-quality generation（高质量生成）', 'Auto eval（自动评测）', 'Cross-platform export（跨平台导出）'],
          mustNotDo: ['Do not drift from requirements（不要偏离需求）', 'Do not leak API Key in plaintext（不要明文泄露 API Key）'],
        },
        quality: score(),
        logs: [
          'Browser Preview（浏览器预览）：需求分析完成。',
          'Browser Preview（浏览器预览）：Skill 文件结构生成完成。',
          'Browser Preview（浏览器预览）：质量门禁完成：94/100。',
        ],
      }
    },
    async getProjectResult(projectPath: string): Promise<GenerateSkillResult> {
      const project = projects.find((item) => item.path === projectPath)
      if (!project) throw new Error('Project not found（项目不存在）。')
      return {
        project,
        contract: {
          name: project.name,
          originalRequest: project.originalRequest,
          targetPlatforms: project.targetPlatforms,
        },
        quality: score(),
        logs: [],
      }
    },
    async repairSkill({ projectPath }: { projectPath: string }): Promise<GenerateSkillResult> {
      const source = projects.find((item) => item.path === projectPath)
      if (!source) throw new Error('Project not found（项目不存在）。')
      const now = new Date().toISOString()
      const name = `${source.name}-repaired`
      const project: SkillProject = {
        ...source,
        id: crypto.randomUUID(),
        name,
        path: `Browser Preview（浏览器预览）/${name}`,
        createdAt: now,
        updatedAt: now,
        qualityScore: 94,
        status: 'ready',
        repairedFrom: {
          id: source.id,
          name: source.name,
          path: source.path,
          score: source.qualityScore,
        },
        repairAttempt: Number(source.repairAttempt || 0) + 1,
      }
      projects.unshift(project)
      return {
        project,
        contract: {
          name,
          originalRequest: source.originalRequest,
          targetPlatforms: source.targetPlatforms,
        },
        quality: score(),
        logs: ['Browser Preview（浏览器预览）：一键修复与完整复测完成。'],
      }
    },
    async exportSkill() {
      return { exportRoot: 'Browser Preview（浏览器预览）/export', outputs: [] }
    },
    async revealPath() {
      return true
    },
  }
}
