<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { showFailToast, showSuccessToast } from '@/utils/feedback';

import {
  createSupplier,
  listSuppliers,
  updateSupplier,
  type SupplierDto,
} from '@/api/suppliers';
import { useAuthStore } from '@/stores/auth';

const PAGE_SIZE = 100;

const router = useRouter();
const auth = useAuthStore();
const canManageSuppliers = computed(() => auth.can('suppliers'));

const keyword = ref('');
const statusTab = ref<'all' | 'active' | 'inactive'>('all');
const items = ref<SupplierDto[]>([]);
const loading = ref(false);

const selected = ref<SupplierDto | null>(null);
const showActions = ref(false);

const showForm = ref(false);
const editingId = ref<number | null>(null);
const name = ref('');
const contact = ref('');
const phone = ref('');
const address = ref('');
const note = ref('');
const saving = ref(false);

async function load(): Promise<void> {
  loading.value = true;
  try {
    const res = await listSuppliers({
      keyword: keyword.value.trim() || undefined,
      status:
        statusTab.value === 'all' ? undefined : statusTab.value === 'active',
      page: 1,
      pageSize: PAGE_SIZE,
    });
    items.value = res.items;
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Load failed');
  } finally {
    loading.value = false;
  }
}

let searchTimer: ReturnType<typeof setTimeout> | undefined;
watch(keyword, () => {
  if (searchTimer) {
    clearTimeout(searchTimer);
  }
  searchTimer = setTimeout(() => {
    void load();
  }, 350);
});

watch(statusTab, () => {
  void load();
});

onMounted(() => {
  void load();
});

function openActions(item: SupplierDto): void {
  if (!canManageSuppliers.value) {
    return;
  }
  selected.value = item;
  showActions.value = true;
}

function openCreate(): void {
  editingId.value = null;
  name.value = '';
  contact.value = '';
  phone.value = '';
  address.value = '';
  note.value = '';
  showForm.value = true;
}

function openEdit(item: SupplierDto): void {
  editingId.value = item.id;
  name.value = item.name;
  contact.value = item.contact ?? '';
  phone.value = item.phone ?? '';
  address.value = item.address ?? '';
  note.value = item.note ?? '';
  showForm.value = true;
}

function editSelected(): void {
  const item = selected.value;
  if (!item) {
    return;
  }
  showActions.value = false;
  openEdit(item);
}

async function toggleSelected(): Promise<void> {
  const item = selected.value;
  if (!item) {
    return;
  }
  showActions.value = false;
  try {
    await updateSupplier(item.id, { status: !item.status });
    showSuccessToast(item.status ? 'Supplier disabled' : 'Supplier enabled');
    await load();
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Update failed');
  }
}

async function submit(): Promise<void> {
  if (!name.value.trim()) {
    showFailToast('Supplier name is required');
    return;
  }
  saving.value = true;
  try {
    const payload = {
      name: name.value.trim(),
      contact: contact.value.trim(),
      phone: phone.value.trim(),
      address: address.value.trim(),
      note: note.value.trim(),
    };
    if (editingId.value === null) {
      await createSupplier(payload);
      showSuccessToast('Supplier created');
    } else {
      await updateSupplier(editingId.value, payload);
      showSuccessToast('Supplier updated');
    }
    showForm.value = false;
    await load();
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Save failed');
  } finally {
    saving.value = false;
  }
}

function goBack(): void {
  void router.back();
}
</script>

