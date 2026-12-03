<template>
  <div class="signin">
    <main class="signin__shell">
      <div class="signin__brand">
        <span class="signin__brand-icon material-symbols-rounded">point_of_sale</span>
        <span class="signin__brand-name">Cobra POS</span>
      </div>

      <p class="signin__eyebrow">Sign In</p>

      <form class="signin__form" novalidate @submit.prevent="onSubmit">
        <label
          class="m3-field signin__field"
          :class="{ 'm3-field--error': errors.account }"
        >
          <span class="m3-field__icon material-symbols-rounded">person</span>
          <span class="m3-field__body">
            <span class="m3-field__label">Account</span>
            <input
              v-model.trim="account"
              class="m3-field__input"
              type="text"
              inputmode="numeric"
              autocomplete="username"
              maxlength="8"
              placeholder="8-digit staff ID"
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
              placeholder="Password"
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
          <input v-model="remember" type="checkbox" class="signin__checkbox" />
          <span>Keep me signed in</span>
        </label>

        <button
          type="submit"
          class="m3-btn m3-btn--filled m3-btn--block signin__submit"
          :disabled="loading"
        >
          <span v-if="loading">Signing in…</span>
          <template v-else>
            <span class="material-symbols-rounded signin__submit-icon">login</span>
            Sign in
          </template>
        </button>
      </form>

      <button type="button" class="signin__forgot" @click="onForgot">
        Forgot Password? Ask Manager
      </button>

      <div class="signin__footer">
        <span class="material-symbols-rounded signin__footer-icon">storefront</span>
        <span>Use the account assigned by your manager. First-time login requires a password change.</span>
      </div>
    </main>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { showDialog, showFailToast, showSuccessToast } from 'vant';
import { HttpError } from '@/api/http';
import { useAuthStore } from '@/stores/auth';
import { useOfflineStore } from '@/stores/offline';

const auth = useAuthStore();
const offline = useOfflineStore();
const router = useRouter();
const route = useRoute();

const account = ref('');
const password = ref('');
const remember = ref(true);
const loading = ref(false);
const showPassword = ref(false);
const errors = reactive({ account: '', password: '' });

async function onSubmit(): Promise<void> {
  errors.account = '';
  errors.password = '';
  if (!/^\d{8}$/.test(account.value)) {
    errors.account = 'Enter the 8-digit staff ID.';
  }
  if (!password.value) {
    errors.password = 'Enter your password.';
  }
  if (errors.account || errors.password) {
    return;
  }

  loading.value = true;
  try {
    const user = await auth.login(account.value, password.value, remember.value);
    void offline.syncNow();
    showSuccessToast('Signed in');
    if (user.mustChangePassword) {
      await router.replace({ name: 'change-password' });
      return;
    }
    const redirect =
      typeof route.query.redirect === 'string'
        ? route.query.redirect
        : '/register';
    await router.replace(redirect);
  } catch (error) {
    if (error instanceof HttpError && error.status === 409) {
      loading.value = false;
      await showDialog({
        title: 'Already signed in',
        message: error.message,
        confirmButtonText: 'Got it',
      });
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
      'Ask your manager to reset the password from Staff settings. You can then sign in with the temporary password and choose a new one.',
    confirmButtonText: 'Got it',
  });
}
</script>

<style scoped>
.signin {
  min-height: 100vh;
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
  gap: 12px;
  margin-bottom: 36px;
}

.signin__brand-icon {
  width: 52px;
  height: 52px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--md-shape-lg);
  background: var(--md-primary-container);
  color: var(--md-on-primary-container);
  font-size: 28px;
}

.signin__brand-name {
  font-size: 32px;
  line-height: 40px;
  font-weight: 700;
  letter-spacing: -0.5px;
  color: var(--md-on-surface);
}

.signin__eyebrow {
  margin: 0 0 28px;
  color: var(--md-on-surface-variant);
  font-size: 16px;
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

.signin__error {
  margin: 6px 4px 0;
  color: var(--md-error);
  font-size: 12px;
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
  margin: 20px 4px 28px;
  color: var(--md-on-surface);
  font-size: 14px;
  cursor: pointer;
}

.signin__checkbox {
  width: 18px;
  height: 18px;
  margin: 0;
  accent-color: var(--md-primary);
}

.signin__submit {
  width: 100%;
}

.signin__submit-icon {
  font-size: 20px;
}

.signin__forgot {
  align-self: center;
  margin-top: 20px;
  padding: 8px 12px;
  border: 0;
  border-radius: var(--md-shape-full);
  background: transparent;
  color: var(--md-primary);
  font-family: inherit;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}

.signin__forgot:hover {
  background: var(--md-surface-container);
}

.signin__footer {
  display: flex;
  gap: 8px;
  margin-top: 40px;
  padding-top: 20px;
  border-top: 1px solid var(--md-outline-variant);
  color: var(--md-on-surface-variant);
  font-size: 12px;
  line-height: 18px;
}

.signin__footer-icon {
  flex: 0 0 auto;
  font-size: 16px;
  margin-top: 1px;
}
</style>
