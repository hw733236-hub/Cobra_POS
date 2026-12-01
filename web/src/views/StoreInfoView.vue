<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import {
  showFailToast,
  showSuccessToast,
  showToast,
} from 'vant';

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
    <van-nav-bar title="Store Information" left-arrow @click-left="goBack">
      <template v-if="isManager" #right>
        <span class="nav-action" @click="openEdit">Edit</span>
      </template>
    </van-nav-bar>

    <template v-if="store">
      <van-cell-group inset class="store__group">
        <van-cell title="Store name" :value="store.name" />
        <van-cell title="Address">
          <template #value>
            <span class="store__address">{{ store.address || '—' }}</span>
            <van-button
              v-if="store.address"
              size="mini"
              plain
              type="primary"
              class="store__copy"
              @click.stop="copyAddress"
            >
              Copy
            </van-button>
          </template>
        </van-cell>
        <van-cell title="Phone" :value="store.phone || '—'" />
        <van-cell title="Business hours" :value="store.businessHours || '—'" />
        <van-cell title="Store code" :value="store.code || '—'" />
      </van-cell-group>
    </template>

    <van-loading v-else-if="loading" class="store__loading" />

    <van-empty v-else description="Store not found" />

    <van-popup v-model:show="showEdit" position="bottom" round>
      <div class="edit">
        <div class="edit__title">Edit store information</div>
        <van-field v-model="form.name" label="Name" placeholder="Store name" />
        <van-field
          v-model="form.address"
          label="Address"
          type="textarea"
          rows="2"
          autosize
          placeholder="Store address"
        />
        <van-field v-model="form.phone" label="Phone" placeholder="Contact phone" />
        <van-field
          v-model="form.businessHours"
          label="Hours"
          placeholder="e.g. Mon-Sun 08:00-22:00"
        />
        <van-field v-model="form.code" label="Code" placeholder="Store code" />
        <div class="edit__actions">
          <van-button block plain @click="showEdit = false">Cancel</van-button>
          <van-button block type="primary" :loading="saving" @click="onSave">
            Save
          </van-button>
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
  font-size: 14px;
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
  font-size: 16px;
  font-weight: 600;
  text-align: center;
}

.edit__actions {
  display: flex;
  gap: 12px;
  padding: 20px 16px 0;
}
</style>