<template>
  <div class="page suppliers page--narrow">
    <header class="suppliers__appbar">
      <button
        type="button"
        class="m3-icon-btn"
        aria-label="Back"
        @click="goBack"
      >
        <span class="md-icon">arrow_back</span>
      </button>
      <div class="suppliers__appbar-title">
        <h1>Suppliers</h1>
        <span>{{ items.length }} vendor(s)</span>
      </div>
      <button
        v-if="canManageSuppliers"
        type="button"
        class="m3-icon-btn"
        aria-label="New supplier"
        @click="openCreate"
      >
        <span class="md-icon">add</span>
      </button>
    </header>

    <main class="suppliers__main">
      <div class="suppliers__search">
        <span class="md-icon suppliers__search-icon">search</span>
        <input
          v-model="keyword"
          type="search"
          class="suppliers__search-input"
          placeholder="Search name, contact or phone"
          aria-label="Search suppliers"
        />
      </div>

      <div class="m3-tabs suppliers__tabs">
        <button
          type="button"
          class="m3-tab"
          :class="{ 'm3-tab--active': statusTab === 'all' }"
          @click="statusTab = 'all'"
        >
          All
        </button>
        <button
          type="button"
          class="m3-tab"
          :class="{ 'm3-tab--active': statusTab === 'active' }"
          @click="statusTab = 'active'"
        >
          Active
        </button>
        <button
          type="button"
          class="m3-tab"
          :class="{ 'm3-tab--active': statusTab === 'inactive' }"
          @click="statusTab = 'inactive'"
        >
          Inactive
        </button>
      </div>

      <div v-if="items.length" class="suppliers__list">
        <button
          v-for="item in items"
          :key="item.id"
          type="button"
          class="supplier"
          :class="{ 'supplier--inactive': !item.status }"
          @click="openActions(item)"
        >
          <span class="supplier__icon md-icon">local_shipping</span>
          <span class="supplier__body">
            <span class="supplier__name-row">
              <span class="supplier__name">{{ item.name }}</span>
              <span v-if="!item.status" class="supplier__off">Inactive</span>
            </span>
            <span class="supplier__contact">
              {{ item.contact || 'No contact' }}
            </span>
            <span class="supplier__phone">{{ item.phone || 'No phone' }}</span>
          </span>
          <span v-if="canManageSuppliers" class="md-icon supplier__chevron"
            >more_horiz</span
          >
        </button>
      </div>

      <div v-if="!loading && items.length === 0" class="suppliers__empty">
        <span class="md-icon suppliers__empty-icon">local_shipping</span>
        <h2>No suppliers</h2>
        <p class="md-support">Add a vendor to create purchase orders.</p>
      </div>
    </main>

    <van-popup v-model:show="showActions" position="bottom" round>
      <div class="m3-action-sheet" v-sheet-drag="() => (showActions = false)">
        <span class="m3-action-sheet__handle" />
        <div class="m3-action-sheet__head">
          <span class="md-icon m3-action-sheet__icon">local_shipping</span>
          <div class="m3-action-sheet__identity">
            <h2>{{ selected?.name }}</h2>
            <p>
              {{ selected?.contact || 'No contact' }} ·
              {{ selected?.phone || 'No phone' }}
            </p>
          </div>
          <button
            type="button"
            class="m3-action-sheet__close"
            aria-label="Close actions"
            @click="showActions = false"
          >
            <span class="md-icon">close</span>
          </button>
        </div>
        <div class="m3-action-sheet__actions">
          <button type="button" class="m3-action-row" @click="editSelected">
            <span class="md-icon m3-action-row__icon">edit</span>
            <span class="m3-action-row__label">Edit supplier</span>
            <span class="md-icon m3-action-row__chevron">chevron_right</span>
          </button>
          <button
            type="button"
            class="m3-action-row"
            :class="{ 'm3-action-row--danger': selected?.status }"
            @click="toggleSelected"
          >
            <span class="md-icon m3-action-row__icon">
              {{ selected?.status ? 'block' : 'check_circle' }}
            </span>
            <span class="m3-action-row__label">
              {{ selected?.status ? 'Disable supplier' : 'Enable supplier' }}
            </span>
            <span class="md-icon m3-action-row__chevron">chevron_right</span>
          </button>
        </div>
        <button
          type="button"
          class="m3-btn m3-btn--outlined m3-btn--block"
          @click="showActions = false"
        >
          Cancel
        </button>
      </div>
    </van-popup>

    <van-popup v-model:show="showForm" position="bottom" round>
      <div class="sheet" v-sheet-drag="() => (showForm = false)">
        <span class="sheet__handle" />
        <div class="sheet__title">
          {{ editingId === null ? 'New supplier' : 'Edit supplier' }}
        </div>
        <div class="sheet__fields">
          <label class="m3-field sheet__field">
            <span class="m3-field__icon material-symbols-rounded"
              >local_shipping</span
            >
            <span class="m3-field__body">
              <span class="m3-field__label">Supplier name</span>
              <input
                v-model="name"
                class="m3-field__input"
                type="text"
                maxlength="80"
                placeholder="Required"
              />
            </span>
          </label>
          <label class="m3-field sheet__field">
            <span class="m3-field__icon material-symbols-rounded">person</span>
            <span class="m3-field__body">
              <span class="m3-field__label">Contact</span>
              <input
                v-model="contact"
                class="m3-field__input"
                type="text"
                maxlength="40"
                placeholder="Contact name"
              />
            </span>
          </label>
          <label class="m3-field sheet__field">
            <span class="m3-field__icon material-symbols-rounded">call</span>
            <span class="m3-field__body">
              <span class="m3-field__label">Phone</span>
              <input
                v-model="phone"
                class="m3-field__input"
                type="tel"
                maxlength="40"
                placeholder="Phone number"
              />
            </span>
          </label>
          <label class="m3-field sheet__field">
            <span class="m3-field__icon material-symbols-rounded"
              >location_on</span
            >
            <span class="m3-field__body">
              <span class="m3-field__label">Address</span>
              <input
                v-model="address"
                class="m3-field__input"
                type="text"
                maxlength="255"
                placeholder="Address"
              />
            </span>
          </label>
          <label class="m3-field sheet__field">
            <span class="m3-field__icon material-symbols-rounded">notes</span>
            <span class="m3-field__body">
              <span class="m3-field__label">Note</span>
              <input
                v-model="note"
                class="m3-field__input"
                type="text"
                maxlength="255"
                placeholder="Optional"
              />
            </span>
          </label>
        </div>
        <div class="sheet__actions">
          <button
            type="button"
            class="m3-btn m3-btn--outlined m3-btn--block"
            @click="showForm = false"
          >
            Cancel
          </button>
          <button
            type="button"
            class="m3-btn m3-btn--filled m3-btn--block"
            :disabled="saving"
            @click="submit"
          >
            {{ saving ? 'Saving…' : 'Save supplier' }}
          </button>
        </div>
      </div>
    </van-popup>
  </div>
