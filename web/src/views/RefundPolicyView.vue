<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { showFailToast, showSuccessToast } from '@/utils/feedback';

import { getStore, updateStore } from '@/api/store';
import { useAuthStore } from '@/stores/auth';
import { refundWindowLabel } from '@/utils/refund';

const router = useRouter();
const auth = useAuthStore();

const windowHours = ref<string | number>('24');
const loading = ref(true);
const saving = ref(false);

const isManager = computed(() => auth.role === 'manager');
const presetHours = [1, 6, 12, 24, 48, 72];

const currentLabel = computed(() =>
  refundWindowLabel(parseWindowHours(windowHours.value)),
);

const windowDescription = computed(() => {
  const hours = parseWindowHours(windowHours.value);
  if (hours === 0) {
    return 'Orders can be refunded at any time after the sale.';
  }
  return `Refunds are accepted within ${hours} ${
    hours === 1 ? 'hour' : 'hours'
  } of the sale time.`;
});

onMounted(() => {
  void load();
});

async function load(): Promise<void> {
  loading.value = true;
  try {
    const store = await getStore();
    windowHours.value = String(store.refundWindowHours ?? 24);
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Load failed');
  } finally {
    loading.value = false;
  }
}

function parseWindowHours(value: string | number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : 0;
}

function selectHours(hours: number): void {
  if (!isManager.value) {
    return;
  }
  windowHours.value = String(hours);
}

async function save(): Promise<void> {
  // v-model on a number input hands back a number once the field is edited.
  const raw = String(windowHours.value ?? '').trim();
  const parsed = Number(raw);
  if (
    raw === '' ||
    !Number.isInteger(parsed) ||
    parsed < 0 ||
    parsed > 8760
  ) {
    showFailToast('Enter a whole number from 0 to 8760 hours');
    return;
  }
  saving.value = true;
  try {
    const store = await updateStore({ refundWindowHours: parsed });
    windowHours.value = String(store.refundWindowHours ?? parsed);
    showSuccessToast('Refund policy saved');
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Save failed');
  } finally {
    saving.value = false;
  }
}

function goBack(): void {
  router.back();
}
</script>

<template>
  <div class="page refund-policy page--narrow">
    <header class="refund-policy__appbar">
      <button
        type="button"
        class="m3-icon-btn"
        aria-label="Back to settings"
        @click="goBack"
      >
        <span class="md-icon">arrow_back</span>
      </button>
      <div class="refund-policy__appbar-title">
        <h1>Refund policy</h1>
        <span>Time limit for full and partial refunds</span>
      </div>
      <span class="refund-policy__appbar-spacer" />
    </header>

    <main v-if="!loading" class="refund-policy__main">
      <section class="refund-policy__hero">
        <span class="refund-policy__hero-icon md-icon">
          {{ parseWindowHours(windowHours) === 0 ? 'all_inclusive' : 'undo' }}
        </span>
        <div>
          <span class="refund-policy__hero-label">Current window</span>
          <h2>{{ currentLabel }}</h2>
          <p>{{ windowDescription }}</p>
        </div>
      </section>

      <section class="refund-policy__card">
        <div class="refund-policy__card-head">
          <h2>Time limit</h2>
          <span v-if="!isManager" class="refund-policy__badge">
            Manager only
          </span>
        </div>

        <label class="m3-field refund-policy__field">
          <span class="m3-field__icon material-symbols-rounded">schedule</span>
          <span class="m3-field__body">
            <span class="m3-field__label">Refund window (hours)</span>
            <input
              v-model="windowHours"
              class="m3-field__input"
              type="number"
              inputmode="numeric"
              min="0"
              max="8760"
              step="1"
              :disabled="!isManager"
            />
          </span>
        </label>

        <div class="refund-policy__presets" aria-label="Quick presets">
          <button
            v-for="hours in presetHours"
            :key="hours"
            type="button"
            class="m3-chip"
            :class="{ 'm3-chip--selected': Number(windowHours) === hours }"
            :disabled="!isManager"
            @click="selectHours(hours)"
          >
            {{ hours }}h
          </button>
          <button
            type="button"
            class="m3-chip"
            :class="{ 'm3-chip--selected': Number(windowHours) === 0 }"
            :disabled="!isManager"
            @click="selectHours(0)"
          >
            No limit
          </button>
        </div>

        <p class="refund-policy__hint">
          Set to 0 for no time limit. The window starts at the sale time and
          applies to both full and partial refunds.
        </p>

        <button
          v-if="isManager"
          type="button"
          class="m3-btn m3-btn--filled m3-btn--block"
          :disabled="saving"
          @click="save"
        >
          <span class="md-icon">save</span>
          {{ saving ? 'Saving…' : 'Save policy' }}
        </button>

        <p v-else class="refund-policy__readonly">
          A manager can change this setting.
        </p>
      </section>

      <section class="refund-policy__notes">
        <div class="refund-policy__note">
          <span class="md-icon">verified</span>
          <span>
            The server checks the window on every refund, so changing the
            clock on a device cannot bypass it.
          </span>
        </div>
        <div class="refund-policy__note">
          <span class="md-icon">receipt_long</span>
          <span>
            Orders past the window stay visible, but the Refund button is
            replaced with an expiry notice.
          </span>
        </div>
        <div class="refund-policy__note">
          <span class="md-icon">inventory_2</span>
          <span>
            Stock is only restored when the remaining refundable amount is
            fully refunded.
          </span>
        </div>
      </section>
    </main>

    <div v-else class="refund-policy__loading">
      <span class="md-icon">undo</span>
      <p class="md-support">Loading refund policy…</p>
    </div>
  </div>
