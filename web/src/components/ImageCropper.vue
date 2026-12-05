<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  clampOffsets,
  cropRect,
  displayedSize,
} from '@/utils/crop';
import type { CropGeometry } from '@/utils/crop';

const props = defineProps<{ show: boolean; file: File | null }>();
const emit = defineEmits<{
  (event: 'update:show', value: boolean): void;
  (event: 'cropped', file: File): void;
}>();

/** 输出方图边长（px），压缩后仍远小于 2MB 上传上限 */
const OUTPUT_SIZE = 1024;
const MAX_ZOOM = 3;

const imageUrl = ref('');
const natural = reactive({ width: 0, height: 0 });
const viewport = ref(320);
const viewportRef = ref<HTMLDivElement | null>(null);
const zoom = ref(1);
const offset = reactive({ x: 0, y: 0 });
const processing = ref(false);

let imageEl: HTMLImageElement | null = null;
let dragStart: { x: number; y: number; ox: number; oy: number } | null = null;

const geometry = computed<CropGeometry>(() => ({
  viewport: viewport.value,
  imageWidth: natural.width,
  imageHeight: natural.height,
  zoom: zoom.value,
  offsetX: offset.x,
  offsetY: offset.y,
  outputSize: OUTPUT_SIZE,
}));

const displayed = computed(() => displayedSize(geometry.value));

const imageStyle = computed(() => ({
  width: `${displayed.value.width}px`,
  height: `${displayed.value.height}px`,
  transform: `translate3d(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px), 0)`,
}));

const ready = computed(() => natural.width > 0 && natural.height > 0);

watch(
  () => props.file,
  (file) => {
    if (imageUrl.value) {
      URL.revokeObjectURL(imageUrl.value);
      imageUrl.value = '';
    }
    natural.width = 0;
    natural.height = 0;
    zoom.value = 1;
    offset.x = 0;
    offset.y = 0;
    if (!file) {
      return;
    }
    imageUrl.value = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      imageEl = image;
      natural.width = image.naturalWidth;
      natural.height = image.naturalHeight;
    };
    image.onerror = () => {
      emit('update:show', false);
    };
    image.src = imageUrl.value;
  },
);

function measureViewport(): void {
  const el = viewportRef.value;
  if (el && el.clientWidth > 0) {
    viewport.value = el.clientWidth;
  }
}

function clampOffset(): void {
  const clamped = clampOffsets(geometry.value);
  offset.x = clamped.x;
  offset.y = clamped.y;
}

function onPointerDown(event: PointerEvent): void {
  if (!ready.value) {
    return;
  }
  measureViewport();
  dragStart = {
    x: event.clientX,
    y: event.clientY,
    ox: offset.x,
    oy: offset.y,
  };
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
}

function onPointerMove(event: PointerEvent): void {
  if (!dragStart) {
    return;
  }
  offset.x = dragStart.ox + (event.clientX - dragStart.x);
  offset.y = dragStart.oy + (event.clientY - dragStart.y);
  clampOffset();
}

function onPointerUp(event: PointerEvent): void {
  dragStart = null;
  const target = event.currentTarget as HTMLElement;
  if (target.hasPointerCapture(event.pointerId)) {
    target.releasePointerCapture(event.pointerId);
  }
}

function onZoom(value: number): void {
  zoom.value = value;
  clampOffset();
}

function close(): void {
  emit('update:show', false);
}

function accept(): void {
  if (!imageEl || !ready.value || processing.value) {
    return;
  }
  processing.value = true;
  measureViewport();
  const canvas = document.createElement('canvas');
  canvas.width = OUTPUT_SIZE;
  canvas.height = OUTPUT_SIZE;
  const context = canvas.getContext('2d');
  if (!context) {
    processing.value = false;
    return;
  }
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
  const rect = cropRect(geometry.value);
  context.drawImage(
    imageEl,
    rect.dx,
    rect.dy,
    rect.width,
    rect.height,
  );

  canvas.toBlob(
    (blob) => {
      processing.value = false;
      if (!blob) {
        return;
      }
      emit(
        'cropped',
        new File([blob], 'product.jpg', {
          type: 'image/jpeg',
          lastModified: Date.now(),
        }),
      );
      emit('update:show', false);
    },
    'image/jpeg',
    0.9,
  );
}
</script>

