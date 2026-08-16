const fs = require('fs/promises');
const path = require('path');
const { _electron: electron } = require('playwright');

const root = path.resolve(__dirname, '..');
const outputDir = path.join(root, 'output', 'playwright');

async function assertNoHorizontalOverflow(page, viewport) {
  const dimensions = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  if (dimensions.scrollWidth > dimensions.clientWidth + 2) {
    throw new Error(
      `${viewport} tutorial overflows horizontally: ${dimensions.scrollWidth}px > ${dimensions.clientWidth}px`,
    );
  }
}

async function resizeWindow(electronApp, width, height) {
  await electronApp.evaluate(({ BrowserWindow }, size) => {
    const window = BrowserWindow.getAllWindows()[0];
    window.setContentSize(size.width, size.height);
    window.center();
  }, { width, height });
}

async function openTutorial(electronApp, width, height) {
  const page = await electronApp.firstWindow();
  await resizeWindow(electronApp, width, height);
  await page.getByRole('button', { name: /Tutorial（教程）/ }).click();
  await page.getByText('Write a High-quality Requirement（高质量用户需求写法）').waitFor();
  return page;
}

async function main() {
  await fs.mkdir(outputDir, { recursive: true });
  const electronEnv = { ...process.env, SKILLFORGE_LOAD_DIST: '1' };
  delete electronEnv.ELECTRON_RUN_AS_NODE;
  const installedExecutable = process.argv[2] || process.env.SKILLFORGE_APP_EXE;
  const electronApp = await electron.launch(installedExecutable
    ? {
        executablePath: installedExecutable,
        cwd: path.dirname(installedExecutable),
        env: electronEnv,
      }
    : {
        args: [root],
        cwd: root,
        env: electronEnv,
      });

  try {
    const desktop = await openTutorial(electronApp, 1440, 900);
    await desktop.getByRole('button', { name: 'Copy Template（复制模板）' }).click();
    await desktop.getByRole('button', { name: 'Copied（已复制）' }).waitFor();
    const clipboard = await electronApp.evaluate(({ clipboard: electronClipboard }) => (
      electronClipboard.readText()
    ));
    if (!clipboard.includes('8. 验收测试（3-5 条）')) {
      throw new Error('Copied requirement template is incomplete.');
    }
    await assertNoHorizontalOverflow(desktop, 'Desktop');
    await desktop.screenshot({
      path: path.join(outputDir, 'tutorial-requirements-desktop.png'),
      fullPage: true,
    });

    await resizeWindow(electronApp, 1080, 720);
    await assertNoHorizontalOverflow(desktop, 'Narrow desktop');
    await desktop.screenshot({
      path: path.join(outputDir, 'tutorial-requirements-narrow.png'),
      fullPage: true,
    });

    console.log('Tutorial requirement guide checks passed.');
  } finally {
    await electronApp.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
