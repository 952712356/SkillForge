const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('skillforge', {
  getState: () => ipcRenderer.invoke('app:get-state'),
  saveProvider: (provider) => ipcRenderer.invoke('provider:save', provider),
  testProvider: (providerId) => ipcRenderer.invoke('provider:test', providerId),
  saveSettings: (settings) => ipcRenderer.invoke('settings:save', settings),
  selectSkillDirectory: () => ipcRenderer.invoke('settings:select-skill-dir'),
  generateSkill: (payload) => ipcRenderer.invoke('skill:generate', payload),
  getProjectResult: (projectPath) => ipcRenderer.invoke('skill:get-result', projectPath),
  repairSkill: (payload) => ipcRenderer.invoke('skill:repair', payload),
  exportSkill: (payload) => ipcRenderer.invoke('skill:export', payload),
  revealPath: (targetPath) => ipcRenderer.invoke('path:reveal', targetPath),
});
