<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import type { ActionSheetAction } from 'vant';
import { showFailToast, showSuccessToast } from 'vant';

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
const isManager = computed(() => auth.role === 'manager');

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

const actions = computed<ActionSheetAction[]>(() => {
  if (!selected.value) {
    return [];
  }
  return [
    { name: 'Edit' },
    { name: selected.value.status ? 'Disable' : 'Enable' },
  ];
});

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
  if (!isManager.value) {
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

async function onSelectAction(action: ActionSheetAction): Promise<void> {
  showActions.value = false;
  const item = selected.value;
  if (!item) {
    return;
  }
  if (action.name === 'Edit') {
    openEdit(item);
    return;
  }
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
    <van-nav-bar title="Suppliers" left-arrow @click-left="goBack">
      <template v-if="isManager" #right>
        <span class="nav-action" @click="openCreate">New</span>
      </template>
    </van-nav-bar>

    <van-search
      v-model="keyword"
      placeholder="Search name, contact or phone"
      shape="round"
    />

    <van-tabs v-model:active="statusTab" shrink>
      <van-tab title="All" name="all" />
      <van-tab title="Active" name="active" />
      <van-tab title="Inactive" name="inactive" />
    </van-tabs>

    <van-cell-group inset class="suppliers__list">
      <van-cell
        v-for="item in items"
        :key="item.id"
        :is-link="isManager"
        @click="openActions(item)"
      >
        <template #title>
          <span class="suppliers__name">{{ item.name }}</span>
          <van-tag v-if="!item.status" type="default" class="suppliers__badge">
            Inactive
          </van-tag>
        </template>
        <template #label>
          <span>{{ item.contact || 'No contact' }}</span>
          <span class="suppliers__sep">·</span>
          <span>{{ item.phone || 'No phone' }}</span>
        </template>
      </van-cell>
    </van-cell-group>

    <van-empty v-if="!loading && items.length === 0" description="No suppliers" />

    <van-action-sheet
      v-model:show="showActions"
      :actions="actions"
      :title="selected?.name"
      cancel-text="Cancel"
      @select="onSelectAction"
    />

    <van-popup v-model:show="showForm" position="bottom" round>
      <div class="sheet">
        <div class="sheet__title">
          {{ editingId === null ? 'New supplier' : 'Edit supplier' }}
        </div>
        <van-cell-group inset>
          <van-field
            v-model="name"
            label="Name"
            placeholder="Required"
            maxlength="80"
          />
          <van-field v-model="contact" label="Contact" maxlength="40" />
          <van-field v-model="phone" label="Phone" maxlength="40" />
          <van-field v-model="address" label="Address" maxlength="255" />
          <van-field v-model="note" label="Note" maxlength="255" />
        </van-cell-group>
        <div class="sheet__actions">
          <van-button block round type="primary" :loading="saving" @click="submit">
            Save
          </van-button>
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
  font-size: 16px;
  font-weight: 600;
}

.sheet__actions {
  padding: 16px 16px 0;
}
</style>
