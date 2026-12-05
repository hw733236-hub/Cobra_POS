<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { showToast } from 'vant';
import { showFailToast, showSuccessToast } from '@/utils/feedback';

import { getStore, updateStore, type StoreDto } from '@/api/store';
import { useAuthStore } from '@/stores/auth';

const router = useRouter();
const auth = useAuthStore();

const store = ref<StoreDto | null>(null);
const loading = ref(true);
const showEdit = ref(false);
const saving = ref(false);

const form = ref({
  name: '',
  address: '',
  phone: '',
  businessHours: '',
  code: '',
});

const isManager = computed(() => auth.role === 'manager');

onMounted(() => {
  void load();
});

async function load(): Promise<void> {
  loading.value = true;
  try {
    store.value = await getStore();
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Load failed');
  } finally {
    loading.value = false;
  }
}

function goBack(): void {
  router.back();
}

function openEdit(): void {
  if (!store.value) {
    return;
  }
  form.value = {
    name: store.value.name,
    address: store.value.address ?? '',
    phone: store.value.phone ?? '',
    businessHours: store.value.businessHours ?? '',
    code: store.value.code ?? '',
  };
  showEdit.value = true;
}

async function onSave(): Promise<void> {
  if (!form.value.name.trim()) {
    showFailToast('Please enter the store name');
    return;
  }
  saving.value = true;
  try {
    store.value = await updateStore({
      name: form.value.name.trim(),
      address: form.value.address.trim(),
      phone: form.value.phone.trim(),
      businessHours: form.value.businessHours.trim(),
      code: form.value.code.trim(),
    });
    showEdit.value = false;
    showSuccessToast('Store information saved');
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Save failed');
  } finally {
    saving.value = false;
  }
}

async function copyAddress(): Promise<void> {
  const address = store.value?.address;
  if (!address) {
    showToast('No address');
    return;
  }
  try {
    await navigator.clipboard.writeText(address);
    showSuccessToast('Address copied');
  } catch {
    showFailToast('Copy failed');
  }
}
</script>

<template>
  <div class="page store page--narrow">
    <header class="store__appbar">
      <button
        type="button"
        class="m3-icon-btn"
        aria-label="Back"
        @click="goBack"
      >
        <span class="md-icon">arrow_back</span>
      </button>
      <div class="store__appbar-title">
        <h1>Store information</h1>
        <span>{{ store?.code || 'Main store' }}</span>
      </div>
      <button
        v-if="isManager && store"
        type="button"
        class="m3-icon-btn"
        aria-label="Edit store information"
        @click="openEdit"
      >
        <span class="md-icon">edit</span>
      </button>
    </header>

    <main v-if="store" class="store__main">
      <section class="store__hero">
        <span class="store__hero-icon md-icon">storefront</span>
        <h2>{{ store.name }}</h2>
        <span class="store__hero-code">{{ store.code || 'No store code' }}</span>
      </section>

      <section class="store__card">
        <div class="store__row">
          <span class="store__row-icon md-icon">location_on</span>
          <span class="store__row-body">
            <span class="store__row-label">Address</span>
            <span class="store__row-value">{{ store.address || '—' }}</span>
          </span>
          <button
            v-if="store.address"
            type="button"
            class="m3-icon-btn store__row-action"
            aria-label="Copy address"
            @click="copyAddress"
          >
            <span class="md-icon md-icon--sm">content_copy</span>
          </button>
        </div>

        <div class="store__row">
          <span class="store__row-icon md-icon">call</span>
          <span class="store__row-body">
            <span class="store__row-label">Phone</span>
            <span class="store__row-value">{{ store.phone || '—' }}</span>
          </span>
        </div>

        <div class="store__row">
          <span class="store__row-icon md-icon">schedule</span>
          <span class="store__row-body">
            <span class="store__row-label">Business hours</span>
            <span class="store__row-value">{{ store.businessHours || '—' }}</span>
          </span>
        </div>

        <div class="store__row">
          <span class="store__row-icon md-icon">qr_code_2</span>
          <span class="store__row-body">
            <span class="store__row-label">Store code</span>
            <span class="store__row-value store__row-value--mono">
              {{ store.code || '—' }}
            </span>
          </span>
        </div>
      </section>

      <div v-if="isManager" class="store__actions">
        <button
          type="button"
          class="m3-btn m3-btn--filled m3-btn--block"
          @click="openEdit"
        >
          <span class="md-icon">edit</span>
          Edit store information
        </button>
      </div>
    </main>

    <div v-else-if="loading" class="store__loading">
      <span class="md-icon store__loading-icon">storefront</span>
      <p class="md-support">Loading store…</p>
    </div>

    <div v-else class="store__empty">
      <span class="md-icon store__empty-icon">storefront</span>
      <h2>Store not found</h2>
      <p class="md-support">Ask a manager to set up the store profile.</p>
    </div>

    <van-popup v-model:show="showEdit" position="bottom" round>
      <div class="edit" v-sheet-drag="() => (showEdit = false)">
        <span class="edit__handle" />
        <div class="edit__title">Edit store information</div>

        <div class="edit__fields">
          <label class="m3-field edit__field">
            <span class="m3-field__icon material-symbols-rounded">store</span>
            <span class="m3-field__body">
              <span class="m3-field__label">Store name</span>
              <input
                v-model="form.name"
                class="m3-field__input"
                type="text"
                placeholder="Store name"
              />
            </span>
          </label>

          <label class="m3-field edit__field">
            <span class="m3-field__icon material-symbols-rounded"
              >location_on</span
            >
            <span class="m3-field__body">
              <span class="m3-field__label">Address</span>
              <input
                v-model="form.address"
                class="m3-field__input"
                type="text"
                placeholder="Store address"
              />
            </span>
          </label>

          <label class="m3-field edit__field">
            <span class="m3-field__icon material-symbols-rounded">call</span>
            <span class="m3-field__body">
              <span class="m3-field__label">Phone</span>
              <input
                v-model="form.phone"
                class="m3-field__input"
                type="tel"
                placeholder="Contact phone"
              />
            </span>
          </label>

          <label class="m3-field edit__field">
            <span class="m3-field__icon material-symbols-rounded">schedule</span>
            <span class="m3-field__body">
              <span class="m3-field__label">Business hours</span>
              <input
                v-model="form.businessHours"
                class="m3-field__input"
                type="text"
                placeholder="e.g. Mon-Sun 08:00-22:00"
              />
            </span>
          </label>

          <label class="m3-field edit__field">
            <span class="m3-field__icon material-symbols-rounded">qr_code_2</span>
            <span class="m3-field__body">
              <span class="m3-field__label">Store code</span>
              <input
                v-model="form.code"
                class="m3-field__input"
                type="text"
                placeholder="Store code"
              />
            </span>
          </label>
        </div>

        <div class="edit__actions">
          <button
            type="button"
            class="m3-btn m3-btn--outlined m3-btn--block"
            @click="showEdit = false"
          >
            Cancel
          </button>
          <button
            type="button"
            class="m3-btn m3-btn--filled m3-btn--block"
            :disabled="saving"
            @click="onSave"
          >
            {{ saving ? 'Saving…' : 'Save changes' }}
          </button>
        </div>
      </div>
    </van-popup>
  </div>
