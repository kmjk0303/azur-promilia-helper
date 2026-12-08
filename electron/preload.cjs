const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('overlayAPI', {
  isElectron: true,
  getState: () => ipcRenderer.invoke('overlay:get-state'),
  setOpacity: (val) => ipcRenderer.invoke('overlay:set-opacity', val),
  setAlwaysOnTop: (val) => ipcRenderer.invoke('overlay:set-always-on-top', val),
  setClickThrough: (val) => ipcRenderer.invoke('overlay:set-click-through', val),
  setCaptureInvisible: (val) => ipcRenderer.invoke('overlay:set-capture-invisible', val),
  setIgnoreMouseTemp: (ignore) => ipcRenderer.send('overlay:set-ignore-mouse-temp', ignore),
  toggleMini: (val) => ipcRenderer.invoke('overlay:toggle-mini', val),
  minimize: () => ipcRenderer.invoke('overlay:minimize'),
  hide: () => ipcRenderer.invoke('overlay:hide'),
  quit: () => ipcRenderer.invoke('overlay:quit'),
  onStateChanged: (cb) => {
    const listener = (_, state) => cb(state);
    ipcRenderer.on('overlay:state-changed', listener);
    return () => ipcRenderer.removeListener('overlay:state-changed', listener);
  },
  listCaptureSources: () => ipcRenderer.invoke('capture:list-sources'),
  grabSource: (opts) => ipcRenderer.invoke('capture:grab-source', opts),
  onQuickCaptureResult: (cb) => {
    const listener = (_, res) => cb(res);
    ipcRenderer.on('capture:quick-result', listener);
    return () => ipcRenderer.removeListener('capture:quick-result', listener);
  },
  winOcrInfo: () => ipcRenderer.invoke('ocr:win-info'),
  winOcrRecognize: (payload) => ipcRenderer.invoke('ocr:win-recognize', payload),
  inputSetMode: (payload) => ipcRenderer.invoke('input:set-mode', payload),
  inputBindWindow: (payload) => ipcRenderer.invoke('input:bind-window', payload),
  inputGetPos: () => ipcRenderer.invoke('input:get-pos'),
  inputSetSpace: (payload) => ipcRenderer.invoke('input:set-space', payload),
  inputClientCrop: (opts) => ipcRenderer.invoke('input:client-crop', opts),
  inputClickPct: (payload) => ipcRenderer.invoke('input:click-pct', payload),
  inputDragPct: (payload) => ipcRenderer.invoke('input:drag-pct', payload),
  inputWheelPct: (payload) => ipcRenderer.invoke('input:wheel-pct', payload),
  inputKeyTap: (payload) => ipcRenderer.invoke('input:key-tap', payload),
  inputSaveFocus: () => ipcRenderer.invoke('input:save-focus'),
  inputRestoreFocus: () => ipcRenderer.invoke('input:restore-focus'),
  captureBgWindow: (opts) => ipcRenderer.invoke('capture:bg-window', opts),
  releaseBgCapture: () => ipcRenderer.invoke('capture:release-bg'),
  onAppBeforeQuit: (cb) => {
    const listener = () => cb();
    ipcRenderer.on('app:before-quit', listener);
    return () => ipcRenderer.removeListener('app:before-quit', listener);
  },
  onScriptEmergencyStop: (cb) => {
    const listener = () => cb();
    ipcRenderer.on('script:emergency-stop', listener);
    return () => ipcRenderer.removeListener('script:emergency-stop', listener);
  },
  loadData: () => ipcRenderer.invoke('storage:load'),
  saveData: (data) => ipcRenderer.invoke('storage:save', data),
  onDataSynced: (cb) => {
    const listener = (_, data) => cb(data);
    ipcRenderer.on('storage:data-synced', listener);
    return () => ipcRenderer.removeListener('storage:data-synced', listener);
  },
  toggleMapOverlay: (forceOpen) => ipcRenderer.invoke('map-overlay:toggle', forceOpen),
  setMapOverlayClickThrough: (val) => ipcRenderer.invoke('map-overlay:set-click-through', val),
  setMapOverlayIgnoreTemp: (ignore) => ipcRenderer.send('map-overlay:set-ignore-temp', ignore),
  openExternal: (url) => ipcRenderer.invoke('shell:open-external', url),
  getAppVersion: () => ipcRenderer.invoke('app:get-version'),
  checkGithubUpdate: (opts) => ipcRenderer.invoke('app:check-github-update', opts),
  exportJson: (payload) => ipcRenderer.invoke('storage:export-json', payload),
  importJson: () => ipcRenderer.invoke('storage:import-json'),
});
