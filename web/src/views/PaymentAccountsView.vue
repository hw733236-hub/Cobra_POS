<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import type { UploaderFileListItem } from 'vant';
import { showFailToast, showSuccessToast } from 'vant';

import {
  listPaymentAccounts,
  updatePaymentAccount,
  type PayChannel,
  type PaymentAccountDto,
} from '@/api/payment-accounts';
import { uploadImage } from '@/api/uploads';
import { useAuthStore } from '@/stores/auth';

const CHANNEL_LABELS: Record<PayChannel, string> = {
  cash: 'Cash',
  kpay: 'Kpay',
  wave: 'Wave',
  trusty: 'Trusty',
};

const router = useRouter();
const auth = useAuthStore();

const accounts = ref<PaymentAccountDto[]>([]);
const loading = ref(true);

const showEdit = ref(false);
const saving = ref(false);
const editing = ref<PayChannel | null>(null);
const form = ref({ enabled: false, merchantNo: '', qrCodeUrl: '' });
const uploadList = ref<UploaderFileListItem[]>([]);

const isManager = computed(() => auth.role === 'manager');

onMounted(() => {
  void load();
});

async function load(): Promise<void> {
  loading.value = true;
  try {
    accounts.value = await listPaymentAccounts();
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Load failed');
  } finally {
    loading.value = false;
  }
}

function goBack(): void {
  router.back();
}

function openEdit(account: PaymentAccountDto): void {
  if (!isManager.value) {
    return;
  }
  editing.value = account.channel;
  form.value = {
    enabled: account.enabled,
    merchantNo: account.merchantNo ?? '',
    qrCodeUrl: account.qrCodeUrl ?? '',
  };
  uploadList.value = account.qrCodeUrl
    ? [{ url: account.qrCodeUrl, status: 'done' }]
    : [];
  showEdit.value = true;
}

async function onToggle(account: PaymentAccountDto, value: boolean): Promise<void> {
  try {
    await updatePaymentAccount(account.channel, { enabled: value });
    await load();
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Update failed');
  }
}

async function onQrRead(
  item: UploaderFileListItem | UploaderFileListItem[],
): Promise<void> {
  const file = Array.isArray(item) ? item[0] : item;
  if (!file?.file) {
    return;
  }
  file.status = 'uploading';
  file.message = 'Uploading...';
  try {
    const result = await uploadImage(file.file);
    file.status = 'done';
    file.message = '';
    file.url = result.url;
    form.value.qrCodeUrl = result.url;
  } catch (error) {
    file.status = 'failed';
    file.message = 'Failed';
    showFailToast(error instanceof Error ? error.message : 'Upload failed');
  }
}

function onQrDelete(): boolean {
  form.value.qrCodeUrl = '';
  return true;
}

async function onSave(): Promise<void> {
  if (!editing.value) {
    return;
  }
  saving.value = true;
  try {
    await updatePaymentAccount(editing.value, {
      enabled: form.value.enabled,
      merchantNo: form.value.merchantNo.trim(),
      qrCodeUrl: form.value.qrCodeUrl.trim(),
    });
    showEdit.value = false;
    await load();
    showSuccessToast('Payment account saved');
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Save failed');
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="page payment page--narrow">
    <van-nav-bar title="Payment Accounts" left-arrow @click-left="goBack" />

    <van-cell-group inset class="payment__group">
      <van-cell
        v-for="account in accounts"
        :key="account.channel"
        :title="CHANNEL_LABELS[account.channel]"
        :label="
          account.channel === 'cash'
            ? 'Cash payments'
            : account.merchantNo || 'No merchant number'
        "
        :is-link="isManager"
        @click="openEdit(account)"
      >
        <template #value>
          <van-switch
            :model-value="account.enabled"
            :disabled="!isManager"
            size="20"
            @update:model-value="(value) => onToggle(account, Boolean(value))"
            @click.stop
          />
        </template>
      </van-cell>
    </van-cell-group>

    <van-loading v-if="loading" class="payment__loading" />

    <van-popup v-model:show="showEdit" position="bottom" round>
      <div class="edit">
        <div class="edit__title">
          {{ editing ? CHANNEL_LABELS[editing] : '' }} account
        </div>
        <van-cell title="Enabled" center>
          <template #right-icon>
            <van-switch v-model="form.enabled" size="22" />
          </template>
        </van-cell>
        <template v-if="editing !== 'cash'">
          <van-field
            v-model="form.merchantNo"
            label="Merchant"
            placeholder="Merchant number"
          />
          <div class="edit__label">Payment QR code</div>
          <div class="edit__qr">
            <van-uploader
              v-model="uploadList"
              :max-count="1"
              :after-read="onQrRead"
              @delete="onQrDelete"
            />
          </div>
        </template>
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
.payment {
  padding-bottom: calc(16px + var(--cobra-safe-bottom));
}

.payment__group {
  margin-top: 12px;
}

.payment__loading {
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

.edit__label {
  padding: 12px 16px 0;
  font-size: 13px;
  color: var(--cobra-text-muted);
}

.edit__qr {
  padding: 12px 16px 0;
}

.edit__actions {
  display: flex;
  gap: 12px;
  padding: 20px 16px 0;
}
</style>
