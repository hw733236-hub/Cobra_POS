<template>
  <div class="page page--narrow password">
    <header class="m3-appbar">
      <div class="m3-appbar__title">
        Change password
        <div class="m3-appbar__subtitle">Set a password before using the register</div>
      </div>
      <span class="m3-avatar password__avatar">CP</span>
    </header>

    <main class="password__body">
      <section class="password__intro m3-card m3-card--primary">
        <span class="material-symbols-rounded password__intro-icon">lock</span>
        <div>
          <p class="password__intro-title">Secure your shift</p>
          <p class="password__intro-text">
            For security, replace the initial password before opening the register.
          </p>
        </div>
      </section>

      <form class="password__form" novalidate @submit.prevent="onSubmit">
        <label class="m3-field password__field" :class="{ 'm3-field--error': errors.current }">
          <span class="m3-field__icon material-symbols-rounded">lock</span>
          <span class="m3-field__body">
            <span class="m3-field__label">Current password</span>
            <input
              v-model="oldPassword"
              class="m3-field__input"
              type="password"
              autocomplete="current-password"
              placeholder="Current password"
            />
          </span>
        </label>
        <p v-if="errors.current" class="password__error">{{ errors.current }}</p>

        <label class="m3-field password__field" :class="{ 'm3-field--error': errors.next }">
          <span class="m3-field__icon material-symbols-rounded">lock</span>
          <span class="m3-field__body">
            <span class="m3-field__label">New password</span>
            <input
              v-model="newPassword"
              class="m3-field__input"
              type="password"
              autocomplete="new-password"
              placeholder="8–20 chars, letters and digits"
            />
          </span>
        </label>
        <p v-if="errors.next" class="password__error">{{ errors.next }}</p>

        <label class="m3-field password__field" :class="{ 'm3-field--error': errors.confirm }">
          <span class="m3-field__icon material-symbols-rounded">check_circle</span>
          <span class="m3-field__body">
            <span class="m3-field__label">Confirm password</span>
            <input
              v-model="confirmPassword"
              class="m3-field__input"
              type="password"
              autocomplete="new-password"
              placeholder="Repeat the new password"
            />
          </span>
        </label>
        <p v-if="errors.confirm" class="password__error">{{ errors.confirm }}</p>

        <div class="password__actions m3-btn-group">
          <button
            type="button"
            class="m3-btn m3-btn--outlined"
            :disabled="loading"
            @click="onSignOut"
          >
            Sign out
          </button>
          <button type="submit" class="m3-btn m3-btn--filled" :disabled="loading">
            {{ loading ? 'Updating…' : 'Confirm' }}
          </button>
        </div>
      </form>
    </main>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { showFailToast, showSuccessToast } from '@/utils/feedback';
import { useAuthStore } from '@/stores/auth';

const NEW_PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d!@#$%^&*._-]{8,20}$/;

const auth = useAuthStore();
const router = useRouter();

const oldPassword = ref('');
const newPassword = ref('');
const confirmPassword = ref('');
const loading = ref(false);
const errors = reactive({ current: '', next: '', confirm: '' });

async function onSubmit(): Promise<void> {
  errors.current = '';
  errors.next = '';
  errors.confirm = '';
  if (!oldPassword.value) {
    errors.current = 'Enter your current password.';
  }
  if (!NEW_PASSWORD_RULE.test(newPassword.value)) {
    errors.next = 'Use 8–20 letters and digits.';
  }
  if (confirmPassword.value !== newPassword.value) {
    errors.confirm = 'The two passwords do not match.';
  }
  if (errors.current || errors.next || errors.confirm) {
    return;
  }

  loading.value = true;
  try {
    await auth.changePassword(oldPassword.value, newPassword.value);
    showSuccessToast('Password updated');
    await router.replace('/register');
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Update failed');
  } finally {
    loading.value = false;
  }
}

async function onSignOut(): Promise<void> {
  await auth.signOut();
  await router.replace({ name: 'login' });
}
</script>

<style scoped>
.password {
  padding-bottom: calc(24px + var(--cobra-safe-bottom));
}

.password__body {
  width: 100%;
  max-width: 520px;
  margin: 0 auto;
  padding: 20px 16px;
}

.password__avatar {
  font-size: 0.875rem;
  letter-spacing: 0.4px;
}

.password__intro {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  padding: 20px;
  border-radius: var(--md-shape-xl);
}

.password__intro-icon {
  flex: 0 0 auto;
  width: 44px;
  height: 44px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--md-shape-full);
  background: var(--md-primary);
  color: var(--md-on-primary);
  font-size: 22px;
}

.password__intro-title {
  margin: 0;
  font-size: 1.125rem;
  font-weight: 600;
  color: var(--md-on-primary-container);
}

.password__intro-text {
  margin: 4px 0 0;
  font-size: 0.8125rem;
  line-height: 1.1875rem;
  color: var(--md-on-primary-container);
  opacity: 0.86;
}

.password__form {
  margin-top: 24px;
  display: flex;
  flex-direction: column;
}

.password__field + .password__field,
.password__error + .password__field {
  margin-top: 16px;
}

.password__error {
  margin: 6px 4px 0;
  color: var(--md-error);
  font-size: 0.75rem;
}

.password__actions {
  margin-top: 32px;
}
</style>
