/**
 * Receipt Printer Utility
 * Handles browser-based receipt printing and ESC/POS thermal printer support
 */

function generateReceiptHTML(receiptData, options = {}) {
  const { order, items, payments, restaurant } = receiptData;
  const width = options.width || '80mm';
  const sym = restaurant?.currency_symbol || '$';

  const paymentLines = (payments || []).map(p =>
    `<tr><td>${p.payment_method || 'Card'}</td><td style="text-align:right">${sym}${parseFloat(p.amount || 0).toFixed(2)}</td></tr>`
  ).join('');

  const itemLines = (items || []).map(item => {
    const total = (parseFloat(item.price) * item.quantity).toFixed(2);
    const special = item.special_instructions ? `<div style="font-size:10px;color:#666;padding-left:12px">** ${item.special_instructions}</div>` : '';
    return `<tr>
      <td>${item.quantity}x ${item.menu_item_name || item.item_name || 'Item'}</td>
      <td style="text-align:right">${sym}${total}</td>
    </tr>${special ? `<tr><td colspan="2">${special}</td></tr>` : ''}`;
  }).join('');

  return `<!DOCTYPE html>
<html>
<head>
<style>
  @page { size: ${width} auto; margin: 2mm; }
  body { font-family: 'Courier New', monospace; font-size: 12px; width: ${width}; margin: 0 auto; padding: 4px; }
  .center { text-align: center; }
  .bold { font-weight: bold; }
  .divider { border-top: 1px dashed #000; margin: 6px 0; }
  table { width: 100%; border-collapse: collapse; }
  td { padding: 1px 0; vertical-align: top; }
  .total-row td { font-weight: bold; font-size: 14px; padding-top: 4px; }
  .small { font-size: 10px; color: #666; }
</style>
</head>
<body>
  <div class="center bold" style="font-size:16px">${restaurant?.name || 'Restaurant'}</div>
  ${restaurant?.address ? `<div class="center small">${restaurant.address}</div>` : ''}
  ${restaurant?.phone ? `<div class="center small">Ph: ${restaurant.phone}</div>` : ''}
  ${restaurant?.receipt_header ? `<div class="center small" style="margin-top:4px">${restaurant.receipt_header}</div>` : ''}
  
  <div class="divider"></div>
  
  <div><strong>Order:</strong> ${order?.order_number || ''}</div>
  <div><strong>Date:</strong> ${order?.created_at ? new Date(order.created_at).toLocaleString() : new Date().toLocaleString()}</div>
  ${order?.customer_name ? `<div><strong>Customer:</strong> ${order.customer_name}</div>` : ''}
  ${order?.order_type ? `<div><strong>Type:</strong> ${order.order_type.replace('_', ' ').toUpperCase()}</div>` : ''}
  ${order?.table_id ? `<div><strong>Table:</strong> ${order.table_name || order.table_id}</div>` : ''}
  
  <div class="divider"></div>
  
  <table>${itemLines}</table>
  
  <div class="divider"></div>
  
  <table>
    <tr><td>Subtotal</td><td style="text-align:right">${sym}${parseFloat(order?.subtotal || order?.total_amount || 0).toFixed(2)}</td></tr>
    ${order?.discount_amount && parseFloat(order.discount_amount) > 0 ? `<tr><td>Discount</td><td style="text-align:right">-${sym}${parseFloat(order.discount_amount).toFixed(2)}</td></tr>` : ''}
    ${order?.tax_amount && parseFloat(order.tax_amount) > 0 ? `<tr><td>${restaurant?.tax_inclusive ? 'Tax (incl.)' : 'Tax'}</td><td style="text-align:right">${sym}${parseFloat(order.tax_amount).toFixed(2)}</td></tr>` : ''}
    ${order?.service_charge && parseFloat(order.service_charge) > 0 ? `<tr><td>Service Charge</td><td style="text-align:right">${sym}${parseFloat(order.service_charge).toFixed(2)}</td></tr>` : ''}
    ${order?.tip_amount && parseFloat(order.tip_amount) > 0 ? `<tr><td>Tip</td><td style="text-align:right">${sym}${parseFloat(order.tip_amount).toFixed(2)}</td></tr>` : ''}
  </table>
  
  <div class="divider"></div>
  <table>
    <tr class="total-row"><td>TOTAL</td><td style="text-align:right">${sym}${parseFloat(order?.total_amount || 0).toFixed(2)}</td></tr>
  </table>
  
  ${payments && payments.length > 0 ? `
  <div class="divider"></div>
  <div class="bold">Payments:</div>
  <table>${paymentLines}</table>
  ` : ''}
  
  <div class="divider"></div>
  ${restaurant?.receipt_footer ? `<div class="center small" style="margin-top:6px">${restaurant.receipt_footer}</div>` : ''}
  <div class="center small" style="margin-top:4px">Thank you for your business!</div>
  <div class="center small">${new Date().toLocaleString()}</div>
</body>
</html>`;
}

