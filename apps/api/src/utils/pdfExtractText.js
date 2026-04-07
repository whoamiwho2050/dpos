'use strict';

/**
 * pdf-parse v2 bundles PDF.js, which expects browser geometry types. Node does not
 * provide them; we polyfill the minimal set before loading pdf-parse so text
 * extraction works without optional native `canvas`.
 *
 * @param {Buffer} dataBuffer
 * @returns {Promise<string>}
 */
function installPdfJsNodePolyfills() {
  if (typeof globalThis.DOMMatrix === 'undefined') {
    try {
      // `dommatrix` implements the spec as CSSMatrix; PDF.js expects the global name DOMMatrix.
      const DOMMatrixImpl = require('dommatrix');
      globalThis.DOMMatrix = DOMMatrixImpl;
    } catch (e) {
      throw new Error(
        `DOMMatrix polyfill failed: ${e && e.message ? e.message : e}. Install the dommatrix package.`
      );
    }
  }
  if (typeof globalThis.ImageData === 'undefined') {
    globalThis.ImageData = class ImageData {
      constructor(data, width, height) {
        this.data = data;
        this.width = width;
        this.height = height;
      }
    };
  }
  if (typeof globalThis.Path2D === 'undefined') {
    globalThis.Path2D = class Path2D {};
  }
}

async function extractPdfText(dataBuffer) {
  installPdfJsNodePolyfills();

  let PDFParse;
  try {
    ({ PDFParse } = require('pdf-parse'));
  } catch (err) {
    const msg = err && err.message ? err.message : 'pdf-parse could not be loaded';
    throw new Error(`PDF text extraction is unavailable (${msg}).`);
  }

  const parser = new PDFParse({ data: dataBuffer });
  try {
    const result = await parser.getText();
    return result && result.text ? result.text : '';
  } finally {
    await parser.destroy().catch(() => {});
  }
}

module.exports = { extractPdfText };
