const { app, BrowserWindow, dialog, ipcMain, session, shell } = require('electron');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');

const APP_ID = 'cn.zhonghui.bidagent';
app.setAppUserModelId(APP_ID);
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  let mainWindow = null;
  let setupWindow = null;
  let backend = null;
  let scheduler = null;
  let starting = null;
  let quitting = false;
  let serverOrigin = null;

  const resourceRoot = app.isPackaged ? process.resourcesPath : path.join(__dirname, 'staging');
  const pythonExe = path.join(resourceRoot, 'local-python', 'python.exe');
  const backendDir = path.join(resourceRoot, 'Efood-agent', 'backend');
  const frontendDir = path.join(resourceRoot, 'frontend');

  function dataPaths() {
    const root = app.getPath('userData');
    fs.mkdirSync(root, { recursive: true });
    return {
      root,
      database: path.join(root, 'zhonghui.db'),
      objects: path.join(root, 'objects'),
      config: path.join(root, 'desktop-config.json'),
    };
  }

  function readConfig(paths) {
    if (!fs.existsSync(paths.config)) return { jwtSecret: randomBytes(48).toString('hex'), initialized: false };
    const config = JSON.parse(fs.readFileSync(paths.config, 'utf8'));
    if (typeof config.jwtSecret !== 'string' || config.jwtSecret.length < 64) {
      throw new Error('本地配置文件无效，请联系管理员检查 desktop-config.json。');
    }
    return config;
  }

  function saveConfig(paths, config) {
    const temporary = `${paths.config}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(config, null, 2), { mode: 0o600 });
    fs.renameSync(temporary, paths.config);
  }

  function choosePort() {
    return new Promise((resolve, reject) => {
      const server = net.createServer();
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => {
        const address = server.address();
        server.close(() => resolve(address.port));
      });
    });
  }

  function isHealthy(port) {
    return new Promise((resolve) => {
      const request = http.get(`http://127.0.0.1:${port}/api/health`, (response) => {
        response.resume();
        resolve(response.statusCode === 200);
      });
      request.setTimeout(1000, () => request.destroy());
      request.on('error', () => resolve(false));
    });
  }

  async function waitForBackend(port, child, spawnedError) {
    for (let attempt = 0; attempt < 120; attempt += 1) {
      if (spawnedError.value || child.exitCode !== null) {
        throw new Error('本地服务启动失败。请检查应用文件是否完整。');
      }
      if (await isHealthy(port)) return;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    throw new Error('本地服务启动超时。请检查系统防火墙或重新启动应用。');
  }

  function spawnPython(args, env) {
    const child = spawn(pythonExe, args, {
      cwd: backendDir,
      env,
      windowsHide: true,
      stdio: 'ignore',
    });
    const spawnedError = { value: null };
    child.on('error', (error) => { spawnedError.value = error; });
    return { child, spawnedError };
  }

  async function startServices(initialPassword) {
    if (starting) return starting;
    starting = (async () => {
      if (!fs.existsSync(pythonExe) || !fs.existsSync(path.join(backendDir, 'app', 'main.py')) || !fs.existsSync(path.join(frontendDir, 'index.html'))) {
        throw new Error('应用资源不完整，请重新下载 Windows 版本。');
      }
      const paths = dataPaths();
      const config = readConfig(paths);
      const port = await choosePort();
      const env = {
        ...process.env,
        PYTHONUTF8: '1',
        PYTHONUNBUFFERED: '1',
        DATABASE_URL: `sqlite:///${paths.database.replaceAll('\\', '/')}`,
        OBJECT_STORAGE_ROOT: paths.objects,
        FRONTEND_DIST_DIR: frontendDir,
        AGENT_EXECUTION_MODE: 'inline',
        JWT_SECRET: config.jwtSecret,
        MODEL_DATA_CLASSIFICATION: process.env.MODEL_DATA_CLASSIFICATION || 'restricted',
      };
      if (initialPassword) env.INITIAL_ADMIN_PASSWORD = initialPassword;
      else delete env.INITIAL_ADMIN_PASSWORD;
      const backendProcess = spawnPython(['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', String(port)], env);
      backend = backendProcess.child;
      try {
        await waitForBackend(port, backend, backendProcess.spawnedError);
      } catch (error) {
        backend.kill();
        backend = null;
        throw error;
      }
      backend.on('exit', () => {
        backend = null;
        if (!quitting) dialog.showErrorBox('本地服务已停止', '应用数据服务意外退出。请重新启动应用。');
      });
      config.initialized = true;
      saveConfig(paths, config);
      const schedulerProcess = spawnPython(['-m', 'app.local_scheduler'], env);
      scheduler = schedulerProcess.child;
      scheduler.on('exit', () => {
        scheduler = null;
        if (!quitting) dialog.showErrorBox('自动调度已停止', '每日采集与尽调已暂停。请重启应用以恢复调度。');
      });
      serverOrigin = `http://127.0.0.1:${port}`;
      return serverOrigin;
    })();
    try { return await starting; }
    finally { starting = null; }
  }

  function safeExternalUrl(value) {
    try {
      const url = new URL(value);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
      if (['localhost', '127.0.0.1', '::1'].includes(url.hostname)) return null;
      return url.toString();
    } catch { return null; }
  }

  function openMainWindow(origin) {
    mainWindow = new BrowserWindow({
      width: 1440,
      height: 900,
      minWidth: 1000,
      minHeight: 650,
      show: false,
      title: '中徽招标智能体',
      webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true },
    });
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
      const external = safeExternalUrl(url);
      if (external) void shell.openExternal(external);
      return { action: 'deny' };
    });
    mainWindow.webContents.on('will-navigate', (event, navigationUrl) => {
      if (new URL(navigationUrl).origin === origin) return;
      event.preventDefault();
      const external = safeExternalUrl(navigationUrl);
      if (external) void shell.openExternal(external);
    });
    mainWindow.once('ready-to-show', () => mainWindow.show());
    mainWindow.loadURL(origin);
  }

  function showSetupWindow() {
    setupWindow = new BrowserWindow({
      width: 560,
      height: 580,
      resizable: false,
      title: '首次设置 · 中徽招标智能体',
      webPreferences: {
        preload: path.join(__dirname, 'setup-preload.cjs'),
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
      },
    });
    setupWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    setupWindow.webContents.on('will-navigate', (event) => event.preventDefault());
    setupWindow.loadFile(path.join(__dirname, 'setup.html'));
  }

  app.on('second-instance', () => {
    const window = mainWindow || setupWindow;
    if (window) { if (window.isMinimized()) window.restore(); window.focus(); }
  });

  app.on('before-quit', () => {
    quitting = true;
    if (scheduler) scheduler.kill();
    if (backend) backend.kill();
  });
  app.on('window-all-closed', () => app.quit());

  app.whenReady().then(async () => {
    session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
    ipcMain.handle('setup-admin-password', async (event, password) => {
      if (!setupWindow || event.sender.id !== setupWindow.webContents.id) return { ok: false, message: '无效的设置请求。' };
      if (typeof password !== 'string' || password.length < 12) return { ok: false, message: '密码至少需要 12 位。' };
      try {
        const origin = await startServices(password);
        openMainWindow(origin);
        setupWindow.close();
        setupWindow = null;
        return { ok: true };
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : '本地服务启动失败。' };
      }
    });
    try {
      const paths = dataPaths();
      const config = readConfig(paths);
      if (!config.initialized || !fs.existsSync(paths.database)) {
        showSetupWindow();
      } else {
        const origin = await startServices();
        openMainWindow(origin);
      }
    } catch (error) {
      dialog.showErrorBox('中徽招标智能体启动失败', error instanceof Error ? error.message : '未知错误');
      app.quit();
    }
  });
}
