<template>
  <div class="signin">
    <main class="signin__shell">
      <div class="signin__brand">
        <span class="signin__brand-icon">
          <BrandLogo img-class="signin__brand-mark" :size="48" />
        </span>
        <span class="signin__brand-name">Cobra POS</span>
      </div>

      <p class="signin__eyebrow">Staff access</p>

      <form class="signin__form" novalidate @submit.prevent="onSubmit">
        <label
          class="m3-field signin__field"
          :class="{ 'm3-field--error': errors.account }"
        >
          <span class="m3-field__icon material-symbols-rounded">badge</span>
          <span class="m3-field__body">
            <span class="m3-field__label">Staff ID</span>
            <input
              v-model.trim="account"
              class="m3-field__input signin__staff-id"
              type="text"
              inputmode="numeric"
              autocomplete="username"
              maxlength="8"
              placeholder="8 digits"
            />
          </span>
        </label>
        <p v-if="errors.account" class="signin__error">{{ errors.account }}</p>

        <label
          class="m3-field signin__field"
          :class="{ 'm3-field--error': errors.password }"
        >
          <span class="m3-field__icon material-symbols-rounded">lock</span>
          <span class="m3-field__body">
            <span class="m3-field__label">Password</span>
            <input
              v-model="password"
              class="m3-field__input"
              :type="showPassword ? 'text' : 'password'"
              autocomplete="current-password"
            />
          </span>
          <button
            type="button"
            class="m3-icon-btn signin__reveal"
            :aria-label="showPassword ? 'Hide password' : 'Show password'"
            @click="showPassword = !showPassword"
          >
            <span class="md-icon md-icon--sm">visibility</span>
          </button>
        </label>
        <p v-if="errors.password" class="signin__error">{{ errors.password }}</p>

        <label class="signin__remember">
          <input
            v-model="remember"
            type="checkbox"
            class="signin__checkbox"
            @change="onRememberChange"
          />
          <span>Remember me</span>
        </label>
        <p class="signin__remember-hint">
          Saves your staff ID on this device. Your password is never saved — you
          enter it every time.
        </p>

        <button
          type="submit"
          class="m3-btn m3-btn--filled m3-btn--block signin__submit"
          :disabled="loading"
        >
          <span v-if="loading">Signing in…</span>
          <span v-else>Sign in</span>
        </button>
      </form>

      <button type="button" class="signin__forgot" @click="onForgot">
        Forgot password? Ask your manager
      </button>

      <div class="signin__footer">
        <span class="material-symbols-rounded signin__footer-icon">storefront</span>
        <span>Use the staff ID issued by your manager. First sign-in asks you to choose a new password.</span>
      </div>
    </main>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { showConfirmDialog, showDialog, showFailToast, showSuccessToast } from '@/utils/feedback';
import { HttpError } from '@/api/http';
import BrandLogo from '@/components/BrandLogo.vue';
import { useAuthStore } from '@/stores/auth';
import { useOfflineStore } from '@/stores/offline';
import {
  clearRememberedAccount,
  loadRememberedAccount,
  saveRememberedAccount,
} from '@/utils/rememberedAccount';

const auth = useAuthStore();
const offline = useOfflineStore();
const router = useRouter();
const route = useRoute();

const rememberedAccount = loadRememberedAccount();
const account = ref(rememberedAccount);
const password = ref('');
// 「Remember me」= 记住工号 + 保持登录态；密码始终需要重新输入
const remember = ref(true);
const loading = ref(false);
const showPassword = ref(false);
const errors = reactive({ account: '', password: '' });

function onRememberChange(): void {
  if (!remember.value) {
    clearRememberedAccount();
  }
}

async function onSubmit(): Promise<void> {
  errors.account = '';
  errors.password = '';
  if (!/^\d{8}$/.test(account.value)) {
    errors.account = 'Enter your 8-digit staff ID.';
  }
  if (!password.value) {
    errors.password = 'Enter your password.';
  }
  if (errors.account || errors.password) {
    return;
  }
  await submit(false);
}

async function submit(takeOver: boolean): Promise<void> {
  loading.value = true;
  try {
    const user = await auth.login(
      account.value,
      password.value,
      remember.value,
      takeOver,
    );
    if (remember.value) {
      saveRememberedAccount(account.value);
    } else {
      clearRememberedAccount();
    }
    password.value = '';
    void offline.syncNow();
    showSuccessToast('Signed in');
    if (user.mustChangePassword) {
      await router.replace({ name: 'change-password' });
      return;
    }
    const redirect =
      typeof route.query.redirect === 'string'
        ? route.query.redirect
        : '/pos';
    await router.replace(redirect);
  } catch (error) {
    if (error instanceof HttpError && error.status === 409) {
      loading.value = false;
      // 只有超级管理员能接管被占用的会话，服务端会再校验一次
      let takeOver = false;
      try {
        await showConfirmDialog({
          title: 'Already signed in',
          message: `${error.message}\n\nSuper Admin can sign in here and end the other session.`,
          confirmButtonText: 'Take over',
          cancelButtonText: 'Cancel',
        });
        takeOver = true;
      } catch {
        takeOver = false;
      }
      if (takeOver) {
        await submit(true);
      }
      return;
    }
    showFailToast(error instanceof Error ? error.message : 'Sign in failed');
  } finally {
    loading.value = false;
  }
}

