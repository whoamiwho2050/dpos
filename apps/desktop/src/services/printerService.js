const ThermalPrinter = require('node-thermal-printer').printer;
const PrinterTypes = require('node-thermal-printer').types;

/**
 * Thermal receipt printer service.
 *
 * Supports USB and network printers using ESC/POS via node-thermal-printer.
 * Compatible with Epson, Star Micronics, and generic ESC/POS printers.
 */
class PrinterService {
  /**
   * @param {import('electron-store').default} store
   * @param {import('electron-log')} log
   */
  constructor(store, log) {
    this.store = store;
    this.log = log;
  }

  // ---------------------------------------------------------------------------
  // Printer config helper
  // ---------------------------------------------------------------------------

  _getConfig() {
    return (
      this.store.get('printerConfig') || {
        type: 'epson', // 'epson' | 'star'
        interface: '', // e.g. 'tcp://192.168.1.100:9100' or '/dev/usb/lp0'
        characterSet: 'SLOVENIA',
        width: 48, // characters per line (48 for 80mm, 32 for 58mm)
      }
    );
  }

  _createPrinter(config) {
    const typeMap = {
      epson: PrinterTypes.EPSON,
      star: PrinterTypes.STAR,
    };

    return new ThermalPrinter({
      type: typeMap[config.type] || PrinterTypes.EPSON,
      interface: config.interface,
      characterSet: config.characterSet || 'SLOVENIA',
      removeSpecialCharacters: false,
      lineCharacter: '-',
      width: config.width || 48,
    });
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  /**
   * List available printers.
   * Returns system printer list from Electron's built-in API plus any
   * configured network printers.
   */
  async listPrinters() {
    try {
      const { BrowserWindow } = require('electron');
      const win = BrowserWindow.getAllWindows()[0];
      if (!win) return [];

      const systemPrinters = await win.webContents.getPrintersAsync();
      return systemPrinters.map((p) => ({
        name: p.name,
        displayName: p.displayName || p.name,
        isDefault: p.isDefault,
        status: p.status,
      }));
    } catch (err) {
      this.log.error('listPrinters failed:', err);
      return [];
    }
  }

  /**
   * Print a receipt.
   *
   * @param {Object} data
   * @param {string} [data.type='receipt'] - 'receipt' | 'kitchen'
   * @param {Object} [data.header] - { storeName, address, phone, taxId }
   * @param {Array}  [data.items]  - [{ name, qty, price, modifiers[] }]
   * @param {Object} [data.totals] - { subtotal, tax, discount, total, paid, change }
   * @param {string} [data.footer] - Footer text
   * @param {string} [data.orderId]
   * @param {string} [data.qrCode] - URL/text for QR code
   * @param {boolean} [data.openCashDrawer]
   */
  async printReceipt(data) {
    const config = this._getConfig();

    if (!config.interface) {
      return { success: false, error: 'No printer configured. Open Settings to configure a printer.' };
    }

    try {
      const printer = this._createPrinter(config);
      const isConnected = await printer.isPrinterConnected();
      if (!isConnected) {
        return { success: false, error: 'Printer not connected or not responding.' };
      }

      if (data.type === 'kitchen') {
        this._formatKitchenTicket(printer, data, config);
      } else {
        this._formatReceipt(printer, data, config);
      }

      // Cash drawer kick
      if (data.openCashDrawer) {
        printer.cashdpiDrawer();
      }

      printer.cut();
      await printer.execute();

      this.log.info('Print job sent successfully');
      return { success: true };
    } catch (err) {
      this.log.error('printReceipt failed:', err);
      return { success: false, error: err.message };
    }
  }

  /**
   * Send a test print to verify connectivity.
   */
  async testPrinter(printerId) {
    const config = this._getConfig();
    if (!config.interface) {
      return { success: false, error: 'No printer interface configured.' };
    }

    try {
      const printer = this._createPrinter(config);
      const isConnected = await printer.isPrinterConnected();
      if (!isConnected) {
        return { success: false, error: 'Printer not reachable.' };
      }

      printer.alignCenter();
      printer.bold(true);
      printer.println('=== tkawa POS ===');
      printer.bold(false);
      printer.println('Printer Test Page');
      printer.println('');
      printer.println(`Printer: ${printerId || config.interface}`);
      printer.println(`Date: ${new Date().toLocaleString()}`);
      printer.println('');
      printer.println('If you can read this,');
      printer.println('your printer is working!');
      printer.drawLine();
      printer.cut();

      await printer.execute();
      this.log.info('Test print sent');
      return { success: true };
    } catch (err) {
      this.log.error('testPrinter failed:', err);
      return { success: false, error: err.message };
    }
  }

  // ---------------------------------------------------------------------------
  // Formatting
  // ---------------------------------------------------------------------------

  /**
   * Format a customer receipt.
   */
  _formatReceipt(printer, data, config) {
    const lineWidth = config.width || 48;

    // Header
    if (data.header) {
      printer.alignCenter();
      printer.bold(true);
      printer.setTextSize(1, 1);
      printer.println(data.header.storeName || 'tkawa POS');
      printer.bold(false);
      printer.setTextNormal();
      if (data.header.address) printer.println(data.header.address);
      if (data.header.phone) printer.println(`Tel: ${data.header.phone}`);
      if (data.header.taxId) printer.println(`Tax ID: ${data.header.taxId}`);
    }

    printer.alignLeft();
    printer.drawLine();

    // Order info
    if (data.orderId) {
      printer.println(`Order: #${data.orderId}`);
    }
    printer.println(`Date: ${new Date().toLocaleString()}`);
    printer.drawLine();

    // Items
    if (data.items && data.items.length > 0) {
      for (const item of data.items) {
        const qty = String(item.qty || 1);
        const name = item.name || 'Item';
        const price = this._formatCurrency(item.price || 0);

        // "2x Burger                   $12.00"
        const left = `${qty}x ${name}`;
        const right = price;
        printer.println(this._padLine(left, right, lineWidth));

        // Modifiers
        if (item.modifiers && item.modifiers.length > 0) {
          for (const mod of item.modifiers) {
            printer.println(`   + ${mod}`);
          }
        }
      }
    }

    printer.drawLine();

    // Totals
    if (data.totals) {
      if (data.totals.subtotal !== undefined) {
        printer.println(this._padLine('Subtotal', this._formatCurrency(data.totals.subtotal), lineWidth));
      }
      if (data.totals.tax !== undefined) {
        printer.println(this._padLine('Tax', this._formatCurrency(data.totals.tax), lineWidth));
      }
      if (data.totals.discount) {
        printer.println(this._padLine('Discount', `-${this._formatCurrency(data.totals.discount)}`, lineWidth));
      }
      printer.drawLine();
      printer.bold(true);
      printer.setTextSize(1, 1);
      printer.println(this._padLine('TOTAL', this._formatCurrency(data.totals.total || 0), lineWidth));
      printer.bold(false);
      printer.setTextNormal();

      if (data.totals.paid !== undefined) {
        printer.println(this._padLine('Paid', this._formatCurrency(data.totals.paid), lineWidth));
      }
      if (data.totals.change !== undefined) {
        printer.println(this._padLine('Change', this._formatCurrency(data.totals.change), lineWidth));
      }
    }

    // QR Code
    if (data.qrCode) {
      printer.println('');
      printer.alignCenter();
      printer.printQR(data.qrCode, { cellSize: 6, correction: 'M' });
    }

    // Footer
    printer.println('');
    printer.alignCenter();
    printer.println(data.footer || 'Thank you for your visit!');
    printer.println('');
  }

  /**
   * Format a kitchen order ticket.
   */
  _formatKitchenTicket(printer, data, _config) {
    printer.alignCenter();
    printer.bold(true);
    printer.setTextSize(1, 1);
    printer.println('** KITCHEN ORDER **');
    printer.bold(false);
    printer.setTextNormal();

    if (data.orderId) {
      printer.setTextSize(1, 1);
      printer.println(`#${data.orderId}`);
      printer.setTextNormal();
    }

    printer.println(new Date().toLocaleString());
    printer.drawLine();
    printer.alignLeft();

    if (data.items && data.items.length > 0) {
      for (const item of data.items) {
        printer.bold(true);
        printer.setTextSize(1, 1);
        printer.println(`${item.qty || 1}x ${item.name}`);
        printer.bold(false);
        printer.setTextNormal();

        if (item.modifiers && item.modifiers.length > 0) {
          for (const mod of item.modifiers) {
            printer.println(`   ** ${mod} **`);
          }
        }
        if (item.notes) {
          printer.println(`   NOTE: ${item.notes}`);
        }
        printer.println('');
      }
    }

    printer.drawLine();
    if (data.tableNumber) {
      printer.alignCenter();
      printer.bold(true);
      printer.setTextSize(1, 1);
      printer.println(`TABLE: ${data.tableNumber}`);
      printer.bold(false);
      printer.setTextNormal();
    }
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  _formatCurrency(amount) {
    return `$${Number(amount).toFixed(2)}`;
  }

  _padLine(left, right, width) {
    const padding = width - left.length - right.length;
    if (padding <= 0) return `${left} ${right}`;
    return left + ' '.repeat(padding) + right;
  }
}

module.exports = { PrinterService };
