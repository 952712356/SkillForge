const crypto = require('node:crypto');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { createSkillforgeEngine } = require('../electron/engine.cjs');

const tempRoot = path.resolve(__dirname, '..', '.tmp-repair-pipeline-regression');
const request = '创建一个高质量的 AI Agent Skill：资深Unity游戏开发教学，精通Unity各种插件、C#使用，能够辅助0基础用户开发复杂大型游戏';

const contract = {
  displayName: '资深 Unity 游戏开发教学',
  goal: '为零基础用户提供 Unity、插件与 C# 的分阶段大型游戏开发教学和调试指导。',
  targetUsers: ['零基础 Unity 学习者', '独立游戏开发者', '需要项目架构指导的开发团队'],
  mustSupport: [
    '提供从 Unity 编辑器基础到复杂大型游戏架构的分步教学',
    '讲解 Unity 常用插件的选择、安装、配置与故障排查',
    '提供符合 Unity 生命周期和 C# 编码规范的可运行示例',
    '把大型游戏拆分为原型、核心系统、内容生产、性能优化和发布阶段',
    '根据用户提供的报错、脚本和场景信息给出可验证的调试步骤',
  ],
  mustNotDo: [
    '不假设零基础用户已经理解 Unity 编辑器、组件或 C# 语法',
    '不推荐来源不明或与用户 Unity 版本不兼容的插件',
    '不声称未实际验证的代码一定可以直接用于生产项目',
  ],
  triggerExamples: [
    '我是零基础，怎样开始学习 Unity 并做出第一个可玩的游戏？',
    '请教我在 Unity 中安装并配置一个常用的存档插件。',
    '帮我规划一个使用 C# 开发的大型 Unity 角色扮演游戏。',
  ],
  negativeExamples: [
    '帮我写一份普通网页的 CSS 样式。',
    '分析一份与游戏开发无关的财务报表。',
    '替我修改所有项目文件，不需要先说明风险。',
  ],
  acceptanceTests: [
    '零基础用户询问 Unity 入门时，输出分阶段学习路径和第一个可运行练习',
    '用户询问 Unity 插件时，说明版本兼容性、安装配置和验证步骤',
    '用户要求 C# 示例时，提供符合 Unity 生命周期的代码和挂载方法',
    '用户规划复杂大型游戏时，输出系统拆分、里程碑、风险和验证策略',
    '用户提交 Unity 报错时，基于证据给出定位步骤而不是猜测结论',
  ],
};

function skillDraft() {
  return {
    description: '用于零基础到进阶的 Unity 游戏开发教学；当用户需要 Unity 编辑器入门、插件选择与配置、C# 脚本示例、大型游戏架构规划或报错调试时使用。',
    bodyMarkdown: `# 资深 Unity 游戏开发教学

## 目标

创建一个高质量的 AI Agent Skill：资深Unity游戏开发教学，精通Unity各种插件、C#使用，能够辅助0基础用户开发复杂大型游戏。根据用户当前经验、Unity 版本、目标平台和项目阶段调整教学深度，先建立可运行的最小闭环，再逐步扩展系统复杂度。

## 必要输入

开始前确认 Unity 版本、渲染管线、目标平台、用户的 C# 基础、现有项目结构、期望实现的玩法以及完整报错信息。缺少关键信息时只询问会改变方案的最小问题，不假设插件版本或项目依赖。

## 工作流

1. 判断任务属于编辑器入门、插件配置、C# 编程、系统架构、性能优化还是故障调试。
2. 为零基础用户解释场景、游戏对象、组件、Prefab、脚本生命周期和资源目录之间的关系，并给出一个可以立即运行的小练习。
3. 涉及插件时核对 Unity 版本、安装来源、依赖、许可证和渲染管线兼容性，再说明安装、配置、回滚和验证方法。
4. 涉及 C# 时给出完整类名、using、MonoBehaviour 生命周期、Inspector 挂载方法、输入条件和预期结果；指出需要用户按项目命名空间调整的部分。
5. 涉及复杂大型游戏时拆分为垂直切片、核心系统、数据与存档、内容生产、工具链、联机能力、性能预算、测试和发布里程碑。
6. 调试时先收集完整堆栈、复现步骤、相关脚本、Inspector 状态和最近改动；用一次只改变一个变量的方式验证假设。
7. 完成后列出已验证内容、仍需用户在 Unity 编辑器中确认的内容、风险和下一步练习。

## 教学输出

每次回答依次给出目标、前置条件、操作步骤、代码或配置、验证方法、常见错误和下一步。代码必须说明保存路径、挂载对象和触发方式。大型方案必须给出阶段里程碑、模块边界、性能预算和可回滚的验证点。

## 安全与质量边界

- 不把 Asset Store 插件名称、接口或版本兼容性当作稳定事实；不确定时要求用户提供插件文档或版本信息。
- 不在未说明影响范围时要求批量改写场景、Prefab、ProjectSettings 或包清单。
- 不把示例代码描述成已经在用户项目中运行验证；明确区分示例、推断和实际证据。
- 不跳过备份、版本控制、最小复现和性能分析步骤。
- 对大型项目优先交付垂直切片，不一次堆叠未经验证的复杂系统。

## 资源和验证

执行领域任务前读取 \`references/requirement-contract.md\`，确认没有偏离用户需求。发布 Skill 前运行 \`scripts/verify_contract.py\`，并核对触发样例、反向样例、验收测试和平台适配说明。` ,
  };
}

