/**
 * MealMate desktop app.
 *
 * Packaged: starts the bundled API (which also serves the built frontend) on a
 * free local port and opens it in a window. The API needs a PostgreSQL
 * database; the first run shows a setup screen that asks for its connection
 * string and an admin account.
 *
 * Development (`npm start` at the repo root): the backend and the Vite dev
 * server run separately and the window loads http://localhost:5173.
 */
const { app, BrowserWindow, ipcMain, shell } = require('electron');
const { fork } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const net = require('net');
const path = require('path');
const log = require('electron-log');

log.transports.file.level = 'info';

const isDev = !app.isPackaged;
const configPath = () => path.join(app.getPath('userData'), 'config.json');

let mainWindow = null;
let backend = null;

function readConfig() {
  try {
    return JSON.parse(fs.readFileSync(configPath(), 'utf8'));
  } catch {
    return {};
  }
}

function writeConfig(config) {
  fs.mkdirSync(path.dirname(configPath()), { recursive: true });
  fs.writeFileSync(configPath(), JSON.stringify(config, null, 2), { mode: 0o600 });
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function waitForHealth(port, child, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    let exited = false;
    child.once('exit', (code) => {
      exited = true;
      reject(new Error(`The MealMate server stopped (exit code ${code}). Check the database connection.`));
    });
    const attempt = () => {
      if (exited) return;
      const req = http.get({ host: '127.0.0.1', port, path: '/api/health', timeout: 2000 }, (res) => {
        res.resume();
        if (res.statusCode === 200) return resolve();
        retry();
      });
      req.on('error', retry);
      req.on('timeout', () => req.destroy());
    };
    const retry = () => {
      if (exited) return;
      if (Date.now() > deadline) return reject(new Error('The MealMate server did not start in time.'));
      setTimeout(attempt, 500);
    };
    attempt();
  });
}

/**
 * Starts the bundled API with Electron's own Node runtime, so users don't need
 * Node.js installed. Resolves with the port once /api/health answers.
 */
async function startBackend(config, firstRunAdmin) {
  const backendDir = path.join(process.resourcesPath, 'backend');
  const port = await freePort();
  const env = {
    ...process.env,
    NODE_ENV: 'production',
    PORT: String(port),
    DATABASE_URL: config.databaseUrl,
    JWT_SECRET: config.jwtSecret,
    FRONTEND_DIST: path.join(process.resourcesPath, 'frontend-dist'),
    CORS_ORIGIN: `http://127.0.0.1:${port}`,
  };
  if (firstRunAdmin) {
    env.ADMIN_EMAIL = firstRunAdmin.email;
    env.ADMIN_PASSWORD = firstRunAdmin.password;
  }

  log.info(`Starting backend on port ${port}`);
  const child = fork(path.join(backendDir, 'src', 'server.js'), [], { cwd: backendDir, env, silent: true });
  child.stdout.on('data', (d) => log.info(`backend: ${String(d).trim()}`));
  child.stderr.on('data', (d) => log.error(`backend: ${String(d).trim()}`));

  try {
    await waitForHealth(port, child);
  } catch (err) {
    child.kill();
    throw err;
  }
  child.on('exit', (code) => {
    log.warn(`Backend exited with code ${code}`);
    backend = null;
  });
  backend = child;
  return port;
}

function stopBackend() {
  if (backend) {
    backend.kill();
    backend = null;
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 900,
    minHeight: 600,
    show: false,
    icon: path.join(__dirname, '../resources/icon.png'),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      preload: path.join(__dirname, 'preload.js'),
    },
  });
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('closed', () => { mainWindow = null; });

  // Open external links (GitHub, mailto) in the default browser, not in the app.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?|mailto):/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

function showSetup(error) {
  const query = error ? { error } : {};
  mainWindow.loadFile(path.join(__dirname, 'setup.html'), { query });
}

async function launch(firstRunAdmin) {
  const config = readConfig();
  if (!config.jwtSecret) {
    config.jwtSecret = crypto.randomBytes(48).toString('base64');
    writeConfig(config);
  }
  if (!config.databaseUrl) return showSetup();

  try {
    const port = await startBackend(config, firstRunAdmin);
    await mainWindow.loadURL(`http://127.0.0.1:${port}/`);
  } catch (err) {
    log.error(err.message);
    showSetup(err.message);
  }
}

// Only the local setup page (not the web app) may read or change the database settings.
function isSetupPage(event) {
  return event.senderFrame && event.senderFrame.url.startsWith('file://');
}

// The setup screen sends the database connection string (and on first run an admin account).
ipcMain.handle('setup:save', async (event, { databaseUrl, adminEmail, adminPassword }) => {
  if (!isSetupPage(event)) return { ok: false, error: 'Not allowed' };
  if (!/^postgres(ql)?:\/\//.test(databaseUrl || '')) {
    return { ok: false, error: 'Enter a connection string that starts with postgres:// or postgresql://' };
  }
  if (adminEmail && (!adminPassword || adminPassword.length < 8)) {
    return { ok: false, error: 'The admin password must be at least 8 characters.' };
  }
  writeConfig({ ...readConfig(), databaseUrl });
  stopBackend();
  launch(adminEmail ? { email: adminEmail, password: adminPassword } : null);
  return { ok: true };
});

ipcMain.handle('setup:current', (event) => (isSetupPage(event) ? { databaseUrl: readConfig().databaseUrl || '' } : {}));
ipcMain.handle('app:version', () => app.getVersion());

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    createWindow();
    if (isDev) {
      mainWindow.loadURL('http://localhost:5173');
      mainWindow.webContents.openDevTools({ mode: 'detach' });
    } else {
      launch();
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
        if (isDev) mainWindow.loadURL('http://localhost:5173');
        else launch();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('before-quit', stopBackend);
}
