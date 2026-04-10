const { app, BrowserWindow, ipcMain, Tray, shell, dialog, globalShortcut } = require('electron');
const path = require('path');
const log = require('electron-log');

const { createAppMenu } = require('./menu');
const { setupUpdater } = require('./services/updaterService');
const { PrinterService } = require('./services/printerService');
const { BarcodeService } = require('./services/barcodeService');

// ---------------------------------------------------------------------------
// Logging
// ---------------------------------------------------------------------------
log.transports.file.level = 'info';
log.transports.console.level = 'debug';
log.info('tkawa POS Desktop starting...');

// ---------------------------------------------------------------------------
// Persistent settings (electron-store is ESM-only, loaded via dynamic import)
// ---------------------------------------------------------------------------
let store;

// ---------------------------------------------------------------------------
// Globals
// ---------------------------------------------------------------------------
let mainWindow = null;
let tray = null;
let printerService = null;
let barcodeService = null;
const isDev = !app.isPackaged;

// ---------------------------------------------------------------------------
// Deep-link protocol: tkawa://
// ---------------------------------------------------------------------------
if (process.defaultApp) {
  if (process.argv.length >= 2) {
    app.setAsDefaultProtocolClient('tkawa', process.execPath, [path.resolve(process.argv[1])]);
  }
} else {
  app.setAsDefaultProtocolClient('tkawa');
}

// ---------------------------------------------------------------------------
// Single-instance lock
// ---------------------------------------------------------------------------
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
    // Handle deep link from second instance (Windows)
    const deepLink = argv.find((arg) => arg.startsWith('tkawa://'));
    if (deepLink) handleDeepLink(deepLink);
  });
}