function onForgot(): void {
  void showDialog({
    title: 'Password reset',
    message:
      'Ask your manager to reset it from Staff settings. Sign in with the temporary password, then choose a new one.',
    confirmButtonText: 'Got it',
  });
}
</script>

<style scoped>
.signin {
  min-height: 100vh;
  min-height: 100dvh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 32px 16px calc(32px + var(--cobra-safe-bottom));
  background: var(--md-surface);
}

.signin__shell {
  width: 100%;
  max-width: 412px;
  margin: 0 auto;
  padding: 24px 8px 16px;
  display: flex;
  flex-direction: column;
}

.signin__brand {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 32px;
}

.signin__brand-icon {
  width: 48px;
  height: 48px;
  flex: 0 0 48px;
  display: grid;
  place-items: center;
}

.signin__brand-mark {
  display: block;
  width: 48px;
  height: 48px;
  object-fit: contain;
}

.signin__brand-name {
  font-size: 1.625rem;
  line-height: 2rem;
  font-weight: 600;
  letter-spacing: 0;
  color: var(--md-on-surface);
}

.signin__eyebrow {
  margin: 0 0 24px;
  color: var(--md-on-surface-variant);
  font-size: 0.9375rem;
  line-height: 1.25rem;
  font-weight: 400;
}

.signin__form {
  display: flex;
  flex-direction: column;
}

.signin__field {
  width: 100%;
}

.signin__form .signin__field + .signin__field,
.signin__error + .signin__field {
  margin-top: 16px;
}

.signin__staff-id {
  font-family: ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.04em;
}

.signin__staff-id::placeholder {
  font-family: 'Roboto', system-ui, -apple-system, sans-serif;
  letter-spacing: 0;
}

.signin__error {
  margin: 8px 4px 0;
  color: var(--md-error);
  font-size: 0.75rem;
  line-height: 1rem;
}

.signin__reveal {
  width: 40px;
  height: 40px;
  margin-right: -10px;
  color: var(--md-on-surface-variant);
}

.signin__remember {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  margin: 8px 4px 2px;
  color: var(--md-on-surface);
  font-size: 0.875rem;
  line-height: 1.25rem;
  cursor: pointer;
}

.signin__remember-hint {
  margin: 0 4px 20px 34px;
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
  line-height: 1rem;
}

.signin__checkbox {
  appearance: none;
  -webkit-appearance: none;
  width: 20px;
  height: 20px;
  flex: 0 0 20px;
  display: grid;
  place-items: center;
  margin: 0;
  padding: 0;
  border: 1.5px solid var(--md-outline);
  border-radius: 6px;
  background: var(--md-surface-container-lowest);
  cursor: pointer;
  transition:
    background-color var(--md-duration-short) var(--md-ease-standard),
    border-color var(--md-duration-short) var(--md-ease-standard);
}

.signin__checkbox::after {
  content: '';
  width: 9px;
  height: 5px;
  border-left: 2px solid var(--md-on-primary);
  border-bottom: 2px solid var(--md-on-primary);
  opacity: 0;
  transform: rotate(-45deg) translateY(-1px);
  transition: opacity var(--md-duration-short) var(--md-ease-standard);
}

.signin__checkbox:hover {
  border-color: var(--md-primary);
}

.signin__checkbox:checked {
  border-color: var(--md-primary);
  background: var(--md-primary);
}

.signin__checkbox:checked::after {
  opacity: 1;
}

.signin__checkbox:focus-visible {
  outline: 2px solid var(--md-primary);
  outline-offset: 2px;
}

.signin__submit {
  width: 100%;
  font-weight: 600;
}

.signin__forgot {
  align-self: center;
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  margin-top: 12px;
  padding: 0 4px;
  border: 0;
  border-radius: var(--md-shape-xs);
  background: transparent;
  color: var(--md-on-surface-variant);
  font-family: inherit;
  font-size: 0.875rem;
  line-height: 1.25rem;
  font-weight: 500;
  cursor: pointer;
}

.signin__forgot:hover {
  color: var(--md-primary);
  text-decoration: underline;
  text-underline-offset: 3px;
}

.signin__forgot:focus-visible {
  outline: 2px solid var(--md-primary);
  outline-offset: 3px;
}

.signin__footer {
  display: flex;
  gap: 8px;
  margin-top: 32px;
  padding-top: 16px;
  border-top: 1px solid var(--md-outline-variant);
  color: var(--md-on-surface-variant);
  font-size: 0.8125rem;
  line-height: 1.25rem;
}

.signin__footer-icon {
  flex: 0 0 auto;
  margin-top: 2px;
  font-size: 16px;
}
</style>