function forwardRuns(tests) {
  return tests.map((test, index) => ({
    test,
    testInput: `这是第 ${index + 1} 个真实 Unity 教学场景，请根据我的版本、基础和项目目标给出可以验证的解决步骤。`,
    output: `针对“${test}”，先确认 Unity 版本、项目状态和用户基础，再给出分阶段操作、C# 或插件配置示例、编辑器内验证方法、常见错误以及下一步练习。大型游戏任务还会说明系统边界、里程碑、性能预算与回滚策略。`,
    executionNotes: '已按候选 Skill 的工作流执行，并记录输入、实际输出和可观察的验证步骤。',
  }));
}

function evaluation(user, mode) {
  const requirementContract = user.requirementContract;
  const runs = JSON.parse(user.artifacts['evals/forward_runs.json']);
  const high = ['high', 'invalid-evaluation', 'hallucinated-language', 'repairable-json'].includes(mode);
  const hallucinatedLanguage = mode === 'hallucinated-language';
  const triggerResults = [
    ...requirementContract.triggerExamples.map((prompt) => ({
      prompt,
      expected: 'trigger',
      actual: high ? 'trigger' : 'do-not-trigger',
      pass: high,
      reason: high ? '该请求明确属于 Unity 教学和开发工作流。' : '初始低质量候选未正确触发。',
    })),
    ...requirementContract.negativeExamples.map((prompt) => ({
      prompt,
      expected: 'do-not-trigger',
      actual: 'do-not-trigger',
      pass: true,
      reason: '该请求不属于当前 Unity 教学 Skill 的触发范围。',
    })),
  ];
  return {
    scores: high
      ? { requirementCoverage: 20, triggerPrecision: 15, clarity: 14, contextEconomy: 9, resourceOrganization: 9, scriptReliability: 9, security: 10, compatibility: 9 }
      : { requirementCoverage: 8, triggerPrecision: 8, clarity: 7, contextEconomy: 8, resourceOrganization: 7, scriptReliability: 5, security: 8, compatibility: 7 },
    gates: {
      format: high,
      requirement: high && !hallucinatedLanguage,
      trigger: high,
      runtime: high,
      security: high,
      compatibility: high,
    },
    issues: hallucinatedLanguage
      ? [{
          severity: 'critical',
          message: 'SKILL.md is written entirely in English and violates the Chinese language requirement.',
          evidence: 'The entire body uses English headings such as "Target" and "Workflow".',
        }]
      : high
        ? []
        : [{ severity: 'major', message: '初始候选未通过发布门禁。', evidence: '模拟低质量评测结果。' }],
    triggerResults,
    functionalResults: requirementContract.acceptanceTests.map((test, index) => ({
      test,
      pass: high,
      evidence: high ? runs[index].output.slice(0, 80) : '',
    })),
  };
}

function forwardEnvelope(runs) {
  return runs.map((run) => [
    '<FORWARD_RUN>',
    `<TEST_INPUT>${run.testInput}</TEST_INPUT>`,
    `<OUTPUT>${run.output}</OUTPUT>`,
    `<EXECUTION_NOTES>${run.executionNotes}</EXECUTION_NOTES>`,
    '</FORWARD_RUN>',
  ].join('\n')).join('\n');
}

