<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';

import { getStore } from '@/api/store';
import TabBar from '@/components/TabBar.vue';
import { useAuthStore } from '@/stores/auth';
import { useOfflineStore } from '@/stores/offline';
import { usePrinterStore } from '@/stores/printer';

const OFFLINE_KEY = 'cobra_offline_mode';

const router = useRouter();
const auth = useAuthStore();
const offline = useOfflineStore();
const printer = usePrinterStore();

const offlineMode = ref(false);
const storeName = ref('');
const version = '0.0.1';

const printReceipt = computed({
  get: () => printer.autoPrintEnabled,
  set: (value: boolean) => printer.setAutoPrint(value),
});

const printerValue = computed(() => {
  if (printer.connected) {
    return printer.deviceName || 'Connected';
  }
  return printer.hasSavedPrinter ? 'Not connected' : 'Not set';
});

const offlineValue = computed(() => {
  if (offline.queuedTotal === 0) {
    return 'All synced';
  }
  if (offline.failedCount > 0) {
    return `${offline.pendingCount} waiting · ${offline.failedCount} failed`;
  }
  return `${offline.pendingCount} waiting`;
});

onMounted(() => {
  printer.init();
  offlineMode.value = localStorage.getItem(OFFLINE_KEY) === '1';
  void offline.refreshCounts();
  void loadStoreName();
});

async function loadStoreName(): Promise<void> {
  try {
    const store = await getStore();
    storeName.value = store.name;
  } catch {
    storeName.value = '';
  }
}

function onOfflineChange(value: boolean): void {
  localStorage.setItem(OFFLINE_KEY, value ? '1' : '0');
}

function go(path: string): void {
  void router.push(path);
}
</script>

<template>
  <div class="page settings page--tabbed page--narrow">
    <van-nav-bar title="Settings" />

    <van-cell-group inset class="settings__group">
      <van-cell title="Print receipt" center>
        <template #right-icon>
          <van-switch
            v-model="printReceipt"
            size="22"
          />
        </template>
      </van-cell>
      <van-cell
        title="Printer"
        :value="printerValue"
        is-link
        @click="go('/settings/printer')"
      />
      <van-cell title="Offline mode" center>
        <template #right-icon>
          <van-switch
            v-model="offlineMode"
            size="22"
            @update:model-value="onOfflineChange"
          />
        </template>
      </van-cell>
    </van-cell-group>

    <van-cell-group inset class="settings__group">
      <van-cell
        title="Store information"
        :value="storeName || 'Not set'"
        is-link
        @click="go('/settings/store')"
      />
      <van-cell
        title="Payment accounts"
        value="Kpay · Wave · Trusty · Cash"
        is-link
        @click="go('/settings/payment-accounts')"
      />
      <van-cell
        title="Shift close"
        is-link
        @click="go('/settings/shift-close')"
      />
      <van-cell
        title="Offline orders"
        :value="offlineValue"
        is-link
        @click="go('/settings/offline-orders')"
      />
      <van-cell title="Inventory" is-link @click="go('/inventory')" />
      <van-cell title="Purchases" is-link @click="go('/purchases')" />
      <van-cell title="Suppliers" is-link @click="go('/suppliers')" />
    </van-cell-group>

    <van-cell-group v-if="auth.role === 'manager'" inset class="settings__group">
      <van-cell title="Finance" is-link @click="go('/finance')" />
      <van-cell
        title="Staff management"
        is-link
        @click="go('/staff')"
      />
    </van-cell-group>

    <van-cell-group inset class="settings__group">
      <van-cell title="About" :value="`v${version}`" />
    </van-cell-group>

    <TabBar />
  </div>
</template>

<style scoped>
.settings {
  padding-bottom: calc(64px + var(--cobra-safe-bottom));
}

.settings__group {
  margin-top: 12px;
}
</style>
