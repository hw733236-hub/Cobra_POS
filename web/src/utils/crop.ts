/** 方图裁剪的几何计算（与 ImageCropper 组件共用，便于单测） */
export interface CropGeometry {
  /** 方形视口边长（CSS px） */
  viewport: number;
  imageWidth: number;
  imageHeight: number;
  /** 用户放大倍率，1 表示 cover 后刚好铺满视口 */
  zoom: number;
  /** 图片相对视口中心的位移（CSS px） */
  offsetX: number;
  offsetY: number;
  /** 导出画布边长 */
  outputSize: number;
}

export interface CropRect {
  dx: number;
  dy: number;
  width: number;
  height: number;
}

export interface DisplayedSize {
  width: number;
  height: number;
}

/** cover 缩放：图片铺满方形视口所需的最小缩放倍数 */
export function coverScale(
  viewport: number,
  imageWidth: number,
  imageHeight: number,
): number {
  if (!imageWidth || !imageHeight || !viewport) {
    return 1;
  }
  return Math.max(viewport / imageWidth, viewport / imageHeight);
}

/** 图片在视口中的实际显示尺寸（含 zoom） */
export function displayedSize(geometry: CropGeometry): DisplayedSize {
  const scale = coverScale(
    geometry.viewport,
    geometry.imageWidth,
    geometry.imageHeight,
  );
  return {
    width: geometry.imageWidth * scale * geometry.zoom,
    height: geometry.imageHeight * scale * geometry.zoom,
  };
}

/** 位移上限：图片边缘不能离开视口 */
export function clampOffsets(
  geometry: CropGeometry,
): { x: number; y: number } {
  const size = displayedSize(geometry);
  const maxX = Math.max(0, (size.width - geometry.viewport) / 2);
  const maxY = Math.max(0, (size.height - geometry.viewport) / 2);
  return {
    x: Math.min(maxX, Math.max(-maxX, geometry.offsetX)),
    y: Math.min(maxY, Math.max(-maxY, geometry.offsetY)),
  };
}

/** 换算到导出画布上的绘制矩形 */
export function cropRect(geometry: CropGeometry): CropRect {
  const size = displayedSize(geometry);
  const ratio = geometry.outputSize / geometry.viewport;
  const width = size.width * ratio;
  const height = size.height * ratio;
  const { x, y } = clampOffsets(geometry);
  return {
    dx: (geometry.outputSize - width) / 2 + x * ratio,
    dy: (geometry.outputSize - height) / 2 + y * ratio,
    width,
    height,
  };
}