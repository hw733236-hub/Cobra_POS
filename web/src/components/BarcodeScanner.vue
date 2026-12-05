<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue';
import type { Html5Qrcode } from 'html5-qrcode';

import { cameraEnvironmentError, cameraFailureMessage } from '@/utils/camera';

const props = defineProps<{ show: boolean }>();
const emit = defineEmits<{
  'update:show': [value: boolean];
  detected: [code: string];
  error: [message: string];
}>();

const regionId = 'cobra-barcode-region';
const DEFAULT_HINT = 'Fill the frame with the whole barcode.';
const SLOW_HINT =
  'Still looking — tap the picture to refocus, or step back a little.';
const hint = ref(DEFAULT_HINT);
const torchOn = ref(false);
const torchSupported = ref(false);
let scanner: Html5Qrcode | null = null;
let hintTimer: ReturnType<typeof setTimeout> | null = null;

function clearHintTimer(): void {
  if (hintTimer !== null) {
    clearTimeout(hintTimer);
    hintTimer = null;
  }
}

function currentVideo(): HTMLVideoElement | null {
  return document.querySelector<HTMLVideoElement>(`#${regionId} video`);
}

function currentTrack(): MediaStreamTrack | null {
  const stream = currentVideo()?.srcObject;
  if (!(stream instanceof MediaStream)) {
    return null;
  }
  return stream.getVideoTracks()[0] ?? null;
}

async function applyAdvanced(
  track: MediaStreamTrack,
  constraint: Record<string, unknown>,
): Promise<boolean> {
  try {
    await track.applyConstraints({
      advanced: [constraint],
    } as unknown as MediaTrackConstraints);
    return true;
  } catch {
    return false;
  }
}

// 手机相机默认常常是「对不上焦」的固定焦距，这里显式打开连续对焦
async function tuneCamera(): Promise<void> {
  const track = currentTrack();
  if (!track) {
    return;
  }
  const caps = (track.getCapabilities?.() ?? {}) as Record<string, unknown>;
  const focusModes = Array.isArray(caps.focusMode)
    ? (caps.focusMode as unknown[]).map(String)
    : [];
  // 不同机型暴露的值不一样，按可靠度依次尝试
  for (const mode of ['continuous', 'continuous-video', 'single-shot']) {
    if (focusModes.includes(mode) && (await applyAdvanced(track, { focusMode: mode }))) {
      break;
    }
  }
  torchSupported.value = Boolean(caps.torch);
}

async function refocus(): Promise<void> {
  const track = currentTrack();
  if (!track) {
    return;
  }
  await applyAdvanced(track, { focusMode: 'single-shot' });
  await applyAdvanced(track, { focusMode: 'continuous' });
}

async function toggleTorch(): Promise<void> {
  const track = currentTrack();
  if (!track) {
    return;
  }
  const next = !torchOn.value;
  const ok = await applyAdvanced(track, { torch: next });
  torchOn.value = ok ? next : false;
  if (!ok) {
    torchSupported.value = false;
  }
}

async function requestCameraPermission(): Promise<void> {
  const media = navigator.mediaDevices;
  if (!media?.getUserMedia) {
    return;
  }
  let stream: MediaStream | null = null;
  try {
    try {
      stream = await media.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
    } catch (error) {
      // 少数设备不支持 environment 提示，退回默认摄像头。
      if (
        error &&
        typeof error === 'object' &&
        'name' in error &&
        (error as { name: unknown }).name === 'OverconstrainedError'
      ) {
        stream = await media.getUserMedia({ video: true, audio: false });
      } else {
        throw error;
      }
    }
  } finally {
    stream?.getTracks().forEach((track) => track.stop());
  }
}

