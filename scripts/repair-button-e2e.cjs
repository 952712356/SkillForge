const { chromium } = require('playwright');

const sourceProjectName = process.argv[2] || 'code-review-20260815091731';

async function main() {
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
  const context = browser.contexts()[0];
  const page = context.pages().find((candidate) => candidate.url().includes('SkillForge')) || context.pages()[0];
  await page.waitForSelector('.app-shell', { timeout: 15000 });

  await page.getByRole('button', { name: /Skill Library/ }).click();
  const sourceRow = page.locator('.project-row').filter({ hasText: sourceProjectName });
  await sourceRow.waitFor({ state: 'visible', timeout: 15000 });
  await sourceRow.click();
  await page.getByRole('button', { name: /Eval Center/ }).click();

  const repairButton = page.getByRole('button', { name: /One-click Repair Skill/ });
  await repairButton.waitFor({ state: 'visible', timeout: 15000 });
  const before = {
    sourceProjectName,
    buttonVisible: await repairButton.isVisible(),
    issuesVisible: await page.getByText(/Issues to Repair/).isVisible().catch(() => false),
  };

  await repairButton.click();
  await page.waitForFunction(() => {
    const notice = document.querySelector('[role="status"]')?.textContent || '';
    return /Repair completed|Repair attempt completed|One-click repair failed|一键修复失败/.test(notice);
  }, null, { timeout: 420000 });

  const notice = await page.locator('[role="status"]').textContent();
  const state = await page.evaluate(() => window.skillforge.getState());
  const repaired = state.projects.find((project) => project.repairedFrom?.name === sourceProjectName);
  const source = state.projects.find((project) => project.name === sourceProjectName);
  const gates = await page.locator('.gate-item').evaluateAll((items) => items.map((item) => ({
    text: item.textContent,
    failed: item.classList.contains('gate-failed'),
  })));

  console.log(JSON.stringify({
    before,
    after: {
      notice,
      source: source && {
        name: source.name,
        path: source.path,
        status: source.status,
        qualityScore: source.qualityScore,
      },
      repaired,
      gatesPassed: gates.filter((gate) => !gate.failed).length,
      gatesTotal: gates.length,
      failedGates: gates.filter((gate) => gate.failed),
    },
  }, null, 2));
  await browser.close();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
