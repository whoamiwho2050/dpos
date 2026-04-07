/**
 * Barcode/QR Scanner Utility
 * Uses camera-based scanning for stock items and gift cards.
 * Falls back to manual input if camera is not available.
 * 
 * Usage: Import and call startScanner(containerId, onDetected) to begin scanning.
 */

let Html5QrcodeScanner;
try {
  // Dynamically import if html5-qrcode is installed
  const lib = require('html5-qrcode');
  Html5QrcodeScanner = lib.Html5QrcodeScanner || lib.default?.Html5QrcodeScanner;
} catch (e) {
  console.warn('html5-qrcode not installed - barcode scanning will use manual input');
}

class BarcodeScanner {
  constructor() {
    this.scanner = null;
    this.isScanning = false;
  }

  /**
   * Start camera-based barcode/QR scanning
   * @param {string} elementId - DOM element ID to render scanner into
   * @param {function} onDetected - Callback with detected barcode string
   * @param {function} onError - Optional error callback
   */
  start(elementId, onDetected, onError) {
    if (!Html5QrcodeScanner) {
      // Fallback: prompt for manual input
      const code = window.prompt('Barcode scanning requires html5-qrcode library.\nPlease enter the barcode/QR code manually:');
      if (code && onDetected) onDetected(code);
      return;
    }

    if (this.scanner) this.stop();

    try {
      this.scanner = new Html5QrcodeScanner(
        elementId,
        {
          fps: 10,
          qrbox: { width: 250, height: 250 },
          rememberLastUsedCamera: true,
          supportedScanTypes: [0, 1], // QR_CODE, BARCODE
        },
        false
      );

      this.scanner.render(
        (decodedText) => {
          if (onDetected) onDetected(decodedText);
          this.stop();
        },
        (error) => {
          // Scan errors are normal (no code in view), ignore most
          if (onError && error?.includes('NotFoundException') === false) {
            onError(error);
          }
        }
      );

      this.isScanning = true;
    } catch (err) {
      console.error('Failed to start scanner:', err);
      if (onError) onError(err.message);
    }
  }

  /**
   * Stop the scanner
   */
  stop() {
    if (this.scanner) {
      try {
        this.scanner.clear();
      } catch (e) {
        // Scanner may already be cleared
      }
      this.scanner = null;
      this.isScanning = false;
    }
  }

  /**
   * Check if camera scanning is available
   */
  isAvailable() {
    return !!Html5QrcodeScanner && !!navigator.mediaDevices;
  }
}

const barcodeScanner = new BarcodeScanner();
export default barcodeScanner;
