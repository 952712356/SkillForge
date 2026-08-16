const { chromium } = require('playwright');

const requests = {
  zh: '创建一个专注于 TypeScript 拉取请求审查的 Skill。它必须检查差异中的正确性问题、安全漏洞、功能回归和缺失测试。输出必须包含严重级别、文件和行号、证据以及简明总结。除非用户明确要求，否则不得修改任何文件。',
  en: 'Create a focused TypeScript pull request review skill. It must inspect diffs for correctness, security vulnerabilities, regressions, and missing tests. It must produce findings with severity, file and line references, evidence, and a concise summary. It must not modify files unless explicitly requested.',
};

async function main() {
  const mode = process.argv[2];
  if (!requests[mode]) throw new Error('Usage: node bilingual-e2e.cjs <zh|en>');

  const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
  const context = browser.contexts()[0];
  const page = context.pages().find((candidate) => candidate.url().includes('SkillForge')) || context.pages()[0];
  await page.waitForFunction(() => Boolean(window.skillforge?.generateSkill), null, { timeout: 15000 });

  const result = await page.evaluate(async ({ request }) => {
    const generated = await window.skillforge.generateSkill({
      request,
      platforms: ['codex', 'claude', 'cursor', 'agents-md', 'deepseek'],
      providerId: 'openai',
    });
    return {
      project: generated.project,
      contract: {
        name: generated.contract.name,
        displayName: generated.contract.displayName,
        language: generated.contract.language,
        goal: generated.contract.goal,
      },
      quality: {
        total: generated.quality.total,
        grade: generated.quality.grade,
        publishable: generated.quality.publishable,
        contractMode: generated.quality.contractMode,
        generationMode: generated.quality.generationMode,
        forwardMode: generated.quality.forwardMode,
        evaluationMode: generated.quality.evaluationMode,
        gates: generated.quality.gates,
        issues: generated.quality.issues,
        deterministicEvidence: generated.quality.deterministicEvidence,
      },
      logs: generated.logs,
    };
  }, { request: requests[mode] });

  console.log(JSON.stringify({ mode, request: requests[mode], result }, null, 2));
  await browser.close();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
