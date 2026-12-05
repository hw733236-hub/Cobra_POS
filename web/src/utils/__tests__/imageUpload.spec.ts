import { describe, expect, it } from 'vitest';

import {
  MAX_UPLOAD_BYTES,
  dataUrlToFile,
  fitWithinMaxEdge,
  needsImageCompression,
} from '@/utils/imageUpload';

describe('image upload helpers', () => {
  it('keeps aspect ratio while fitting the longest edge', () => {
    expect(fitWithinMaxEdge(4032, 3024, 2400)).toEqual({
      width: 2400,
      height: 1800,
    });
    expect(fitWithinMaxEdge(3024, 4032, 2400)).toEqual({
      width: 1800,
      height: 2400,
    });
    expect(fitWithinMaxEdge(640, 480, 2400)).toEqual({
      width: 640,
      height: 480,
    });
  });

  it('compresses only image files above the 2MB limit', () => {
    expect(
      needsImageCompression({
        size: MAX_UPLOAD_BYTES + 1,
        type: 'image/jpeg',
        name: 'slip.jpg',
      }),
    ).toBe(true);
    expect(
      needsImageCompression({
        size: MAX_UPLOAD_BYTES,
        type: 'image/jpeg',
        name: 'slip.jpg',
      }),
    ).toBe(false);
    expect(
      needsImageCompression({
        size: MAX_UPLOAD_BYTES + 1,
        type: 'application/pdf',
        name: 'slip.pdf',
      }),
    ).toBe(false);
  });

  it('falls back to the filename when the browser reports no MIME type', () => {
    expect(
      needsImageCompression({
        size: MAX_UPLOAD_BYTES + 1,
        type: '',
        name: 'IMG_0042.JPG',
      }),
    ).toBe(true);
    expect(
      needsImageCompression({
        size: MAX_UPLOAD_BYTES + 1,
        type: '',
        name: 'receipt.pdf',
      }),
    ).toBe(false);
  });

  it('rebuilds a File from the data URL saved for offline proofs', () => {
    const file = dataUrlToFile(
      'data:image/jpeg;base64,AAAA',
      'offline-proof.jpg',
    );
    expect(file.type).toBe('image/jpeg');
    expect(file.name).toBe('offline-proof.jpg');
    expect(file.size).toBe(3);

    let error: unknown = null;
    try {
      dataUrlToFile('not-a-data-url');
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(Error);
  });
});