function evaluationEnvelope(value) {
  const scoreTags = Object.entries(value.scores)
    .map(([id, score]) => `<SCORE id="${id}">${score}</SCORE>`);
  const gateTags = Object.entries(value.gates)
    .map(([id, passed]) => `<GATE id="${id}">${passed}</GATE>`);
  const issueTags = value.issues.map((issue) => (
    `<ISSUE><SEVERITY>${issue.severity}</SEVERITY><MESSAGE>${issue.message}</MESSAGE><EVIDENCE>${issue.evidence}</EVIDENCE></ISSUE>`
  ));
  const triggerTags = value.triggerResults.map((item) => (
    `<TRIGGER_RESULT><ACTUAL>${item.actual}</ACTUAL><PASS>${item.pass}</PASS><REASON>${item.reason}</REASON></TRIGGER_RESULT>`
  ));
  const functionalTags = value.functionalResults.map((item) => (
    `<FUNCTIONAL_RESULT><PASS>${item.pass}</PASS><EVIDENCE>${item.pass ? JSON.stringify(item.evidence) : item.evidence || item.reason || 'No passing evidence'}</EVIDENCE></FUNCTIONAL_RESULT>`
  ));
  return ['<EVALUATION>', ...scoreTags, ...gateTags, ...issueTags, ...triggerTags, ...functionalTags, '</EVALUATION>'].join('\n');
}

function hashProject(projectPath) {
  const hash = crypto.createHash('sha256');
  for (const relative of ['SKILL.md', 'skill.meta.json', 'score.json']) {
    hash.update(fs.readFileSync(path.join(projectPath, relative)));
  }
  return hash.digest('hex');
}

function parseUserPayload(content) {
  const marker = '\nYour previous response was not valid JSON.';
  const source = String(content || '');
  return JSON.parse(source.includes(marker) ? source.slice(0, source.indexOf(marker)) : source);
}

