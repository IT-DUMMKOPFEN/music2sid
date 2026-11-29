// music2sid – Electron main process
// (c) IT-DUMMKOPFEN, GPL-3.0
const { app, BrowserWindow, ipcMain, dialog, protocol, net, shell, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const { fork } = require('child_process');

const ROOT = path.join(__dirname, '..');
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

const AUDIO_RE = /\.(mp3|flac|wav|wave|ogg|oga|m4a|aac|aiff?|opus)$/i;
let win = null;
let pendingPath = process.argv.slice(1).find(a => AUDIO_RE.test(a)) || null;
const isMac = process.platform === 'darwin';
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', (_e, argv) => {
  const p = argv.slice(1).find(a => AUDIO_RE.test(a));
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); if (p) win.webContents.send('open-path', p); }
});
app.on('open-file', (e, p) => { e.preventDefault(); if (win) win.webContents.send('open-path', p); else pendingPath = p; });
function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 920, minWidth: 1100, minHeight: 720,
    title: 'music2sid', backgroundColor: '#14102a',
    icon: path.join(ROOT, 'renderer', 'icon.png'),
    autoHideMenuBar: !isMac,
    ...(isMac ? { titleBarStyle: 'hiddenInset' } : {}),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.loadURL('app://local/renderer/index.html');
  win.webContents.on('did-finish-load', () => { if (pendingPath) { win.webContents.send('open-path', pendingPath); pendingPath = null; } });
  // self-test (development): M2S_AUTOTEST=<audio file> M2S_SHOT=<png> opens the file, takes a screenshot and quits
  if (process.env.M2S_AUTOTEST) {
    win.webContents.on('did-finish-load', () => setTimeout(() => win.webContents.send('open-path', process.env.M2S_AUTOTEST), 500));
    win.webContents.on('console-message', (_e, level, msg) => console.log('[renderer]', msg));
    const shoot = async (n) => {
      const st = await win.webContents.executeJavaScript('document.querySelector("#status").textContent');
      if (!/Fertig|Ready|Fehler|Error/.test(st) && n < 200) return setTimeout(() => shoot(n + 1), 2000);
      if (process.env.M2S_JS) await win.webContents.executeJavaScript(process.env.M2S_JS).catch(e => console.log('js', e));
      await new Promise(r => setTimeout(r, 1500));
      const img = await win.webContents.capturePage();
      fs.writeFileSync(process.env.M2S_SHOT || 'shot.png', img.toPNG());
      console.log('status:', st); app.quit();
    };
    setTimeout(() => shoot(0), 4000);
  }
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
}

