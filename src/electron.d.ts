export type ProviderConfig = {
  id: string
  name: string
  baseUrl: string
  defaultModel: string
  roles: string[]
  enabled: boolean
  apiKeySet: boolean
  apiKey?: string
}

export type SkillProject = {
  id: string
  name: string
  displayName: string
  createdAt: string
  updatedAt: string
  path: string
  qualityScore: number
  targetPlatforms: string[]
  providerId: string
  status: string
  requestLanguage?: string
  originalRequest: string
  repairedFrom?: {
    id: string
    name: string
    path: string
    score: number
  } | null
  repairAttempt?: number
  contractMode?: string
  generationMode?: string
  forwardMode?: string
  evaluationMode?: string
  resumeStage?: string | null
  lastEvaluationError?: string | null
}

export type QualityMetric = {
  id: string
  label: string
  max: number
  score: number
}

export type QualityGate = {
  name: string
  status: string
  detail: string
}

export type SkillQuality = {
  total: number
  grade: string
  publishable: boolean
  contractMode: string
  generationMode: string
  forwardMode: string
  evaluationMode: string
  metrics: QualityMetric[]
  gates: QualityGate[]
  issues: Array<{ severity: string; message: string; evidence: string }>
}

export type AppState = {
  workspacePath: string
  skillDirectory: string
  exportDirectory: string
  providers: ProviderConfig[]
  projects: SkillProject[]
  platforms: string[]
}

export type GenerateSkillPayload = {
  request: string
  platforms: string[]
  providerId: string
}

export type GenerateSkillResult = {
  project: SkillProject
  contract: Record<string, unknown>
  quality: SkillQuality
  logs: string[]
}

declare global {
  interface Window {
    skillforge: {
      getState: () => Promise<AppState>
      saveProvider: (provider: ProviderConfig) => Promise<ProviderConfig[]>
      testProvider: (providerId: string) => Promise<{ ok: boolean; message: string }>
      saveSettings: (settings: {
        skillDirectory?: string
        exportDirectory?: string
      }) => Promise<AppState>
      selectSkillDirectory: () => Promise<string | null>
      generateSkill: (payload: GenerateSkillPayload) => Promise<GenerateSkillResult>
      getProjectResult: (projectPath: string) => Promise<GenerateSkillResult>
      repairSkill: (payload: { projectPath: string }) => Promise<GenerateSkillResult>
      exportSkill: (payload: {
        projectPath: string
        targets: string[]
      }) => Promise<{ exportRoot: string; outputs: Array<{ target: string; path: string }> }>
      revealPath: (targetPath: string) => Promise<boolean>
    }
  }
}
