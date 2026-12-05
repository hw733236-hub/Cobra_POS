<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { showConfirmDialog, showFailToast, showSuccessToast } from '@/utils/feedback';

import { usePrinterStore } from '@/stores/printer';
import type { PaperWidth } from '@/printer/receipt';

const router = useRouter();
const printer = usePrinterStore();

const pairLoading = ref(false);
const reconnectLoading = ref(false);
const testLoading = ref(false);

const statusText = computed(() => {
  if (printer.connecting) {
    return 'Connecting…';
  }
  if (printer.connected) {
    return 'Connected';
  }
  return printer.hasSavedPrinter ? 'Not connected' : 'Not paired';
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
      className: 'app-dialog--danger',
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
    <header class="printer__appbar">
      <button
        type="button"
        class="m3-icon-btn"
        aria-label="Back"
        @click="router.back()"
      >
        <span class="md-icon">arrow_back</span>
      </button>
      <div class="printer__appbar-title">
        <h1>Printer</h1>
        <span>Bluetooth thermal receipt</span>
      </div>
      <span
        class="printer__status-dot"
        :class="{
          'printer__status-dot--on': printer.connected,
          'printer__status-dot--saved': printer.hasSavedPrinter,
        }"
      />
    </header>

    <main class="printer__main">
      <section class="printer__hero">
        <span class="printer__hero-icon md-icon">
          {{ printer.connected ? 'print' : 'bluetooth' }}
        </span>
        <div class="printer__hero-body">
          <span class="printer__hero-status">{{ statusText }}</span>
          <span class="printer__hero-device">
            {{ printer.deviceName || 'No printer selected' }}
          </span>
        </div>
        <button
          v-if="printer.connected"
          type="button"
          class="m3-btn m3-btn--outlined m3-btn--small"
          @click="disconnect"
        >
          Disconnect
        </button>
        <button
          v-else-if="printer.hasSavedPrinter"
          type="button"
          class="m3-btn m3-btn--tonal m3-btn--small"
          :disabled="reconnectLoading || printer.connecting"
          @click="reconnect"
        >
          {{ reconnectLoading ? 'Reconnecting…' : 'Reconnect' }}
        </button>
      </section>

      <div v-if="!printer.supported" class="printer__notice">
        <span class="md-icon">info</span>
        <span>
          Web Bluetooth is not available here. Use Android Chrome / Edge over
          HTTPS (or localhost). iOS Safari and in-app browsers cannot print
          over Bluetooth. You can still use “Browser print” from an order.
        </span>
      </div>

      <div class="printer__actions">
        <button
          type="button"
          class="m3-btn m3-btn--filled m3-btn--block"
          :disabled="!printer.supported || printer.connecting || pairLoading"
          @click="pair"
        >
          <span class="md-icon">bluetooth_searching</span>
          {{
            pairLoading
              ? 'Pairing…'
              : printer.hasSavedPrinter
                ? 'Pair another printer'
                : 'Pair printer'
          }}
        </button>
        <button
          type="button"
          class="m3-btn m3-btn--outlined m3-btn--block"
          :disabled="
            (!printer.connected && !printer.hasSavedPrinter) ||
            printer.connecting ||
            testLoading
          "
          @click="testPrint"
        >
          <span class="md-icon">receipt_long</span>
          {{ testLoading ? 'Printing…' : 'Test print' }}
        </button>
      </div>

      <section class="printer__section">
        <div class="printer__section-head">
          <h2>Connection details</h2>
        </div>
        <div class="printer__card">
          <div class="printer__row">
            <span>Status</span>
            <span class="printer__row-status">
              <span
                class="printer__inline-dot"
                :class="{ 'printer__inline-dot--on': printer.connected }"
              />
              {{ statusText }}
            </span>
          </div>
          <div class="printer__row">
            <span>Device</span>
            <span>{{ printer.deviceName || 'Not selected' }}</span>
          </div>
          <div v-if="printer.serviceUuid" class="printer__row">
            <span>BLE service</span>
            <span class="printer__mono">{{ printer.serviceUuid }}</span>
          </div>
          <div v-if="printer.characteristicUuid" class="printer__row">
            <span>Write characteristic</span>
            <span class="printer__mono">{{ printer.characteristicUuid }}</span>
          </div>
          <div v-if="printer.lastError" class="printer__row printer__row--error">
            <span>Last error</span>
            <span>{{ printer.lastError }}</span>
          </div>
        </div>
      </section>

      <section class="printer__section">
        <div class="printer__section-head">
          <h2>Printing</h2>
        </div>
        <div class="printer__card">
          <div class="printer__row printer__row--switch">
            <span>
              <span class="printer__row-title">Auto print after checkout</span>
              <span class="printer__row-support"
                >Print every completed order automatically</span
              >
            </span>
            <van-switch v-model="autoPrint" size="22" />
          </div>

          <div class="printer__paper">
            <span class="printer__row-title">Paper width</span>
            <div class="m3-btn-group printer__paper-options">
              <button
                type="button"
                class="m3-btn m3-btn--small"
                :class="
                  printer.paper === '58'
                    ? 'm3-btn--filled'
                    : 'm3-btn--outlined'
                "
                @click="paper = '58'"
              >
                58mm · 32 chars
              </button>
              <button
                type="button"
                class="m3-btn m3-btn--small"
                :class="
                  printer.paper === '80'
                    ? 'm3-btn--filled'
                    : 'm3-btn--outlined'
                "
                @click="paper = '80'"
              >
                80mm · 48 chars
              </button>
            </div>
          </div>
        </div>
      </section>

      <div class="printer__hint">
        <span class="md-icon">lightbulb</span>
        <span>
          Pairing usually takes one attempt. If the printer does not appear in
          the Bluetooth chooser, it may be a Bluetooth Classic (SPP) model —
          Web Bluetooth only supports BLE printers. In that case use browser
          print.
        </span>
      </div>

      <button
        v-if="printer.hasSavedPrinter"
        type="button"
        class="m3-btn m3-btn--text-danger m3-btn--block printer__forget"
        @click="forget"
      >
        Forget printer
      </button>
    </main>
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
  font-size: 0.8125rem;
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
  font-size: 0.75rem;
  line-height: 1.6;
}

