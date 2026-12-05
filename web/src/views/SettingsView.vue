<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { showConfirmDialog } from '@/utils/feedback';

import { getStore } from '@/api/store';
import BrandLogo from '@/components/BrandLogo.vue';
import { useAuthStore } from '@/stores/auth';
import { useCartStore } from '@/stores/cart';
import { useOfflineStore } from '@/stores/offline';
import { usePrinterStore } from '@/stores/printer';
import { useThemeStore } from '@/stores/theme';
import { refundWindowLabel } from '@/utils/refund';

const OFFLINE_KEY = 'cobra_offline_mode';

const router = useRouter();
const auth = useAuthStore();
const cart = useCartStore();
const offline = useOfflineStore();
const printer = usePrinterStore();
const theme = useThemeStore();

const offlineMode = ref(false);
const storeName = ref('');
const storeAddress = ref('');
const refundWindowHours = ref(24);
const version = '0.0.1';

const printReceipt = computed({
  get: () => printer.autoPrintEnabled,
  set: (value: boolean) => printer.setAutoPrint(value),
});

// Dark mode toggle: the switch reflects the effective theme, and turning it on
// or off stores an explicit choice instead of following the system.
const darkMode = computed({
  get: () => theme.isDark,
  set: (value: boolean) => theme.toggle(value),
});

const darkModeSupport = computed(() => {
  if (theme.mode === 'system') {
    return `Following system theme · currently ${theme.isDark ? 'dark' : 'light'}`;
  }
  return theme.isDark
    ? 'On · saved on this device'
    : 'Off · saved on this device';
});

const canInventory = computed(() => auth.can('inventory'));
const canPurchases = computed(() => auth.can('purchases'));
const canSuppliers = computed(() => auth.can('suppliers'));
const canCategories = computed(() => auth.can('categories'));
const canFinance = computed(() => auth.can('finance'));
const canStaff = computed(() => auth.can('staff'));
const canOperations = computed(
  () => canInventory.value || canPurchases.value || canSuppliers.value,
);
const canManagement = computed(
  () => canCategories.value || canFinance.value || canStaff.value,
);

const printerValue = computed(() => {
  if (printer.connected) {
    return printer.deviceName || 'Connected';
  }
  return printer.hasSavedPrinter ? 'Not connected' : 'Not set';
});

const refundWindowValue = computed(() =>
  refundWindowLabel(refundWindowHours.value),
);

const offlineValue = computed(() => {
  if (offline.queuedTotal === 0) {
    return 'All synced';
  }
  if (offline.failedCount > 0) {
    return `${offline.pendingCount} waiting · ${offline.failedCount} failed`;
  }
  return `${offline.pendingCount} waiting`;
});

const syncTitle = computed(() => {
  if (!offline.online) {
    return 'Working offline';
  }
  if (offline.failedCount > 0) {
    return `${offline.failedCount} order(s) need attention`;
  }
  if (offline.queuedTotal > 0) {
    return `${offline.queuedTotal} order(s) waiting to sync`;
  }
  return 'All orders synced';
});