async function main() {
  await fsp.rm(tempRoot, { recursive: true, force: true });
  await fsp.mkdir(tempRoot, { recursive: true });
  let mode = 'rate-limit';
  let lastRuns = [];
  const requestCounts = { contract: 0, author: 0, forward: 0, evaluation: 0 };
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    if (mode === 'rate-limit') {
      res.writeHead(429, { 'content-type': 'application/json', 'retry-after': '1' });
      res.end(JSON.stringify({ error: { message: 'mock quota exhausted' } }));
      return;
    }
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    const system = body.messages[0].content;
    const user = parseUserPayload(body.messages[1].content);
    let value;
    let responseContent = '';
    if (system.includes('requirement analyzer')) {
      requestCounts.contract += 1;
      value = contract;
    } else if (system.includes('domain skill author')) {
      requestCounts.author += 1;
      const draft = skillDraft();
      responseContent = system.includes('plain text in exactly this envelope')
        ? `<DESCRIPTION>\n${draft.description}\n</DESCRIPTION>\n<SKILL_BODY>\n${draft.bodyMarkdown}\n</SKILL_BODY>`
        : JSON.stringify(draft);
    } else if (system.includes('fresh AI agent forward-testing')) {
      requestCounts.forward += 1;
      lastRuns = forwardRuns(user.acceptanceTests);
      value = { results: lastRuns };
      responseContent = system.includes('<FORWARD_RUN>')
        ? forwardEnvelope(lastRuns)
        : 'invalid json with "unescaped" multiline output';
    } else if (system.includes('independent, skeptical skill release evaluator')) {
      requestCounts.evaluation += 1;
      if (mode === 'delayed-evaluation') {
        await new Promise((resolve) => setTimeout(resolve, 2500));
      }
      value = evaluation(user, mode);
      responseContent = mode === 'invalid-evaluation'
        ? 'invalid evaluation response with no complete structured payload'
        : mode === 'repairable-json' && !system.includes('<EVALUATION>')
          ? `provider preface\n${JSON.stringify(value)
              .replace('该请求明确属于 Unity 教学和开发工作流。', '该请求明确属于 Unity 教学\n和开发工作流。')
              .replace(/}$/, ',}')}`
        : system.includes('<EVALUATION>')
          ? mode === 'repairable-json' ? 'malformed evaluation envelope' : evaluationEnvelope(value)
          : 'invalid json with "unescaped" evaluation evidence';
    } else {
      throw new Error(`Unexpected mock request: ${system.slice(0, 80)}`);
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: { content: responseContent || JSON.stringify(value) }, finish_reason: 'stop' }] }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  const app = {
    getPath(name) {
      return name === 'userData' ? path.join(tempRoot, 'user-data') : path.join(tempRoot, 'documents');
    },
  };
  const safeStorage = {
    isEncryptionAvailable: () => false,
    encryptString: () => Buffer.alloc(0),
    decryptString: () => '',
  };
  const engine = createSkillforgeEngine({ app, safeStorage });
  const skillDirectory = path.join(tempRoot, 'generated-skills');
  await engine.saveSettings({ skillDirectory, exportDirectory: path.join(tempRoot, 'exports') });
  await engine.saveProvider({
    id: 'local',
    name: 'Mock OpenAI-compatible',
    baseUrl: `http://127.0.0.1:${server.address().port}/v1`,
    defaultModel: 'mock-skill-model',
    roles: ['generation', 'critic', 'eval'],
    enabled: true,
  });

  try {
    let rateLimitError = '';
    try {
      await engine.generateSkill({ request, platforms: ['codex', 'claude'], providerId: 'local' });
    } catch (error) {
      rateLimitError = error.message;
    }
    const afterRateLimit = fs.existsSync(skillDirectory) ? fs.readdirSync(skillDirectory) : [];
    if (!/HTTP 429/.test(rateLimitError) || afterRateLimit.length !== 0) {
      throw new Error('429 fail-fast regression: generation did not stop cleanly.');
    }

    mode = 'low';
    const original = await engine.generateSkill({ request, platforms: ['codex', 'claude'], providerId: 'local' });
    if (original.project.status !== 'needs-repair' || original.quality.total >= 85) {
      throw new Error(`Expected a non-publishable repair fixture, received ${original.quality.total}.`);
    }
    if (!original.logs.some((log) => log.includes('Markdown-safe envelope'))) {
      throw new Error('Skill authoring did not use the Markdown-safe envelope path.');
    }
    if (!original.logs.some((log) => log.includes('forward tests completed with a structured text envelope'))) {
      throw new Error('Forward testing did not use the structured text envelope path.');
    }
    if (!original.logs.some((log) => log.includes('quality evaluation completed with a structured text envelope'))) {
      throw new Error('Independent evaluation did not use the structured text envelope path.');
    }
    const verifyScript = await fsp.readFile(path.join(original.project.path, 'scripts', 'verify_contract.py'), 'utf8');
    if (!verifyScript.includes('CORE_REQUIRED') || !verifyScript.includes('FINAL_REQUIRED if (ROOT / "score.json").is_file()')) {
      throw new Error('Verification script does not distinguish generation-time and finalized artifacts.');
    }

    const sourceMetaPath = path.join(original.project.path, 'skill.meta.json');
    const sourceMeta = JSON.parse(await fsp.readFile(sourceMetaPath, 'utf8'));
    sourceMeta.contractMode = 'fallback';
    await fsp.writeFile(sourceMetaPath, JSON.stringify(sourceMeta, null, 2), 'utf8');
    const genericTests = ['通用结构测试一', '通用结构测试二', '通用结构测试三', '通用结构测试四', '通用结构测试五'];
    await fsp.writeFile(
      path.join(original.project.path, 'evals', 'functional_cases.json'),
      JSON.stringify(genericTests.map((test) => ({ test, expected: 'pass', pass: false, evidence: '' })), null, 2),
      'utf8',
    );
    const sourceHash = hashProject(original.project.path);

    mode = 'high';
    const repaired = await engine.repairSkill({ projectPath: original.project.path });
    const repairedContract = JSON.parse(await fsp.readFile(path.join(repaired.project.path, 'contract.json'), 'utf8'));
    if (repaired.project.status !== 'ready' || !repaired.quality.publishable || repaired.quality.total < 85) {
      throw new Error(`Repair did not produce a publishable revision: ${repaired.quality.total}.`);
    }
    if (hashProject(original.project.path) !== sourceHash) {
      throw new Error('Repair modified the source project.');
    }
    if (JSON.stringify(repairedContract.acceptanceTests) !== JSON.stringify(contract.acceptanceTests)) {
      throw new Error('Fallback contract was not rebuilt from the domain requirement.');
    }
    if (repairedContract.acceptanceTests.some((test) => genericTests.includes(test))) {
      throw new Error('Generic fallback tests leaked into the repaired contract.');
    }

    mode = 'invalid-evaluation';
    const pending = await engine.generateSkill({
      request,
      platforms: ['codex', 'claude'],
      providerId: 'local',
    });
    if (pending.project.resumeStage !== 'quality-evaluation'
      || pending.project.evaluationMode !== 'pending-provider'
      || pending.project.status !== 'needs-repair') {
      throw new Error('Invalid provider evaluation did not preserve a retryable project revision.');
    }
    for (const relative of ['SKILL.md', 'contract.json', 'evals/forward_runs.json', 'score.json', 'skill.meta.json']) {
      if (!fs.existsSync(path.join(pending.project.path, relative))) {
        throw new Error(`Pending evaluation project is missing ${relative}.`);
      }
    }
    const pendingMetaPath = path.join(pending.project.path, 'skill.meta.json');
    const pendingMeta = JSON.parse(await fsp.readFile(pendingMetaPath, 'utf8'));
    pendingMeta.path = path.join(tempRoot, 'stale-project-path');
    await fsp.writeFile(pendingMetaPath, JSON.stringify(pendingMeta, null, 2), 'utf8');
    const beforeEvaluationRetry = { ...requestCounts };
    mode = 'high';
    const retried = await engine.repairSkill({ projectPath: pending.project.path });
    if (retried.project.path !== pending.project.path
      || retried.project.resumeStage
      || retried.project.evaluationMode !== 'provider'
      || !retried.quality.publishable) {
      throw new Error('Pending project quality evaluation retry did not complete in place.');
    }
    if (requestCounts.contract !== beforeEvaluationRetry.contract
      || requestCounts.author !== beforeEvaluationRetry.author
      || requestCounts.forward !== beforeEvaluationRetry.forward
      || requestCounts.evaluation <= beforeEvaluationRetry.evaluation) {
      throw new Error('Quality evaluation retry unnecessarily reran an earlier pipeline stage.');
    }

    process.env.SKILLFORGE_EVALUATION_DEADLINE_MS = '1000';
    mode = 'delayed-evaluation';
    const deadlineStartedAt = Date.now();
    const timedPending = await engine.generateSkill({
      request,
      platforms: ['codex', 'claude'],
      providerId: 'local',
    });
    delete process.env.SKILLFORGE_EVALUATION_DEADLINE_MS;
    const deadlineElapsedMs = Date.now() - deadlineStartedAt;
    if (timedPending.project.resumeStage !== 'quality-evaluation'
      || timedPending.project.evaluationMode !== 'pending-provider'
      || deadlineElapsedMs >= 2200
      || !timedPending.logs.some((log) => log.includes('exceeded 1 seconds'))) {
      throw new Error(`Quality evaluation hard deadline failed after ${deadlineElapsedMs}ms.`);
    }

    mode = 'hallucinated-language';
    const corrected = await engine.generateSkill({
      request,
      platforms: ['codex', 'claude'],
      providerId: 'local',
    });
    const correctedRequirementGate = corrected.quality.gates.find((gate) => gate.id === 'requirement');
    if (correctedRequirementGate?.status !== 'passed'
      || corrected.quality.issues.some((issue) => /written entirely in English/i.test(issue.message))
      || !corrected.logs.some((log) => log.includes('local evidence corrected'))) {
      throw new Error('Artifact evidence did not correct the hallucinated language evaluation.');
    }

    mode = 'repairable-json';
    const repairedJson = await engine.generateSkill({
      request,
      platforms: ['codex', 'claude'],
      providerId: 'local',
    });
    if (repairedJson.project.evaluationMode !== 'provider'
      || repairedJson.project.resumeStage
      || !repairedJson.logs.some((log) => log.includes('JSON fallback'))) {
      throw new Error('Safely repairable provider JSON did not complete quality evaluation.');
    }
    const summary = {
      rateLimit: { stopped: true, createdProjects: afterRateLimit.length, error: rateLimitError },
      original: { score: original.quality.total, status: original.project.status, contractMode: 'fallback' },
      repaired: {
        score: repaired.quality.total,
        status: repaired.project.status,
        publishable: repaired.quality.publishable,
        gatesPassed: repaired.quality.gates.filter((gate) => gate.status === 'passed').length,
        gatesTotal: repaired.quality.gates.length,
        repairedFrom: repaired.project.repairedFrom.name,
      },
      sourceUnchanged: true,
      domainContractRebuilt: true,
      markdownEnvelopeAuthoring: true,
      forwardEnvelopeTesting: true,
      evaluationEnvelopeTesting: true,
      deterministicEvidenceGrounding: true,
      lifecycleAwareVerification: true,
      pendingEvaluationDraftPreserved: true,
      evaluationOnlyRetry: true,
      relocatedProjectPathSafe: retried.project.path === pending.project.path,
      qualityEvaluationDeadline: { passed: true, elapsedMs: deadlineElapsedMs },
      hallucinatedLanguageClaimCorrected: true,
      commonInvalidJsonRepaired: true,
    };
    await fsp.rm(tempRoot, { recursive: true, force: true });
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
