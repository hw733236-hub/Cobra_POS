import { describe, expect, it } from 'vitest';

import type { OrderDto } from '@/api/orders';
import type { StoreDto } from '@/api/store';
import {
  buildReceiptBytes,
  paperChars,
  renderReceiptHtml,
  renderReceiptLines,
  renderTestReceiptLines,
} from '@/printer/receipt';

const store: StoreDto = {
  id: 1,
  name: 'Cobra Mart',
  address: 'No. 18, Yangon Road, North Yangon',
  phone: '09 770 000 111',
  businessHours: '08:00 - 21:00',
  code: 'S001',
  status: true,
  refundWindowHours: 24,
};

const order: OrderDto = {
  id: 42,
  orderNo: 'SO202612020001',
  userId: 1,
  shiftId: 7,
  subtotalFen: 7500,
  discountFen: 500,
  payableFen: 7000,
  payChannel: 'cash',
  proofUrl: null,
  status: 'completed',
  clientOrderNo: 'c1e9d6f0-0000-4000-8000-000000000001',
  createdAt: '2026-12-02T07:05:00.000Z',
  syncedAt: null,
  user: { id: 1, name: 'Aung Aung' },
  items: [
    { id: 1, productId: 3, name: 'Americano', priceFen: 3500, qty: 1, amountFen: 3500 },
    { id: 2, productId: 4, name: 'Extra long espresso with milk', priceFen: 2000, qty: 2, amountFen: 4000 },
  ],
};

describe('receipt layout', () => {
  it('uses 32 characters for 58mm and 48 for 80mm', () => {
    expect(paperChars('58')).toBe(32);
    expect(paperChars('80')).toBe(48);
  });

  it('fits every line within the paper width and includes the order data', () => {
    const lines = renderReceiptLines({ store, order, paper: '58' });

    for (const line of lines) {
      expect(line.length).toBeLessThanOrEqual(32);
    }
    const text = lines.join('\n');
    expect(text).toContain('Cobra Mart');
    expect(text).toContain('SO202612020001');
    expect(text).toContain('Aung Aung');
    expect(text).toContain('Americano');
    expect(text).toContain('TOTAL');
    expect(text).toContain('MMK 7,000');
    expect(text).toContain('Cash');
  });

  it('truncates long item names instead of overflowing', () => {
    const lines = renderReceiptLines({ store, order, paper: '58' });
    const itemLine = lines.find((line) => line.includes('Extra long')) || '';
    expect(itemLine.length).toBeLessThanOrEqual(32);
    expect(itemLine).toContain('..');
  });

  it('shows cash change when supplied', () => {
    const lines = renderReceiptLines({ store, order, paper: '58', changeFen: 3000 });
    expect(lines.join('\n')).toContain('Change');
    expect(lines.join('\n')).toContain('MMK 3,000');
  });

  it('supports 80mm receipts', () => {
    const lines = renderReceiptLines({ store, order, paper: '80' });
    expect(lines.every((line) => line.length <= 48)).toBe(true);
    expect(lines.some((line) => line.includes('Extra long espresso'))).toBe(true);
  });

  it('falls back to a default store name when store info is unavailable', () => {
    const lines = renderReceiptLines({ store: null, order, paper: '58' });
    expect(lines.join('\n')).toContain('Cobra POS');
  });

  it('renders a printable HTML fallback', () => {
    const html = renderReceiptHtml({ store, order, paper: '58' });
    expect(html).toContain('Cobra Mart');
    expect(html).toContain('SO202612020001');
    expect(html).toContain('58mm');
    expect(html).toContain('<pre>');
  });

  it('renders a printer test receipt', () => {
    const text = renderTestReceiptLines(store, '58').join('\n');
    expect(text).toContain('PRINTER TEST');
    expect(text).toContain('the printer is working');
  });
});

describe('ESC/POS bytes', () => {
  it('starts with initialise and ends with feed + cut', () => {
    const bytes = buildReceiptBytes({ store, order, paper: '58' });
    expect(Array.from(bytes.slice(0, 2))).toEqual([0x1b, 0x40]);
    expect(Array.from(bytes.slice(-4))).toEqual([0x1d, 0x56, 66, 0]);
  });

  it('encodes the receipt text as UTF-8', () => {
    const bytes = buildReceiptBytes({ store, order, paper: '58' });
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain('SO202612020001');
    expect(text).toContain('MMK 7,000');
  });
});
