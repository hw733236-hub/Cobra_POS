<template>
  <div class="signin">
    <van-nav-bar title="Cobra POS" />
    <div class="signin__body">
      <h1 class="signin__title">Sign In</h1>
      <p class="signin__subtitle">Sign in to start your shift</p>

      <van-form @submit="onSubmit">
        <van-cell-group inset>
          <van-field
            v-model="account"
            name="account"
            label="Account"
            placeholder="8-digit account"
            type="digit"
            maxlength="8"
            :rules="[
              { required: true, message: 'Please enter your account' },
              { pattern: /^\d{8}$/, message: 'Account must be 8 digits' },
            ]"
          />
          <van-field
            v-model="password"
            type="password"
            name="password"
            label="Password"
            placeholder="Password"
            :rules="[{ required: true, message: 'Please enter your password' }]"
          />
        </van-cell-group>

        <div class="signin__remember">
          <van-checkbox v-model="remember" shape="square">
            Remember me
          </van-checkbox>
        </div>

        <div class="signin__actions">
          <van-button
            round
            block
            type="primary"
            native-type="submit"
            :loading="loading"
          >
            Sign In
          </van-button>
        </div>
      </van-form>

      <p class="signin__hint">
        Use the account assigned by your manager. First-time login requires a
        password change.
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { showFailToast, showSuccessToast } from 'vant';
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

async function onSubmit(): Promise<void> {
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
    showFailToast(error instanceof Error ? error.message : 'Sign in failed');
  } finally {
    loading.value = false;
  }
}
</script>

<style scoped>
.signin {
  min-height: 100vh;
  background: var(--app-bg, #f7f8fa);
}

.signin__body {
  padding: 32px 0 24px;
}

.signin__title {
  margin: 0 16px 4px;
  font-size: 24px;
  font-weight: 600;
}

.signin__subtitle {
  margin: 0 16px 24px;
  color: #969799;
  font-size: 14px;
}

.signin__remember {
  margin: 16px 16px 0;
}

.signin__actions {
  margin: 16px;
}

.signin__hint {
  margin: 24px 16px 0;
  color: #969799;
  font-size: 12px;
  line-height: 1.6;
}
</style>
