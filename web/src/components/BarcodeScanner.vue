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
    <div :id="regionId" class="scanner__region"></div>
    <van-button block round class="scanner__cancel" @click="close">
      Cancel
    </van-button>
  </van-popup>
</template>

<style scoped>
.scanner__title {
  margin-bottom: 12px;
  font-size: 16px;
  font-weight: 600;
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
