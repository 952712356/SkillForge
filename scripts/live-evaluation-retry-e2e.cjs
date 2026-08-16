const path = require('node:path');
const { _electron: electron } = require('playwright');

const executablePath = process.argv[2];
const userDataDir = process.argv[3];
const expectedProjectName = process.argv[4];

async function main() {
  if (!executablePath || !userDataDir || !expectedProjectName) {
    throw new Error('Usage: node live-evaluation-retry-e2e.cjs <exe> <user-data-dir> <project-name>');
  }
  const electronEnv = { ...process.env };
  delete electronEnv.ELECTRON_RUN_AS_NODE;
  electronEnv.SKILLFORGE_EVALUATION_DEADLINE_MS = '5000';
  const electronApp = await electron.launch({
    executablePath,
    args: [`--user-data-dir=${userDataDir}`],
    cwd: path.dirname(executablePath),
    env: electronEnv,
  });
  try {
    const page = await electronApp.firstWindow();
    await page.getByRole('button', { name: /Eval Center（评测中心）/ }).click();
    const retryButton = page.getByRole('button', { name: 'Retry Quality Evaluation（重试质量评测）' });
    await retryButton.waitFor({ timeout: 20000 });
    await retryButton.click();
    await page.waitForFunction(() => {
      const notice = document.querySelector('[role="status"]')?.textContent || '';
      return /Repair completed|Repair draft saved|Repair attempt completed|One-click repair failed|修复完成|修复草稿已保存|本轮修复完成|一键修复失败/.test(notice);
    }, null, { timeout: 130000 });
    const notice = await page.locator('[role="status"]').textContent();
    if (!/Repair completed|Repair draft saved|Repair attempt completed|修复完成|修复草稿已保存|本轮修复完成/.test(notice || '')) {
      throw new Error(`Evaluation retry returned an unexpected notice: ${notice}`);
    }
    const state = await page.evaluate(() => window.skillforge.getState());
    const project = state.projects.find((item) => item.name === expectedProjectName);
    if (!project) throw new Error(`Expected project ${expectedProjectName} was not loaded.`);
    const result = await page.evaluate((projectPath) => (
      window.skillforge.getProjectResult(projectPath)
    ), project.path);
    const logs = await page.locator('.log-list code').allTextContents();
    if (!logs.some((log) => log.includes('未重复生成'))) {
      throw new Error('Evaluation retry did not report reuse of prior pipeline stages.');
    }
    console.log(JSON.stringify({
      notice,
      project: {
        name: project.name,
        status: project.status,
        score: project.qualityScore,
        evaluationMode: project.evaluationMode,
        resumeStage: project.resumeStage,
      },
      gates: result.quality.gates,
      logs,
    }, null, 2));
  } finally {
    await electronApp.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