</template>

<style scoped>
.suppliers {
  padding-bottom: 24px;
}

.suppliers__list {
  margin-top: 12px;
}

.suppliers__name {
  font-weight: 600;
}

.suppliers__badge {
  margin-left: 8px;
}

.suppliers__sep {
  margin: 0 4px;
}

.sheet {
  padding: 16px 0 24px;
}

.sheet__title {
  padding: 0 16px 12px;
  font-size: 1rem;
  font-weight: 600;
}

.sheet__actions {
  padding: 16px 16px 0;
}
</style>

<style scoped>
.suppliers {
  padding-bottom: calc(32px + var(--cobra-safe-bottom));
  background: var(--md-surface);
}

.suppliers__appbar {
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

.suppliers__appbar-title {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.suppliers__appbar-title h1 {
  margin: 0;
  font-size: 1.375rem;
  line-height: 1.75rem;
  font-weight: 500;
}

.suppliers__appbar-title span {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.suppliers__main {
  width: 100%;
  max-width: 820px;
  margin: 0 auto;
  padding: 8px 16px 24px;
}

.suppliers__search {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 56px;
  padding: 0 16px;
  border-radius: var(--md-shape-full);
  background: var(--md-surface-container-high);
}

.suppliers__search-icon {
  color: var(--md-on-surface-variant);
  font-size: 22px;
}

.suppliers__search-input {
  flex: 1;
  min-width: 0;
  height: 100%;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--md-on-surface);
  font-family: inherit;
  font-size: 0.9375rem;
}

.suppliers__tabs {
  margin: 8px -16px 10px;
  padding: 0 16px;
  background: var(--md-surface);
}

.suppliers__list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.supplier {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 14px 14px 16px;
  border: 0;
  border-radius: var(--md-shape-xl);
  background: var(--md-surface-container-low);
  color: var(--md-on-surface);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}

.supplier:hover {
  background: var(--md-surface-container);
}

.supplier--inactive {
  opacity: 0.72;
}

.supplier__icon {
  flex: 0 0 auto;
  width: 44px;
  height: 44px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--md-shape-full);
  background: var(--md-tertiary-container);
  color: var(--md-on-tertiary-container);
  font-size: 22px;
}

.supplier__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.supplier__name-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.supplier__name {
  font-size: 1rem;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.supplier__off {
  flex: 0 0 auto;
  padding: 1px 7px;
  border-radius: var(--md-shape-full);
  background: var(--md-surface-container-highest);
  color: var(--md-on-surface-variant);
  font-size: 0.625rem;
  font-weight: 600;
  text-transform: uppercase;
}

.supplier__contact {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.supplier__phone {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.supplier__chevron {
  flex: 0 0 auto;
  color: var(--md-outline);
  font-size: 1.125rem;
}

.suppliers__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 56px 24px;
  text-align: center;
}

.suppliers__empty-icon {
  width: 88px;
  height: 88px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--md-shape-full);
  background: var(--md-tertiary-container);
  color: var(--md-on-tertiary-container);
  font-size: 40px;
  margin-bottom: 8px;
}

.suppliers__empty h2 {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 500;
}

.suppliers__empty .md-support {
  margin: 0;
}

.sheet {
  padding: 0 20px calc(24px + var(--cobra-safe-bottom));
  max-height: 86vh;
  overflow-y: auto;
}

.sheet__handle {
  display: block;
  width: 32px;
  height: 4px;
  margin: 8px auto 12px;
  border-radius: 4px;
  background: var(--md-outline);
  opacity: 0.5;
}

.sheet__title {
  font-size: 1.375rem;
  font-weight: 500;
  margin-bottom: 14px;
}

.sheet__fields {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.sheet__field {
  margin: 0;
  padding: 0 16px;
  min-height: 56px;
}

.sheet__actions {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 18px;
}

@media (min-width: 1024px) {
  .suppliers__appbar {
    padding: 8px 24px;
  }

  .suppliers__list {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .sheet {
    max-width: 560px;
    margin: 0 auto;
  }
}
</style>
