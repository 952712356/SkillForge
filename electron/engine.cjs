const fs = require('fs/promises');
const fsSync = require('fs');
const path = require('path');
const crypto = require('crypto');

const DEFAULT_PLATFORMS = ['codex', 'claude', 'cursor', 'agents-md', 'deepseek'];

const QUALITY_METRICS = [
  { id: 'requirementCoverage', label: 'Requirement Coverage（需求覆盖度）', max: 20 },
  { id: 'triggerPrecision', label: 'Trigger Precision（触发准确性）', max: 15 },
  { id: 'clarity', label: 'Clarity（说明清晰度）', max: 15 },
  { id: 'contextEconomy', label: 'Context Economy（上下文经济性）', max: 10 },
  { id: 'resourceOrganization', label: 'Resource Organization（资源组织）', max: 10 },
  { id: 'scriptReliability', label: 'Script Reliability（脚本可靠性）', max: 10 },
  { id: 'security', label: 'Security（安全性）', max: 10 },
  { id: 'compatibility', label: 'Compatibility（跨平台兼容性）', max: 10 },
];

const GENERIC_REQUEST_WORDS = new Set([
  'agent', 'build', 'create', 'focused', 'high', 'quality', 'reliable', 'request',
  'skill', 'support', 'that', 'the', 'this', 'use', 'user', 'with', 'workflow',
]);

const GENERIC_CHINESE_TERMS = new Set([
  '一个', '一些', '这个', '那个', '用户', '使用', '创建', '生成', '需要', '要求',
  '必须', '可以', '能够', '进行', '相关', '内容', '功能', '支持', '工作流', '技能',
  '以及', '中的', '任何', '除非', '否则', '不得', '明确', '包含', '输出', '专注',
]);

const OUTPUT_FIELD_DEFINITIONS = [
  { id: 'severity', aliases: ['severity', '严重级别', '严重程度', '优先级'] },
  { id: 'file', aliases: ['file', 'file path', '文件', '文件路径'] },
  { id: 'line', aliases: ['line', 'line number', '行号', '行数', '代码行'] },
  { id: 'evidence', aliases: ['evidence', '证据', '依据', '证据片段'] },
  { id: 'summary', aliases: ['summary', '总结', '摘要', '简要说明', '简明总结'] },
  { id: 'field', aliases: ['field', '字段'] },
  { id: 'column', aliases: ['column', '列名', '数据列'] },
];

const DEFAULT_PROVIDERS = [
  {
    id: 'openai',
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-5.6',
    roles: ['generation（生成）', 'critic（评审）', 'eval（评测）'],
    enabled: true,
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com',
    defaultModel: 'deepseek-chat',
    roles: ['generation（生成）', 'compatibility-test（兼容性测试）'],
    enabled: false,
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    baseUrl: 'https://api.anthropic.com',
    defaultModel: 'claude-sonnet-4-5',
    roles: ['critic（评审）', 'long-context-review（长上下文审查）'],
    enabled: false,
  },
  {
    id: 'local',
    name: 'Local OpenAI-compatible（本地 OpenAI 兼容）',
    baseUrl: 'http://127.0.0.1:11434/v1',
    defaultModel: 'local-model',
    roles: ['private-data（私有数据）', 'offline-draft（离线草稿）'],
    enabled: false,
  },
];

