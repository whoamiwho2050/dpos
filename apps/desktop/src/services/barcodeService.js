/**
 * HID Barcode Scanner Service.
 *
 * Most USB barcode scanners emulate a keyboard — they send characters very
 * rapidly followed by an Enter key.  This service listens for keyboard events
 * in the renderer, detects bursts that arrive faster than a human can type,
 * and forwards the assembled barcode to the renderer via IPC.
 *
 * Detection heuristic:
 *   - Characters arriving < MAX_KEY_INTERVAL ms apart are part of a scan.
 *   - The scan is finalized when Enter is pressed or the interval elapses.
 *   - Scans shorter than MIN_LENGTH characters are discarded (noise).
 *
 * The service injects a small content-script into the renderer via
 * `webContents.executeJavaScript` so it works even when the web app
 * knows nothing about barcode scanners.
 */
class BarcodeService {
  /**
   * @param {import('electron').BrowserWindow} mainWindow
   * @param {import('electron-log')} log
   * @param {Object} [options]
   * @param {number} [options.maxKeyInterval=50]  Max ms between keystrokes
   * @param {number} [options.minLength=4]        Min chars for a valid barcode
   * @param {string} [options.prefix]             Optional prefix to strip
   * @param {string} [options.suffix]             Optional suffix to strip
   */
  constructor(mainWindow, log, options = {}) {
    this.mainWindow = mainWindow;
    this.log = log;
    this.maxKeyInterval = options.maxKeyInterval || 50;
    this.minLength = options.minLength || 4;
    this.prefix = options.prefix || '';
    this.suffix = options.suffix || '';
    this._injected = false;

    if (mainWindow) {
      this._inject();
      // Re-inject after navigation (page reload, URL change)
      mainWindow.webContents.on('did-finish-load', () => this._inject());
    }
  }

  /**
   * Inject the keystroke-detection script into the renderer.
   *
   * The script collects rapid keystrokes and posts them back to the main
   * process via ipcRenderer (available through the preload bridge). Since we
   * cannot call ipcRenderer directly from executeJavaScript, we use the
   * `window.tkawaDesktop` bridge that preload.js already exposes: the
   * injected code dispatches a custom DOM event that preload can listen for.
   *
   * Instead, we use a simpler approach: the injected script stores scanned
   * barcodes and the main process polls... No -- even simpler, we just
   * use webContents.on('before-input-event') which fires in the main process
   * for every key the renderer sees.
   */
  _inject() {
    if (!this.mainWindow || this.mainWindow.isDestroyed()) return;

    this._buffer = '';
    this._lastKeyTime = 0;
    this._flushTimer = null;

    // Listen for keyboard events at the main-process level.
    // 'before-input-event' fires for every keyDown/keyUp in the renderer.
    if (!this._inputHandler) {
      this._inputHandler = (_event, input) => {
        if (input.type !== 'keyDown') return;
        this._onKey(input.key);
      };
      this.mainWindow.webContents.on('before-input-event', this._inputHandler);
      this.log.info('BarcodeService: listening for HID scanner input');
    }
  }

  /**
   * Handle a single key event.
   */
  _onKey(key) {
    const now = Date.now();

    if (key === 'Enter') {
      this._finalizeScan();
      return;
    }

    // Only collect printable single characters
    if (key.length !== 1) return;

    const elapsed = now - this._lastKeyTime;
    this._lastKeyTime = now;

    if (elapsed > this.maxKeyInterval && this._buffer.length > 0) {
      // Too slow — previous buffer was probably manual typing, discard it
      this._buffer = '';
    }

    this._buffer += key;

    // Auto-finalize after a pause (scanner might not send Enter)
    clearTimeout(this._flushTimer);
    this._flushTimer = setTimeout(() => this._finalizeScan(), this.maxKeyInterval * 2);
  }

  /**
   * Finalize and emit the scanned barcode.
   */
  _finalizeScan() {
    clearTimeout(this._flushTimer);

    let code = this._buffer.trim();
    this._buffer = '';
    this._lastKeyTime = 0;

    if (code.length < this.minLength) return; // too short, ignore

    // Strip prefix/suffix if configured
    if (this.prefix && code.startsWith(this.prefix)) {
      code = code.slice(this.prefix.length);
    }
    if (this.suffix && code.endsWith(this.suffix)) {
      code = code.slice(0, -this.suffix.length);
    }

    this.log.info('BarcodeService: scanned', code);

    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send('barcode:scanned', code);
    }
  }

  /**
   * Stop listening.
   */
  stop() {
    if (this._inputHandler && this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.removeListener('before-input-event', this._inputHandler);
      this._inputHandler = null;
    }
    clearTimeout(this._flushTimer);
    this.log.info('BarcodeService: stopped');
  }
}

module.exports = { BarcodeService };
