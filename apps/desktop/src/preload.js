const { contextBridge, ipcRenderer } = require('electron');

/**
 * Secure bridge between the renderer (web app) and the Electron main process.
 *
 * The web app can detect desktop mode via `window.tkawaDesktop.isDesktop` and
 * call into native capabilities (printing, barcode scanning, settings, etc.)
 * without any direct Node.js or Electron API exposure.
 */
contextBridge.exposeInMainWorld('tkawaDesktop', {
  // -------------------------------------------------------------------------
  // Printer
  // -------------------------------------------------------------------------

  /** Print a receipt. `data` shape: { items, totals, header, footer, type } */
  printReceipt: (data) => ipcRenderer.invoke('printer:print', data),

  /** List available printers (USB + network) */
  getPrinters: () => ipcRenderer.invoke('printer:list'),

  /** Send a test page to a specific printer */
  testPrinter: (printerId) => ipcRenderer.invoke('printer:test', printerId),

  // -------------------------------------------------------------------------
  // Barcode scanner
  // -------------------------------------------------------------------------

  /**
   * Register a callback for barcode scan events.
   * Returns an unsubscribe function.
   */
  onBarcodeScan: (callback) => {
    const handler = (_event, code) => callback(code);
    ipcRenderer.on('barcode:scanned', handler);
    return () => ipcRenderer.removeListener('barcode:scanned', handler);
  },

  // -------------------------------------------------------------------------
  // Settings
  // -------------------------------------------------------------------------

  /** Get all desktop-app settings */
  getSettings: () => ipcRenderer.invoke('settings:get'),

  /** Merge partial settings update */
  updateSettings: (settings) => ipcRenderer.invoke('settings:update', settings),

  // -------------------------------------------------------------------------
  // App control
  // -------------------------------------------------------------------------

  /** Current app version string */
  getVersion: () => ipcRenderer.invoke('app:version'),

  /** Toggle kiosk mode on/off */
  toggleKiosk: () => ipcRenderer.invoke('app:toggle-kiosk'),

  /** Toggle fullscreen */
  toggleFullscreen: () => ipcRenderer.invoke('app:toggle-fullscreen'),

  /** Restart the desktop app */
  restart: () => ipcRenderer.invoke('app:restart'),

  /** Manually check for updates */
  checkForUpdates: () => ipcRenderer.invoke('app:check-updates'),

  /** Open the native settings window */
  openSettings: () => ipcRenderer.invoke('app:open-settings'),

  // -------------------------------------------------------------------------
  // Platform info
  // -------------------------------------------------------------------------

  /** Current OS: 'win32' | 'darwin' | 'linux' */
  platform: process.platform,

  /** Always true — lets the web app branch on desktop vs browser */
  isDesktop: true,
});