async function start(): Promise<void> {
  if (scanner) {
    return;
  }
  const environmentError = cameraEnvironmentError(
    window.isSecureContext,
    Boolean(navigator.mediaDevices?.getUserMedia),
  );
  if (environmentError) {
    emit('error', environmentError);
    emit('update:show', false);
    return;
  }
  // 先明确触发手机相机权限；授权后再交给扫码库持续取流。
  try {
    await requestCameraPermission();
  } catch (error) {
    emit('error', cameraFailureMessage(error));
    emit('update:show', false);
    return;
  }
  // 等待弹层内容渲染出扫码区域
  await nextTick();
  if (!props.show) {
    // 用户在授权过程中已经关掉弹层
    return;
  }
  try {
    // 按需加载扫码库，避免收银台首屏体积过大
    const { Html5Qrcode: Html5QrcodeImpl, Html5QrcodeSupportedFormats } =
      await import('html5-qrcode');
    if (!props.show) {
      return;
    }
    const instance = new Html5QrcodeImpl(regionId, {
      verbose: false,
      // 手机 Chrome 支持原生条码检测时优先用它，解码更快更稳
      experimentalFeatures: { useBarCodeDetectorIfSupported: true },
      // 只解零售条码，减少无用的解码尝试
      formatsToSupport: [
        Html5QrcodeSupportedFormats.QR_CODE,
        Html5QrcodeSupportedFormats.EAN_13,
        Html5QrcodeSupportedFormats.EAN_8,
        Html5QrcodeSupportedFormats.CODE_128,
        Html5QrcodeSupportedFormats.CODE_39,
        Html5QrcodeSupportedFormats.CODE_93,
        Html5QrcodeSupportedFormats.UPC_A,
        Html5QrcodeSupportedFormats.UPC_E,
        Html5QrcodeSupportedFormats.ITF,
        Html5QrcodeSupportedFormats.CODABAR,
      ],
    });
    scanner = instance;
    await instance.start(
      // 扫码库要求这个对象只有一个 key，分辨率只能走 videoConstraints
      { facingMode: 'environment' },
      {
        fps: 12,
        // 高分辨率是远处能解出细条码的前提，扫码库只在框内取像素
        videoConstraints: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        // 商品条码比二维码宽，扫描框必须覆盖整条码，否则解不出来
        qrbox: (viewWidth: number, viewHeight: number) => ({
          width: Math.floor(viewWidth * 0.9),
          height: Math.floor(viewHeight * 0.55),
        }),
        aspectRatio: 1.5,
        disableFlip: true,
      },
      (decodedText) => {
        clearHintTimer();
        emit('detected', decodedText);
        void close();
      },
      () => undefined,
    );
    await tuneCamera();
    // 一直解不出来时给个提示，避免弹层看起来毫无反应
    clearHintTimer();
    hintTimer = setTimeout(() => {
      hint.value = SLOW_HINT;
    }, 8000);
  } catch (error) {
    // 任何失败都要说出来，否则弹层会停在黑屏上像是没有反应
    const instance = scanner;
    scanner = null;
    try {
      instance?.clear();
    } catch {
      // 未启动时 clear 可能抛错，忽略
    }
    emit('error', cameraFailureMessage(error));
    emit('update:show', false);
  }
}

async function stop(): Promise<void> {
  clearHintTimer();
  hint.value = DEFAULT_HINT;
  torchOn.value = false;
  torchSupported.value = false;
  const instance = scanner;
  if (!instance) {
    return;
  }
  scanner = null;
  try {
    await instance.stop();
    instance.clear();
  } catch {
    // 未启动或已停止时忽略
  }
}

function close(): Promise<void> {
  emit('update:show', false);
  return stop();
}

watch(
  () => props.show,
  (visible) => {
    if (visible) {
      void start();
    } else {
      void stop();
    }
  },
);

onBeforeUnmount(() => {
  void stop();
});
</script>

<template>
  <van-popup
    :show="show"
    position="center"
    round
    :close-on-click-overlay="false"
    :style="{ width: '88%', padding: '16px' }"
    @update:show="emit('update:show', $event)"
  >
    <div class="scanner__title">Scan barcode</div>
    <p class="scanner__hint">{{ hint }}</p>
    <div :id="regionId" class="scanner__region" @click="refocus"></div>
    <div class="scanner__actions">
      <button
        v-if="torchSupported"
        type="button"
        class="m3-btn m3-btn--tonal scanner__action"
        @click="toggleTorch"
      >
        {{ torchOn ? 'Light off' : 'Light on' }}
      </button>
      <button
        type="button"
        class="m3-btn m3-btn--outlined scanner__action"
        @click="close"
      >
        Cancel
      </button>
    </div>
  </van-popup>
</template>

<style scoped>
.scanner__title {
  margin-bottom: 4px;
  font-size: 1rem;
  font-weight: 600;
  text-align: center;
}

.scanner__hint {
  margin: 0 0 12px;
  color: color-mix(in srgb, currentColor 62%, transparent);
  font-size: 0.75rem;
  text-align: center;
}

.scanner__region {
  width: 100%;
  min-height: 220px;
  overflow: hidden;
  cursor: pointer;
  background: #000;
  border-radius: 8px;
}

.scanner__actions {
  display: flex;
  gap: 12px;
  margin-top: 12px;
}

.scanner__action {
  flex: 1;
}
</style>
