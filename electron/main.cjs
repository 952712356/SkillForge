const electron = require('electron');
const fs = require('fs');
const path = require('path');
const { createSkillforgeEngine } = require('./engine.cjs');

if (typeof electron === 'string') {
  console.error('SkillForge must be launched with Electron（必须通过 Electron 启动）。ELECTRON_RUN_AS_NODE should not be set（不应设置 ELECTRON_RUN_AS_NODE）。');
  process.exit(1);
}

const { app, BrowserWindow, dialog, ipcMain, Menu, shell, safeStorage } = electron;
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-gpu-compositing');
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

const engine = createSkillforgeEngine({ app, safeStorage });

function appendLaunchLog(message) {
  try {
    const logDir = path.join(app.getPath('userData'), 'logs');
    fs.mkdirSync(logDir, { recursive: true });
    fs.appendFileSync(
      path.join(logDir, 'launch.log'),
      `${new Date().toISOString()} ${message}\n`,
      'utf8',
    );
  } catch {
    // Logging must never block app startup.
  }
}

function installAppMenu() {
  const template = [
    {
      label: 'File（文件）',
      submenu: [
        { role: 'quit', label: 'Quit（退出）' },
      ],
    },
    {
      label: 'Edit（编辑）',
      submenu: [
        { role: 'undo', label: 'Undo（撤销）' },
        { role: 'redo', label: 'Redo（重做）' },
        { type: 'separator' },
        { role: 'cut', label: 'Cut（剪切）' },
        { role: 'copy', label: 'Copy（复制）' },
        { role: 'paste', label: 'Paste（粘贴）' },
        { role: 'selectAll', label: 'Select All（全选）' },
      ],
    },
    {
      label: 'View（视图）',
      submenu: [
        { role: 'reload', label: 'Reload（重新加载）' },
        { role: 'toggleDevTools', label: 'Developer Tools（开发者工具）' },
        { type: 'separator' },
        { role: 'resetZoom', label: 'Actual Size（实际大小）' },
        { role: 'zoomIn', label: 'Zoom In（放大）' },
        { role: 'zoomOut', label: 'Zoom Out（缩小）' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Full Screen（全屏）' },
      ],
    },
    {
      label: 'Window（窗口）',
      submenu: [
        { role: 'minimize', label: 'Minimize（最小化）' },
        { role: 'close', label: 'Close（关闭）' },
      ],
    },
    {
      label: 'Help（帮助）',
      submenu: [
        {
          label: 'About SkillForge（关于 SkillForge）',
          click: () => {
            const win = BrowserWindow.getFocusedWindow();
            if (win) {
              win.webContents.send('menu:about');
            }
          },
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 1080,
    minHeight: 720,
    show: false,
    title: 'SkillForge',
    backgroundColor: '#f6f7f9',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  win.once('ready-to-show', () => {
    appendLaunchLog('Window ready-to-show（窗口已准备显示）。');
    win.show();
  });

  setTimeout(() => {
    if (!win.isDestroyed() && !win.isVisible()) {
      appendLaunchLog('Forced window show after startup timeout（启动超时后强制显示窗口）。');
      win.show();
    }
  }, 3500);

  win.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    appendLaunchLog(`did-fail-load errorCode=${errorCode} description=${errorDescription} url=${validatedURL}`);
  });

  win.webContents.on('render-process-gone', (_event, details) => {
    appendLaunchLog(`render-process-gone reason=${details.reason} exitCode=${details.exitCode}`);
  });

  win.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    if (level >= 2) {
      appendLaunchLog(`renderer-console level=${level} ${message} (${sourceId}:${line})`);
    }
  });

  win.webContents.on('did-finish-load', async () => {
    const hasShell = await win.webContents
      .executeJavaScript('Boolean(document.querySelector(".app-shell"))', true)
      .catch((error) => `error:${error.message}`);
    appendLaunchLog(`did-finish-load url=${win.webContents.getURL()} appShell=${hasShell}`);
  });

  if (app.isPackaged || process.env.SKILLFORGE_LOAD_DIST === '1') {
    const indexPath = path.join(__dirname, '..', 'dist', 'index.html');
    appendLaunchLog(`Loading packaged UI（加载打包 UI）：${indexPath}`);
    win.loadFile(indexPath);
  } else {
    appendLaunchLog('Loading Vite dev server（加载 Vite 开发服务）：http://127.0.0.1:5173');
    win.loadURL('http://127.0.0.1:5173');
    win.webContents.openDevTools({ mode: 'detach' });
  }
}

ipcMain.handle('app:get-state', () => engine.getState());
ipcMain.handle('provider:save', (_event, provider) => engine.saveProvider(provider));
ipcMain.handle('provider:test', (_event, providerId) => engine.testProvider(providerId));
ipcMain.handle('settings:save', (_event, settings) => engine.saveSettings(settings));
ipcMain.handle('settings:select-skill-dir', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Choose Skill Output Directory（选择 Skill 生成目录）',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || !result.filePaths[0]) return null;
  return result.filePaths[0];
});
ipcMain.handle('skill:generate', (_event, payload) => engine.generateSkill(payload));
ipcMain.handle('skill:get-result', (_event, projectPath) => engine.getProjectResult(projectPath));
ipcMain.handle('skill:repair', (_event, payload) => engine.repairSkill(payload));
ipcMain.handle('skill:export', (_event, payload) => engine.exportSkill(payload));
ipcMain.handle('path:reveal', async (_event, targetPath) => {
  if (!targetPath) return false;
  await shell.openPath(targetPath);
  return true;
});

app.whenReady().then(() => {
  installAppMenu();
  createWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
