import { describe, expect, it } from 'vitest';

import {
  clampOffsets,
  coverScale,
  cropRect,
  displayedSize,
} from '@/utils/crop';

describe('square crop geometry', () => {
  it('covers the viewport by the shorter side', () => {
    expect(coverScale(300, 600, 300)).toBe(1);
    expect(coverScale(300, 900, 600)).toBeCloseTo(0.5);
    expect(coverScale(300, 150, 300)).toBe(2);
  });

  it('centres a landscape photo at zoom 1', () => {
    const rect = cropRect({
      viewport: 300,
      imageWidth: 600,
      imageHeight: 300,
      zoom: 1,
      offsetX: 0,
      offsetY: 0,
      outputSize: 1024,
    });
    expect(rect.height).toBeCloseTo(1024);
    expect(rect.width).toBeCloseTo(2048);
    expect(rect.dx).toBeCloseTo(-512);
    expect(rect.dy).toBeCloseTo(0);
  });

  it('keeps the image covering the viewport after dragging', () => {
    const geometry = {
      viewport: 300,
      imageWidth: 600,
      imageHeight: 300,
      zoom: 1,
      offsetX: 0,
      offsetY: 0,
      outputSize: 1024,
    };
    const clamped = clampOffsets({ ...geometry, offsetX: 900, offsetY: -40 });
    expect(clamped.x).toBeCloseTo(150); // (600 - 300) / 2，图片边缘正好贴住视口
    expect(clamped.y).toBeCloseTo(0);

    const square = displayedSize({ ...geometry, imageWidth: 300 });
    expect(square.width).toBe(300);
    expect(clampOffsets({ ...geometry, imageWidth: 300, offsetX: 50 }).x).toBe(
      0,
    );
  });

  it('zoom shrinks the visible area', () => {
    const base = cropRect({
      viewport: 300,
      imageWidth: 300,
      imageHeight: 300,
      zoom: 1,
      offsetX: 0,
      offsetY: 0,
      outputSize: 1024,
    });
    const zoomed = cropRect({
      viewport: 300,
      imageWidth: 300,
      imageHeight: 300,
      zoom: 2,
      offsetX: 0,
      offsetY: 0,
      outputSize: 1024,
    });
    expect(base.width).toBeCloseTo(1024);
    expect(zoomed.width).toBeCloseTo(2048);
    expect(zoomed.dx).toBeCloseTo(-512);
  });
});