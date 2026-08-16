const { spawn, spawnSync } = require('child_process');
const fs = require('fs/promises');
const path = require('path');
const { chromium, _electron: electron } = require('playwright');

const root = path.resolve(__dirname, '..');
const outputDir = path.join(root, 'output', 'playwright');
const url = 'http://127.0.0.1:5173';

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForServer(timeoutMs = 30000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // Keep waiting until Vite is ready（等待 Vite 就绪）。
    }
    await delay(500);
  }
  throw new Error('Vite dev server did not become ready in time（Vite 开发服务器未及时就绪）。');
}

function startServer() {
  if (process.platform === 'win32') {
    return spawn('cmd.exe', ['/d', '/s', '/c', 'npm run dev -- --host 127.0.0.1'], {
      cwd: root,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
  }
  return spawn('npm', ['run', 'dev', '--', '--host', '127.0.0.1'], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function stopServer(server) {
  if (!server.pid) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill.exe', ['/pid', String(server.pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
    });
    return;
  }
  server.kill('SIGTERM');
}

async function assertNoConsoleErrors(page) {
  const errors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  page.on('pageerror', (error) => {
    errors.push(error.message);
  });
  return () => {
    if (errors.length) {
      throw new Error(`Browser console errors（浏览器控制台错误）:\n${errors.join('\n')}`);
    }
  };
}

async function assertNoHorizontalOverflow(page, label) {
  const size = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  if (size.scrollWidth > size.clientWidth + 2) {
    throw new Error(`${label} has horizontal overflow（存在横向溢出）：${size.scrollWidth}px > ${size.clientWidth}px`);
  }
}

async function capture(page, name, width, height) {
  await page.setViewportSize({ width, height });
  await assertNoHorizontalOverflow(page, name);
  await page.screenshot({
    path: path.join(outputDir, `${name}.png`),
    fullPage: true,
  });
}

async function captureCurrentViewport(page, name) {
  await assertNoHorizontalOverflow(page, name);
  await page.screenshot({
    path: path.join(outputDir, `${name}.png`),
    fullPage: false,
  });
}

async function main() {
  await fs.mkdir(outputDir, { recursive: true });
  const server = startServer();
  let stderr = '';
  server.stderr.on('data', (chunk) => {
    stderr += chunk.toString();
  });

  try {
    await waitForServer();
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
    const checkConsole = await assertNoConsoleErrors(page);

    await page.goto(url, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: '总览' }).waitFor();
    await capture(page, 'dashboard-desktop', 1366, 900);

    await page.getByRole('button', { name: /教程/ }).click();
    await page.getByRole('heading', { name: '教程' }).waitFor();
    await page.getByText('安装到 AI Agent 客户端').waitFor();
    await capture(page, 'tutorial-desktop', 1366, 900);

    await page.getByRole('button', { name: /新建 Skill/ }).click();
    await page.getByRole('heading', { name: '新建 Skill' }).waitFor();
    await capture(page, 'create-desktop', 1366, 900);

    await page.getByRole('button', { name: /生成并评测 Skill/ }).click();
    await page.getByRole('heading', { name: '评测中心' }).waitFor();
    await page.getByText('高质量，可发布').waitFor();
    await capture(page, 'quality-report-desktop', 1366, 900);

    await page.getByRole('button', { name: /导出中心/ }).click();
    await page.getByRole('heading', { name: '导出中心' }).waitFor();
    await capture(page, 'exports-desktop', 1366, 900);

    await page.getByRole('button', { name: /API 配置/ }).click();
    await page.getByRole('heading', { name: 'API 配置' }).waitFor();
    await capture(page, 'providers-mobile', 390, 844);

    checkConsole();
    await browser.close();

    const electronEnv = { ...process.env, SKILLFORGE_LOAD_DIST: '1' };
    delete electronEnv.ELECTRON_RUN_AS_NODE;
    const electronApp = await electron.launch({
      args: [root],
      cwd: root,
      env: electronEnv,
    });
    const electronPage = await electronApp.firstWindow();
    const electronCheckConsole = await assertNoConsoleErrors(electronPage);
    await electronApp.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0];
      win.setContentSize(1366, 900);
      win.center();
    });
    await delay(500);
    await electronPage.getByRole('heading', { name: '总览' }).waitFor();
    await captureCurrentViewport(electronPage, 'electron-dist-desktop');
    electronCheckConsole();
    await electronApp.close();

    console.log(`Visual checks passed（视觉检查通过）。Screenshots saved to（截图已保存到） ${outputDir}`);
  } finally {
    stopServer(server);
    if (stderr.includes('error')) {
      console.error(stderr);
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
