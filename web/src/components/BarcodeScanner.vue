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
  'Still looking — move a little closer and fill the frame with the barcode.';
const hint = ref(DEFAULT_HINT);
let scanner: Html5Qrcode | null = null;
let hintTimer: ReturnType<typeof setTimeout> | null = null;

function clearHintTimer(): void {
  if (hintTimer !== null) {
    clearTimeout(hintTimer);
    hintTimer = null;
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
      { facingMode: 'environment' },
      {
        fps: 12,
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
    <div :id="regionId" class="scanner__region"></div>
    <button
      type="button"
      class="m3-btn m3-btn--outlined m3-btn--block scanner__cancel"
      @click="close"
    >
      Cancel
    </button>
  </van-popup>
</template>

<style scoped>
.scanner__title {
  margin-bottom: 4px;
  font-size: 16px;
  font-weight: 600;
  text-align: center;
}

.scanner__hint {
  margin: 0 0 12px;
  color: color-mix(in srgb, currentColor 62%, transparent);
  font-size: 12px;
  text-align: center;
}

.scanner__region {
  width: 100%;
  min-height: 220px;
  overflow: hidden;
  background: #000;
  border-radius: 8px;
}

.scanner__cancel {
  margin-top: 12px;
}
</style>