<template>
  <van-popup
    :show="show"
    position="bottom"
    round
    :close-on-click-overlay="false"
    @update:show="emit('update:show', $event)"
  >
    <div class="cropper" v-sheet-drag="close">
      <span class="cropper__handle" />
      <div class="cropper__title">Crop product image</div>
      <p class="cropper__support">Drag to move · pinch or slide to zoom</p>

      <div
        ref="viewportRef"
        class="cropper__viewport"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerUp"
      >
        <img
          v-if="imageUrl"
          :src="imageUrl"
          :style="imageStyle"
          class="cropper__image"
          alt="Crop preview"
          draggable="false"
        />
        <div class="cropper__grid" aria-hidden="true" />
      </div>

      <label class="cropper__zoom">
        <span class="md-icon">zoom_out</span>
        <input
          type="range"
          min="1"
          :max="MAX_ZOOM"
          step="0.01"
          :value="zoom"
          aria-label="Zoom"
          @input="onZoom(Number(($event.target as HTMLInputElement).value))"
        />
        <span class="md-icon">zoom_in</span>
      </label>

      <div class="cropper__actions">
        <button type="button" class="m3-btn m3-btn--outlined" @click="close">
          Cancel
        </button>
        <button
          type="button"
          class="m3-btn m3-btn--filled"
          :disabled="!ready || processing"
          @click="accept"
        >
          {{ processing ? 'Cropping…' : 'Use photo' }}
        </button>
      </div>
    </div>
  </van-popup>
</template>

<style scoped>
.cropper {
  padding: 8px 20px calc(20px + var(--cobra-safe-bottom));
}

.cropper__handle {
  display: block;
  width: 44px;
  height: 4px;
  margin: 0 auto 12px;
  border-radius: var(--md-shape-full);
  background: var(--md-outline-variant);
}

.cropper__title {
  font-size: 1.125rem;
  font-weight: 600;
}

.cropper__support {
  margin: 2px 0 14px;
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.cropper__viewport {
  position: relative;
  width: 100%;
  max-width: 360px;
  margin: 0 auto;
  aspect-ratio: 1 / 1;
  overflow: hidden;
  border-radius: 20px;
  background: var(--md-surface-container-highest);
  touch-action: none;
  cursor: grab;
}

.cropper__image {
  position: absolute;
  top: 50%;
  left: 50%;
  max-width: none;
  user-select: none;
  pointer-events: none;
  transform-origin: center center;
}

.cropper__grid {
  position: absolute;
  inset: 0;
  border-radius: 20px;
  background-image:
    linear-gradient(to right, transparent 33.2%, rgba(255, 255, 255, 0.35) 33.2%, rgba(255, 255, 255, 0.35) 33.6%, transparent 33.6%, transparent 66.2%, rgba(255, 255, 255, 0.35) 66.2%, rgba(255, 255, 255, 0.35) 66.6%, transparent 66.6%),
    linear-gradient(to bottom, transparent 33.2%, rgba(255, 255, 255, 0.35) 33.2%, rgba(255, 255, 255, 0.35) 33.6%, transparent 33.6%, transparent 66.2%, rgba(255, 255, 255, 0.35) 66.2%, rgba(255, 255, 255, 0.35) 66.6%, transparent 66.6%);
  pointer-events: none;
}

.cropper__zoom {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 16px auto 4px;
  max-width: 360px;
  color: var(--md-on-surface-variant);
}

.cropper__zoom .md-icon {
  font-size: 20px;
}

.cropper__zoom input {
  flex: 1;
  accent-color: var(--md-primary);
}

.cropper__actions {
  display: flex;
  gap: 12px;
  margin-top: 16px;
}

.cropper__actions .m3-btn {
  flex: 1;
}
</style>