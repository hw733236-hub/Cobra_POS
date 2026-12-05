<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import type { UploaderFileListItem } from 'vant';
import { showFailToast, showSuccessToast } from '@/utils/feedback';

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

const CHANNEL_ICONS: Record<PayChannel, string> = {
  cash: 'payments',
  kpay: 'qr_code_2',
  wave: 'waves',
  trusty: 'verified_user',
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

// Payment accounts 只有唯一的 Super Admin 可以修改
const isManager = computed(() => auth.isSuperAdmin);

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
    <header class="payment__appbar">
      <button
        type="button"
        class="m3-icon-btn"
        aria-label="Back"
        @click="goBack"
      >
        <span class="md-icon">arrow_back</span>
      </button>
      <div class="payment__appbar-title">
        <h1>Payment accounts</h1>
        <span>{{ accounts.filter((item) => item.enabled).length }} active channel(s)</span>
      </div>
    </header>

    <main class="payment__main">
      <div class="payment__intro">
        <span class="md-icon payment__intro-icon">account_balance_wallet</span>
        <div>
          <div class="payment__intro-title">Accept payments</div>
          <p class="md-support">
            Turn channels on for checkout and keep merchant details and QR
            codes up to date.
          </p>
        </div>
      </div>

      <div v-if="accounts.length" class="payment__list">
        <button
          v-for="account in accounts"
          :key="account.channel"
          type="button"
          class="payment__card"
          :class="{ 'payment__card--off': !account.enabled }"
          @click="openEdit(account)"
        >
          <span class="payment__card-icon md-icon">
            {{ CHANNEL_ICONS[account.channel] }}
          </span>
          <span class="payment__card-body">
            <span class="payment__card-name">
              {{ CHANNEL_LABELS[account.channel] }}
            </span>
            <span class="payment__card-support">
              {{
                account.channel === 'cash'
                  ? 'Cash payments · no QR required'
                  : account.merchantNo || 'No merchant number'
              }}
            </span>
            <span
              class="payment__card-status"
              :class="{ 'payment__card-status--off': !account.enabled }"
            >
              {{ account.enabled ? 'Active' : 'Disabled' }}
            </span>
          </span>
          <span class="payment__card-actions">
            <van-switch
              :model-value="account.enabled"
              :disabled="!isManager"
              size="20"
              @click.stop
              @update:model-value="
                (value) => onToggle(account, Boolean(value))
              "
            />
            <span v-if="isManager" class="md-icon payment__card-chevron"
              >chevron_right</span
            >
          </span>
        </button>
      </div>

      <div v-else-if="!loading" class="payment__empty">
        <span class="md-icon payment__empty-icon">account_balance_wallet</span>
        <h2>No payment accounts</h2>
        <p class="md-support">Contact support to configure payment channels.</p>
      </div>
    </main>

    <van-popup v-model:show="showEdit" position="bottom" round>
      <div class="edit" v-sheet-drag="() => (showEdit = false)">
        <span class="edit__handle" />
        <div class="edit__title">
          {{ editing ? CHANNEL_LABELS[editing] : '' }} account
        </div>

        <label class="edit__enabled">
          <span class="edit__enabled-body">
            <span class="edit__enabled-title">Enabled</span>
            <span class="edit__enabled-support"
              >Show this channel at checkout</span
            >
          </span>
          <van-switch v-model="form.enabled" size="22" />
        </label>

        <template v-if="editing !== 'cash'">
          <label class="m3-field edit__field">
            <span class="m3-field__icon material-symbols-rounded">store</span>
            <span class="m3-field__body">
              <span class="m3-field__label">Merchant number</span>
              <input
                v-model="form.merchantNo"
                class="m3-field__input"
                type="text"
                placeholder="Merchant number"
              />
            </span>
          </label>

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
            {{ saving ? 'Saving…' : 'Save account' }}
          </button>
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
  font-size: 1rem;
  font-weight: 600;
  text-align: center;
}

.edit__label {
  padding: 12px 16px 0;
  font-size: 0.8125rem;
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

<style scoped>
.payment {
  padding-bottom: calc(32px + var(--cobra-safe-bottom));
  background: var(--md-surface);
}

.payment__appbar {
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

.payment__appbar-title {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.payment__appbar-title h1 {
  margin: 0;
  font-size: 1.375rem;
  line-height: 1.75rem;
  font-weight: 500;
}

.payment__appbar-title span {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.payment__main {
  width: 100%;
  max-width: 680px;
  margin: 0 auto;
  padding: 8px 16px 24px;
}

.payment__intro {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  padding: 16px;
  border-radius: var(--md-shape-xl);
  background: var(--md-secondary-container);
  color: var(--md-on-secondary-container);
}

.payment__intro-icon {
  flex: 0 0 auto;
  width: 42px;
  height: 42px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--md-shape-full);
  background: rgba(255, 255, 255, 0.3);
  font-size: 22px;
}

.payment__intro-title {
  font-size: 1rem;
  font-weight: 600;
}

.payment__intro .md-support {
  margin: 2px 0 0;
  color: inherit;
  opacity: 0.8;
}

.payment__list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 16px;
}

.payment__card {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 16px;
  border: 0;
  border-radius: var(--md-shape-xl);
  background: var(--md-surface-container-low);
  color: var(--md-on-surface);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color var(--md-duration-short) var(--md-ease-standard);
}

.payment__card:hover {
  background: var(--md-surface-container);
}

.payment__card--off {
  opacity: 0.72;
}

.payment__card-icon {
  flex: 0 0 auto;
  width: 46px;
  height: 46px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--md-shape-full);
  background: var(--md-primary-container);
  color: var(--md-on-primary-container);
  font-size: 24px;
}

.payment__card-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.payment__card-name {
  font-size: 1rem;
  font-weight: 600;
}

.payment__card-support {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.payment__card-status {
  align-self: flex-start;
  margin-top: 4px;
  padding: 1px 8px;
  border-radius: var(--md-shape-full);
  background: var(--md-tertiary-container);
  color: var(--md-on-tertiary-container);
  font-size: 0.625rem;
  font-weight: 600;
  text-transform: uppercase;
}

.payment__card-status--off {
  background: var(--md-surface-container-highest);
  color: var(--md-on-surface-variant);
}

.payment__card-actions {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 4px;
}

.payment__card-chevron {
  color: var(--md-outline);
  font-size: 1.25rem;
}

.payment__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 56px 24px;
  text-align: center;
}

.payment__empty-icon {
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

.payment__empty h2 {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 500;
}

.payment__empty .md-support {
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

.edit__enabled {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 64px;
  padding: 10px 16px;
  border-radius: var(--md-shape-lg);
  background: var(--md-surface-container-low);
}

.edit__enabled-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.edit__enabled-title {
  font-size: 0.9375rem;
  font-weight: 500;
}

.edit__enabled-support {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.edit__field {
  margin: 10px 0 0;
  padding: 0 16px;
  min-height: 56px;
}

.edit__label {
  margin-top: 16px;
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.edit__qr {
  margin-top: 8px;
  padding: 12px;
  border-radius: var(--md-shape-lg);
  background: var(--md-surface-container-low);
}

.edit__actions {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 24px 0 0;
}

@media (min-width: 1024px) {
  .payment__appbar {
    padding: 8px 24px;
  }

  .edit {
    max-width: 560px;
    margin: 0 auto;
  }
}
</style>


