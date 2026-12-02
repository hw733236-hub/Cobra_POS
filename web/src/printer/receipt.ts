import { getStore, type StoreDto } from '@/api/store';
import type { OrderDto } from '@/api/orders';
import type { PayChannel } from '@/api/payment-accounts';
import { formatMoney } from '@/utils/money';

import { EscPosBuilder } from './escpos';

const PAYMENT_LABELS: Record<PayChannel, string> = {
  cash: 'Cash',
  kpay: 'Kpay',
  wave: 'Wave',
  trusty: 'Trusty',
};

export type PaperWidth = '58' | '80';

/** Number of Font A characters that fit on one line. */
export function paperChars(paper: PaperWidth): number {
  return paper === '80' ? 48 : 32;
}

export interface ReceiptContext {
  store: StoreDto | null;
  order: OrderDto;
  paper: PaperWidth;
  cashierName?: string;
  /** Cash change, when the caller knows it (auto print at checkout). */
  changeFen?: number;
}

/** Plain-text receipt lines, already padded to the printer line width. */
export function renderReceiptLines(context: ReceiptContext): string[] {
  const width = paperChars(context.paper);
  const lines: string[] = [];
  const divider = '-'.repeat(width);

  const storeName = context.store?.name?.trim() || 'Cobra POS';
  for (const line of wrapText(storeName, width)) {
    lines.push(centerLine(line, width));
  }
  const contact = [
    context.store?.code ? `Store ${context.store.code}` : '',
    context.store?.phone ? `Tel ${context.store.phone}` : '',
  ]
    .filter(Boolean)
    .join('   ');
  if (contact) {
    for (const line of wrapText(contact, width)) {
      lines.push(centerLine(line, width));
    }
  }
  if (context.store?.address) {
    for (const line of wrapText(context.store.address, width)) {
      lines.push(centerLine(line, width));
    }
  }

  lines.push(divider);
  lines.push(`Order: ${context.order.orderNo}`);
  lines.push(`Time: ${formatDateTime(context.order.createdAt)}`);
  lines.push(`Cashier: ${truncate(context.cashierName || context.order.user.name, width - 9)}`);
  lines.push(divider);

  const nameWidth = width - 17;
  lines.push(
    `${'Item'.padEnd(nameWidth)}  ${'Qty'.padStart(3)}${'MMK'.padStart(12)}`,
  );
  for (const item of context.order.items) {
    const amount = formatAmount(item.amountFen);
    lines.push(
      `${truncate(item.name, nameWidth).padEnd(nameWidth)}  ` +
        `${String(item.qty).padStart(3)}${amount.padStart(12)}`,
    );
  }
  lines.push(divider);

  lines.push(padLine('Subtotal', formatMoney(context.order.subtotalFen), width));
  lines.push(padLine('Discount', `- ${formatMoney(context.order.discountFen)}`, width));
  lines.push(padLine('TOTAL', formatMoney(context.order.payableFen), width));
  lines.push(padLine('Payment', PAYMENT_LABELS[context.order.payChannel], width));
  if (context.order.payChannel === 'cash' && context.changeFen !== undefined) {
    lines.push(padLine('Change', formatMoney(context.changeFen), width));
  }
  lines.push(divider);
  for (const line of wrapText('Thank you, please come again', width)) {
    lines.push(centerLine(line, width));
  }

  return lines;
}

export function renderTestReceiptLines(store: StoreDto | null, paper: PaperWidth): string[] {
  const width = paperChars(paper);
  const divider = '-'.repeat(width);
  const lines = [
    ...wrapText(store?.name?.trim() || 'Cobra POS', width).map((line) =>
      centerLine(line, width),
    ),
    centerLine('PRINTER TEST', width),
    divider,
    centerLine('If you can read this,', width),
    centerLine('the printer is working.', width),
    divider,
    `Time: ${formatDateTime(new Date().toISOString())}`,
    divider,
    centerLine('Thank you', width),
  ];
  return lines;
}