export function printBrowserReceipt(receiptData, options = {}) {
  const html = generateReceiptHTML(receiptData, options);
  const printWindow = window.open('', '_blank', 'width=320,height=600,scrollbars=yes');
  if (!printWindow) {
    alert('Please allow pop-ups to print receipts');
    return;
  }
  printWindow.document.write(html);
  printWindow.document.close();
  
  // Wait for content to load, then print
  printWindow.onload = () => {
    setTimeout(() => {
      printWindow.print();
      if (options.autoClose !== false) {
        setTimeout(() => printWindow.close(), 1000);
      }
    }, 250);
  };
}

export function printESCPOS(receiptData) {
  // ESC/POS thermal printer via WebUSB (if available)
  if (!navigator.usb) {
    console.warn('WebUSB not supported, falling back to browser print');
    return printBrowserReceipt(receiptData);
  }

  // For thermal printers, generate ESC/POS commands
  const { order, items, restaurant } = receiptData;
  const sym = restaurant?.currency_symbol || '$';
  const encoder = new TextEncoder();
  const commands = [];

  // ESC @ - Initialize
  commands.push(new Uint8Array([0x1B, 0x40]));
  // Center align
  commands.push(new Uint8Array([0x1B, 0x61, 0x01]));
  // Bold on
  commands.push(new Uint8Array([0x1B, 0x45, 0x01]));
  commands.push(encoder.encode(`${restaurant?.name || 'Restaurant'}\n`));
  // Bold off
  commands.push(new Uint8Array([0x1B, 0x45, 0x00]));
  if (restaurant?.address) commands.push(encoder.encode(`${restaurant.address}\n`));
  if (restaurant?.phone) commands.push(encoder.encode(`Ph: ${restaurant.phone}\n`));
  commands.push(encoder.encode(`--------------------------------\n`));
  
  // Left align
  commands.push(new Uint8Array([0x1B, 0x61, 0x00]));
  commands.push(encoder.encode(`Order: ${order?.order_number || ''}\n`));
  commands.push(encoder.encode(`Date: ${new Date(order?.created_at || Date.now()).toLocaleString()}\n`));
  commands.push(encoder.encode(`--------------------------------\n`));

  (items || []).forEach(item => {
    const total = (parseFloat(item.price) * item.quantity).toFixed(2);
    commands.push(encoder.encode(`${item.quantity}x ${item.menu_item_name || 'Item'}\n`));
    // Right align total
    commands.push(new Uint8Array([0x1B, 0x61, 0x02]));
    commands.push(encoder.encode(`${sym}${total}\n`));
    commands.push(new Uint8Array([0x1B, 0x61, 0x00]));
  });

  commands.push(encoder.encode(`--------------------------------\n`));
  commands.push(new Uint8Array([0x1B, 0x45, 0x01]));
  commands.push(encoder.encode(`TOTAL: ${sym}${parseFloat(order?.total_amount || 0).toFixed(2)}\n`));
  commands.push(new Uint8Array([0x1B, 0x45, 0x00]));
  commands.push(encoder.encode(`\n\n\n`));
  // Cut paper
  commands.push(new Uint8Array([0x1D, 0x56, 0x00]));

  // Try to send to USB printer
  navigator.usb.requestDevice({ filters: [] })
    .then(device => device.open())
    .then(device => {
      const totalLength = commands.reduce((s, c) => s + c.length, 0);
      const combined = new Uint8Array(totalLength);
      let offset = 0;
      commands.forEach(cmd => {
        combined.set(cmd, offset);
        offset += cmd.length;
      });
      return device.transferOut(1, combined);
    })
    .catch(err => {
      console.warn('USB print failed, falling back to browser:', err);
      printBrowserReceipt(receiptData);
    });
}

export { generateReceiptHTML };
export default { printBrowserReceipt, printESCPOS, generateReceiptHTML };
