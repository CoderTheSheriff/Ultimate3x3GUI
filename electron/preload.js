const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('u3pBridge', {
  pickEngine: () => ipcRenderer.invoke('dialog:pickEngine'),
  pickPath: (mode) => ipcRenderer.invoke('dialog:pickPath', mode),
  pickOpeningBook: (gridSpec, bookPlies) => ipcRenderer.invoke('dialog:pickOpeningBook', { gridSpec, bookPlies }),
  pickMatchOutput: () => ipcRenderer.invoke('dialog:pickMatchOutput'),
  saveMatchSummary: (content, defaultName, ext) => ipcRenderer.invoke('dialog:saveMatchSummary', { content, defaultName, ext }),
  saveUt3g: (content, defaultName) => ipcRenderer.invoke('dialog:saveUt3g', { content, defaultName }),
  openUt3g: () => ipcRenderer.invoke('dialog:openUt3g'),
  getBuiltinDemoPath: () => ipcRenderer.invoke('u3p:getBuiltinDemoPath'),
  getCpuCount: () => ipcRenderer.invoke('system:cpuCount'),
  openExternal: (url) => ipcRenderer.invoke('system:openExternal', url),
  detectToolchain: () => ipcRenderer.invoke('qox:detectToolchain'),
  getSystemSpecs: () => ipcRenderer.invoke('qox:getSystemSpecs'),
  fetchCommitInfo: (repo, branch) => ipcRenderer.invoke('qox:fetchCommitInfo', { repo, branch }),
  workerStart: (opts) => ipcRenderer.invoke('qox:workerStart', opts),
  workerStop: () => ipcRenderer.invoke('qox:workerStop'),
  workerStatus: () => ipcRenderer.invoke('qox:workerStatus'),
  apiDashboard: (opts) => ipcRenderer.invoke('qox:apiDashboard', opts),
  apiSubmitTest: (payload, apiUrl, apiKey) => ipcRenderer.invoke('qox:apiSubmitTest', { payload, apiUrl, apiKey }),
  apiTestAction: (testId, action, apiUrl, apiKey) => ipcRenderer.invoke('qox:apiTestAction', { testId, action, apiUrl, apiKey }),
  qoxBuildAndRun: (payload) => ipcRenderer.invoke('qox:buildAndRun', payload),
  qoxCancelBuild: () => ipcRenderer.invoke('qox:cancelBuild'),
  startEngine: (slot, filePath, args) => ipcRenderer.invoke('u3p:start', { slot, filePath, args }),
  sendCommand: (slot, command) => ipcRenderer.invoke('u3p:send', { slot, command }),
  stopEngine: (slot) => ipcRenderer.invoke('u3p:stop', { slot }),
  startMatch: (config) => ipcRenderer.invoke('match:start', config),
  pauseMatch: () => ipcRenderer.invoke('match:pause'),
  resumeMatch: () => ipcRenderer.invoke('match:resume'),
  stopMatch: () => ipcRenderer.invoke('match:stop'),
  resetMatch: () => ipcRenderer.invoke('match:reset'),
  getMatchState: () => ipcRenderer.invoke('match:getState'),
  onLine: (callback) => {
    const handler = (_, data) => callback(data);
    ipcRenderer.on('u3p:line', handler);
    return () => ipcRenderer.removeListener('u3p:line', handler);
  },
  onError: (callback) => {
    const handler = (_, data) => callback(data);
    ipcRenderer.on('u3p:error', handler);
    return () => ipcRenderer.removeListener('u3p:error', handler);
  },
  onExit: (callback) => {
    const handler = (_, data) => callback(data);
    ipcRenderer.on('u3p:exit', handler);
    return () => ipcRenderer.removeListener('u3p:exit', handler);
  },
  onMatchUpdate: (callback) => {
    const handler = (_, data) => callback(data);
    ipcRenderer.on('match:update', handler);
    return () => ipcRenderer.removeListener('match:update', handler);
  },
  onMatchDone: (callback) => {
    const handler = (_, data) => callback(data);
    ipcRenderer.on('match:done', handler);
    return () => ipcRenderer.removeListener('match:done', handler);
  },
  onQoxBuildLog: (callback) => {
    const handler = (_, data) => callback(data);
    ipcRenderer.on('qox:buildLog', handler);
    return () => ipcRenderer.removeListener('qox:buildLog', handler);
  },
  onQoxBuildStage: (callback) => {
    const handler = (_, data) => callback(data);
    ipcRenderer.on('qox:buildStage', handler);
    return () => ipcRenderer.removeListener('qox:buildStage', handler);
  },
  onWorkerStatus: (callback) => {
    const handler = (_, data) => callback(data);
    ipcRenderer.on('qox:workerStatus', handler);
    return () => ipcRenderer.removeListener('qox:workerStatus', handler);
  },
  onWorkerLog: (callback) => {
    const handler = (_, data) => callback(data);
    ipcRenderer.on('qox:workerLog', handler);
    return () => ipcRenderer.removeListener('qox:workerLog', handler);
  }
});