/** ESC/POS bytes for a plain-text line list. */
export function linesToBytes(lines: string[]): Uint8Array {
  const builder = new EscPosBuilder();
  builder.init();
  for (const line of lines) {
    builder.line(line);
  }
  builder.feed(4);
  builder.cut(true);
  return builder.build();
}

export function buildReceiptBytes(context: ReceiptContext): Uint8Array {
  return linesToBytes(renderReceiptLines(context));
}

export function buildTestReceiptBytes(store: StoreDto | null, paper: PaperWidth): Uint8Array {
  return linesToBytes(renderTestReceiptLines(store, paper));
}

/** Standalone HTML used for the browser-print fallback (PDF / system dialog). */
export function renderReceiptHtml(context: ReceiptContext): string {
  const text = renderReceiptLines(context).join('\n');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Receipt ${escapeHtml(context.order.orderNo)}</title>
<style>
  @page { margin: 0; }
  body { margin: 0; background: #fff; color: #000; }
  pre {
    box-sizing: border-box;
    width: ${context.paper === '80' ? '80mm' : '58mm'};
    margin: 0 auto;
    padding: 6mm 3mm;
    font: 12px/1.45 "Courier New", Courier, monospace;
    white-space: pre-wrap;
    word-break: break-word;
  }
  @media print {
    body { width: ${context.paper === '80' ? '80mm' : '58mm'}; }
    pre { padding: 0 2mm; }
  }
</style>
</head>
<body><pre>${escapeHtml(text)}</pre></body>
</html>`;
}

/**
 * Browser / PDF fallback. The window is opened synchronously so it is not
 * treated as a popup after the asynchronous store lookup.
 */
export function printReceiptInBrowser(context: ReceiptContext): void {
  const win = window.open('', '_blank', 'width=420,height=640');
  if (!win) {
    throw new Error('Popup blocked. Allow popups to print the receipt.');
  }
  win.document.write(
    '<!doctype html><html><body style="font-family:monospace;padding:16px">Loading receipt…</body></html>',
  );
  void getStore()
    .catch(() => context.store)
    .then((store) => {
      win.document.open();
      win.document.write(renderReceiptHtml({ ...context, store: store || context.store }));
      win.document.close();
      win.focus();
      window.setTimeout(() => {
        win.print();
      }, 300);
    });
}

function formatAmount(fen: number): string {
  const value = Number.isFinite(fen) ? Math.round(fen) : 0;
  return value.toLocaleString('en-US');
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  const pad = (value: number) => value.toString().padStart(2, '0');
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

function centerLine(value: string, width: number): string {
  const text = truncate(value, width);
  const padding = Math.max(0, width - text.length);
  const left = Math.floor(padding / 2);
  return `${' '.repeat(left)}${text}${' '.repeat(padding - left)}`;
}

function padLine(left: string, right: string, width: number): string {
  const maxLeft = Math.max(0, width - right.length - 1);
  const label = truncate(left, maxLeft);
  const spaces = Math.max(1, width - label.length - right.length);
  return `${label}${' '.repeat(spaces)}${right}`;
}

function truncate(value: string, max: number): string {
  if (value.length <= max) {
    return value;
  }
  if (max <= 2) {
    return value.slice(0, Math.max(0, max));
  }
  return `${value.slice(0, max - 2)}..`;
}

function wrapText(value: string, width: number): string[] {
  const words = value.trim().split(/\s+/).filter(Boolean);
  if (!words.length) {
    return [''];
  }
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length <= width) {
      current = next;
      continue;
    }
    if (current) {
      lines.push(current);
    }
    if (word.length > width) {
      for (let index = 0; index < word.length; index += width) {
        lines.push(word.slice(index, index + width));
      }
      current = '';
    } else {
      current = word;
    }
  }
  if (current) {
    lines.push(current);
  }
  return lines;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
