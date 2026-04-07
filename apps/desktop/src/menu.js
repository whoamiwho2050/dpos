const { Menu, app, shell } = require('electron');
const path = require('path');
const log = require('electron-log');

/**
 * Build and apply the application menu bar.
 *
 * @param {Object} opts
 * @param {boolean} opts.isDev
 * @param {Function} opts.toggleFullscreen
 * @param {Function} opts.toggleKiosk
 * @param {Function} opts.openSettings
 * @param {import('electron-store').default} opts.store
 */
function createAppMenu({ isDev, toggleFullscreen, toggleKiosk, openSettings, store }) {
  const template = [
    // ---- File ----
    {
      label: 'File',
      submenu: [
        {
          label: 'Settings',
          accelerator: 'CmdOrCtrl+,',
          click: openSettings,
        },
        { type: 'separator' },
        {
          label: 'Quit',
          accelerator: 'CmdOrCtrl+Q',
          click: () => {
            app.isQuitting = true;
            app.quit();
          },
        },
      ],
    },

    // ---- View ----
    {
      label: 'View',
      submenu: [
        {
          label: 'Fullscreen',
          accelerator: 'F11',
          click: toggleFullscreen,
        },
        {
          label: 'Kiosk Mode',
          accelerator: 'CmdOrCtrl+Shift+K',
          click: toggleKiosk,
        },
        { type: 'separator' },
        {
          label: 'Reload',
          accelerator: 'CmdOrCtrl+R',
          role: 'reload',
        },
        {
          label: 'Force Reload',
          accelerator: 'CmdOrCtrl+Shift+R',
          role: 'forceReload',
        },
        ...(isDev
          ? [
              { type: 'separator' },
              {
                label: 'Developer Tools',
                accelerator: 'CmdOrCtrl+Shift+I',
                role: 'toggleDevtools',
              },
            ]
          : []),
      ],
    },

    // ---- Window ----
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        {
          label: 'Always on Top',
          type: 'checkbox',
          checked: store.get('alwaysOnTop'),
          click: (menuItem) => {
            store.set('alwaysOnTop', menuItem.checked);
            const { BrowserWindow } = require('electron');
            const win = BrowserWindow.getFocusedWindow();
            if (win) win.setAlwaysOnTop(menuItem.checked);
          },
        },
        { type: 'separator' },
        { role: 'close' },
      ],
    },

    // ---- Help ----
    {
      label: 'Help',
      submenu: [
        {
          label: 'About tkawa POS',
          click: () => {
            const { dialog } = require('electron');
            dialog.showMessageBox({
              type: 'info',
              title: 'About tkawa POS',
              message: `tkawa POS Desktop\nVersion ${app.getVersion()}\n\nA multi-tenant restaurant point-of-sale system.`,
              buttons: ['OK'],
            });
          },
        },
        {
          label: 'Check for Updates',
          click: async () => {
            try {
              const { autoUpdater } = require('electron-updater');
              await autoUpdater.checkForUpdatesAndNotify();
            } catch (err) {
              log.error('Update check failed:', err);
            }
          },
        },
        { type: 'separator' },
        {
          label: 'Open Logs',
          click: () => {
            const logPath = log.transports.file.getFile().path;
            shell.showItemInFolder(logPath);
          },
        },
      ],
    },
  ];

  // macOS gets the app-name menu with standard items
  if (process.platform === 'darwin') {
    template.unshift({
      label: app.name,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        {
          label: 'Settings',
          accelerator: 'Cmd+,',
          click: openSettings,
        },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    });
  }

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

module.exports = { createAppMenu };
