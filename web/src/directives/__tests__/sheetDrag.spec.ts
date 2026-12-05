import { describe, expect, it } from 'vitest';

import { canStartDrag, shouldCloseSheet } from '@/directives/sheetDrag';

describe('sheet drag gesture', () => {
  it('starts a drag only inside the sheet header', () => {
    expect(canStartDrag(0)).toBe(true);
    expect(canStartDrag(96)).toBe(true);
    expect(canStartDrag(97)).toBe(false);
    expect(canStartDrag(240)).toBe(false);
  });

  it('closes when dragged far enough', () => {
    expect(shouldCloseSheet(120, 0.1)).toBe(true);
    expect(shouldCloseSheet(96, 0.1)).toBe(false);
  });

  it('closes on a fast flick even when the distance is short', () => {
    expect(shouldCloseSheet(40, 0.8)).toBe(true);
    expect(shouldCloseSheet(40, 0.2)).toBe(false);
  });

  it('never closes for an upward or zero drag', () => {
    expect(shouldCloseSheet(0, 0)).toBe(false);
    expect(shouldCloseSheet(-40, -0.9)).toBe(false);
  });
});