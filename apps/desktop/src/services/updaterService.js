const { autoUpdater } = require('electron-updater');

/**
 * Auto-update service using electron-updater.
 *
 * Checks for updates on startup and every 4 hours. Downloads in the
 * background and prompts the user to install when ready.
 *
 * @param {import('electron').BrowserWindow} mainWindow
 * @param {import('electron-log')} log
 */
function setupUpdater(mainWindow, log) {
  // Route autoUpdater logs through electron-log
  autoUpdater.logger = log;
  autoUpdater.logger.transports.file.level = 'info';

  // Do not auto-download; we want to notify first
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;

  // ---- Events ----

  autoUpdater.on('checking-for-update', () => {
    log.info('Updater: checking for update...');
  });

  autoUpdater.on('update-available', (info) => {
    log.info('Updater: update available', info.version);
    const { dialog } = require('electron');
    dialog
      .showMessageBox(mainWindow, {
        type: 'info',
        title: 'Update Available',
        message: `A new version (${info.version}) is available. Download now?`,
        buttons: ['Download', 'Later'],
        defaultId: 0,
      })
      .then(({ response }) => {
        if (response === 0) {
          autoUpdater.downloadUpdate();
        }
      });
  });

  autoUpdater.on('update-not-available', () => {
    log.info('Updater: no update available');
  });

  autoUpdater.on('download-progress', (progress) => {
    const pct = Math.round(progress.percent);
    log.info(`Updater: downloading ${pct}%`);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setProgressBar(progress.percent / 100);
    }
  });

  autoUpdater.on('update-downloaded', (info) => {
    log.info('Updater: update downloaded', info.version);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setProgressBar(-1); // clear progress bar
    }

    const { dialog } = require('electron');
    dialog
      .showMessageBox(mainWindow, {
        type: 'info',
        title: 'Update Ready',
        message: `Version ${info.version} has been downloaded. Restart now to install?`,
        buttons: ['Restart Now', 'Install on Quit'],
        defaultId: 0,
      })
      .then(({ response }) => {
        if (response === 0) {
          autoUpdater.quitAndInstall();
        }
        // response === 1: autoInstallOnAppQuit handles it
      });
  });

  autoUpdater.on('error', (err) => {
    log.error('Updater error:', err);
  });

  // ---- Schedule ----

  // Check on startup (after a short delay to let the app settle)
  setTimeout(() => {
    autoUpdater.checkForUpdates().catch((err) => {
      log.error('Updater: initial check failed', err);
    });
  }, 10_000);

  // Re-check every 4 hours
  const FOUR_HOURS = 4 * 60 * 60 * 1000;
  setInterval(() => {
    autoUpdater.checkForUpdates().catch((err) => {
      log.error('Updater: periodic check failed', err);
    });
  }, FOUR_HOURS);
}

module.exports = { setupUpdater };
