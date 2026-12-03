<script setup lang="ts">
import { nextTick, onBeforeUnmount, watch } from 'vue';
import type { Html5Qrcode } from 'html5-qrcode';

import { cameraEnvironmentError, cameraFailureMessage } from '@/utils/camera';

const props = defineProps<{ show: boolean }>();
const emit = defineEmits<{
  'update:show': [value: boolean];
  detected: [code: string];
  error: [message: string];
}>();

const regionId = 'cobra-barcode-region';
let scanner: Html5Qrcode | null = null;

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
  // 按需加载扫码库，避免收银台首屏体积过大
  const { Html5Qrcode: Html5QrcodeImpl } = await import('html5-qrcode');
  const instance = new Html5QrcodeImpl(regionId);
  scanner = instance;
  try {
    await instance.start(
      { facingMode: 'environment' },
      { fps: 10, qrbox: { width: 240, height: 160 } },
      (decodedText) => {
        emit('detected', decodedText);
        void close();
      },
      () => undefined,
    );
  } catch (error) {
    scanner = null;
    instance.clear();
    emit('error', cameraFailureMessage(error));
    emit('update:show', false);
  }
}

async function stop(): Promise<void> {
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
    <p class="scanner__hint">Allow Camera when your phone asks.</p>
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