</template>

<style scoped>
.refund-policy {
  padding-bottom: calc(32px + var(--cobra-safe-bottom));
  background: var(--md-surface);
}

.refund-policy__appbar {
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 64px;
  padding: 8px 12px;
  background: var(--md-surface);
}

.refund-policy__appbar-title {
  flex: 1;
  min-width: 0;
}

.refund-policy__appbar-title h1 {
  margin: 0;
  font-size: 1.375rem;
  line-height: 1.75rem;
  font-weight: 500;
}

.refund-policy__appbar-title span {
  display: block;
  overflow: hidden;
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
  line-height: 1rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.refund-policy__appbar-spacer {
  width: 40px;
  flex: 0 0 40px;
}

.refund-policy__main {
  width: 100%;
  max-width: 720px;
  margin: 0 auto;
  padding: 4px 16px 24px;
}

.refund-policy__hero {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 20px;
  border-radius: 24px;
  background: var(--md-primary-container);
  color: var(--md-on-primary-container);
}

.refund-policy__hero-icon {
  flex: 0 0 auto;
  width: 56px;
  height: 56px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--md-shape-full);
  background: rgba(255, 255, 255, 0.28);
  font-size: 30px;
}

.refund-policy__hero-label {
  font-size: 0.75rem;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  opacity: 0.78;
}

.refund-policy__hero h2 {
  margin: 2px 0 4px;
  font-size: 1.5rem;
  line-height: 1.875rem;
  font-weight: 500;
}

.refund-policy__hero p {
  margin: 0;
  font-size: 0.8125rem;
  line-height: 1.45;
  opacity: 0.86;
}

.refund-policy__card {
  margin-top: 16px;
  padding: 20px;
  border-radius: 24px;
  background: var(--md-surface-container);
}

.refund-policy__card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}

.refund-policy__card-head h2 {
  margin: 0;
  font-size: 1.125rem;
  line-height: 1.5rem;
  font-weight: 500;
}

.refund-policy__badge {
  padding: 4px 10px;
  border-radius: var(--md-shape-full);
  background: var(--md-surface-container-high);
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
  font-weight: 500;
}

.refund-policy__field {
  width: 100%;
}

.refund-policy__field input:disabled {
  color: var(--md-on-surface-variant);
  -webkit-text-fill-color: var(--md-on-surface-variant);
}

.refund-policy__presets {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 14px;
}

.refund-policy__presets .m3-chip:disabled {
  opacity: 0.55;
  cursor: default;
}

.refund-policy__hint {
  margin: 14px 0 18px;
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
  line-height: 1.5;
}

.refund-policy__readonly {
  margin: 0;
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.refund-policy__notes {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 16px;
}

.refund-policy__note {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 14px 16px;
  border-radius: 18px;
  background: var(--md-surface-container-low);
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
  line-height: 1.5;
}

.refund-policy__note .md-icon {
  flex: 0 0 auto;
  font-size: 20px;
  color: var(--md-primary);
}

.refund-policy__loading {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 72px 16px;
  color: var(--md-on-surface-variant);
}

.refund-policy__loading .md-icon {
  font-size: 40px;
}

@media (min-width: 1024px) {
  .refund-policy__appbar {
    padding: 8px 24px;
  }

  .refund-policy__main {
    padding-top: 12px;
  }
}
</style>