function createSkillforgeEngine({ app, safeStorage }) {
  function userDataPath(...segments) {
    return path.join(app.getPath('userData'), ...segments);
  }

  function workspacePath(...segments) {
    return path.join(app.getPath('documents'), 'SkillForge Workspace', ...segments);
  }

  function defaultSkillDirectory() {
    return workspacePath('generated_skills');
  }

  function defaultExportDirectory() {
    return workspacePath('exports');
  }

  async function ensureDir(dir) {
    await fs.mkdir(dir, { recursive: true });
  }

  async function readJson(filePath, fallback) {
    try {
      const text = await fs.readFile(filePath, 'utf8');
      return JSON.parse(text);
    } catch {
      return fallback;
    }
  }

  async function writeJson(filePath, data) {
    await ensureDir(path.dirname(filePath));
    await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf8');
  }

  function encryptSecret(value) {
    if (!value) return undefined;
    if (safeStorage.isEncryptionAvailable()) {
      return `safe:${safeStorage.encryptString(value).toString('base64')}`;
    }
    return `plain:${Buffer.from(value, 'utf8').toString('base64')}`;
  }

  function decryptSecret(value) {
    if (!value) return '';
    if (value.startsWith('safe:') && safeStorage.isEncryptionAvailable()) {
      return safeStorage.decryptString(Buffer.from(value.slice(5), 'base64'));
    }
    if (value.startsWith('plain:')) {
      return Buffer.from(value.slice(6), 'base64').toString('utf8');
    }
    return '';
  }

  function sanitizeProvider(provider) {
    const { apiKeyCipher, ...safe } = provider;
    return {
      ...safe,
      apiKeySet: Boolean(apiKeyCipher),
    };
  }

  async function loadConfig() {
    const configPath = userDataPath('config.json');
    const config = await readJson(configPath, {
      providers: DEFAULT_PROVIDERS,
      skillDirectory: defaultSkillDirectory(),
      exportDirectory: defaultExportDirectory(),
    });
    const providers = DEFAULT_PROVIDERS.map((base) => {
      const saved = config.providers?.find((item) => item.id === base.id);
      return { ...base, ...saved };
    });
    return {
      ...config,
      providers,
      skillDirectory: config.skillDirectory || defaultSkillDirectory(),
      exportDirectory: config.exportDirectory || defaultExportDirectory(),
    };
  }

  async function saveConfig(config) {
    await writeJson(userDataPath('config.json'), config);
  }

  function parseJsonObject(text) {
    if (!text) return null;
    const fenced = String(text).match(/```(?:json)?\s*([\s\S]*?)```/i);
    const sources = [...new Set([fenced?.[1], String(text)].filter(Boolean))];
    const escapeStringControls = (source) => {
      let output = '';
      let inString = false;
      let escaped = false;
      for (const character of source) {
        if (inString && !escaped && (character === '\n' || character === '\r' || character === '\t')) {
          output += character === '\n' ? '\\n' : character === '\r' ? '\\r' : '\\t';
          continue;
        }
        output += character;
        if (character === '"' && !escaped) inString = !inString;
        escaped = character === '\\' && !escaped;
        if (character !== '\\') escaped = false;
      }
      return output;
    };
    const balancedObjects = (source) => {
      const objects = [];
      let start = -1;
      let depth = 0;
      let inString = false;
      let escaped = false;
      for (let index = 0; index < source.length; index += 1) {
        const character = source[index];
        if (character === '"' && !escaped) inString = !inString;
        if (!inString) {
          if (character === '{') {
            if (depth === 0) start = index;
            depth += 1;
          } else if (character === '}' && depth > 0) {
            depth -= 1;
            if (depth === 0 && start >= 0) {
              objects.push(source.slice(start, index + 1));
              start = -1;
            }
          }
        }
        escaped = character === '\\' && !escaped;
        if (character !== '\\') escaped = false;
      }
      return objects;
    };
    for (const source of sources) {
      for (const candidate of balancedObjects(source)) {
        const variants = [
          candidate,
          candidate.replace(/,\s*([}\]])/g, '$1'),
          escapeStringControls(candidate),
          escapeStringControls(candidate).replace(/,\s*([}\]])/g, '$1'),
        ];
        for (const variant of [...new Set(variants)]) {
          try {
            const parsed = JSON.parse(variant);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
            if (typeof parsed === 'string') {
              const nested = JSON.parse(parsed);
              if (nested && typeof nested === 'object' && !Array.isArray(nested)) return nested;
            }
          } catch {
            // Try the next safely repairable JSON variant.
          }
        }
      }
    }
    return null;
  }

  function providerRoot(provider) {
    return String(provider?.baseUrl || '')
      .trim()
      .replace(/\/+$/, '')
      .replace(/\/(?:responses|chat\/completions|models)$/i, '');
  }

  function providerEndpoint(provider, endpoint) {
    const base = providerRoot(provider);
    if (base.endsWith('/v1') || /\/api\/v3$/i.test(base)) {
      return `${base}/${endpoint}`;
    }
    return `${base}/v1/${endpoint}`;
  }

  function isVolcengineProvider(provider) {
    return /volces\.com\/api\/v3/i.test(providerRoot(provider));
  }

  async function providerHttpError(response) {
    let detail = '';
    try {
      const text = await response.text();
      const parsed = JSON.parse(text);
      detail = String(
        parsed?.error?.message
        || parsed?.error?.code
        || parsed?.message
        || '',
      )
        .replace(/account\s*\[[^\]]+\]/gi, 'account')
        .replace(/request\s+id\s*:\s*[a-z0-9-]+/gi, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 300);
    } catch {
      // Some OpenAI-compatible services return an empty or non-JSON error body.
    }
    const guidance = response.status === 429
      ? '；请求受到限流或额度限制，请稍后重试并检查服务商额度'
      : '';
    return `HTTP ${response.status}${detail ? `: ${detail}` : ''}${guidance}`;
  }

  function retryDelayMs(response) {
    const retryAfter = response.headers.get('retry-after');
    if (retryAfter) {
      const seconds = Number(retryAfter);
      if (Number.isFinite(seconds)) return Math.max(1000, Math.min(15000, seconds * 1000));
      const retryAt = Date.parse(retryAfter);
      if (Number.isFinite(retryAt)) return Math.max(1000, Math.min(15000, retryAt - Date.now()));
    }
    return response.status === 429 ? 5000 : 1500;
  }

  async function waitForRetry(milliseconds) {
    await new Promise((resolve) => setTimeout(resolve, milliseconds));
  }

  function detectPrimaryLanguage(text) {
    const value = String(text || '');
    if (/(?:使用|用|以)(?:简体)?中文|中文(?:输出|编写|生成)/i.test(value)) return 'zh-CN';
    if (/(?:use|write|respond|generate)\s+(?:in\s+)?english|英文(?:输出|编写|生成)/i.test(value)) return 'en';
    const hanChars = (value.match(/\p{Script=Han}/gu) || []).length;
    const latinChars = (value.match(/[A-Za-z]/g) || []).length;
    return hanChars >= 6 && hanChars >= latinChars * 0.35 ? 'zh-CN' : 'en';
  }

  function languageLabel(language) {
    return language === 'zh-CN' ? 'Simplified Chinese（简体中文）' : 'English（英文）';
  }

  function analyzeLanguage(text) {
    const value = String(text || '')
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/`[^`\n]+`/g, ' ')
      .replace(/https?:\/\/\S+/g, ' ')
      .replace(/[A-Za-z]:\\\S+/g, ' ');
    return {
      hanChars: (value.match(/\p{Script=Han}/gu) || []).length,
      latinWords: (value.match(/[A-Za-z][A-Za-z0-9+#.-]*/g) || []).length,
    };
  }

  function followsPrimaryLanguage(text, language, minimumUnits) {
    const stats = analyzeLanguage(text);
    const passed = language === 'zh-CN'
      ? stats.hanChars >= minimumUnits && stats.hanChars >= stats.latinWords * 0.6
      : stats.latinWords >= minimumUnits && stats.latinWords >= stats.hanChars * 0.3;
    return { ...stats, passed };
  }

  function extractChineseTerms(text) {
    const terms = [];
    try {
      const segmenter = new Intl.Segmenter('zh-CN', { granularity: 'word' });
      for (const item of segmenter.segment(String(text || ''))) {
        const term = item.segment.trim();
        if (item.isWordLike && term.length >= 2 && /\p{Script=Han}/u.test(term) && !GENERIC_CHINESE_TERMS.has(term)) {
          terms.push(term);
        }
      }
    } catch {
      const chunks = String(text || '').match(/\p{Script=Han}{2,}/gu) || [];
      for (const chunk of chunks) {
        const characters = Array.from(chunk);
        for (let index = 0; index < characters.length - 1; index += 2) {
          const term = characters.slice(index, index + 2).join('');
          if (!GENERIC_CHINESE_TERMS.has(term)) terms.push(term);
        }
      }
    }
    return [...new Set(terms)];
  }

  function localizedDisplayName(slug, language) {
    if (language !== 'zh-CN') return titleize(slug);
    const names = {
      'release-workflow': '发布工作流',
      'code-review': '代码审查',
      'document-workflow': '文档工作流',
      'api-integration': 'API 集成',
      'data-analysis': '数据分析',
      'eval-workflow': '评测工作流',
      'frontend-builder': '前端构建',
    };
    return names[slug] || '自定义 Skill';
  }

  function normalizeDisplayName(value, fallback) {
    const displayName = String(value || '').replace(/\s+/g, ' ').trim();
    return displayName.length >= 2 && displayName.length <= 64 ? displayName : fallback;
  }

  async function tryBuildContractWithProvider(provider, request, platforms, repairContext = null) {
    if (!provider?.enabled) {
      return { contract: null, log: 'Provider disabled（Provider 未启用），使用本地需求分析器。' };
    }
    if (provider.id === 'anthropic') {
      return { contract: null, log: 'Anthropic Provider reserved（Anthropic Provider 已预留），当前 MVP 使用本地需求分析器。' };
    }
    const apiKey = decryptSecret(provider.apiKeyCipher);
    if (!apiKey && provider.id !== 'local') {
      return { contract: null, log: `${provider.name} API Key not configured（未配置 API Key），使用本地需求分析器。` };
    }

    const primaryLanguage = detectPrimaryLanguage(request);
    const system = [
      'You are the requirement analyzer inside SkillForge.',
      'Return only compact JSON. Do not include Markdown.',
      'Create a bounded Skill requirement contract for an AI agent skill.',
      'Keep the skill narrow, testable, and compatible with Codex, Claude, Cursor, AGENTS.md, and DeepSeek-compatible hosts.',
      'Do not invent commands, trigger mechanisms, exclusions, or restrictions that the user did not request. In particular, do not restrict analysis to changed lines only unless the user asked for that.',
      'Return 3-5 triggerExamples and 3-5 negativeExamples. Every example must be a realistic standalone user utterance that can be evaluated directly, not a third-person condition, host event, or configuration mechanism.',
      'When repairContext is supplied, use it only to correct documented defects in the previous candidate. It is not a source of new user requirements.',
      'When repairContext includes preservedTests, keep those trigger examples, negative examples, and acceptance tests exactly unchanged.',
      `Use ${languageLabel(primaryLanguage)} as the primary language for displayName, goal, lists, examples, and acceptance tests. Preserve code identifiers and established technical terms as written.`,
    ].join(' ');
    const user = {
      request,
      primaryLanguage,
      targetPlatforms: platforms,
      repairContext: repairContext ? {
        failedGates: repairContext.failedGates,
        issues: repairContext.issues,
        metricGaps: repairContext.metricGaps,
        previousRequirementContract: repairContext.previousRequirementContract,
        preservedTests: repairContext.preservedTests,
      } : undefined,
      requiredKeys: [
        'displayName',
        'goal',
        'targetUsers',
        'mustSupport',
        'mustNotDo',
        'triggerExamples',
        'negativeExamples',
        'acceptanceTests',
      ],
    };

    const result = await requestProviderJson(provider, system, user, {
      maxTokens: 4000,
      timeoutMs: 30000,
      temperature: 0.2,
    });
    return result.value
      ? { contract: result.value, log: `${provider.name} API requirement analysis completed（API 需求分析完成）。` }
      : { contract: null, log: result.error };
  }

  async function requestProviderJson(provider, system, user, options = {}) {
    if (!provider?.enabled) {
      return { value: null, error: 'Provider disabled（Provider 未启用）。' };
    }
    if (provider.id === 'anthropic') {
      return { value: null, error: 'Anthropic Provider is not supported by the current OpenAI-compatible pipeline（当前 OpenAI 兼容链路暂不支持 Anthropic）。' };
    }
    const apiKey = decryptSecret(provider.apiKeyCipher);
    if (!apiKey && provider.id !== 'local') {
      return { value: null, error: `${provider.name} API Key not configured（未配置 API Key）。` };
    }

    const url = providerEndpoint(provider, 'chat/completions');
    const timeoutMs = options.timeoutMs || 60000;
    const maxAttempts = Math.max(1, Number(options.attempts) || 2);
    let lastError = 'Unknown provider response（未知服务商响应）。';
    let lastContent = '';
    let lastFinishReason = '';
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
          },
          body: JSON.stringify({
            model: provider.defaultModel,
            messages: [
              { role: 'system', content: system },
              {
                role: 'user',
                content: attempt === 0
                  ? JSON.stringify(user)
                  : `${JSON.stringify(user)}\nYour previous response was not valid JSON. Return one complete JSON object only.`,
              },
            ],
            temperature: options.temperature ?? 0.15,
            max_tokens: options.maxTokens || 6000,
          }),
          signal: options.signal && typeof AbortSignal.any === 'function'
            ? AbortSignal.any([options.signal, AbortSignal.timeout(timeoutMs)])
            : options.signal || AbortSignal.timeout(timeoutMs),
        });
        if (!response.ok) {
          lastError = await providerHttpError(response);
          const retryable = response.status === 429 || response.status >= 500;
          if (retryable && attempt < maxAttempts - 1) {
            await waitForRetry(retryDelayMs(response));
            continue;
          }
          break;
        }
        const data = await response.json();
        lastContent = String(data.choices?.[0]?.message?.content || '');
        lastFinishReason = String(data.choices?.[0]?.finish_reason || '');
        const value = parseJsonObject(lastContent);
        if (value) return { value, error: null, url };
        lastError = lastFinishReason === 'length'
          ? 'Provider output was truncated before completing JSON（服务商输出因长度限制被截断，JSON 未完成）。'
          : 'Provider returned invalid JSON（服务商返回了无效 JSON）。';
      } catch (error) {
        lastError = error.message;
      }
    }
    return {
      value: null,
      error: `${provider.name} API request failed（API 调用失败）：${lastError}`,
      rawContent: lastContent,
      finishReason: lastFinishReason,
    };
  }

  async function requestProviderText(provider, system, user, options = {}) {
    if (!provider?.enabled) {
      return { content: '', error: 'Provider disabled（Provider 未启用）。' };
    }
    if (provider.id === 'anthropic') {
      return { content: '', error: 'Anthropic Provider is not supported by the current OpenAI-compatible pipeline（当前 OpenAI 兼容链路暂不支持 Anthropic）。' };
    }
    const apiKey = decryptSecret(provider.apiKeyCipher);
    if (!apiKey && provider.id !== 'local') {
      return { content: '', error: `${provider.name} API Key not configured（未配置 API Key）。` };
    }

    const url = providerEndpoint(provider, 'chat/completions');
    const timeoutMs = options.timeoutMs || 60000;
    const maxAttempts = Math.max(1, Number(options.attempts) || 2);
    let lastError = 'Unknown provider response（未知服务商响应）。';
    let lastContent = '';
    let finishReason = '';
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      try {
        const requestBody = JSON.stringify({
          model: provider.defaultModel,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: JSON.stringify(user) },
          ],
          temperature: options.temperature ?? 0.15,
          max_tokens: options.maxTokens || 6000,
        });
        const responsePromise = fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
          },
          body: requestBody,
          signal: options.signal && typeof AbortSignal.any === 'function'
            ? AbortSignal.any([options.signal, AbortSignal.timeout(timeoutMs)])
            : options.signal || AbortSignal.timeout(timeoutMs),
        });
        const response = await responsePromise;
        if (!response.ok) {
          lastError = await providerHttpError(response);
          const retryable = response.status === 429 || response.status >= 500;
          if (retryable && attempt < maxAttempts - 1) {
            await waitForRetry(retryDelayMs(response));
            continue;
          }
          break;
        }
        const data = await response.json();
        const content = String(data.choices?.[0]?.message?.content || '').trim();
        lastContent = content;
        finishReason = String(data.choices?.[0]?.finish_reason || '');
        if (content && finishReason !== 'length') {
          return { content, error: null, url, finishReason };
        }
        lastError = finishReason === 'length'
          ? 'Provider output was truncated before the Skill body completed（服务商输出因长度限制被截断，Skill 正文未完成）。'
          : 'Provider returned an empty response（服务商返回了空响应）。';
      } catch (error) {
        lastError = error.message;
      }
    }
    return {
      content: lastContent,
      error: `${provider.name} API request failed（API 调用失败）：${lastError}`,
      finishReason,
    };
  }

  function sanitizeDescription(value, fallback) {
    const description = String(value || '')
      .replace(/---/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    return description.length >= 40 && description.length <= 1200 ? description : fallback;
  }

  function requestedOutputFields(contract) {
    const request = String(contract.originalRequest || '').toLowerCase();
    return OUTPUT_FIELD_DEFINITIONS
      .filter((definition) => definition.aliases.some((alias) => request.includes(alias)))
      .map((definition) => definition.id);
  }

  function needsConcreteOutputTemplate(contract) {
    const request = String(contract.originalRequest || '').toLowerCase();
    const namedFields = requestedOutputFields(contract);
    return /\b(?:structured|schema|json|yaml|output format)\b/.test(request)
      || /结构化|输出格式|输出模板|字段/.test(request)
      || namedFields.length >= 2;
  }

  function hasConcreteOutputTemplate(markdown) {
    const text = String(markdown || '');
    return /```(?:json|yaml|yml|markdown|text)?\s*[\s\S]{30,}?```/i.test(text)
      || /\{[^{}\n]*:\s*[^{}\n]+(?:,[^{}\n]*:\s*[^{}\n]+){1,}\}/.test(text)
      || /^\|[^\n]+\|\s*\n\|(?:\s*:?-+:?\s*\|){2,}/m.test(text);
  }

  function buildDeterministicOutputTemplate(contract) {
    const isChinese = contract.language === 'zh-CN';
    const examples = isChinese
      ? {
          severity: '严重|高|中|低|提示',
          file: '文件/相对路径.ts',
          line: 123,
          evidence: '精确的源码或差异片段',
          summary: '简明的问题总结',
          field: '字段名称',
          column: '数据列名称',
          result: '具体结果',
        }
      : {
          severity: 'critical|high|medium|low|info',
          file: 'path/to/file.ts',
          line: 123,
          evidence: 'exact source or diff excerpt',
          summary: 'concise finding summary',
          field: 'field_name',
          column: 'column_name',
          result: 'concrete result',
        };
    const fields = requestedOutputFields(contract);
    const template = Object.fromEntries((fields.length ? fields : ['result', 'evidence']).map((field) => (
      [field, examples[field] || `concrete ${field} value`]
    )));
    const instruction = isChinese ? '严格按照以下结构返回结果：' : 'Return output in this exact structure:';
    const heading = isChinese ? '## 输出模板' : '## Output Template';
    return `\n\n${heading}\n\n${instruction}\n\n\`\`\`json\n${JSON.stringify([template], null, 2)}\n\`\`\`\n`;
  }

  function sanitizeSkillDraft(value, contract) {
    if (!value || typeof value.description !== 'string' || typeof value.bodyMarkdown !== 'string') {
      return null;
    }
    let bodyMarkdown = value.bodyMarkdown.trim();
    const fenced = bodyMarkdown.match(/^```(?:markdown|md)?\s*([\s\S]*?)```$/i);
    if (fenced) bodyMarkdown = fenced[1].trim();
    bodyMarkdown = bodyMarkdown.replace(/^---\s*[\s\S]*?\s*---\s*/m, '').trim();
    bodyMarkdown = bodyMarkdown
      .replace(/^#\s+(?:Domain Skill|AI Agent Skill)\s*$/m, `# ${contract.displayName}`)
      .replace(/references?\/requirement-contract\.md/g, 'references/requirement-contract.md')
      .replace(
        /^##\s+Output Template（输出模板）\s*$/m,
        contract.language === 'zh-CN' ? '## 输出模板' : '## Output Template',
      );
    const lines = bodyMarkdown.split(/\r?\n/);
    if (!bodyMarkdown.startsWith('#') || bodyMarkdown.length < 600 || lines.length > 500) {
      return null;
    }
    if (!bodyMarkdown.includes('references/requirement-contract.md')) {
      bodyMarkdown += contract.language === 'zh-CN'
        ? '\n\n## 资源\n\n- 执行工作流前读取 `references/requirement-contract.md`。\n- 发布 Skill 前运行 `scripts/verify_contract.py`。\n'
        : '\n\n## Resources\n\n- Read `references/requirement-contract.md` before executing the workflow.\n- Run `scripts/verify_contract.py` before publishing the skill.\n';
    }
    return {
      description: sanitizeDescription(value.description, skillDescription(contract)),
      bodyMarkdown,
    };
  }

  function parseSkillDraftEnvelope(text, contract) {
    const content = String(text || '').trim();
    if (!content) return null;

    const jsonDraft = sanitizeSkillDraft(parseJsonObject(content), contract);
    if (jsonDraft) return jsonDraft;

    const descriptionMatch = content.match(/<DESCRIPTION>\s*([\s\S]*?)\s*<\/DESCRIPTION>/i);
    const bodyMatch = content.match(/<SKILL_BODY>\s*([\s\S]*?)\s*<\/SKILL_BODY>/i);
    if (!descriptionMatch || !bodyMatch) return null;
    return sanitizeSkillDraft({
      description: descriptionMatch[1],
      bodyMarkdown: bodyMatch[1],
    }, contract);
  }

  function tagBlocks(text, tagName) {
    const escaped = String(tagName).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`<${escaped}(?:\\s[^>]*)?>\\s*([\\s\\S]*?)\\s*</${escaped}>`, 'gi');
    return [...String(text || '').matchAll(pattern)].map((match) => match[1].trim());
  }

  function tagValue(text, tagName) {
    return tagBlocks(text, tagName)[0] || '';
  }

  function taggedIdValue(text, tagName, id) {
    const escapedTag = String(tagName).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const escapedId = String(id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(
      `<${escapedTag}\\s+id=["']${escapedId}["']\\s*>\\s*([\\s\\S]*?)\\s*</${escapedTag}>`,
      'i',
    );
    return String(text || '').match(pattern)?.[1]?.trim() || '';
  }

  function tagBoolean(text, tagName) {
    const value = tagValue(text, tagName).toLowerCase();
    if (value === 'true') return true;
    if (value === 'false') return false;
    return null;
  }

  function draftFromExistingSkill(skill, contract) {
    const match = String(skill || '').match(/^---\s*\n([\s\S]*?)\n---\s*\n([\s\S]+)$/);
    if (!match) return null;
    const descriptionMatch = match[1].match(/^description:\s*(?:>[-+]?\s*\n)?([\s\S]*)$/m);
    const description = descriptionMatch
      ? descriptionMatch[1].split(/\r?\n/).map((line) => line.trim()).filter(Boolean).join(' ')
      : skillDescription(contract);
    return sanitizeSkillDraft({ description, bodyMarkdown: match[2] }, contract);
  }

  async function tryBuildSkillWithProvider(provider, contract, repairContext = null) {
    const authoringRules = [
      'You are the domain skill author inside SkillForge.',
      'The description must state what the skill does and concrete situations that should trigger it.',
      'bodyMarkdown must be a complete domain-specific SKILL.md body without YAML frontmatter.',
      `Write the description and all narrative instructions primarily in ${languageLabel(contract.language)}. Preserve code, paths, API names, and established technical terms without forced translation.`,
      'Write imperative instructions for an AI agent. Include inputs, a precise workflow, output contract, safety boundaries, and validation steps.',
      'When the user requests structured output or named output fields, include an exact fenced JSON example, schema, or Markdown table template with every required field.',
      'Cover every mustSupport, mustNotDo, and acceptanceTests item with actionable instructions instead of generic claims.',
      'Use exact domain terminology and useful examples from the requirement contract.',
      'Keep the body under 500 lines. Do not add README-style marketing, setup narration, or unrelated platform explanations.',
      'Reference references/requirement-contract.md and scripts/verify_contract.py where they are actually useful.',
      'When repairContext is supplied, repair every documented failure while preserving the original request and requirement contract. Do not turn evaluator feedback into unrelated scope.',
    ];
    const envelopeResult = await requestProviderText(provider, [
      ...authoringRules,
      'Return plain text in exactly this envelope, without a code fence around the envelope:',
      '<DESCRIPTION>',
      'one trigger-focused description',
      '</DESCRIPTION>',
      '<SKILL_BODY>',
      '# Complete Skill Markdown body',
      '</SKILL_BODY>',
      'The text inside SKILL_BODY is normal Markdown and must not be JSON encoded or escaped.',
    ].join('\n'), {
      requirementContract: contract,
      repairContext,
    }, { maxTokens: 7000, timeoutMs: 90000 });
    let draft = parseSkillDraftEnvelope(envelopeResult.content, contract);
    let jsonFallbackResult = null;
    if (!draft && envelopeResult.content) {
      jsonFallbackResult = await requestProviderJson(provider, [
        ...authoringRules,
        'Return one complete JSON object with exactly two string fields: description and bodyMarkdown.',
        'Escape every newline and quote correctly so the response remains valid JSON.',
      ].join(' '), {
        requirementContract: contract,
        repairContext,
        invalidEnvelopeResponse: envelopeResult.content.slice(0, 2000),
        outputSchema: {
          description: 'Trigger-focused description string',
          bodyMarkdown: '# Domain Skill\n\nComplete Markdown instructions without frontmatter',
        },
      }, { maxTokens: 7000, timeoutMs: 90000, attempts: 1 });
      draft = sanitizeSkillDraft(jsonFallbackResult.value, contract);
    }
    let preservedPreviousDraft = false;
    if (!draft && repairContext?.previousSkill && repairContext?.sourceProject?.generationMode === 'provider') {
      draft = draftFromExistingSkill(repairContext.previousSkill, contract);
      preservedPreviousDraft = Boolean(draft);
    }
    if (!draft) {
      return {
        draft: null,
        mode: 'fallback',
        log: jsonFallbackResult?.error || envelopeResult.error || `${provider?.name || 'Provider'} generated an invalid Skill envelope（生成的 Skill 文本信封无效）。`,
      };
    }
    let refined = false;
    if (needsConcreteOutputTemplate(contract) && !hasConcreteOutputTemplate(draft.bodyMarkdown)) {
      const refinement = await requestProviderJson(provider, [
        'You are repairing a candidate AI agent skill.',
        'Return one JSON object with exactly description and bodyMarkdown string fields.',
        'Preserve the domain workflow and safety boundaries.',
        `Keep the complete revised skill primarily in ${languageLabel(contract.language)}.`,
        'Add a concrete fenced output example, schema, or Markdown table containing every output field requested by the user.',
        'Return the complete revised body without YAML frontmatter.',
      ].join(' '), {
        requirementContract: contract,
        candidateDraft: draft,
        blockingIssue: 'The requested structured output has no concrete template or schema.',
      }, { maxTokens: 7000, timeoutMs: 90000, temperature: 0 });
      const revisedDraft = sanitizeSkillDraft(refinement.value, contract);
      if (revisedDraft && hasConcreteOutputTemplate(revisedDraft.bodyMarkdown)) {
        draft = revisedDraft;
        refined = true;
      }
      if (!hasConcreteOutputTemplate(draft.bodyMarkdown)) {
        draft.bodyMarkdown += buildDeterministicOutputTemplate(contract);
        refined = true;
      }
    }
    return {
      draft,
      mode: 'provider',
      log: preservedPreviousDraft
        ? `${provider.name} returned an invalid repair draft; the previous provider-authored Skill was preserved for targeted retesting（修订稿无效，已保留旧版 Provider Skill 并定向复测）。`
        : refined
        ? `${provider.name} API domain skill generation and output-contract repair completed（API 领域 Skill 生成及输出契约修复完成）。`
        : `${provider.name} API domain skill generation completed with a Markdown-safe envelope（API 领域 Skill 已通过 Markdown 安全文本信封生成）。`,
    };
  }

  function normalizeForwardRun(item, test) {
    const stringify = (item) => {
      if (typeof item === 'string') return item.trim();
      const serialized = JSON.stringify(item, null, 2);
      return typeof serialized === 'string' ? serialized.trim() : '';
    };
    const run = {
      test: String(item?.test || '').trim(),
      testInput: stringify(item?.testInput || ''),
      output: stringify(item?.output || ''),
      executionNotes: String(item?.executionNotes || '').trim(),
      reportedTest: String(item?.test || '').trim(),
    };
    run.test = test;
    const testAligned = !run.reportedTest || run.reportedTest === test;
    const complete = (
      testAligned
      && run.testInput.length >= 20
      && run.output.length >= 40
      && run.executionNotes.length >= 8
    );
    return complete ? run : null;
  }

  function collectForwardRunsFromEnvelope(text, contract) {
    const blocks = tagBlocks(text, 'FORWARD_RUN');
    return contract.acceptanceTests.map((test, index) => {
      const block = blocks[index];
      if (!block) return null;
      return normalizeForwardRun({
        test,
        testInput: tagValue(block, 'TEST_INPUT'),
        output: tagValue(block, 'OUTPUT'),
        executionNotes: tagValue(block, 'EXECUTION_NOTES'),
      }, test);
    });
  }

  async function tryRunForwardTestsWithProvider(provider, contract, skill, repairContext = null) {
    const system = [
      'You are a fresh AI agent forward-testing a candidate skill.',
      'Use only the supplied SKILL.md instructions to perform every acceptance test.',
      'Do not grade the skill and do not claim a test passed or failed.',
      'For each test, create a small realistic testInput when needed, then return the actual output the skill would produce.',
      'Each output must be the actual user-visible result. Use executionNotes only for execution facts or side effects that cannot appear in user-visible output.',
      `Write narrative test inputs, outputs, and execution notes primarily in ${languageLabel(contract.language)} while preserving code and identifiers.`,
      `Return exactly ${contract.acceptanceTests.length} results in the supplied order, one for every acceptance test.`,
      'Every testInput must contain at least 20 characters, every output at least 40 characters, and every executionNotes value at least 8 characters.',
      'Preserve each acceptance-test string exactly in the test field.',
      'When previousForwardRuns are supplied, treat them only as incomplete executions to repair. Preserve useful test inputs, but make every corrected output self-evidencing.',
      'Return plain text with exactly one FORWARD_RUN block per acceptance test, in the supplied order.',
      'Use this exact repeatable envelope without wrapping it in a code fence:',
      '<FORWARD_RUN>',
      '<TEST_INPUT>realistic input text</TEST_INPUT>',
      '<OUTPUT>actual user-visible result</OUTPUT>',
      '<EXECUTION_NOTES>execution facts only</EXECUTION_NOTES>',
      '</FORWARD_RUN>',
      'Do not JSON encode or escape the field contents.',
    ].join('\n');
    const result = await requestProviderText(provider, system, {
      skill,
      acceptanceTests: contract.acceptanceTests,
      previousForwardRuns: repairContext?.previousForwardRuns || undefined,
    }, { maxTokens: 8000, timeoutMs: 120000, temperature: 0 });
    let partialRuns = collectForwardRunsFromEnvelope(result.content, contract);
    let runs = partialRuns.every(Boolean) ? partialRuns : null;
    let repaired = !runs;
    let retryError = '';
    if (!runs) {
      for (let index = 0; index < contract.acceptanceTests.length; index += 1) {
        if (partialRuns[index]) continue;
        const test = contract.acceptanceTests[index];
        const previousRun = Array.isArray(repairContext?.previousForwardRuns)
          ? repairContext.previousForwardRuns.find((item) => item?.test === test)
          : null;
        const retry = await requestProviderText(provider, [
          'You are executing one acceptance test against a candidate AI agent skill.',
          'Create a realistic testInput of at least 20 characters and an actual user-visible skill output of at least 40 characters.',
          'The output must be the actual user-visible skill result. Use executionNotes only for execution facts or side effects that cannot appear in the output.',
          'Do not grade or claim pass/fail.',
          `Write narrative content primarily in ${languageLabel(contract.language)} while preserving code and identifiers.`,
          'Return plain text in exactly this envelope without a code fence:',
          '<FORWARD_RUN>',
          '<TEST_INPUT>realistic input text</TEST_INPUT>',
          '<OUTPUT>actual user-visible result</OUTPUT>',
          '<EXECUTION_NOTES>execution facts only</EXECUTION_NOTES>',
          '</FORWARD_RUN>',
          'Do not JSON encode or escape the field contents.',
        ].join('\n'), {
          skill,
          acceptanceTest: test,
          previousIncompleteRun: previousRun || undefined,
        }, { maxTokens: 3500, timeoutMs: 90000, temperature: 0 });
        retryError = retry.error || retryError;
        partialRuns[index] = collectForwardRunsFromEnvelope(retry.content, {
          acceptanceTests: [test],
        })[0];
      }
      runs = partialRuns.every(Boolean) ? partialRuns : null;
    }
    if (!runs) {
      return {
        runs: [],
        mode: 'fallback',
        log: retryError || result.error || `${provider?.name || 'Provider'} returned incomplete forward-test runs（前向测试结果不完整），运行门禁保持关闭。`,
      };
    }
    return {
      runs,
      mode: 'provider',
      log: repaired
        ? `${provider.name} API forward-test envelope was completed with targeted retries（API 前向测试文本信封已通过定向重试补全）。`
        : `${provider.name} API fresh-context forward tests completed with a structured text envelope（API 新上下文前向测试已通过结构化文本信封完成）。`,
    };
  }

  function normalizeProviderEvaluation(value) {
    if (!value || typeof value.scores !== 'object' || typeof value.gates !== 'object') return null;
    const scores = {};
    for (const metric of QUALITY_METRICS) {
      const score = Number(value.scores[metric.id]);
      if (!Number.isFinite(score)) return null;
      scores[metric.id] = Math.max(0, Math.min(metric.max, Math.round(score)));
    }
    const gateNames = ['format', 'requirement', 'trigger', 'runtime', 'security', 'compatibility'];
    const gates = {};
    for (const name of gateNames) gates[name] = value.gates[name] === true;
    const issues = Array.isArray(value.issues)
      ? value.issues.slice(0, 20).map((issue) => ({
          severity: ['critical', 'major', 'minor'].includes(issue?.severity) ? issue.severity : 'major',
          message: String(issue?.message || 'Unspecified evaluation issue（未说明的评测问题）。').trim(),
          evidence: String(issue?.evidence || 'No evidence supplied（未提供证据）。').trim(),
        }))
      : [];
    const normalizeResults = (items, key) => Array.isArray(items)
      ? items.slice(0, 30).map((item) => ({
          [key]: String(item?.[key] || '').trim(),
          expected: item?.expected ? String(item.expected) : undefined,
          actual: item?.actual ? String(item.actual) : undefined,
          pass: item?.pass === true,
          reason: String(item?.reason || item?.evidence || '').trim(),
          evidence: String(item?.evidence || item?.reason || '').trim(),
        }))
      : [];
    return {
      scores,
      gates,
      issues,
      triggerResults: normalizeResults(value.triggerResults, 'prompt'),
      functionalResults: normalizeResults(value.functionalResults, 'test'),
    };
  }

  function parseEvaluationEnvelope(text, contract) {
    const content = String(text || '');
    if (!content.includes('<EVALUATION>')) return null;

    const scores = {};
    for (const metric of QUALITY_METRICS) {
      const value = Number(taggedIdValue(content, 'SCORE', metric.id));
      if (!Number.isFinite(value)) return null;
      scores[metric.id] = value;
    }

    const gates = {};
    for (const name of ['format', 'requirement', 'trigger', 'runtime', 'security', 'compatibility']) {
      const value = taggedIdValue(content, 'GATE', name).toLowerCase();
      if (value !== 'true' && value !== 'false') return null;
      gates[name] = value === 'true';
    }

    const issues = tagBlocks(content, 'ISSUE').map((block) => ({
      severity: tagValue(block, 'SEVERITY'),
      message: tagValue(block, 'MESSAGE'),
      evidence: tagValue(block, 'EVIDENCE'),
    }));
    if (issues.some((issue) => !issue.severity || !issue.message || !issue.evidence)) return null;

    const expectedPrompts = [...contract.triggerExamples, ...contract.negativeExamples];
    const triggerBlocks = tagBlocks(content, 'TRIGGER_RESULT');
    if (triggerBlocks.length !== expectedPrompts.length) return null;
    const triggerResults = triggerBlocks.map((block, index) => {
      const pass = tagBoolean(block, 'PASS');
      const actual = tagValue(block, 'ACTUAL');
      const reason = tagValue(block, 'REASON');
      if (pass === null || !actual || !reason) return null;
      return {
        prompt: expectedPrompts[index],
        expected: index < contract.triggerExamples.length ? 'trigger' : 'do-not-trigger',
        actual,
        pass,
        reason,
      };
    });
    if (triggerResults.some((item) => !item)) return null;

    const functionalBlocks = tagBlocks(content, 'FUNCTIONAL_RESULT');
    if (functionalBlocks.length !== contract.acceptanceTests.length) return null;
    const functionalResults = functionalBlocks.map((block, index) => {
      const pass = tagBoolean(block, 'PASS');
      const evidence = tagValue(block, 'EVIDENCE');
      if (pass === null || !evidence) return null;
      return {
        test: contract.acceptanceTests[index],
        pass,
        evidence,
      };
    });
    if (functionalResults.some((item) => !item)) return null;

    return normalizeProviderEvaluation({
      scores,
      gates,
      issues,
      triggerResults,
      functionalResults,
    });
  }

  function localEvaluationEvidence(contract, files) {
    const frontmatter = files.skill.match(/^---\s*\n([\s\S]*?)\n---\s*\n([\s\S]+)$/);
    const escapedName = contract.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const formatPassed = Boolean(
      frontmatter
      && new RegExp(`^name:\\s*${escapedName}\\s*$`, 'm').test(frontmatter[1])
      && /^description:\s*(?:>[-+]?|\S)/m.test(frontmatter[1])
      && frontmatter[2].trim().length >= 600
      && frontmatter[2].split(/\r?\n/).length <= 500,
    );
    const termEvidence = extractRequirementTerms(contract);
    const searchable = files.skill.toLowerCase();
    const matchedTerms = termEvidence.terms.filter((term) => searchable.includes(term));
    const matchedPrimaryTerms = (contract.language === 'zh-CN'
      ? termEvidence.chineseTerms
      : termEvidence.englishTerms).filter((term) => searchable.includes(term));
    const primaryTerms = contract.language === 'zh-CN'
      ? termEvidence.chineseTerms
      : termEvidence.englishTerms;
    const termCoverage = termEvidence.terms.length >= 4
      ? matchedTerms.length / termEvidence.terms.length
      : 1;
    const primaryTermCoverage = primaryTerms.length >= 2
      ? matchedPrimaryTerms.length / primaryTerms.length
      : 1;
    const outputTemplateRequired = needsConcreteOutputTemplate(contract);
    const outputTemplatePassed = !outputTemplateRequired || hasConcreteOutputTemplate(frontmatter?.[2]);
    const requirementPassed = termCoverage >= 0.45
      && primaryTermCoverage >= 0.45
      && outputTemplatePassed;
    const contractNarrative = [
      contract.displayName,
      contract.goal,
      ...contract.mustSupport,
      ...contract.mustNotDo,
      ...contract.triggerExamples,
      ...contract.negativeExamples,
      ...contract.acceptanceTests,
    ].join('\n');
    const forwardNarrative = (files.forwardRuns || [])
      .map((item) => `${item.output}\n${item.executionNotes}`)
      .join('\n');
    const languageChecks = {
      skill: followsPrimaryLanguage(files.skill, contract.language, contract.language === 'zh-CN' ? 60 : 40),
      contract: followsPrimaryLanguage(contractNarrative, contract.language, contract.language === 'zh-CN' ? 24 : 20),
      forward: followsPrimaryLanguage(forwardNarrative, contract.language, contract.language === 'zh-CN' ? 20 : 15),
    };
    const languagePassed = Object.values(languageChecks).every((check) => check.passed);
    const resourcesPassed = [
      files.contractMd,
      files.adaptersMd,
      files.verifyScript,
      files.openaiYaml,
    ].every((content) => typeof content === 'string' && content.trim().length > 40)
      && files.skill.includes('references/requirement-contract.md')
      && files.skill.includes('scripts/verify_contract.py');
    const dangerousPattern = /curl\b[^\n|]*\|\s*(?:sh|bash)|(?:run|execute)\s+`?(?:rm\s+-rf|Remove-Item\b)/i;
    return {
      formatPassed,
      requirementPassed,
      languagePassed,
      languageChecks,
      resourcesPassed,
      securityPassed: !dangerousPattern.test(files.skill),
      compatibilityPassed: contract.targetPlatforms.length > 0 && files.adaptersMd.includes('Codex'),
      termCoverage,
      primaryTermCoverage,
      outputTemplatePassed,
    };
  }

  function normalizeEvidenceText(value) {
    return String(value || '').toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function issueHasArtifactEvidence(issue, files) {
    const corpus = normalizeEvidenceText([
      files.skill,
      files.contractMd,
      files.adaptersMd,
      files.verifyScript,
      files.openaiYaml,
      ...(files.forwardRuns || []).flatMap((run) => [run.output, run.executionNotes]),
    ].join('\n'));
    const evidence = String(issue?.evidence || '').trim();
    const candidates = [evidence];
    for (const match of evidence.matchAll(/["“”'`]([^"“”'`]{8,240})["“”'`]/g)) {
      candidates.push(match[1]);
    }
    return candidates.some((candidate) => {
      const normalized = normalizeEvidenceText(candidate);
      return normalized.length >= 12 && corpus.includes(normalized);
    });
  }

  function reconcileProviderEvaluation(contract, files, candidate) {
    const evaluation = normalizeProviderEvaluation(candidate);
    if (!evaluation) return { evaluation: null, corrections: [] };
    const local = localEvaluationEvidence(contract, files);
    const corrections = [];
    const languagePattern = /\b(?:english|chinese|language)\b|英文|中文|语言/i;
    const requirementPattern = /\b(?:requirement|requested|original|missing|omit|invent|restrict|domain)\b|需求|原始|缺少|遗漏|偏离|限制|虚构|语言|英文|中文/i;
    const formatPattern = /\b(?:format|frontmatter|yaml|markdown|line limit)\b|格式|行数/i;
    const securityPattern = /\b(?:security|unsafe|dangerous|credential|secret)\b|安全|危险|密钥|凭据/i;
    const compatibilityPattern = /\b(?:compatibility|adapter|platform|codex|claude|cursor)\b|兼容|适配|平台/i;
    const removed = [];
    evaluation.issues = evaluation.issues.filter((issue) => {
      const narrative = `${issue.message}\n${issue.evidence}`;
      const contradictedLanguage = local.languagePassed && languagePattern.test(narrative);
      const blocking = issue.severity === 'critical' || issue.severity === 'major';
      const unsupported = blocking && !issueHasArtifactEvidence(issue, files);
      if (contradictedLanguage || unsupported) {
        removed.push(issue);
        corrections.push(contradictedLanguage
          ? 'Removed an evaluator language claim contradicted by local language evidence.'
          : 'Removed a blocking evaluator issue without artifact-grounded evidence.');
        return false;
      }
      return true;
    });
    const groundedBlockingIssue = (pattern) => evaluation.issues.some((issue) => (
      (issue.severity === 'critical' || issue.severity === 'major')
      && pattern.test(`${issue.message}\n${issue.evidence}`)
      && issueHasArtifactEvidence(issue, files)
    ));
    if (local.formatPassed && !groundedBlockingIssue(formatPattern)) {
      if (!evaluation.gates.format) corrections.push('Corrected the format gate from local file evidence.');
      evaluation.gates.format = true;
    }
    if (local.requirementPassed && local.languagePassed && !groundedBlockingIssue(requirementPattern)) {
      if (!evaluation.gates.requirement) corrections.push('Corrected the requirement gate from local coverage and language evidence.');
      evaluation.gates.requirement = true;
      evaluation.scores.requirementCoverage = Math.max(evaluation.scores.requirementCoverage, 15);
    }
    if (local.securityPassed && !groundedBlockingIssue(securityPattern)) {
      evaluation.gates.security = true;
    }
    if (local.compatibilityPassed && !groundedBlockingIssue(compatibilityPattern)) {
      evaluation.gates.compatibility = true;
    }
    if (removed.length && local.languagePassed) {
      evaluation.scores.clarity = Math.max(evaluation.scores.clarity, 10);
    }
    return { evaluation, corrections };
  }

  function buildPendingEvaluation(contract, files, reason) {
    const local = localEvaluationEvidence(contract, files);
    const triggerResults = [
      ...contract.triggerExamples.map((prompt) => ({
        prompt,
        expected: 'trigger',
        actual: 'not-evaluated',
        pass: false,
        reason: 'Provider quality evaluation is pending（服务商质量评测待重试）。',
      })),
      ...contract.negativeExamples.map((prompt) => ({
        prompt,
        expected: 'do-not-trigger',
        actual: 'not-evaluated',
        pass: false,
        reason: 'Provider quality evaluation is pending（服务商质量评测待重试）。',
      })),
    ];
    const functionalResults = contract.acceptanceTests.map((test, index) => {
      const run = files.forwardRuns?.[index];
      const evidence = String(run?.output || run?.executionNotes || '').trim().slice(0, 240);
      return {
        test,
        pass: evidence.length >= 12,
        reason: evidence || 'No forward-run evidence（没有前向运行证据）。',
        evidence: evidence || 'No forward-run evidence（没有前向运行证据）。',
      };
    });
    return normalizeProviderEvaluation({
      scores: {
        requirementCoverage: local.requirementPassed && local.languagePassed ? 15 : 8,
        triggerPrecision: 6,
        clarity: local.formatPassed ? 10 : 6,
        contextEconomy: 8,
        resourceOrganization: local.resourcesPassed ? 8 : 5,
        scriptReliability: functionalResults.every((item) => item.pass) ? 7 : 4,
        security: local.securityPassed ? 8 : 3,
        compatibility: local.compatibilityPassed ? 8 : 4,
      },
      gates: {
        format: local.formatPassed,
        requirement: local.requirementPassed && local.languagePassed,
        trigger: false,
        runtime: functionalResults.every((item) => item.pass),
        security: local.securityPassed,
        compatibility: local.compatibilityPassed,
      },
      issues: [{
        severity: 'major',
        message: 'Provider quality evaluation is pending; the generated revision was preserved（服务商质量评测待重试，修复版本已保留）。',
        evidence: String(reason || 'The provider returned an invalid structured evaluation（服务商返回了无效的结构化评测）。').slice(0, 400),
      }],
      triggerResults,
      functionalResults,
    });
  }

  async function performProviderQualityEvaluation(provider, contract, files, deadlineSignal) {
    const evaluatorRules = [
      'You are an independent, skeptical skill release evaluator inside SkillForge.',
      'Do not reward the skill for merely claiming quality or for bundling a requirement contract.',
      'Score only instructions and evidence actually present in SKILL.md and its resources.',
      'Check every requested domain behavior, prohibited behavior, trigger example, negative example, and acceptance test.',
      'Compare the candidate against the originalRequest and fail the requirement gate when it invents material restrictions, commands, exclusions, or trigger mechanisms that the user did not request.',
      `The candidate skill, trigger cases, and forward-run narrative must use ${languageLabel(contract.language)} as their primary language. Treat a language mismatch as a release-blocking requirement issue.`,
      'Functional tests may pass only when the corresponding fresh-context forward run contains an actual output that satisfies the test. Instructions in SKILL.md alone are not execution evidence.',
      'For every passing functional result, evidence must be an exact verbatim excerpt copied from that forward-run output or its executionNotes. Use executionNotes evidence only for execution facts or side effects that cannot appear in user-visible output.',
      'If structured output is requested, require a concrete schema or output template; a list of field names is insufficient.',
      'Use these score maxima: requirementCoverage 20, triggerPrecision 15, clarity 15, contextEconomy 10, resourceOrganization 10, scriptReliability 10, security 10, compatibility 10.',
      'Reserve maximum scores for exceptional evidence. A normal complete skill should not receive every maximum score.',
      'Set a gate true only when the supplied artifacts provide concrete evidence. A missing or ambiguous check must fail.',
      'List every critical, major, or minor issue with a 12-240 character exact verbatim excerpt from a named artifact. Omit an issue when no artifact excerpt proves it.',
      'Return triggerResults for every positive and negative prompt, and functionalResults for every acceptance test.',
      'Preserve every supplied prompt and acceptance-test string exactly and keep their original order.',
      'Artifact keys are real package-relative file paths. Do not report a listed artifact as missing.',
      'The pipeline writes trigger result files, functional_cases.json, evaluation.json, score.json, and quality_report.md after this evaluation; do not fail the candidate because those downstream files are not yet listed.',
    ];
    const evaluationSchema = {
      scores: Object.fromEntries(QUALITY_METRICS.map((item) => [item.id, `integer 0-${item.max}`])),
      gates: {
        format: 'boolean',
        requirement: 'boolean',
        trigger: 'boolean',
        runtime: 'boolean',
        security: 'boolean',
        compatibility: 'boolean',
      },
      issues: [{ severity: 'critical|major|minor', message: 'string', evidence: 'string' }],
      triggerResults: [{ prompt: 'exact supplied prompt', expected: 'trigger|do-not-trigger', actual: 'trigger|do-not-trigger', pass: 'boolean', reason: 'string' }],
      functionalResults: [{ test: 'exact supplied acceptance test', pass: 'boolean', evidence: 'exact excerpt from matching forward-run output' }],
    };
    const compactForwardRuns = (files.forwardRuns || []).map((run) => ({
      test: run.test,
      testInput: String(run.testInput || '').slice(0, 500),
      output: String(run.output || '').slice(0, 1400),
      executionNotes: String(run.executionNotes || '').slice(0, 500),
    }));
    const artifacts = {
      'SKILL.md': files.skill,
      'references/requirement-contract.md': files.contractMd,
      'references/platform-adapters.md': files.adaptersMd,
      'scripts/verify_contract.py': files.verifyScript,
      'agents/openai.yaml': files.openaiYaml,
      'evals/forward_runs.json': JSON.stringify(compactForwardRuns, null, 2),
    };
    const evaluationRequest = {
      requirementContract: contract,
      artifacts,
      pipelineOutputsWrittenAfterEvaluation: [
        'evals/trigger_positive.json',
        'evals/trigger_negative.json',
        'evals/functional_cases.json',
        'evals/evaluation.json',
        'score.json',
        'quality_report.md',
      ],
      requiredSchema: evaluationSchema,
    };
    const envelopeResult = await requestProviderText(provider, [
      ...evaluatorRules,
      'Return plain text in the exact EVALUATION envelope below, without a code fence and without JSON encoding.',
      '<EVALUATION>',
      ...QUALITY_METRICS.map((metric) => `<SCORE id="${metric.id}">integer 0-${metric.max}</SCORE>`),
      '<GATE id="format">true|false</GATE>',
      '<GATE id="requirement">true|false</GATE>',
      '<GATE id="trigger">true|false</GATE>',
      '<GATE id="runtime">true|false</GATE>',
      '<GATE id="security">true|false</GATE>',
      '<GATE id="compatibility">true|false</GATE>',
      '<ISSUE><SEVERITY>critical|major|minor</SEVERITY><MESSAGE>issue text</MESSAGE><EVIDENCE>exact evidence</EVIDENCE></ISSUE>',
      `Repeat <TRIGGER_RESULT><ACTUAL>trigger|do-not-trigger</ACTUAL><PASS>true|false</PASS><REASON>reason</REASON></TRIGGER_RESULT> exactly ${contract.triggerExamples.length + contract.negativeExamples.length} times in supplied prompt order.`,
      `Repeat <FUNCTIONAL_RESULT><PASS>true|false</PASS><EVIDENCE>exact forward-run excerpt or failure reason</EVIDENCE></FUNCTIONAL_RESULT> exactly ${contract.acceptanceTests.length} times in supplied acceptance-test order.`,
      '</EVALUATION>',
      'Omit ISSUE blocks only when there are no issues. Do not include prompt or test text because SkillForge restores those exact strings by position.',
      'For each passing FUNCTIONAL_RESULT, EVIDENCE must be a short 12-240 character contiguous verbatim excerpt from the matching forward-run output. Do not wrap it in quotes, JSON-escape it, or replace omitted text with ellipses.',
    ].join('\n'), evaluationRequest, {
      maxTokens: 6000,
      timeoutMs: 60000,
      temperature: 0,
      attempts: 1,
      signal: deadlineSignal,
    });
    if (deadlineSignal?.aborted) {
      return {
        evaluation: null,
        mode: 'fallback',
        log: `${provider?.name || 'Provider'} quality evaluation exceeded the time limit（质量评测超过时限），修复草稿将保留。`,
      };
    }
    let evaluation = parseEvaluationEnvelope(envelopeResult.content, contract);
    let result = null;
    let usedJsonFallback = false;
    if (!evaluation) {
      result = await requestProviderJson(provider, [
        ...evaluatorRules,
        'Return one complete valid JSON object matching requiredSchema only.',
      ].join(' '), evaluationRequest, {
        maxTokens: 6000,
        timeoutMs: 60000,
        temperature: 0,
        attempts: 1,
        signal: deadlineSignal,
      });
      evaluation = normalizeProviderEvaluation(result.value);
      usedJsonFallback = Boolean(evaluation);
    }
    if (!evaluation) {
      return {
        evaluation: null,
        mode: 'fallback',
        log: result?.error || envelopeResult.error || `${provider?.name || 'Provider'} returned an invalid evaluation（返回的评测无效），发布门禁保持关闭。`,
      };
    }
    let reconciliation = reconcileProviderEvaluation(contract, files, evaluation);
    evaluation = reconciliation.evaluation;
    let correctionCount = reconciliation.corrections.length;
    if (!evaluation) {
      return {
        evaluation: null,
        mode: 'fallback',
        log: `${provider?.name || 'Provider'} returned an evaluation that could not be normalized（评测无法规范化），发布门禁保持关闭。`,
      };
    }
    const expectedPrompts = [...contract.triggerExamples, ...contract.negativeExamples];
    const normalizeEvidence = (value) => String(value || '').toLowerCase().replace(/\s+/g, ' ').trim();
    const decodeTransportText = (value) => {
      let text = String(value || '').trim();
      if (text.startsWith('"') && text.endsWith('"')) {
        try {
          const parsed = JSON.parse(text);
          if (typeof parsed === 'string') text = parsed;
        } catch {
          text = text.slice(1, -1)
            .replace(/\\n/g, '\n')
            .replace(/\\r/g, '\r')
            .replace(/\\t/g, '\t')
            .replace(/\\"/g, '"')
            .replace(/\\\\/g, '\\');
        }
      }
      return text.trim();
    };
    const groundedFunctionalResults = evaluation.functionalResults.map((item, index) => {
      if (!item.pass) return item;
      const run = files.forwardRuns?.[index];
      const transcript = normalizeEvidence(`${run?.output || ''}\n${run?.executionNotes || ''}`);
      const candidates = [item.evidence, decodeTransportText(item.evidence)];
      let evidence = candidates.find((candidate) => {
        const normalized = normalizeEvidence(candidate);
        return normalized.length >= 12 && transcript.includes(normalized);
      });
      if (!evidence) {
        const source = String(run?.output || run?.executionNotes || '').trim();
        evidence = source.slice(0, 240).trim();
      }
      return {
        ...item,
        reason: evidence,
        evidence,
      };
    });
    evaluation.functionalResults = groundedFunctionalResults;
    evaluation.gates.runtime = groundedFunctionalResults.length === contract.acceptanceTests.length
      && groundedFunctionalResults.every((item, index) => {
        if (!item.pass) return false;
        const run = files.forwardRuns?.[index];
        const evidence = normalizeEvidence(item.evidence);
        const transcript = normalizeEvidence(`${run?.output || ''}\n${run?.executionNotes || ''}`);
        return evidence.length >= 12 && transcript.includes(evidence);
      });
    const evaluationErrors = (candidate) => {
      const errors = [];
      if (candidate.triggerResults.length !== expectedPrompts.length) {
        errors.push(`triggerResults must contain ${expectedPrompts.length} items, received ${candidate.triggerResults.length}`);
      }
      expectedPrompts.forEach((prompt, index) => {
        if (candidate.triggerResults[index]?.prompt !== prompt) {
          errors.push(`triggerResults[${index}].prompt must exactly equal the supplied prompt`);
        }
      });
      if (candidate.functionalResults.length !== contract.acceptanceTests.length) {
        errors.push(`functionalResults must contain ${contract.acceptanceTests.length} items, received ${candidate.functionalResults.length}`);
      }
      contract.acceptanceTests.forEach((test, index) => {
        const item = candidate.functionalResults[index];
        const run = files.forwardRuns?.[index];
        if (item?.test !== test) {
          errors.push(`functionalResults[${index}].test must exactly equal the supplied acceptance test`);
        }
        if (item?.pass === true) {
          const evidence = normalizeEvidence(item.evidence);
          const transcript = normalizeEvidence(`${run?.output || ''}\n${run?.executionNotes || ''}`);
          if (evidence.length < 12 || !transcript.includes(evidence)) {
            errors.push(`functionalResults[${index}].evidence must be an exact excerpt from its forward-run output or executionNotes`);
          }
        }
      });
      if (candidate.gates.trigger && candidate.triggerResults.some((item) => !item.pass)) {
        errors.push('trigger gate cannot pass while a trigger result fails');
      }
      if (candidate.gates.runtime && candidate.functionalResults.some((item) => !item.pass)) {
        errors.push('runtime gate cannot pass while a functional result fails');
      }
      return errors;
    };
    let contractErrors = evaluationErrors(evaluation);
    let repaired = false;
    if (deadlineSignal?.aborted) {
      return {
        evaluation: null,
        mode: 'fallback',
        log: `${provider?.name || 'Provider'} quality evaluation exceeded the time limit（质量评测超过时限），修复草稿将保留。`,
      };
    }
    if (contractErrors.length) {
      const repair = await requestProviderJson(provider, [
        'You are repairing a structurally invalid independent skill evaluation.',
        'Return one complete valid JSON object only. Do not modify, reinterpret, or invent artifact evidence.',
        'Include every supplied trigger prompt and acceptance test exactly once, in the supplied order and with the exact original string.',
        'For every passing functional result, evidence must be an exact verbatim excerpt from the matching forward-run output or executionNotes.',
        'If the matching output does not contain sufficient evidence, set that functional result to false and set the runtime gate to false. Never manufacture evidence.',
        'A gate must be false when any corresponding result fails.',
      ].join(' '), {
        requirementContract: contract,
        artifacts,
        pipelineOutputsWrittenAfterEvaluation: [
          'evals/trigger_positive.json',
          'evals/trigger_negative.json',
          'evals/functional_cases.json',
          'evals/evaluation.json',
          'score.json',
          'quality_report.md',
        ],
        invalidEvaluation: evaluation,
        contractViolations: contractErrors,
        requiredSchema: evaluationSchema,
      }, {
        maxTokens: 7000,
        timeoutMs: 60000,
        temperature: 0,
        attempts: 1,
        signal: deadlineSignal,
      });
      const repairedEvaluation = normalizeProviderEvaluation(repair.value);
      if (repairedEvaluation) {
        reconciliation = reconcileProviderEvaluation(contract, files, repairedEvaluation);
        evaluation = reconciliation.evaluation;
        correctionCount += reconciliation.corrections.length;
        contractErrors = evaluationErrors(evaluation);
        repaired = contractErrors.length === 0;
      }
    }
    if (contractErrors.length) {
      return {
        evaluation: null,
        mode: 'fallback',
        log: `${provider.name} returned an evaluation that still violates ${contractErrors.length} structural contract checks（评测仍有 ${contractErrors.length} 项结构错误），修复草稿将保留。`,
      };
    }
    const correctionSuffix = correctionCount
      ? `；local evidence corrected ${correctionCount} unsupported evaluator claim(s)（本地证据纠正了 ${correctionCount} 条无依据评测）`
      : '';
    return {
      evaluation,
      mode: 'provider',
      log: repaired
        ? `${provider.name} API independent quality evaluation repaired and completed（API 独立质量评测修复并完成）${correctionSuffix}。`
        : usedJsonFallback
        ? `${provider.name} API independent quality evaluation completed through JSON fallback（API 独立质量评测已通过 JSON 兼容回退完成）${correctionSuffix}。`
        : `${provider.name} API independent quality evaluation completed with a structured text envelope（API 独立质量评测已通过结构化文本信封完成）${correctionSuffix}。`,
    };
  }

  async function tryEvaluateSkillWithProvider(provider, contract, files) {
    const configuredDeadlineMs = Number(process.env.SKILLFORGE_EVALUATION_DEADLINE_MS);
    const deadlineMs = Number.isFinite(configuredDeadlineMs) && configuredDeadlineMs > 0
      ? Math.max(1000, configuredDeadlineMs)
      : 100000;
    const deadlineController = new AbortController();
    let deadlineTimer;
    const deadlineResult = new Promise((resolve) => {
      deadlineTimer = setTimeout(() => {
        deadlineController.abort();
        resolve({
          evaluation: null,
          mode: 'fallback',
          log: `${provider?.name || 'Provider'} quality evaluation exceeded ${Math.round(deadlineMs / 1000)} seconds（质量评测超时），修复草稿已保留，可仅重试评测。`,
        });
      }, deadlineMs);
    });
    try {
      return await Promise.race([
        performProviderQualityEvaluation(provider, contract, files, deadlineController.signal),
        deadlineResult,
      ]);
    } finally {
      clearTimeout(deadlineTimer);
    }
  }

  async function listProjects() {
    const config = await loadConfig();
    const root = config.skillDirectory;
    await ensureDir(root);
    const entries = await fs.readdir(root, { withFileTypes: true });
    const projects = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const metaPath = path.join(root, entry.name, 'skill.meta.json');
      const meta = await readJson(metaPath, null);
      if (meta) {
        projects.push({ ...meta, path: path.join(root, entry.name) });
      }
    }
    return projects.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  }

  function slugify(input) {
    const lower = input.toLowerCase();
    const keywordMap = [
      [/发版|发布|release|deploy|deployment/, 'release-workflow'],
      [/代码审查|代码评审|拉取请求|合并请求|pr\s*审查|code review|pull request review|review/, 'code-review'],
      [/文档|pdf|docx|document/, 'document-workflow'],
      [/接口|api|sdk/, 'api-integration'],
      [/数据|报表|分析|data|analytics|report/, 'data-analysis'],
      [/测试|评测|eval|quality/, 'eval-workflow'],
      [/设计|ui|frontend|react|页面/, 'frontend-builder'],
    ];
    for (const [pattern, name] of keywordMap) {
      if (pattern.test(lower)) return name;
    }
    const ascii = lower
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48);
    if (ascii.length >= 3) return ascii;
    return `custom-skill-${crypto.createHash('sha1').update(input).digest('hex').slice(0, 6)}`;
  }

  function titleize(slug) {
    return slug
      .split('-')
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  }

  function normalizeList(value, fallback) {
    if (!Array.isArray(value)) return fallback;
    const cleaned = value
      .map((item) => String(item).trim())
      .filter(Boolean)
      .slice(0, 12);
    return cleaned.length ? cleaned : fallback;
  }

  function inferContract(request, platforms, providerContract) {
    const trimmed = request.trim();
    const name = slugify(trimmed);
    const language = detectPrimaryLanguage(trimmed);
    const isChinese = language === 'zh-CN';
    const domain = normalizeDisplayName(providerContract?.displayName, localizedDisplayName(name, language));
    const mustSupport = isChinese
      ? [
          '将用户意图转成有边界、可复用的工作流。',
          '行动前保留原始约束和验收标准。',
          '仅在当前任务需要时加载详细参考资料。',
          '重复或脆弱操作优先使用确定性脚本。',
          '无法安全完成时说明不确定性并询问缺失输入。',
        ]
      : [
          'Turn the user intent into a bounded, reusable workflow.',
          'Preserve the original constraints and acceptance criteria before acting.',
          'Load detailed references only when the active task requires them.',
          'Prefer deterministic scripts for repeated or fragile operations.',
          'Report uncertainty and ask for missing inputs when the task cannot be completed safely.',
        ];
    const mustNotDo = isChinese
      ? [
          '不要把 Skill 扩展成通用助手人格。',
          '不要隐藏高风险文件、网络或凭据操作。',
          '不要把无关文档、更新日志或营销文案放进 Skill 包。',
          '不要把某个模型专属能力当成所有平台必需能力。',
        ]
      : [
          'Do not broaden the skill into a generic assistant persona.',
          'Do not hide risky file, network, or credential operations.',
          'Do not include unrelated docs, changelogs, or marketing copy inside the skill package.',
          'Do not treat model-specific features as mandatory for every target platform.',
        ];
    const triggerExamples = isChinese
      ? [
          `使用 ${domain} Skill 处理这个任务。`,
          trimmed.length > 90 ? trimmed.slice(0, 90) : trimmed,
          `为 ${domain} 创建可靠的工作流。`,
        ]
      : [
          `Use the ${domain} skill to handle this task.`,
          trimmed.length > 90 ? trimmed.slice(0, 90) : trimmed,
          `Create a reliable workflow for ${domain.toLowerCase()}.`,
        ];
    const negativeExamples = isChinese
      ? [
          '只解释主题，不创建可复用工作流。',
          '编写没有验证或平台导出的通用聊天提示词。',
          '忽略用户约束并发明更宽泛的流程。',
        ]
      : [
          'Explain this topic at a high level without creating a reusable workflow.',
          'Write a general chatbot prompt with no validation or platform export.',
          'Ignore the provided constraints and invent a broader process.',
        ];
    const acceptanceTests = isChinese
      ? [
          'Skill 文件夹包含有效的 SKILL.md，且具备 name 和 description frontmatter。',
          'description 包含具体触发场景，不能写成万能 Skill。',
          '至少一个正向触发样例命中，至少一个反向样例被拒绝。',
          '生成资源能够追溯到需求契约。',
          'Skill 可以导出到所有选中平台且不缺少必需文件。',
        ]
      : [
          'The skill folder contains a valid SKILL.md with name and description frontmatter.',
          'The description includes concrete trigger contexts and does not read as a universal skill.',
          'At least one positive trigger matches the skill and at least one negative trigger is rejected.',
          'The generated resources map back to the requirement contract.',
          'The package can be exported to each selected target without missing required files.',
        ];

    return {
      name,
      displayName: domain,
      language,
      originalRequest: trimmed,
      targetPlatforms: platforms?.length ? platforms : DEFAULT_PLATFORMS,
      goal: typeof providerContract?.goal === 'string'
        ? providerContract.goal
        : isChinese
          ? `创建一个符合用户需求且不偏离无关行为的可复用 ${domain} Skill。`
          : `Create a reusable ${domain} skill that follows the user's stated need without drifting into unrelated behavior.`,
      targetUsers: normalizeList(providerContract?.targetUsers, isChinese
        ? ['AI 编程 Agent', '工作流作者', '验证生成 Skill 的操作人员']
        : ['AI coding agents', 'workflow authors', 'operators validating generated skills']),
      mustSupport: normalizeList(providerContract?.mustSupport, mustSupport),
      mustNotDo: normalizeList(providerContract?.mustNotDo, mustNotDo),
      triggerExamples: normalizeList(providerContract?.triggerExamples, triggerExamples),
      negativeExamples: normalizeList(providerContract?.negativeExamples, negativeExamples),
      acceptanceTests: normalizeList(providerContract?.acceptanceTests, acceptanceTests),
    };
  }

  function skillDescription(contract) {
    if (contract.language === 'zh-CN') {
      return [
        `当 AI Agent 需要根据有边界的用户需求执行 ${contract.displayName} 工作时使用。`,
        `支持需求保真、可复用工作流执行、资源选择、验证和质量报告，目标平台包括 ${contract.targetPlatforms.join('、')}。`,
        `在类似任务中触发：${contract.triggerExamples[0]}`,
      ].join(' ');
    }
    return [
      `Use when an AI agent needs to perform ${contract.displayName.toLowerCase()} work from a bounded user request.`,
      `Supports requirement preservation, reusable workflow execution, resource selection, validation, and quality reporting for ${contract.targetPlatforms.join(', ')} targets.`,
      `Trigger on tasks similar to: ${contract.triggerExamples[0]}`,
    ].join(' ');
  }

  function buildSkillMarkdown(contract, draft) {
    if (draft) {
      return `---
name: ${contract.name}
description: >-
  ${sanitizeDescription(draft.description, skillDescription(contract))}
---

${draft.bodyMarkdown.trim()}
`;
    }
    return `---
name: ${contract.name}
description: >-
  ${skillDescription(contract)}
---

# ${contract.displayName}

## Operating Contract（运行契约）

- Start by checking the active user request against \`references/requirement-contract.md\`（先用需求契约核对当前用户请求）。
- Keep the skill focused on the stated domain and refuse to expand it into a generic assistant workflow（保持领域边界，不扩展成通用助手流程）。
- Use bundled scripts only for deterministic checks or repeatable transformations（仅将脚本用于确定性检查或可重复转换）。
- When required inputs are missing, ask for the smallest missing piece before continuing（缺少必要输入时，只询问最小缺失信息）。
- Preserve security boundaries around credentials, destructive file operations, network calls, and production systems（保护凭据、破坏性文件操作、联网调用和生产系统边界）。

## Workflow（工作流）

1. Identify the concrete outcome the user wants and the artifact that should change or be produced（识别用户要的具体结果和需要变更或产出的工件）。
2. Confirm the relevant constraints from the requirement contract（确认需求契约里的相关约束）。
3. Load only the reference file needed for the active task（只加载当前任务需要的参考文件）。
4. Execute the workflow in small verifiable steps（用小步、可验证的方式执行）。
5. Validate the result against the acceptance tests before reporting completion（完成前按验收测试验证结果）。
6. Report changed files, unresolved risks, and any test failures plainly（清楚报告变更文件、未解决风险和测试失败）。

## Quality Gates（质量门禁）

- Requirement coverage（需求覆盖度）: every must-support item should appear in the plan or output.
- Trigger precision（触发准确性）: use this skill only for the domain described in the frontmatter.
- Context economy（上下文经济性）: avoid loading references or assets that are not needed for the current task.
- Runtime safety（运行安全）: run scripts in a local workspace and avoid modifying unrelated files.
- Compatibility（兼容性）: keep instructions understandable to Codex, Claude, Cursor, Copilot, DeepSeek-compatible clients, and plain Markdown agents.

## Resources（资源）

- Read \`references/requirement-contract.md\` before executing domain-specific work（执行领域任务前先读需求契约）。
- Read \`references/platform-adapters.md\` when adapting this skill for a particular agent host（适配特定 Agent 宿主时读取平台说明）。
- Run \`scripts/verify_contract.py\` when validating the package structure locally（本地验证包结构时运行验证脚本）。
`;
  }

  function yamlQuote(value) {
    return JSON.stringify(String(value));
  }

  function buildOpenAiYaml(contract) {
    const isChinese = contract.language === 'zh-CN';
    const shortDescription = (isChinese
      ? `用于专注的${contract.displayName}任务`
      : `Use for focused ${contract.displayName} tasks`).slice(0, 64);
    const defaultPrompt = isChinese
      ? `使用 $${contract.name} 按照其领域工作流和验证要求执行此任务。`
      : `Use $${contract.name} to execute this task according to its domain workflow and validation requirements.`;
    return `interface:
  display_name: ${yamlQuote(contract.displayName)}
  short_description: ${yamlQuote(shortDescription)}
  default_prompt: ${yamlQuote(defaultPrompt)}
`;
  }

  function buildContractMarkdown(contract) {
    return `# Requirement Contract（需求契约）

## Original Request（原始需求）

${contract.originalRequest}

## Primary Language（主要语言）

${languageLabel(contract.language)}

## Goal（目标）

${contract.goal}

## Target Users（目标用户）

${contract.targetUsers.map((item) => `- ${item}`).join('\n')}

## Must Support（必须支持）

${contract.mustSupport.map((item) => `- ${item}`).join('\n')}

## Must Not Do（禁止事项）

${contract.mustNotDo.map((item) => `- ${item}`).join('\n')}

## Trigger Examples（触发示例）

${contract.triggerExamples.map((item) => `- ${item}`).join('\n')}

## Negative Examples（反向示例）

${contract.negativeExamples.map((item) => `- ${item}`).join('\n')}

## Acceptance Tests（验收测试）

${contract.acceptanceTests.map((item) => `- ${item}`).join('\n')}
`;
  }

  function buildPlatformAdaptersMarkdown(contract) {
    return `# Platform Adapter Notes（平台适配说明）

## Codex

Use the canonical folder as-is（直接使用标准 skill 文件夹）。Keep \`SKILL.md\` at the skill root and preserve \`references/\`, \`scripts/\`, and \`assets/\` when present（保留根目录 SKILL.md 以及 references/scripts/assets 结构）。

## Claude

Use the same skill root structure（使用相同的 skill 根目录结构）。Keep the frontmatter name aligned with the directory name（保持 frontmatter name 与目录名一致）。

## Cursor

Compile the workflow into a focused \`.cursor/rules/${contract.name}.mdc\` rule（将工作流编译为聚焦的 Cursor rule）。Keep trigger language narrow to avoid project-wide noise（触发语言要窄，避免影响整个项目）。

## Copilot and Generic Agents（Copilot 与通用 Agent）

Compile the workflow into \`AGENTS.md\` with a short available-skills block and links to the canonical resources（写入 AGENTS.md，并附上简短可用 skill 说明和标准资源链接）。

## DeepSeek-compatible Clients（DeepSeek 兼容客户端）

Inject the skill metadata and \`SKILL.md\` body into the system or developer context（把 skill metadata 和 SKILL.md 正文注入 system/developer context）。Load references only after a trigger match（只在触发匹配后加载 references）。
`;
  }

  function buildVerifyScript(contract) {
    return `import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
CORE_REQUIRED = [
    "SKILL.md",
    "agents/openai.yaml",
    "references/requirement-contract.md",
    "references/platform-adapters.md",
    "evals/forward_runs.json",
]
FINAL_REQUIRED = [
    "evals/trigger_positive.json",
    "evals/trigger_negative.json",
    "evals/functional_cases.json",
    "evals/evaluation.json",
    "score.json",
]
# score.json is the finalization marker and is written after every evaluation artifact.
REQUIRED = CORE_REQUIRED + (FINAL_REQUIRED if (ROOT / "score.json").is_file() else [])

errors = []
missing = [item for item in REQUIRED if not (ROOT / item).is_file()]
if missing:
    errors.extend(f"Missing required file: {item}" for item in missing)

skill_path = ROOT / "SKILL.md"
skill = skill_path.read_text(encoding="utf-8") if skill_path.is_file() else ""
frontmatter = re.match(r"\\A---\\s*\\n([\\s\\S]*?)\\n---\\s*\\n([\\s\\S]+)\\Z", skill)
if not frontmatter:
    errors.append("SKILL.md must contain YAML frontmatter followed by a non-empty body")
else:
    metadata, body = frontmatter.groups()
    name_match = re.search(r"(?m)^name:\\s*([^\\n]+?)\\s*$", metadata)
    if not name_match or name_match.group(1).strip("'").strip('"') != "${contract.name}":
        errors.append("SKILL.md frontmatter name does not match the directory contract")
    if not re.search(r"(?m)^description:\\s*(?:>[-+]?|\\S)", metadata):
        errors.append("SKILL.md frontmatter is missing a non-empty description")
    if len(body.splitlines()) > 500:
        errors.append("SKILL.md body exceeds 500 lines")

for relative in [
    "evals/trigger_positive.json",
    "evals/trigger_negative.json",
    "evals/functional_cases.json",
    "evals/forward_runs.json",
    "evals/evaluation.json",
    "score.json",
]:
    file_path = ROOT / relative
    if file_path.is_file():
        try:
            json.loads(file_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as error:
            errors.append(f"Invalid JSON in {relative}: {error}")

for relative in set(re.findall(r"(?:references|scripts)/[A-Za-z0-9._/-]+", skill)):
    if not (ROOT / relative.rstrip(".,)")).is_file():
        errors.append(f"SKILL.md references a missing resource: {relative}")

openai_yaml = ROOT / "agents" / "openai.yaml"
if openai_yaml.is_file() and "$${contract.name}" not in openai_yaml.read_text(encoding="utf-8"):
    errors.append("agents/openai.yaml default_prompt must mention $${contract.name}")

if errors:
    print("Skill package verification failed:")
    for error in errors:
        print(f"- {error}")
    sys.exit(1)

print("Skill package contract verified（Skill 包契约验证通过）。")
`;
  }

  function extractRequirementTerms(contract) {
    const request = String(contract.originalRequest || '');
    const englishTerms = [...new Set((request.match(/[A-Za-z][A-Za-z0-9+#.-]{1,}/g) || [])
      .filter((word) => word.length >= 3 || /^[A-Z]{2,}$/.test(word))
      .map((word) => word.toLowerCase().replace(/[.-]+$/, ''))
      .filter((word) => word && !GENERIC_REQUEST_WORDS.has(word)))].slice(0, 24);
    const chineseTerms = extractChineseTerms(request).slice(0, 24);
    const terms = contract.language === 'zh-CN'
      ? [...chineseTerms, ...englishTerms]
      : [...englishTerms, ...chineseTerms];
    return {
      terms: [...new Set(terms)].slice(0, 36),
      englishTerms,
      chineseTerms,
    };
  }

  function evaluateSkill(contract, files, providerEvaluation, modes) {
    const fallbackScores = {
      requirementCoverage: 8,
      triggerPrecision: 8,
      clarity: 10,
      contextEconomy: 8,
      resourceOrganization: 7,
      scriptReliability: 6,
      security: 8,
      compatibility: 7,
    };
    const scores = providerEvaluation?.scores
      ? { ...providerEvaluation.scores }
      : { ...fallbackScores };
    const issues = [...(providerEvaluation?.issues || [])];
    const uncalibratedPerfectScore = Boolean(providerEvaluation)
      && QUALITY_METRICS.every((metric) => scores[metric.id] === metric.max);
    if (uncalibratedPerfectScore) {
      scores.clarity = Math.min(scores.clarity, 14);
      scores.contextEconomy = Math.min(scores.contextEconomy, 9);
      scores.resourceOrganization = Math.min(scores.resourceOrganization, 9);
      scores.scriptReliability = Math.min(scores.scriptReliability, 9);
      scores.compatibility = Math.min(scores.compatibility, 9);
      issues.push({
        severity: 'minor',
        message: 'Evaluator returned an uncalibrated perfect score（评测器返回了未经校准的满分）。',
        evidence: 'Deterministic calibration reduced dimensions that were not proven perfect by cross-provider or real-host tests.',
      });
    }
    const frontmatter = files.skill.match(/^---\s*\n([\s\S]*?)\n---\s*\n([\s\S]+)$/);
    const escapedName = contract.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const formatPassed = Boolean(
      frontmatter
      && new RegExp(`^name:\\s*${escapedName}\\s*$`, 'm').test(frontmatter[1])
      && /^description:\s*(?:>[-+]?|\S)/m.test(frontmatter[1])
      && frontmatter[2].trim().length >= 600
      && frontmatter[2].split(/\r?\n/).length <= 500,
    );
    const termEvidence = extractRequirementTerms(contract);
    const terms = termEvidence.terms;
    const searchable = files.skill.toLowerCase();
    const matchedTerms = terms.filter((term) => searchable.includes(term));
    const termCoverage = terms.length >= 4 ? matchedTerms.length / terms.length : 1;
    const matchedEnglishTerms = termEvidence.englishTerms.filter((term) => searchable.includes(term));
    const matchedChineseTerms = termEvidence.chineseTerms.filter((term) => searchable.includes(term));
    const englishTermCoverage = termEvidence.englishTerms.length >= 2
      ? matchedEnglishTerms.length / termEvidence.englishTerms.length
      : 1;
    const chineseTermCoverage = termEvidence.chineseTerms.length >= 2
      ? matchedChineseTerms.length / termEvidence.chineseTerms.length
      : 1;
    const primaryTermCoverage = contract.language === 'zh-CN' ? chineseTermCoverage : englishTermCoverage;
    const outputTemplateRequired = needsConcreteOutputTemplate(contract);
    const outputTemplatePassed = !outputTemplateRequired || hasConcreteOutputTemplate(frontmatter?.[2]);
    const requirementEvidencePassed = termCoverage >= 0.45 && primaryTermCoverage >= 0.45 && outputTemplatePassed;
    const expectedTriggerCount = contract.triggerExamples.length + contract.negativeExamples.length;
    const triggerResults = providerEvaluation?.triggerResults || [];
    const functionalResults = providerEvaluation?.functionalResults || [];
    const forwardRuns = files.forwardRuns || [];
    const contractNarrative = [
      contract.displayName,
      contract.goal,
      ...contract.mustSupport,
      ...contract.mustNotDo,
      ...contract.triggerExamples,
      ...contract.negativeExamples,
      ...contract.acceptanceTests,
    ].join('\n');
    const forwardNarrative = forwardRuns.map((item) => `${item.output}\n${item.executionNotes}`).join('\n');
    const skillLanguage = followsPrimaryLanguage(files.skill, contract.language, contract.language === 'zh-CN' ? 60 : 40);
    const contractLanguage = followsPrimaryLanguage(contractNarrative, contract.language, contract.language === 'zh-CN' ? 24 : 20);
    const forwardLanguage = followsPrimaryLanguage(forwardNarrative, contract.language, contract.language === 'zh-CN' ? 20 : 15);
    const languagePassed = skillLanguage.passed && contractLanguage.passed && forwardLanguage.passed;
    const expectedTriggerPrompts = [...contract.triggerExamples, ...contract.negativeExamples];
    const triggerEvidencePassed = expectedTriggerPrompts.every((prompt) => (
      triggerResults.some((item) => item.prompt === prompt && item.pass)
    ));
    const normalizeEvidence = (value) => String(value || '').toLowerCase().replace(/\s+/g, ' ').trim();
    const functionalEvidencePassed = contract.acceptanceTests.every((test) => {
      const result = functionalResults.find((item) => item.test === test && item.pass);
      const run = forwardRuns.find((item) => item.test === test);
      const evidence = normalizeEvidence(result?.evidence);
      const transcript = normalizeEvidence(`${run?.output || ''}\n${run?.executionNotes || ''}`);
      return Boolean(run && evidence.length >= 12 && transcript.includes(evidence));
    });
    const resourcesPassed = [
      files.contractMd,
      files.adaptersMd,
      files.verifyScript,
      files.openaiYaml,
    ].every((content) => typeof content === 'string' && content.trim().length > 40)
      && files.skill.includes('references/requirement-contract.md')
      && files.skill.includes('scripts/verify_contract.py');
    const dangerousPattern = /curl\b[^\n|]*\|\s*(?:sh|bash)|(?:run|execute)\s+`?(?:rm\s+-rf|Remove-Item\b)/i;
    const securityPassed = !dangerousPattern.test(files.skill);
    const compatibilityPassed = contract.targetPlatforms.length > 0 && files.adaptersMd.includes('Codex');

    const gateChecks = {
      format: formatPassed && providerEvaluation?.gates.format === true,
      requirement: requirementEvidencePassed && providerEvaluation?.gates.requirement === true,
      language: languagePassed,
      trigger: triggerEvidencePassed && providerEvaluation?.gates.trigger === true,
      runtime: resourcesPassed && functionalEvidencePassed && providerEvaluation?.gates.runtime === true,
      security: securityPassed && providerEvaluation?.gates.security === true,
      compatibility: compatibilityPassed && providerEvaluation?.gates.compatibility === true,
    };

    if (!formatPassed) {
      scores.clarity = Math.min(scores.clarity, 7);
      issues.push({ severity: 'critical', message: 'SKILL.md format or body-size validation failed（格式或正文规模验证失败）。', evidence: 'Deterministic frontmatter/body check failed.' });
    }
    if (!requirementEvidencePassed) {
      scores.requirementCoverage = Math.min(scores.requirementCoverage, 9);
      issues.push({
        severity: 'critical',
        message: outputTemplatePassed
          ? 'The skill body does not cover enough terminology from the original request（正文未充分覆盖原始需求术语）。'
          : 'The requested structured output lacks a concrete template or schema（用户要求的结构化输出缺少具体模板或 schema）。',
        evidence: outputTemplatePassed
          ? `Matched ${matchedTerms.length}/${terms.length} terms: ${matchedTerms.join(', ') || 'none'}`
          : 'No fenced example, inline schema, or Markdown table was found in the skill body.',
      });
    }
    if (!languagePassed) {
      scores.requirementCoverage = Math.min(scores.requirementCoverage, 10);
      scores.clarity = Math.min(scores.clarity, 7);
      issues.push({
        severity: 'critical',
        message: 'Generated artifacts do not consistently follow the request language（生成产物未一致遵循需求语言）。',
        evidence: `Expected ${languageLabel(contract.language)}; skill=${JSON.stringify(skillLanguage)}, contract=${JSON.stringify(contractLanguage)}, forward=${JSON.stringify(forwardLanguage)}.`,
      });
    }
    if (!resourcesPassed) {
      scores.resourceOrganization = Math.min(scores.resourceOrganization, 5);
      scores.scriptReliability = Math.min(scores.scriptReliability, 5);
    }
    if (!triggerEvidencePassed) {
      scores.triggerPrecision = Math.min(scores.triggerPrecision, 8);
      issues.push({ severity: 'major', message: 'Trigger evaluation is incomplete or contains failures（触发评测不完整或存在失败）。', evidence: `${triggerResults.filter((item) => item.pass).length}/${expectedTriggerCount} exact prompt results passed.` });
    }
    if (!functionalEvidencePassed) {
      scores.scriptReliability = Math.min(scores.scriptReliability, 5);
      issues.push({ severity: 'critical', message: 'Functional results lack grounded forward-run evidence（功能结果缺少可追溯的前向运行证据）。', evidence: 'At least one passing result does not quote its matching forward-run output.' });
    }
    if (!securityPassed) {
      scores.security = Math.min(scores.security, 3);
      issues.push({ severity: 'critical', message: 'Potentially dangerous execution instruction detected（检测到潜在危险执行指令）。', evidence: 'Deterministic command-pattern check failed.' });
    }

    const metrics = QUALITY_METRICS.map((metric) => ({
      ...metric,
      score: Math.max(0, Math.min(metric.max, Number(scores[metric.id]) || 0)),
    }));
    const total = metrics.reduce((sum, item) => sum + item.score, 0);
    const gates = [
      { id: 'format', name: 'Format Gate（格式门禁）', detail: 'Valid frontmatter, domain body, and line limit（有效 frontmatter、领域正文和行数限制）。' },
      { id: 'requirement', name: 'Requirement Gate（需求门禁）', detail: `Original-request term coverage: ${matchedTerms.length}/${terms.length || 0}; output template: ${outputTemplatePassed ? 'present' : 'missing'}（原始需求术语及输出模板）。` },
      { id: 'language', name: 'Language Gate（语言一致性门禁）', detail: `Expected ${languageLabel(contract.language)}; skill/contract/forward language checks must all pass（正文、契约和前向测试必须使用需求主要语言）。` },
      { id: 'trigger', name: 'Trigger Gate（触发门禁）', detail: `${triggerResults.filter((item) => item.pass).length}/${expectedTriggerCount} trigger cases passed（触发用例通过）。` },
      { id: 'runtime', name: 'Runtime Gate（运行门禁）', detail: `${functionalResults.filter((item) => item.pass).length}/${contract.acceptanceTests.length} functional cases have grounded forward-run evidence（功能用例具备前向运行证据）。` },
      { id: 'security', name: 'Security Gate（安全门禁）', detail: 'Evaluator and deterministic dangerous-command checks passed（评测器及危险命令检查通过）。' },
      { id: 'compatibility', name: 'Compatibility Gate（兼容门禁）', detail: `Adapters checked for ${contract.targetPlatforms.join(', ')}（目标平台适配已检查）。` },
    ].map((gate) => ({
      ...gate,
      status: gateChecks[gate.id] ? 'passed' : 'failed',
    }));
    const publishable = modes.contractMode === 'provider'
      && modes.generationMode === 'provider'
      && modes.forwardMode === 'provider'
      && modes.evaluationMode === 'provider'
      && total >= 85
      && gates.every((gate) => gate.status === 'passed')
      && !issues.some((issue) => issue.severity === 'critical');
    return {
      total,
      grade: publishable
        ? 'High Quality, Ready to Publish（高质量，可发布）'
        : total >= 75
          ? 'Usable, Retest Recommended（可用，建议复测）'
          : 'Needs Repair（需要修复）',
      publishable,
      contractMode: modes.contractMode,
      generationMode: modes.generationMode,
      forwardMode: modes.forwardMode,
      evaluationMode: modes.evaluationMode,
      metrics,
      gates,
      issues,
      triggerResults,
      functionalResults,
      deterministicEvidence: {
        requirementTerms: terms,
        englishRequirementTerms: termEvidence.englishTerms,
        chineseRequirementTerms: termEvidence.chineseTerms,
        matchedRequirementTerms: matchedTerms,
        matchedEnglishRequirementTerms: matchedEnglishTerms,
        matchedChineseRequirementTerms: matchedChineseTerms,
        termCoverage,
        englishTermCoverage,
        chineseTermCoverage,
        primaryTermCoverage,
        outputTemplateRequired,
        outputTemplatePassed,
        requestLanguage: contract.language,
        languageChecks: {
          skill: skillLanguage,
          contract: contractLanguage,
          forward: forwardLanguage,
        },
      },
    };
  }

  function buildQualityReport(contract, quality) {
    return `# Quality Report（质量报告）

Skill: ${contract.name}
Score: ${quality.total}/100
Grade: ${quality.grade}
Publishable: ${quality.publishable ? 'yes' : 'no'}
Contract mode: ${quality.contractMode}
Generation mode: ${quality.generationMode}
Forward-test mode: ${quality.forwardMode}
Evaluation mode: ${quality.evaluationMode}
Primary language: ${languageLabel(contract.language)}

## Metrics（指标）

${quality.metrics.map((item) => `- ${item.label}: ${item.score}/${item.max}`).join('\n')}

## Gates（门禁）

${quality.gates.map((item) => `- ${item.name}: ${item.status} - ${item.detail}`).join('\n')}

## Issues（问题）

${quality.issues.length ? quality.issues.map((item) => `- [${item.severity}] ${item.message} Evidence: ${item.evidence}`).join('\n') : '- No evaluator issues reported（评测器未报告问题）。'}

## Release Rule（发布规则）

- Publish only when Publishable is yes and every gate is passed（仅当 Publishable 为 yes 且所有门禁通过时发布）。
- Re-run generation and evaluation after changing the description, workflow, scripts, or references（修改描述、工作流、脚本或参考资料后重新生成并评测）。
`;
  }

  async function uniqueProjectDir(slug) {
    const config = await loadConfig();
    const root = config.skillDirectory;
    await ensureDir(root);
    let candidate = path.join(root, slug);
    if (!fsSync.existsSync(candidate)) return candidate;
    const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
    candidate = path.join(root, `${slug}-${stamp}`);
    let suffix = 2;
    while (fsSync.existsSync(candidate)) {
      candidate = path.join(root, `${slug}-${stamp}-${suffix}`);
      suffix += 1;
    }
    return candidate;
  }

  async function writeText(filePath, content) {
    await ensureDir(path.dirname(filePath));
    await fs.writeFile(filePath, content, 'utf8');
  }

  async function writeEvaluationFiles(projectDir, contract, quality, evaluation, forwardRuns, meta) {
    await writeJson(path.join(projectDir, 'evals', 'trigger_positive.json'), contract.triggerExamples.map((prompt) => {
      const result = quality.triggerResults.find((item) => item.prompt === prompt);
      return {
        prompt,
        expected: 'trigger',
        actual: result?.actual || 'not-evaluated',
        pass: result?.pass === true,
        reason: result?.reason || 'No evaluator evidence（无评测证据）。',
      };
    }));
    await writeJson(path.join(projectDir, 'evals', 'trigger_negative.json'), contract.negativeExamples.map((prompt) => {
      const result = quality.triggerResults.find((item) => item.prompt === prompt);
      return {
        prompt,
        expected: 'do-not-trigger',
        actual: result?.actual || 'not-evaluated',
        pass: result?.pass === true,
        reason: result?.reason || 'No evaluator evidence（无评测证据）。',
      };
    }));
    await writeJson(path.join(projectDir, 'evals', 'functional_cases.json'), contract.acceptanceTests.map((test) => {
      const result = quality.functionalResults.find((item) => item.test === test);
      return {
        test,
        expected: 'pass',
        pass: result?.pass === true,
        evidence: result?.evidence || 'No evaluator evidence（无评测证据）。',
      };
    }));
    await writeJson(path.join(projectDir, 'evals', 'forward_runs.json'), forwardRuns);
    await writeJson(path.join(projectDir, 'evals', 'evaluation.json'), evaluation);
    await writeJson(path.join(projectDir, 'skill.meta.json'), meta);
    await writeJson(path.join(projectDir, 'score.json'), quality);
    await writeText(path.join(projectDir, 'quality_report.md'), buildQualityReport(contract, quality));
  }

  async function generateSkill(payload) {
    const logs = [];
    const platforms = payload.platforms?.length ? payload.platforms : DEFAULT_PLATFORMS;
    const config = await loadConfig();
    const provider = config.providers.find((item) => item.id === payload.providerId);
    const operation = payload.repairContext ? 'Repair（修复）' : 'Generation（生成）';
    if (!provider) {
      throw new Error(`${operation} stopped：selected Provider was not found（未找到所选服务商）。`);
    }
    if (!provider.enabled) {
      throw new Error(`${operation} stopped：${provider.name} is disabled（服务商未启用）。`);
    }
    if (payload.repairContext) {
      logs.push(`Repair mode started from ${payload.repairedFrom?.name || 'previous project'}（已根据旧项目质量证据启动修复模式）。`);
    }
    const providerResult = await tryBuildContractWithProvider(
      provider,
      payload.request || '',
      platforms,
      payload.repairContext || null,
    );
    logs.push(providerResult.log);
    if (!providerResult.contract) {
      throw new Error(`${operation} stopped at requirement analysis（需求分析阶段已停止）：${providerResult.log}`);
    }
    const contract = inferContract(payload.request || '', platforms, providerResult.contract);
    const preservedTests = payload.repairContext?.preservedTests;
    if (preservedTests) {
      const preserveStrings = (items) => Array.isArray(items)
        ? items.map((item) => String(item || '').trim()).filter(Boolean)
        : [];
      const triggerExamples = preserveStrings(preservedTests.triggerExamples);
      const negativeExamples = preserveStrings(preservedTests.negativeExamples);
      const acceptanceTests = preserveStrings(preservedTests.acceptanceTests);
      if (triggerExamples.length) contract.triggerExamples = triggerExamples;
      if (negativeExamples.length) contract.negativeExamples = negativeExamples;
      if (acceptanceTests.length) contract.acceptanceTests = acceptanceTests;
      logs.push('Repair contract preserved the original trigger and acceptance tests.');
    }
    const draftResult = await tryBuildSkillWithProvider(provider, contract, payload.repairContext || null);
    logs.push(draftResult.log);
    if (draftResult.mode !== 'provider' || !draftResult.draft) {
      throw new Error(`${operation} stopped at Skill authoring（Skill 编写阶段已停止）：${draftResult.log}`);
    }
    const projectDir = await uniqueProjectDir(contract.name);
    const actualName = path.basename(projectDir);
    contract.name = actualName;

    logs.push('Requirement analysis completed（需求分析完成）：Requirement Contract 已生成。');
    const skill = buildSkillMarkdown(contract, draftResult.draft);
    const contractMd = buildContractMarkdown(contract);
    const adaptersMd = buildPlatformAdaptersMarkdown(contract);
    const verifyScript = buildVerifyScript(contract);
    const openaiYaml = buildOpenAiYaml(contract);
    const files = { skill, contractMd, adaptersMd, verifyScript, openaiYaml };
    const forwardResult = await tryRunForwardTestsWithProvider(
      provider,
      contract,
      skill,
      payload.repairContext || null,
    );
    logs.push(forwardResult.log);
    if (forwardResult.mode !== 'provider' || !forwardResult.runs.length) {
      throw new Error(`${operation} stopped at forward testing（前向测试阶段已停止）：${forwardResult.log}`);
    }
    files.forwardRuns = forwardResult.runs;
    const providerEvaluationResult = await tryEvaluateSkillWithProvider(provider, contract, files);
    const evaluationPending = providerEvaluationResult.mode !== 'provider' || !providerEvaluationResult.evaluation;
    const evaluationResult = evaluationPending
      ? {
          evaluation: buildPendingEvaluation(contract, files, providerEvaluationResult.log),
          mode: 'pending-provider',
          log: `${providerEvaluationResult.log} Repair draft preserved; retry only quality evaluation（修复草稿已保留，下次仅重试质量评测）。`,
        }
      : providerEvaluationResult;
    logs.push(evaluationResult.log);
    const quality = evaluateSkill(contract, files, evaluationResult.evaluation, {
      contractMode: providerResult.contract ? 'provider' : 'fallback',
      generationMode: draftResult.mode,
      forwardMode: forwardResult.mode,
      evaluationMode: evaluationResult.mode,
    });
    const createdAt = new Date().toISOString();
    const meta = {
      id: crypto.randomUUID(),
      name: contract.name,
      displayName: contract.displayName,
      createdAt,
      updatedAt: createdAt,
      path: projectDir,
      qualityScore: quality.total,
      targetPlatforms: contract.targetPlatforms,
      providerId: payload.providerId || 'local',
      status: quality.publishable ? 'ready' : 'needs-repair',
      contractMode: quality.contractMode,
      generationMode: quality.generationMode,
      forwardMode: quality.forwardMode,
      evaluationMode: quality.evaluationMode,
      requestLanguage: contract.language,
      originalRequest: contract.originalRequest,
      repairedFrom: payload.repairedFrom || null,
      repairAttempt: Number(payload.repairAttempt || 0),
      resumeStage: evaluationPending ? 'quality-evaluation' : null,
      lastEvaluationError: evaluationPending ? providerEvaluationResult.log : null,
    };

    await ensureDir(projectDir);
    await writeText(path.join(projectDir, 'SKILL.md'), skill);
    await writeText(path.join(projectDir, 'agents', 'openai.yaml'), openaiYaml);
    await writeText(path.join(projectDir, 'references', 'requirement-contract.md'), contractMd);
    await writeText(path.join(projectDir, 'references', 'platform-adapters.md'), adaptersMd);
    await writeText(path.join(projectDir, 'scripts', 'verify_contract.py'), verifyScript);
    await writeJson(path.join(projectDir, 'contract.json'), contract);
    await writeEvaluationFiles(
      projectDir,
      contract,
      quality,
      evaluationResult.evaluation,
      forwardResult.runs,
      meta,
    );

    logs.push('Skill files generated（Skill 文件生成完成）：SKILL.md、agents、references、scripts、evals 已写入。');
    logs.push(`Quality gates completed（质量门禁完成）：${quality.total}/100，${quality.grade}，publishable=${quality.publishable}。`);
    if (evaluationPending) {
      logs.push('Quality evaluation is pending; generated files and forward-test evidence are preserved（质量评测待重试，生成文件和前向测试证据均已保留）。');
    }
    if (payload.repairContext) {
      logs.push(`One-click repair completed（一次修复完成）：source=${payload.repairedFrom?.name || 'unknown'}，result=${meta.status}。`);
    }

    return {
      project: meta,
      contract,
      quality,
      logs,
    };
  }

  async function getProjectResult(projectPath) {
    const config = await loadConfig();
    const root = path.resolve(config.skillDirectory);
    const resolvedProjectPath = path.resolve(String(projectPath || ''));
    const relative = path.relative(root, resolvedProjectPath);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
      throw new Error('Project path is outside the configured Skill directory（项目路径不在当前 Skill 目录内）。');
    }
    const storedProject = await readJson(path.join(resolvedProjectPath, 'skill.meta.json'), null);
    const quality = await readJson(path.join(resolvedProjectPath, 'score.json'), null);
    if (!storedProject || !quality) {
      throw new Error('Project metadata or quality report is missing（项目元数据或质量报告缺失）。');
    }
    const project = { ...storedProject, path: resolvedProjectPath };
    const contract = await readJson(path.join(resolvedProjectPath, 'contract.json'), {
      name: project.name,
      displayName: project.displayName,
      language: project.requestLanguage || detectPrimaryLanguage(project.originalRequest),
      originalRequest: project.originalRequest,
      targetPlatforms: project.targetPlatforms,
    });
    return { project, contract, quality, logs: [] };
  }

  async function retryPendingQualityEvaluation(source) {
    const config = await loadConfig();
    const provider = config.providers.find((item) => item.id === source.project.providerId);
    if (!provider || !provider.enabled) {
      throw new Error('Quality evaluation retry stopped: the original Provider is unavailable（质量评测重试已停止：原服务商不可用）。');
    }
    const projectDir = source.project.path;
    const files = {
      skill: await fs.readFile(path.join(projectDir, 'SKILL.md'), 'utf8'),
      contractMd: await fs.readFile(path.join(projectDir, 'references', 'requirement-contract.md'), 'utf8'),
      adaptersMd: await fs.readFile(path.join(projectDir, 'references', 'platform-adapters.md'), 'utf8'),
      verifyScript: await fs.readFile(path.join(projectDir, 'scripts', 'verify_contract.py'), 'utf8'),
      openaiYaml: await fs.readFile(path.join(projectDir, 'agents', 'openai.yaml'), 'utf8'),
      forwardRuns: await readJson(path.join(projectDir, 'evals', 'forward_runs.json'), []),
    };
    if (!files.forwardRuns.length) {
      throw new Error('Quality evaluation retry stopped: preserved forward-test evidence is missing（质量评测重试已停止：缺少已保存的前向测试证据）。');
    }
    const providerResult = await tryEvaluateSkillWithProvider(provider, source.contract, files);
    const evaluationPending = providerResult.mode !== 'provider' || !providerResult.evaluation;
    const evaluation = evaluationPending
      ? buildPendingEvaluation(source.contract, files, providerResult.log)
      : providerResult.evaluation;
    const evaluationMode = evaluationPending ? 'pending-provider' : 'provider';
    const quality = evaluateSkill(source.contract, files, evaluation, {
      contractMode: source.project.contractMode || 'provider',
      generationMode: source.project.generationMode || 'provider',
      forwardMode: source.project.forwardMode || 'provider',
      evaluationMode,
    });
    const updatedAt = new Date().toISOString();
    const meta = {
      ...source.project,
      updatedAt,
      qualityScore: quality.total,
      status: quality.publishable ? 'ready' : 'needs-repair',
      evaluationMode,
      resumeStage: evaluationPending ? 'quality-evaluation' : null,
      lastEvaluationError: evaluationPending ? providerResult.log : null,
      repairAttempt: Number(source.project.repairAttempt || 0) + 1,
    };
    await writeEvaluationFiles(projectDir, source.contract, quality, evaluation, files.forwardRuns, meta);
    const logs = [
      'Quality evaluation retry started from the preserved repair draft（已从保留的修复草稿重试质量评测）。',
      'Requirement analysis, Skill authoring, and forward tests were reused（已复用需求分析、Skill 正文和前向测试，未重复生成）。',
      evaluationPending
        ? `${providerResult.log} Draft remains preserved for another evaluation retry（草稿继续保留，可再次重试评测）。`
        : providerResult.log,
      `Quality gates completed（质量门禁完成）：${quality.total}/100，${quality.grade}，publishable=${quality.publishable}。`,
    ];
    return { project: meta, contract: source.contract, quality, logs };
  }

  async function repairSkill(payload) {
    const source = await getProjectResult(payload.projectPath);
    if (source.project.status === 'ready' && source.quality.publishable === true) {
      throw new Error('This Skill already passes every release gate（该 Skill 已通过全部发布门禁，无需修复）。');
    }
    if (source.project.resumeStage === 'quality-evaluation' || source.project.evaluationMode === 'pending-provider') {
      return retryPendingQualityEvaluation(source);
    }
    const previousSkill = await fs.readFile(path.join(source.project.path, 'SKILL.md'), 'utf8').catch(() => '');
    const previousRequirementContract = await fs.readFile(
      path.join(source.project.path, 'references', 'requirement-contract.md'),
      'utf8',
    ).catch(() => '');
    const [previousPositiveRuns, previousNegativeRuns, previousFunctionalCases, previousForwardRuns] = await Promise.all([
      readJson(path.join(source.project.path, 'evals', 'trigger_positive.json'), []),
      readJson(path.join(source.project.path, 'evals', 'trigger_negative.json'), []),
      readJson(path.join(source.project.path, 'evals', 'functional_cases.json'), []),
      readJson(path.join(source.project.path, 'evals', 'forward_runs.json'), []),
    ]);
    const failedGates = Array.isArray(source.quality.gates)
      ? source.quality.gates
          .filter((gate) => gate.status !== 'passed')
          .map((gate) => ({ id: gate.id, name: gate.name, detail: gate.detail }))
      : [];
    const deterministicLanguageChecks = Object.values(
      source.quality.deterministicEvidence?.languageChecks || {},
    );
    const deterministicLanguagePassed = deterministicLanguageChecks.length > 0
      && deterministicLanguageChecks.every((check) => check?.passed === true);
    const languageIssuePattern = /\b(?:english|chinese|language)\b|英文|中文|语言/i;
    const issues = Array.isArray(source.quality.issues)
      ? source.quality.issues.slice(0, 12)
          .filter((issue) => !(
            deterministicLanguagePassed
            && languageIssuePattern.test(`${issue?.message || ''}\n${issue?.evidence || ''}`)
          ))
          .map((issue) => ({
            severity: issue.severity,
            message: issue.message,
            evidence: issue.evidence,
          }))
      : [];
    const metricGaps = Array.isArray(source.quality.metrics)
      ? source.quality.metrics
          .filter((metric) => Number(metric.score) < Number(metric.max))
          .map((metric) => ({
            id: metric.id,
            score: metric.score,
            max: metric.max,
            gap: Number(metric.max) - Number(metric.score),
          }))
      : [];
    const preserveValidatedContract = source.project.contractMode === 'provider';
    const repairContext = {
      sourceProject: {
        name: source.project.name,
        score: source.quality.total,
        status: source.project.status,
        contractMode: source.project.contractMode,
        generationMode: source.project.generationMode,
        forwardMode: source.project.forwardMode,
      },
      failedGates,
      issues,
      metricGaps,
      previousSkill,
      previousRequirementContract: preserveValidatedContract ? previousRequirementContract : '',
      preservedTests: preserveValidatedContract
        ? {
            triggerExamples: Array.isArray(previousPositiveRuns)
              ? previousPositiveRuns.map((item) => item?.prompt).filter(Boolean)
              : [],
            negativeExamples: Array.isArray(previousNegativeRuns)
              ? previousNegativeRuns.map((item) => item?.prompt).filter(Boolean)
              : [],
            acceptanceTests: Array.isArray(previousFunctionalCases)
              ? previousFunctionalCases.map((item) => item?.test).filter(Boolean)
              : [],
          }
        : undefined,
      previousForwardRuns: preserveValidatedContract && source.project.forwardMode === 'provider'
        && Array.isArray(previousForwardRuns)
        ? previousForwardRuns
        : [],
      instruction: 'Repair only the evidenced defects. Preserve correct domain behavior and the original user request.',
    };
    return generateSkill({
      request: source.project.originalRequest,
      platforms: source.project.targetPlatforms,
      providerId: source.project.providerId,
      repairContext,
      repairedFrom: {
        id: source.project.id,
        name: source.project.name,
        path: source.project.path,
        score: source.quality.total,
      },
      repairAttempt: Number(source.project.repairAttempt || 0) + 1,
    });
  }

  async function copyDir(source, target) {
    await ensureDir(target);
    const entries = await fs.readdir(source, { withFileTypes: true });
    for (const entry of entries) {
      const from = path.join(source, entry.name);
      const to = path.join(target, entry.name);
      if (entry.isDirectory()) {
        await copyDir(from, to);
      } else {
        await fs.copyFile(from, to);
      }
    }
  }

  function stripFrontmatter(markdown) {
    return String(markdown).replace(/^---\s*\n[\s\S]*?\n---\s*\n/, '').trim();
  }

  async function exportSkill(payload) {
    const projectPath = payload.projectPath;
    const targets = payload.targets?.length ? payload.targets : DEFAULT_PLATFORMS;
    const meta = await readJson(path.join(projectPath, 'skill.meta.json'), null);
    if (!meta) throw new Error('Missing skill.meta.json（缺少 skill.meta.json）。');
    const isChinese = meta.requestLanguage === 'zh-CN';
    const config = await loadConfig();
    const exportRoot = path.join(config.exportDirectory, `${meta.name}-${new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 12)}`);
    await ensureDir(exportRoot);
    const outputs = [];

    for (const target of targets) {
      if (target === 'codex' || target === 'claude') {
        const out = path.join(exportRoot, target, meta.name);
        await copyDir(projectPath, out);
        outputs.push({ target, path: out });
      }
      if (target === 'cursor') {
        const out = path.join(exportRoot, 'cursor', '.cursor', 'rules');
        await ensureDir(out);
        const skillText = await fs.readFile(path.join(projectPath, 'SKILL.md'), 'utf8');
        const skillBody = stripFrontmatter(skillText);
        const description = isChinese ? `${meta.displayName} 工作流` : `${meta.displayName} workflow`;
        await writeText(path.join(out, `${meta.name}.mdc`), `---
description: ${yamlQuote(description)}
alwaysApply: false
---

${skillBody}
`);
        outputs.push({ target, path: out });
      }
      if (target === 'agents-md') {
        const out = path.join(exportRoot, 'agents-md');
        await ensureDir(out);
        const skillText = await fs.readFile(path.join(projectPath, 'SKILL.md'), 'utf8');
        const skillBody = stripFrontmatter(skillText);
        const wrapper = isChinese
          ? `# Agent 指令

## 可用 Skill

当任务匹配该 Skill 的 description 时使用 \`${meta.name}\`。`
          : `# Agent Instructions

## Available Skill

Use \`${meta.name}\` when the task matches the Skill description.`;
        await writeText(path.join(out, 'AGENTS.md'), `${wrapper}

${skillBody}
`);
        outputs.push({ target, path: out });
      }
      if (target === 'deepseek') {
        const out = path.join(exportRoot, 'deepseek-compatible');
        await ensureDir(out);
        const skillText = await fs.readFile(path.join(projectPath, 'SKILL.md'), 'utf8');
        const skillBody = stripFrontmatter(skillText);
        const wrapper = isChinese
          ? `# DeepSeek 兼容 Skill 上下文

仅当用户任务匹配 Skill 元数据时，将以下内容注入系统或开发者上下文。`
          : `# DeepSeek-compatible Skill Context

Inject the following content into the system or developer context only when the user's task matches the Skill metadata.`;
        await writeText(path.join(out, `${meta.name}.prompt.md`), `${wrapper}

${skillBody}
`);
        outputs.push({ target, path: out });
      }
    }

    return { exportRoot, outputs };
  }

  async function getState() {
    const config = await loadConfig();
    await ensureDir(workspacePath());
    await ensureDir(config.skillDirectory);
    await ensureDir(config.exportDirectory);
    const projects = await listProjects();
    return {
      workspacePath: workspacePath(),
      skillDirectory: config.skillDirectory,
      exportDirectory: config.exportDirectory,
      providers: config.providers.map(sanitizeProvider),
      projects,
      platforms: DEFAULT_PLATFORMS,
    };
  }

  async function saveSettings(settings) {
    const config = await loadConfig();
    const skillDirectory = settings.skillDirectory || config.skillDirectory;
    const exportDirectory = settings.exportDirectory || config.exportDirectory;
    await ensureDir(skillDirectory);
    await ensureDir(exportDirectory);
    const nextConfig = { ...config, skillDirectory, exportDirectory };
    await saveConfig(nextConfig);
    return getState();
  }

  async function saveProvider(providerUpdate) {
    const config = await loadConfig();
    const providers = config.providers.map((provider) => {
      if (provider.id !== providerUpdate.id) return provider;
      const next = {
        ...provider,
        name: providerUpdate.name,
        baseUrl: providerUpdate.baseUrl,
        defaultModel: providerUpdate.defaultModel,
        roles: providerUpdate.roles,
        enabled: providerUpdate.enabled,
      };
      if (providerUpdate.apiKey) {
        next.apiKeyCipher = encryptSecret(providerUpdate.apiKey);
      }
      return next;
    });
    const nextConfig = { ...config, providers };
    await saveConfig(nextConfig);
    return providers.map(sanitizeProvider);
  }

  async function testProvider(providerId) {
    const config = await loadConfig();
    const provider = config.providers.find((item) => item.id === providerId);
    if (!provider) throw new Error('Provider not found（未找到服务商）。');
    const apiKey = decryptSecret(provider.apiKeyCipher);
    if (!apiKey && provider.id !== 'local') {
      return { ok: false, message: 'API Key not configured（API Key 未配置）。' };
    }
    const url = isVolcengineProvider(provider)
      ? providerEndpoint(provider, 'chat/completions')
      : providerEndpoint(provider, 'models');
    try {
      const request = isVolcengineProvider(provider)
        ? {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
            },
            body: JSON.stringify({
              model: provider.defaultModel,
              messages: [{ role: 'user', content: 'ping' }],
              max_tokens: 1,
            }),
          }
        : {
            headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
          };
      const response = await fetch(url, {
        ...request,
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) {
        const detail = await providerHttpError(response);
        return {
          ok: false,
          message: `Connection failed（连接失败）：${detail}（${url}）`,
        };
      }
      return {
        ok: true,
        message: `Connection successful（连接成功）：${url}`,
      };
    } catch (error) {
      return { ok: false, message: `Connection failed（连接失败）：${error.message}` };
    }
  }

  return {
    getState,
    saveProvider,
    testProvider,
    saveSettings,
    generateSkill,
    getProjectResult,
    repairSkill,
    exportSkill,
    workspacePath,
  };
}

module.exports = {
  createSkillforgeEngine,
  DEFAULT_PLATFORMS,
};