.printer__sheet {
  padding: 16px;
}

.printer__sheet-title {
  margin-bottom: 8px;
  font-size: 1rem;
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

<style scoped>
.printer {
  padding-bottom: calc(32px + var(--cobra-safe-bottom));
  background: var(--md-surface);
}

.printer__appbar {
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 8px;
  height: 64px;
  padding: 8px 12px;
  background: var(--md-surface);
}

.printer__appbar-title {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.printer__appbar-title h1 {
  margin: 0;
  font-size: 1.375rem;
  line-height: 1.75rem;
  font-weight: 500;
}

.printer__appbar-title span {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.printer__status-dot {
  width: 10px;
  height: 10px;
  margin-right: 10px;
  border-radius: var(--md-shape-full);
  background: var(--md-outline-variant);
}

.printer__status-dot--saved {
  background: var(--md-secondary);
}

.printer__status-dot--on {
  background: var(--md-tertiary);
  box-shadow: 0 0 0 4px rgba(0, 105, 92, 0.14);
}

.printer__main {
  width: 100%;
  max-width: 680px;
  margin: 0 auto;
  padding: 8px 16px 24px;
}

.printer__hero {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 16px;
  border-radius: var(--md-shape-xl);
  background: var(--md-secondary-container);
  color: var(--md-on-secondary-container);
}

.printer__hero-icon {
  flex: 0 0 auto;
  width: 52px;
  height: 52px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--md-shape-full);
  background: rgba(255, 255, 255, 0.3);
  font-size: 26px;
}

.printer__hero-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.printer__hero-status {
  font-size: 1.125rem;
  font-weight: 600;
}

.printer__hero-device {
  font-size: 0.75rem;
  opacity: 0.8;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.printer__hero .m3-btn {
  flex: 0 0 auto;
}

.printer__notice {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin-top: 12px;
  padding: 12px 14px;
  border-radius: var(--md-shape-lg);
  background: var(--md-error-container);
  color: var(--md-on-error-container);
  font-size: 0.75rem;
  line-height: 1.125rem;
}

.printer__notice .md-icon {
  font-size: 18px;
}

.printer__actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 16px;
}

.printer__actions .m3-btn {
  gap: 8px;
}

.printer__section {
  margin-top: 22px;
}

.printer__section-head {
  margin: 0 4px 8px;
}

.printer__section-head h2 {
  margin: 0;
  font-size: 1rem;
  font-weight: 500;
}

.printer__card {
  padding: 6px 16px;
  border-radius: var(--md-shape-xl);
  background: var(--md-surface-container-low);
}

.printer__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 0;
  color: var(--md-on-surface-variant);
  font-size: 0.8125rem;
}

.printer__row + .printer__row {
  border-top: 1px solid var(--md-outline-variant);
}

.printer__row > span:last-child {
  color: var(--md-on-surface);
  font-weight: 500;
  text-align: right;
  overflow-wrap: anywhere;
}

.printer__row-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.printer__inline-dot {
  width: 8px;
  height: 8px;
  border-radius: var(--md-shape-full);
  background: var(--md-outline);
}

.printer__inline-dot--on {
  background: var(--md-tertiary);
}

.printer__mono {
  font-family: ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace;
  font-size: 0.75rem;
}

.printer__row--error {
  color: var(--md-error);
}

.printer__row--error > span:last-child {
  color: var(--md-error);
  font-weight: 400;
}

.printer__row--switch {
  align-items: center;
}

.printer__row--switch > span:first-child {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
}

.printer__row-title {
  color: var(--md-on-surface);
  font-size: 0.9375rem;
  font-weight: 500;
}

.printer__row-support {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
  font-weight: 400;
}

.printer__paper {
  padding: 12px 0 16px;
  border-top: 1px solid var(--md-outline-variant);
}

.printer__paper-options {
  display: flex;
  gap: 8px;
  margin-top: 10px;
}

.printer__paper-options .m3-btn {
  flex: 1;
}

.printer__hint {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin-top: 20px;
  padding: 12px 14px;
  border-radius: var(--md-shape-lg);
  background: var(--md-surface-container);
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
  line-height: 1.125rem;
}

.printer__hint .md-icon {
  flex: 0 0 auto;
  font-size: 18px;
  color: var(--md-primary);
}

.printer__forget {
  margin-top: 12px;
  color: var(--md-error);
}

@media (min-width: 1024px) {
  .printer__appbar {
    padding: 8px 24px;
  }

  .printer__main {
    padding-top: 16px;
  }

  .printer__actions {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
