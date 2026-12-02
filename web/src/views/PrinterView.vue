<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import {
  showConfirmDialog,
  showFailToast,
  showSuccessToast,
} from 'vant';

import { usePrinterStore } from '@/stores/printer';
import type { PaperWidth } from '@/printer/receipt';

const router = useRouter();
const printer = usePrinterStore();

const pairLoading = ref(false);
const reconnectLoading = ref(false);
const testLoading = ref(false);
const showPaper = ref(false);

const statusText = computed(() => {
  if (printer.connecting) {
    return 'Connecting…';
  }
  if (printer.connected) {
    return 'Connected';
  }
  return printer.hasSavedPrinter ? 'Not connected' : 'Not paired';
});

const statusType = computed(() => {
  if (printer.connected) {
    return 'success';
  }
  return printer.hasSavedPrinter ? 'warning' : 'default';
});

const autoPrint = computed({
  get: () => printer.autoPrintEnabled,
  set: (value: boolean) => printer.setAutoPrint(value),
});

const paper = computed({
  get: () => printer.paper,
  set: (value: PaperWidth) => printer.setPaper(value),
});

onMounted(() => {
  printer.init();
});

async function pair(): Promise<void> {
  pairLoading.value = true;
  try {
    await printer.pair();
    showSuccessToast('Printer connected');
  } catch (error) {
    showFailToast(printer.lastError || (error instanceof Error ? error.message : 'Pairing failed'));
  } finally {
    pairLoading.value = false;
  }
}

async function reconnect(): Promise<void> {
  reconnectLoading.value = true;
  try {
    const ok = await printer.reconnect();
    if (ok) {
      showSuccessToast('Printer reconnected');
    } else {
      showFailToast(printer.lastError || 'Reconnect failed');
    }
  } finally {
    reconnectLoading.value = false;
  }
}

function disconnect(): void {
  printer.disconnect();
  showSuccessToast('Printer disconnected');
}

async function testPrint(): Promise<void> {
  testLoading.value = true;
  try {
    await printer.printTest();
    showSuccessToast('Test receipt sent');
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Test print failed');
  } finally {
    testLoading.value = false;
  }
}

async function forget(): Promise<void> {
  try {
    await showConfirmDialog({
      title: 'Forget printer?',
      message: 'The saved device will be removed. You can pair it again later.',
      confirmButtonText: 'Forget',
    });
    printer.forget();
    showSuccessToast('Printer removed');
  } catch {
    // Cancelled.
  }
}
</script>

<template>
  <div class="page printer page--narrow">
    <van-nav-bar title="Printer" left-arrow @click-left="router.back()" />

    <div v-if="!printer.supported" class="printer__notice">
      Web Bluetooth is not available here. Use Android Chrome / Edge over HTTPS
      (or localhost). iOS Safari and in-app browsers cannot print over Bluetooth.
      You can still use “Browser print” from an order.
    </div>

    <van-cell-group inset class="printer__group" title="Connection">
      <van-cell title="Status">
        <template #value>
          <van-tag :type="statusType">{{ statusText }}</van-tag>
        </template>
      </van-cell>
      <van-cell title="Printer" :value="printer.deviceName || 'Not selected'" />
      <van-cell
        v-if="printer.serviceUuid"
        title="BLE service"
        :value="printer.serviceUuid"
      />
      <van-cell
        v-if="printer.characteristicUuid"
        title="Write characteristic"
        :value="printer.characteristicUuid"
      />
      <van-cell
        v-if="printer.lastError"
        title="Last error"
        :label="printer.lastError"
      />
    </van-cell-group>

    <div class="printer__actions">
      <van-button
        type="primary"
        block
        :loading="pairLoading"
        :disabled="!printer.supported || printer.connecting"
        @click="pair"
      >
        {{ printer.hasSavedPrinter ? 'Pair another printer' : 'Pair printer' }}
      </van-button>
      <van-button
        v-if="printer.hasSavedPrinter"
        block
        :loading="reconnectLoading"
        :disabled="printer.connected || printer.connecting"
        @click="reconnect"
      >
        Reconnect
      </van-button>
      <van-button
        block
        :disabled="!printer.connected"
        @click="disconnect"
      >
        Disconnect
      </van-button>
      <van-button
        block
        type="primary"
        plain
        :loading="testLoading"
        :disabled="(!printer.connected && !printer.hasSavedPrinter) || printer.connecting"
        @click="testPrint"
      >
        Test print
      </van-button>
      <van-button
        v-if="printer.hasSavedPrinter"
        block
        type="danger"
        plain
        @click="forget"
      >
        Forget printer
      </van-button>
    </div>

    <van-cell-group inset class="printer__group" title="Printing">
      <van-cell title="Auto print after checkout" center>
        <template #right-icon>
          <van-switch v-model="autoPrint" size="22" />
        </template>
      </van-cell>
      <van-cell
        title="Paper width"
        :value="printer.paper === '80' ? '80mm (48 chars)' : '58mm (32 chars)'"
        is-link
        @click="showPaper = true"
      />
    </van-cell-group>

    <div class="printer__hint">
      Pairing usually takes one attempt. If the printer does not appear in the
      Bluetooth chooser, it may be a Bluetooth Classic (SPP) model — Web
      Bluetooth only supports BLE printers. In that case use browser print.
    </div>

    <van-popup v-model:show="showPaper" position="bottom" round>
      <div class="printer__sheet">
        <div class="printer__sheet-title">Paper width</div>
        <van-radio-group v-model="paper">
          <van-cell title="58mm — 32 characters" clickable @click="paper = '58'">
            <template #right-icon>
              <van-radio name="58" />
            </template>
          </van-cell>
          <van-cell title="80mm — 48 characters" clickable @click="paper = '80'">
            <template #right-icon>
              <van-radio name="80" />
            </template>
          </van-cell>
        </van-radio-group>
        <van-button block type="primary" @click="showPaper = false">Done</van-button>
      </div>
    </van-popup>
  </div>
</template>

<style scoped>
.printer {
  padding-bottom: calc(16px + var(--cobra-safe-bottom));
}

.printer__group {
  margin-top: 12px;
}

.printer__notice {
  margin: 12px 16px 0;
  padding: 12px;
  border-radius: 8px;
  background: #fff7e6;
  color: #ad6800;
  font-size: 13px;
  line-height: 1.5;
}

.printer__actions {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 16px;
}

.printer__hint {
  margin: 0 16px 16px;
  color: var(--cobra-text-muted);
  font-size: 12px;
  line-height: 1.6;
}

.printer__sheet {
  padding: 16px;
}

.printer__sheet-title {
  margin-bottom: 8px;
  font-size: 16px;
  font-weight: 600;
  text-align: center;
}

.printer__sheet .van-button {
  margin-top: 16px;
}

@media (min-width: 1024px) {
  .printer__actions {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