// ---------------------------------------------------------------------------
// Window creation
// ---------------------------------------------------------------------------
function createWindow() {
  const { width, height } = store.get('windowBounds');

  mainWindow = new BrowserWindow({
    width,
    height,
    minWidth: 1024,
    minHeight: 768,
    title: 'tkawa POS',
    icon: path.join(__dirname, '../resources/icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false, // required for native module access in preload
    },
    autoHideMenuBar: true,
    frame: !store.get('kioskMode'),
    show: false, // show after ready-to-show to avoid flash
  });

  // Graceful show
  mainWindow.once('ready-to-show', () => mainWindow.show());

  // Load the web app
  const serverUrl = store.get('serverUrl');
  mainWindow.loadURL(serverUrl);

  // Persist window bounds
  mainWindow.on('resize', () => {
    if (!mainWindow.isMaximized() && !mainWindow.isFullScreen()) {
      store.set('windowBounds', mainWindow.getBounds());
    }
  });
  mainWindow.on('move', () => {
    if (!mainWindow.isMaximized() && !mainWindow.isFullScreen()) {
      store.set('windowBounds', mainWindow.getBounds());
    }
  });

  // Kiosk & always-on-top
  if (store.get('kioskMode')) mainWindow.setKiosk(true);
  mainWindow.setAlwaysOnTop(store.get('alwaysOnTop'));

  // External links open in default browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  // Navigation failure -> offline page
  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription) => {
    log.error('Page failed to load:', errorCode, errorDescription);
    mainWindow.loadFile(path.join(__dirname, 'offline.html'));
  });

  // DevTools in dev mode
  if (isDev) {
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// ---------------------------------------------------------------------------
// System tray
// ---------------------------------------------------------------------------
function createTray() {
  // Use a small icon; falls back to app icon if not present
  const trayIconPath = path.join(__dirname, '../resources/icon.png');
  tray = new Tray(trayIconPath);
  tray.setToolTip('tkawa POS');

  const updateTrayMenu = () => {
    const { Menu } = require('electron');
    const contextMenu = Menu.buildFromTemplate([
      {
        label: 'Show / Hide',
        click: () => {
          if (mainWindow) {
            mainWindow.isVisible() ? mainWindow.hide() : mainWindow.show();
          }
        },
      },
      { type: 'separator' },
      {
        label: 'Settings',
        click: openSettings,
      },
      {
        label: `Kiosk Mode (${store.get('kioskMode') ? 'ON' : 'OFF'})`,
        click: toggleKiosk,
      },
      { type: 'separator' },
      {
        label: 'Quit tkawa POS',
        click: () => {
          app.isQuitting = true;
          app.quit();
        },
      },
    ]);
    tray.setContextMenu(contextMenu);
  };

  updateTrayMenu();
  tray.on('double-click', () => {
    if (mainWindow) mainWindow.show();
  });

  // Re-build tray menu when settings change so label stays current
  store.onDidChange('kioskMode', updateTrayMenu);
}

// ---------------------------------------------------------------------------
// Settings window
// ---------------------------------------------------------------------------
let settingsWindow = null;

function openSettings() {
  if (settingsWindow) {
    settingsWindow.focus();
    return;
  }
  settingsWindow = new BrowserWindow({
    width: 520,
    height: 600,
    resizable: false,
    parent: mainWindow,
    modal: true,
    title: 'Settings — tkawa POS',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  settingsWindow.loadFile(path.join(__dirname, 'settings.html'));
  settingsWindow.setMenuBarVisibility(false);
  settingsWindow.on('closed', () => {
    settingsWindow = null;
  });
}

// ---------------------------------------------------------------------------
// Kiosk & fullscreen helpers
// ---------------------------------------------------------------------------
function toggleKiosk() {
  if (!mainWindow) return;
  const next = !store.get('kioskMode');
  store.set('kioskMode', next);
  mainWindow.setKiosk(next);
  log.info('Kiosk mode:', next);
}

function toggleFullscreen() {
  if (!mainWindow) return;
  mainWindow.setFullScreen(!mainWindow.isFullScreen());
}

// ---------------------------------------------------------------------------
// Deep link handler
// ---------------------------------------------------------------------------
function handleDeepLink(url) {
  log.info('Deep link received:', url);
  if (!mainWindow) return;
  // Navigate to the path portion, e.g. tkawa://orders/123 -> /orders/123
  try {
    const parsed = new URL(url);
    const serverUrl = store.get('serverUrl');
    mainWindow.loadURL(`${serverUrl}${parsed.pathname}${parsed.search || ''}`);
  } catch (err) {
    log.error('Invalid deep link:', err);
  }
}

// macOS deep link
app.on('open-url', (event, url) => {
  event.preventDefault();
  handleDeepLink(url);
});

// ---------------------------------------------------------------------------
// IPC handlers
// ---------------------------------------------------------------------------
function registerIpcHandlers() {
  // --- Printer ---
  ipcMain.handle('printer:print', async (_event, data) => {
    if (!printerService) return { success: false, error: 'Printer service not initialized' };
    return printerService.printReceipt(data);
  });

  ipcMain.handle('printer:list', async () => {
    if (!printerService) return [];
    return printerService.listPrinters();
  });

  ipcMain.handle('printer:test', async (_event, printerId) => {
    if (!printerService) return { success: false, error: 'Printer service not initialized' };
    return printerService.testPrinter(printerId);
  });

  // --- Settings ---
  ipcMain.handle('settings:get', () => {
    return {
      serverUrl: store.get('serverUrl'),
      kioskMode: store.get('kioskMode'),
      alwaysOnTop: store.get('alwaysOnTop'),
      autoUpdate: store.get('autoUpdate'),
      printerConfig: store.get('printerConfig'),
      windowBounds: store.get('windowBounds'),
    };
  });

  ipcMain.handle('settings:update', (_event, settings) => {
    for (const [key, value] of Object.entries(settings)) {
      store.set(key, value);
    }
    // Apply live-changeable settings
    if (settings.alwaysOnTop !== undefined && mainWindow) {
      mainWindow.setAlwaysOnTop(settings.alwaysOnTop);
    }
    if (settings.serverUrl && mainWindow) {
      mainWindow.loadURL(settings.serverUrl);
    }
    log.info('Settings updated:', Object.keys(settings));
    return { success: true };
  });

  // --- App ---
  ipcMain.handle('app:version', () => app.getVersion());

  ipcMain.handle('app:toggle-kiosk', () => {
    toggleKiosk();
    return store.get('kioskMode');
  });

  ipcMain.handle('app:toggle-fullscreen', () => {
    toggleFullscreen();
    return mainWindow ? mainWindow.isFullScreen() : false;
  });

  ipcMain.handle('app:restart', () => {
    app.relaunch();
    app.exit(0);
  });

  ipcMain.handle('app:check-updates', async () => {
    const { autoUpdater } = require('electron-updater');
    try {
      const result = await autoUpdater.checkForUpdates();
      return { available: !!result?.updateInfo, version: result?.updateInfo?.version };
    } catch (err) {
      return { available: false, error: err.message };
    }
  });

  ipcMain.handle('app:open-settings', () => {
    openSettings();
  });
}

// ---------------------------------------------------------------------------
// App lifecycle
// ---------------------------------------------------------------------------
app.whenReady().then(async () => {
  // Dynamic import for ESM-only electron-store
  const { default: Store } = await import('electron-store');
  store = new Store({
    defaults: {
      serverUrl: require('@tkawa/config').services.api.origin,
      windowBounds: { width: 1280, height: 800 },
      alwaysOnTop: false,
      kioskMode: false,
      autoUpdate: true,
      printerConfig: null,
    },
  });

  // Menu
  createAppMenu({ isDev, toggleFullscreen, toggleKiosk, openSettings, store });

  // Window + tray
  createWindow();
  createTray();

  // Services
  printerService = new PrinterService(store, log);
  barcodeService = new BarcodeService(mainWindow, log);

  // IPC
  registerIpcHandlers();

  // Auto-updater
  if (store.get('autoUpdate') && !isDev) {
    setupUpdater(mainWindow, log);
  }

  // macOS re-activate
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });

  log.info('tkawa POS Desktop ready');
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  app.isQuitting = true;
  if (barcodeService) barcodeService.stop();
});

// ---------------------------------------------------------------------------
// Crash recovery
// ---------------------------------------------------------------------------
app.on('render-process-gone', (_event, _webContents, details) => {
  log.error('Render process gone:', details.reason);
  if (details.reason === 'crashed' || details.reason === 'oom') {
    dialog
      .showMessageBox({
        type: 'error',
        title: 'tkawa POS Crashed',
        message: 'The application encountered an error and needs to restart.',
        buttons: ['Restart', 'Quit'],
      })
      .then(({ response }) => {
        if (response === 0) {
          app.relaunch();
          app.exit(0);
        } else {
          app.quit();
        }
      });
  }
});

process.on('uncaughtException', (err) => {
  log.error('Uncaught exception:', err);
});