const syncSupport = computed(() => {
  if (offline.syncing) {
    return 'Syncing pending orders…';
  }
  if (!offline.online) {
    return 'New orders are queued on this device.';
  }
  if (offline.lastSyncAt) {
    const time = new Date(offline.lastSyncAt);
    return `Last synced at ${time.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
  }
  return 'Offline ready · orders upload automatically';
});

const syncIcon = computed(() => {
  if (!offline.online) {
    return 'cloud_off';
  }
  if (offline.queuedTotal > 0) {
    return 'cloud_sync';
  }
  return 'cloud_done';
});

const syncTone = computed(() => {
  if (!offline.online || offline.failedCount > 0) {
    return 'warning';
  }
  if (offline.queuedTotal > 0) {
    return 'pending';
  }
  return 'ok';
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
    storeAddress.value = store.address || '';
    refundWindowHours.value = store.refundWindowHours ?? 24;
  } catch {
    storeName.value = '';
    storeAddress.value = '';
    refundWindowHours.value = 24;
  }
}

function onOfflineChange(value: boolean): void {
  localStorage.setItem(OFFLINE_KEY, value ? '1' : '0');
}

function syncNow(): void {
  if (!offline.online || offline.syncing) {
    return;
  }
  void offline.syncNow();
}

function go(path: string): void {
  void router.push(path);
}

async function signOut(): Promise<void> {
  if (offline.queuedTotal > 0) {
    try {
      await showConfirmDialog({
        title: 'Offline orders pending',
        message: `${offline.queuedTotal} order(s) are waiting to upload. Sign out anyway? They will upload next time you sign in to this account.`,
      });
    } catch {
      return;
    }
  }
  try {
    await showConfirmDialog({
      title: 'Sign out',
      message: 'Sign out of Cobra POS?',
    });
  } catch {
    return;
  }
  cart.clear();
  await auth.signOut();
  await router.replace('/login');
}
</script>

<template>
  <div class="page settings page--tabbed page--narrow">
    <header class="settings__appbar">
      <div>
        <h1>Settings</h1>
        <span>Store, devices and operations</span>
      </div>
      <BrandLogo img-class="settings__avatar" :size="40" alt="Cobra logo" />
    </header>

    <main class="settings__main">
      <button
        type="button"
        class="settings__store"
        @click="go('/settings/store')"
      >
        <span class="settings__store-icon md-icon">storefront</span>
        <span class="settings__store-body">
          <span class="settings__store-label">Current store</span>
          <span class="settings__store-name">{{ storeName || 'Not set' }}</span>
          <span class="settings__store-address">
            {{ storeAddress || 'Add your store address' }}
          </span>
        </span>
        <span class="md-icon settings__chevron">chevron_right</span>
      </button>

      <div class="settings__sync" :class="`settings__sync--${syncTone}`">
        <div class="settings__sync-main">
          <span class="settings__sync-icon md-icon">{{ syncIcon }}</span>
          <div class="settings__sync-body">
            <span class="settings__sync-title">{{ syncTitle }}</span>
            <span class="settings__sync-support">{{ syncSupport }}</span>
          </div>
        </div>
        <div class="settings__sync-actions">
          <button
            type="button"
            class="m3-btn m3-btn--tonal m3-btn--small"
            :disabled="!offline.online || offline.syncing"
            @click="syncNow"
          >
            {{ offline.syncing ? 'Syncing…' : 'Sync now' }}
          </button>
          <button
            type="button"
            class="m3-btn m3-btn--text m3-btn--small"
            @click="go('/settings/offline-orders')"
          >
            Details
          </button>
        </div>
      </div>

      <section class="settings__section">
        <div class="settings__section-head">
          <h2>Device preferences</h2>
        </div>
        <div class="settings__group">
          <div class="settings__row settings__row--static">
            <span class="settings__row-icon md-icon">print</span>
            <span class="settings__row-body">
              <span class="settings__row-title">Print receipt</span>
              <span class="settings__row-support"
                >Auto print after checkout</span
              >
            </span>
            <van-switch v-model="printReceipt" size="22" />
          </div>

          <button
            type="button"
            class="settings__row"
            @click="go('/settings/printer')"
          >
            <span class="settings__row-icon md-icon">bluetooth</span>
            <span class="settings__row-body">
              <span class="settings__row-title">Printer</span>
              <span class="settings__row-support">{{ printerValue }}</span>
            </span>
            <span class="md-icon settings__chevron">chevron_right</span>
          </button>

          <div class="settings__row settings__row--static">
            <span class="settings__row-icon md-icon">wifi_off</span>
            <span class="settings__row-body">
              <span class="settings__row-title">Offline mode</span>
              <span class="settings__row-support"
                >Queue orders on this device</span
              >
            </span>
            <van-switch
              v-model="offlineMode"
              size="22"
              @update:model-value="onOfflineChange"
            />
          </div>

          <div class="settings__row settings__row--static">
            <span class="settings__row-icon md-icon">dark_mode</span>
            <span class="settings__row-body">
              <span class="settings__row-title">Dark mode</span>
              <span class="settings__row-support">{{ darkModeSupport }}</span>
            </span>
            <van-switch
              v-model="darkMode"
              size="22"
              aria-label="Dark mode"
            />
          </div>
        </div>
      </section>

      <section class="settings__section">
        <div class="settings__section-head">
          <h2>Store operations</h2>
        </div>
        <div class="settings__group">
          <button
            v-if="auth.isManagerOrAbove"
            type="button"
            class="settings__row"
            @click="go('/settings/refund-policy')"
          >
            <span class="settings__row-icon md-icon">undo</span>
            <span class="settings__row-body">
              <span class="settings__row-title">Refund policy</span>
              <span class="settings__row-support">{{ refundWindowValue }}</span>
            </span>
            <span class="md-icon settings__chevron">chevron_right</span>
          </button>
          <button
            v-if="auth.isSuperAdmin"
            type="button"
            class="settings__row"
            @click="go('/settings/payment-accounts')"
          >
            <span class="settings__row-icon md-icon">account_balance</span>
            <span class="settings__row-body">
              <span class="settings__row-title">Payment accounts</span>
              <span class="settings__row-support"
                >Kpay · Wave · Trusty · Cash · Super Admin only</span
              >
            </span>
            <span class="md-icon settings__chevron">chevron_right</span>
          </button>
          <button
            type="button"
            class="settings__row"
            @click="go('/settings/shift-close')"
          >
            <span class="settings__row-icon md-icon">lock_clock</span>
            <span class="settings__row-body">
              <span class="settings__row-title">Shift close</span>
              <span class="settings__row-support"
                >Count cash and reconcile the shift</span
              >
            </span>
            <span class="md-icon settings__chevron">chevron_right</span>
          </button>
          <button
            type="button"
            class="settings__row"
            @click="go('/settings/offline-orders')"
          >
            <span class="settings__row-icon md-icon">pending_actions</span>
            <span class="settings__row-body">
              <span class="settings__row-title">Offline orders</span>
              <span class="settings__row-support">{{ offlineValue }}</span>
            </span>
            <span class="md-icon settings__chevron">chevron_right</span>
          </button>
        </div>
      </section>

      <section v-if="canOperations" class="settings__section">
        <div class="settings__section-head">
          <h2>Operations</h2>
        </div>
        <div class="settings__group">
          <button
            v-if="canInventory"
            type="button"
            class="settings__row"
            @click="go('/inventory')"
          >
            <span class="settings__row-icon md-icon">inventory</span>
            <span class="settings__row-body">
              <span class="settings__row-title">Inventory</span>
              <span class="settings__row-support">Stock levels and stock logs</span>
            </span>
            <span class="md-icon settings__chevron">chevron_right</span>
          </button>
          <button
            v-if="canPurchases"
            type="button"
            class="settings__row"
            @click="go('/purchases')"
          >
            <span class="settings__row-icon md-icon">shopping_cart</span>
            <span class="settings__row-body">
              <span class="settings__row-title">Purchases</span>
              <span class="settings__row-support">Purchase orders and receiving</span>
            </span>
            <span class="md-icon settings__chevron">chevron_right</span>
          </button>
          <button
            v-if="canSuppliers"
            type="button"
            class="settings__row"
            @click="go('/suppliers')"
          >
            <span class="settings__row-icon md-icon">local_shipping</span>
            <span class="settings__row-body">
              <span class="settings__row-title">Suppliers</span>
              <span class="settings__row-support">Vendor directory</span>
            </span>
            <span class="md-icon settings__chevron">chevron_right</span>
          </button>
        </div>
      </section>

      <section v-if="canManagement" class="settings__section">
        <div class="settings__section-head">
          <h2>Management</h2>
        </div>
        <div class="settings__group">
          <button
            v-if="canCategories"
            type="button"
            class="settings__row"
            @click="go('/settings/categories')"
          >
            <span class="settings__row-icon md-icon">category</span>
            <span class="settings__row-body">
              <span class="settings__row-title">Categories</span>
              <span class="settings__row-support"
                >Add, rename and reorder product tabs</span
              >
            </span>
            <span class="md-icon settings__chevron">chevron_right</span>
          </button>
          <button
            v-if="canFinance"
            type="button"
            class="settings__row"
            @click="go('/finance')"
          >
            <span class="settings__row-icon md-icon">monitoring</span>
            <span class="settings__row-body">
              <span class="settings__row-title">Finance</span>
              <span class="settings__row-support">Statements and expenses</span>
            </span>
            <span class="md-icon settings__chevron">chevron_right</span>
          </button>
          <button
            v-if="canStaff"
            type="button"
            class="settings__row"
            @click="go('/staff')"
          >
            <span class="settings__row-icon md-icon">group</span>
            <span class="settings__row-body">
              <span class="settings__row-title">Staff management</span>
              <span class="settings__row-support">Accounts and access</span>
            </span>
            <span class="md-icon settings__chevron">chevron_right</span>
          </button>
          <button
            v-if="auth.isManagerOrAbove"
            type="button"
            class="settings__row"
            @click="go('/settings/backup')"
          >
            <span class="settings__row-icon md-icon">database</span>
            <span class="settings__row-body">
              <span class="settings__row-title">Database backup</span>
              <span class="settings__row-support"
                >Daily 02:00 · download or run now</span
              >
            </span>
            <span class="md-icon settings__chevron">chevron_right</span>
          </button>
        </div>
      </section>

      <section class="settings__section">
        <div class="settings__section-head">
          <h2>Account</h2>
        </div>
        <div class="settings__group">
          <button
            type="button"
            class="settings__row settings__row--danger"
            @click="signOut"
          >
            <span class="settings__row-icon md-icon">logout</span>
            <span class="settings__row-body">
              <span class="settings__row-title">Sign out</span>
              <span class="settings__row-support"
                >Signed in as {{ auth.displayName || 'current user' }}</span
              >
            </span>
            <span class="md-icon settings__chevron">chevron_right</span>
          </button>
        </div>
      </section>

      <div class="settings__about">
        <span class="md-icon">info</span>
        <span>Cobra POS · v{{ version }}</span>
      </div>
    </main>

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

<style scoped>
.settings {
  padding-bottom: calc(96px + var(--cobra-safe-bottom));
  background: var(--md-surface);
}

.settings__appbar {
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 64px;
  padding: 10px 20px;
  background: var(--md-surface);
}

.settings__appbar h1 {
  margin: 0;
  font-size: 1.5rem;
  line-height: 1.875rem;
  font-weight: 500;
}

.settings__appbar span {
  display: block;
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
  line-height: 1rem;
}

.settings__avatar {
  width: 40px;
  height: 40px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 5px;
  border-radius: var(--md-shape-full);
  background: var(--md-primary-container);
  object-fit: contain;
}

.settings__main {
  width: 100%;
  margin: 0 auto;
  padding: 4px 12px 24px;
}

.settings__store {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 16px;
  border: 0;
  border-radius: 24px;
  background: var(--md-primary-container);
  color: var(--md-on-primary-container);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}

.settings__store-icon {
  flex: 0 0 auto;
  width: 48px;
  height: 48px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--md-shape-full);
  background: rgba(255, 255, 255, 0.24);
  font-size: 26px;
}

.settings__store-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.settings__store-label {
  font-size: 0.75rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.4px;
  opacity: 0.75;
}

.settings__store-name {
  font-size: 1.375rem;
  line-height: 1.75rem;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.settings__store-address {
  font-size: 0.75rem;
  opacity: 0.8;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.settings__chevron {
  flex: 0 0 auto;
  color: currentColor;
  font-size: 1.25rem;
  opacity: 0.7;
}

.settings__sync {
  margin-top: 12px;
  padding: 16px;
  border-radius: 24px;
  background: var(--md-surface-container-low);
}

.settings__sync--ok .settings__sync-icon {
  background: var(--md-tertiary-container);
  color: var(--md-on-tertiary-container);
}

.settings__sync--pending .settings__sync-icon {
  background: var(--md-secondary-container);
  color: var(--md-on-secondary-container);
}

.settings__sync--warning .settings__sync-icon {
  background: var(--md-error-container);
  color: var(--md-on-error-container);
}

.settings__sync-main {
  display: flex;
  align-items: center;
  gap: 12px;
}

.settings__sync-icon {
  flex: 0 0 auto;
  width: 44px;
  height: 44px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--md-shape-full);
  font-size: 24px;
}

.settings__sync-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.settings__sync-title {
  font-size: 1rem;
  font-weight: 600;
}

.settings__sync-support {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.settings__sync-actions {
  display: flex;
  justify-content: flex-end;
  gap: 4px;
  margin-top: 10px;
}

.settings__section {
  margin-top: 24px;
}

.settings__section-head {
  margin: 0 4px 8px;
}

.settings__section-head h2 {
  margin: 0;
  color: var(--md-on-surface);
  font-size: 1rem;
  font-weight: 500;
}

.settings__group {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 0;
  padding: 0;
  border-radius: 0;
  background: transparent;
}

.settings__row {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 14px;
  min-height: 76px;
  padding: 14px 16px;
  border: 0;
  border-radius: 24px;
  background: var(--md-surface-container-low);
  color: var(--md-on-surface);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color var(--md-duration-short) var(--md-ease-standard);
}

.settings__row:hover {
  background: var(--md-surface-container);
}

.settings__row:active {
  background: var(--md-surface-container-high);
}

.settings__row--static {
  cursor: default;
}

.settings__row--static:hover {
  background: var(--md-surface-container-low);
}

.settings__row--danger .settings__row-icon {
  background: var(--md-error-container);
  color: var(--md-on-error-container);
}

.settings__row--danger .settings__row-title {
  color: var(--md-error);
}

.settings__row-icon {
  flex: 0 0 auto;
  width: 40px;
  height: 40px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--md-shape-full);
  background: var(--md-surface-container-high);
  color: var(--md-on-surface-variant);
  font-size: 22px;
}

.settings__row-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.settings__row-title {
  font-size: 0.9375rem;
  font-weight: 500;
}

.settings__row-support {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.settings__row-value {
  flex: 0 0 auto;
  color: var(--md-on-surface-variant);
  font-size: 0.8125rem;
}

.settings__about {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin-top: 24px;
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.settings__about .md-icon {
  font-size: 16px;
}

@media (min-width: 1024px) {
  .settings {
    padding-bottom: 32px;
  }

  .settings__appbar {
    padding: 10px 24px;
  }

  /* 桌面端分区并排，铺满工作区，不再是一条窄列 */
  .settings__main {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(420px, 1fr));
    align-items: start;
    column-gap: 16px;
    padding: 12px 24px 24px;
  }

  .settings__store,
  .settings__about {
    grid-column: 1 / -1;
  }

  .settings__section {
    margin-top: 0;
  }

  .settings__store {
    padding: 20px;
  }

  .settings__row {
    padding: 16px 20px;
  }
}
</style>