app.whenReady().then(() => {
  protocol.handle('app', (req) => {
    const u = new URL(req.url);
    const p = path.normalize(path.join(ROOT, decodeURIComponent(u.pathname)));
    if (!p.startsWith(ROOT)) return new Response('forbidden', { status: 403 });
    return net.fetch(pathToFileURL(p).toString());
  });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(isMac ? [{ role: 'appMenu' }] : []),
    { label: 'Datei / File', submenu: [
      { label: 'Musik öffnen / Open music…', accelerator: 'CmdOrCtrl+O', click: () => win && win.webContents.send('menu', 'open') },
      { label: 'SID + SNG speichern / Save…', accelerator: 'CmdOrCtrl+S', click: () => win && win.webContents.send('menu', 'save') },
      { type: 'separator' }, isMac ? { role: 'close' } : { role: 'quit' }] },
    { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' },
  ]));
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('before-quit', () => { if (worker) worker.kill(); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

ipcMain.handle('open-audio', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Musik / Music (MP3, FLAC, WAV)', extensions: ['mp3', 'MP3', 'flac', 'FLAC', 'wav', 'WAV', 'ogg', 'm4a', 'aiff', 'aif'] }, { name: '*', extensions: ['*'] }] });
  if (r.canceled || !r.filePaths.length) return null;
  const p = r.filePaths[0];
  return { name: path.basename(p), path: p, data: fs.readFileSync(p) };
});
ipcMain.handle('read-file', async (_e, p) => {
  if (typeof p !== 'string') return null;
  return { name: path.basename(p), path: p, data: fs.readFileSync(p) };
});
// files: [{ suffix, ext, data }] -> <base><suffix>.<ext>
ipcMain.handle('save-output', async (_e, { baseName, files, defaultDir }) => {
  const r = await dialog.showSaveDialog(win, {
    defaultPath: path.join(defaultDir || app.getPath('documents'), (baseName || 'tune') + '.sid'),
    filters: [{ name: 'SID', extensions: ['sid'] }],
  });
  if (r.canceled || !r.filePath) return null;
  const base = r.filePath.replace(/\.(sid|sng|ggt|wav)$/i, '');
  const out = [];
  for (const f of files) { const p = base + (f.suffix || '') + '.' + f.ext; fs.writeFileSync(p, Buffer.from(f.data)); out.push(p); }
  return { files: out };
});
// separated parts as WAV (44.1 kHz stereo from the AI process): names like 'bass' or 'd:kick'
ipcMain.handle('save-stems', async (_e, { baseName, names, defaultDir }) => {
  if (!worker) throw new Error('KI-Prozess läuft nicht / AI process not running');
  const r = process.env.M2S_SAVE_DIR ? { filePaths: [process.env.M2S_SAVE_DIR] } // self-test without dialog
    : await dialog.showOpenDialog(win, { title: baseName, defaultPath: defaultDir || app.getPath('documents'), properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths.length) return null;
  const id = ++jobId;
  return new Promise((resolve, reject) => {
    jobs.set(id, { resolve, reject });
    worker.send({ type: 'export', id, names, dir: r.filePaths[0], base: baseName });
  });
});

// ---------------------------------------------------------------- AI worker (Demucs + Basic Pitch)
const userModelDir = () => path.join(app.getPath('userData'), 'models');
let REG = null;
const registry = async () => (REG ||= await import(pathToFileURL(path.join(ROOT, 'core', 'models.js')).href));
function modelDir() {
  const packed = path.join(process.resourcesPath || '', 'models');
  if (app.isPackaged && fs.existsSync(packed)) return packed;
  return path.join(ROOT, '..', 'models');
}
let worker = null, jobId = 0;
const jobs = new Map();
function getWorker() {
  if (worker) return worker;
  const file = path.join(__dirname, 'ai-worker.mjs').replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
  worker = fork(file, [], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', M2S_MODELS: modelDir(), M2S_USER_MODELS: userModelDir() },
    serialization: 'advanced', stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
  });
  worker.on('message', (m) => {
    if (process.env.M2S_AUTOTEST) console.log('worker', m.type, m.stage || '', m.p || '');
    if (m.type === 'progress') { if (win) win.webContents.send('ai-progress', m); return; }
    const j = jobs.get(m.id); if (!j) return; jobs.delete(m.id);
    if (m.type === 'result') j.resolve(m.result); else j.reject(new Error(m.message));
  });
  worker.on('error', (e) => { for (const j of jobs.values()) j.reject(e); jobs.clear(); worker = null; });
  worker.on('exit', (code) => { for (const j of jobs.values()) j.reject(new Error('KI-Prozess beendet / AI process ended (' + code + ')')); jobs.clear(); worker = null; });
  return worker;
}
ipcMain.handle('ai-analyze', async (_e, { rate, channels, bpm, ai }) => {
  if (process.env.M2S_AUTOTEST) console.log('ai-analyze', rate, channels.length, channels[0] && channels[0].length);
  const dir = modelDir();
  if (!fs.existsSync(path.join(dir, 'htdemucs_6s.onnx'))) throw new Error('KI-Modelle fehlen / AI models missing: ' + dir);
  const id = ++jobId;
  const w = getWorker();
  return new Promise((resolve, reject) => {
    jobs.set(id, { resolve, reject });
    w.send({ type: 'analyze', id, rate, channels: channels.map(c => new Float32Array(c)), bpm, ai });
  });
});
// ---------------------------------------------------------------- optional models: status, download, delete
function installedIn(m, dir) { return m.files.every(f => fs.existsSync(path.join(dir, f))); }
ipcMain.handle('models-status', async () => {
  const { MODELS } = await registry();
  const out = {};
  for (const [id, m] of Object.entries(MODELS)) out[id] = { installed: installedIn(m, modelDir()) || installedIn(m, userModelDir()), builtin: !!m.builtin };
  return out;
});
let dlAbort = null;
ipcMain.handle('models-download', async (_e, id) => {
  const { MODELS, MODEL_BASE } = await registry();
  const m = MODELS[id]; if (!m || m.builtin) throw new Error('unknown model ' + id);
  const dir = userModelDir(); fs.mkdirSync(dir, { recursive: true });
  dlAbort = new AbortController();
  const total = m.sizeMB * 1e6; let done = 0;
  try {
    for (const f of m.files) {
      const dst = path.join(dir, f);
      if (fs.existsSync(dst)) continue;
      const res = await net.fetch(MODEL_BASE + f, { signal: dlAbort.signal });
      if (!res.ok) throw new Error(`Download ${f}: HTTP ${res.status}`);
      const tmp = dst + '.part', out = fs.createWriteStream(tmp);
      const reader = res.body.getReader();
      let last = 0;
      for (;;) {
        const { done: end, value } = await reader.read();
        if (end) break;
        done += value.length;
        if (!out.write(Buffer.from(value))) await new Promise(r => out.once('drain', r));
        const now = Date.now();
        if (now - last > 200 && win) { last = now; win.webContents.send('model-progress', { id, p: Math.min(1, done / total), file: f, mb: done / 1e6 }); }
      }
      await new Promise((r, j) => out.end(err => (err ? j(err) : r())));
      fs.renameSync(tmp, dst);
    }
  } finally { dlAbort = null; }
  if (win) win.webContents.send('model-progress', { id, p: 1, done: true });
  return true;
});
ipcMain.handle('models-cancel', async () => { if (dlAbort) dlAbort.abort(); return true; });
ipcMain.handle('models-delete', async (_e, id) => {
  const { MODELS } = await registry();
  const m = MODELS[id]; if (!m || m.builtin) return false;
  for (const f of m.files) { try { fs.unlinkSync(path.join(userModelDir(), f)); } catch { /* */ } }
  return true;
});
ipcMain.handle('ai-cancel', async () => { if (worker) { worker.kill(); worker = null; } for (const j of jobs.values()) j.reject(new Error('cancelled')); jobs.clear(); return true; });
ipcMain.handle('reveal', async (_e, p) => { if (typeof p === 'string') shell.showItemInFolder(p); });
ipcMain.handle('open-url', async (_e, u) => { if (/^https:\/\//.test(u)) shell.openExternal(u); });
ipcMain.handle('app-info', async () => ({ version: app.getVersion(), electron: process.versions.electron, platform: process.platform, arch: process.arch }));
