/** Server-side upload cap is 2MB; keep a small margin for multipart overhead. */
export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

const TARGET_UPLOAD_BYTES = MAX_UPLOAD_BYTES - 128 * 1024;
const MAX_IMAGE_EDGE = 2400;
const MIN_IMAGE_EDGE = 960;
const JPEG_QUALITIES = [0.86, 0.78, 0.7, 0.62];

export interface ImageDimensions {
  width: number;
  height: number;
}

interface LoadedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
}

export function fitWithinMaxEdge(
  width: number,
  height: number,
  maxEdge: number,
): ImageDimensions {
  const safeWidth = Math.max(1, Math.round(width));
  const safeHeight = Math.max(1, Math.round(height));
  const longest = Math.max(safeWidth, safeHeight);
  if (longest <= maxEdge) {
    return { width: safeWidth, height: safeHeight };
  }
  const scale = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(safeWidth * scale)),
    height: Math.max(1, Math.round(safeHeight * scale)),
  };
}

export function needsImageCompression(
  file: Pick<File, 'size' | 'type' | 'name'>,
): boolean {
  if (file.size <= MAX_UPLOAD_BYTES) {
    return false;
  }
  if (file.type) {
    return file.type.startsWith('image/');
  }
  return /\.(png|jpe?g|webp|bmp|gif)$/i.test(file.name);
}

/**
 * Shrinks camera photos before upload so mobile originals do not trip the
 * server's 2MB limit. Files already under the limit are uploaded untouched.
 */
export async function prepareImageForUpload(
  file: File,
  maxBytes = TARGET_UPLOAD_BYTES,
): Promise<File> {
  if (!needsImageCompression(file)) {
    return file;
  }

  const image = await loadImage(file);
  let edge = Math.min(
    Math.max(image.width, image.height),
    MAX_IMAGE_EDGE,
  );
  let lastBlob: Blob | null = null;

  try {
    while (edge >= MIN_IMAGE_EDGE) {
      const { width, height } = fitWithinMaxEdge(
        image.width,
        image.height,
        edge,
      );
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context) {
        throw new Error('Unable to prepare image');
      }
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, width, height);
      context.drawImage(image.source, 0, 0, width, height);

      for (const quality of JPEG_QUALITIES) {
        const blob = await canvasToJpeg(canvas, quality);
        lastBlob = blob;
        if (blob.size <= maxBytes) {
          return renameAsJpeg(file, blob);
        }
      }

      edge = Math.round(edge * 0.8);
    }
  } finally {
    image.release();
  }

  if (lastBlob && lastBlob.size < file.size) {
    return renameAsJpeg(file, lastBlob);
  }
  throw new Error('Photo is too large. Please retake it with a lower resolution.');
}

async function loadImage(file: File): Promise<LoadedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, {
        imageOrientation: 'from-image',
      });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        release: () => bitmap.close(),
      };
    } catch {
      // Safari / older browsers may reject HEIC or orientation options.
    }
  }
  return loadImageElement(file);
}

function loadImageElement(file: File): Promise<LoadedImage> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve({
        source: image,
        width: image.naturalWidth,
        height: image.naturalHeight,
        release: () => undefined,
      });
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Unable to read this photo'));
    };
    image.src = url;
  });
}

function canvasToJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error('Unable to prepare image'));
        }
      },
      'image/jpeg',
      quality,
    );
  });
}

export function renameAsJpeg(file: File, blob: Blob): File {
  const base = file.name.replace(/\.[^.]+$/, '') || 'photo';
  return new File([blob], `${base}.jpg`, {
    type: 'image/jpeg',
    lastModified: file.lastModified,
  });
}

/** File -> data URL（离线暂存收款凭证用，存 IndexedDB） */
export function fileToDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Unable to read this photo'));
      }
    };
    reader.onerror = () => reject(new Error('Unable to read this photo'));
    reader.readAsDataURL(file);
  });
}

/** data URL -> File（补传时重新上传） */
export function dataUrlToFile(dataUrl: string, name = 'proof.jpg'): File {
  const comma = dataUrl.indexOf(',');
  if (comma < 0) {
    throw new Error('Invalid image data');
  }
  const header = dataUrl.slice(0, comma);
  const mime = /data:([^;]+)/.exec(header)?.[1] ?? 'image/jpeg';
  const binary = atob(dataUrl.slice(comma + 1));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new File([bytes], name, { type: mime });
}