</template>

<style scoped>
.store {
  padding-bottom: calc(16px + var(--cobra-safe-bottom));
}

.store__group {
  margin-top: 12px;
}

.nav-action {
  color: var(--cobra-primary);
  font-size: 0.875rem;
}

.store__address {
  margin-right: 8px;
}

.store__copy {
  vertical-align: middle;
}

.store__loading {
  display: flex;
  justify-content: center;
  padding: 48px 0;
}

.edit {
  padding: 20px 0 24px;
}

.edit__title {
  margin-bottom: 8px;
  font-size: 1rem;
  font-weight: 600;
  text-align: center;
}

.edit__actions {
  display: flex;
  gap: 12px;
  padding: 20px 16px 0;
}
</style>

<style scoped>
.store {
  padding-bottom: calc(32px + var(--cobra-safe-bottom));
  background: var(--md-surface);
}

.store__appbar {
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

.store__appbar-title {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.store__appbar-title h1 {
  margin: 0;
  font-size: 1.375rem;
  line-height: 1.75rem;
  font-weight: 500;
}

.store__appbar-title span {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.store__main {
  width: 100%;
  max-width: 680px;
  margin: 0 auto;
  padding: 8px 16px 24px;
}

.store__hero {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 28px 20px 24px;
  border-radius: var(--md-shape-xl);
  background: var(--md-primary-container);
  color: var(--md-on-primary-container);
  text-align: center;
}

.store__hero-icon {
  width: 64px;
  height: 64px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--md-shape-full);
  background: rgba(255, 255, 255, 0.24);
  font-size: 34px;
  margin-bottom: 8px;
}

.store__hero h2 {
  margin: 0;
  font-size: 1.5rem;
  line-height: 1.875rem;
  font-weight: 600;
}

.store__hero-code {
  font-size: 0.75rem;
  font-weight: 500;
  letter-spacing: 0.4px;
  text-transform: uppercase;
  opacity: 0.8;
}

.store__card {
  margin-top: 16px;
  padding: 4px 16px;
  border-radius: var(--md-shape-xl);
  background: var(--md-surface-container-low);
}

.store__row {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 0;
}

.store__row + .store__row {
  border-top: 1px solid var(--md-outline-variant);
}

.store__row-icon {
  flex: 0 0 auto;
  width: 38px;
  height: 38px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--md-shape-full);
  background: var(--md-surface-container-high);
  color: var(--md-on-surface-variant);
  font-size: 20px;
}

.store__row-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.store__row-label {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.store__row-value {
  color: var(--md-on-surface);
  font-size: 0.9375rem;
  font-weight: 500;
  overflow-wrap: anywhere;
}

.store__row-value--mono {
  font-family: ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace;
  font-size: 0.8125rem;
}

.store__row-action {
  flex: 0 0 auto;
  width: 40px;
  height: 40px;
  color: var(--md-primary);
}

.store__actions {
  margin-top: 28px;
}

.store__loading,
.store__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 64px 24px;
  text-align: center;
}

.store__loading-icon,
.store__empty-icon {
  width: 88px;
  height: 88px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--md-shape-full);
  background: var(--md-primary-container);
  color: var(--md-on-primary-container);
  font-size: 42px;
  margin-bottom: 8px;
}

.store__loading .md-support,
.store__empty .md-support {
  margin: 0;
}

.edit {
  padding: 0 20px calc(24px + var(--cobra-safe-bottom));
}

.edit__handle {
  display: block;
  width: 32px;
  height: 4px;
  margin: 8px auto 12px;
  border-radius: 4px;
  background: var(--md-outline);
  opacity: 0.5;
}

.edit__title {
  margin-bottom: 16px;
  font-size: 1.375rem;
  font-weight: 500;
  text-align: left;
}

.edit__fields {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.edit__field {
  margin: 0;
  padding: 0 16px;
  min-height: 56px;
}

.edit__actions {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 24px 0 0;
}

@media (min-width: 1024px) {
  .store__appbar {
    padding: 8px 24px;
  }

  .edit {
    max-width: 560px;
    margin: 0 auto;
  }
}
</style>
