<template>
  <div class="page page--narrow">
    <van-nav-bar title="Change Password" />
    <div class="page__body">
      <van-notice-bar
        wrapable
        :scrollable="false"
        text="For security, please change the initial password before using the register."
      />

      <van-form @submit="onSubmit">
        <van-cell-group inset>
          <van-field
            v-model="oldPassword"
            type="password"
            label="Current"
            placeholder="Current password"
            :rules="[{ required: true, message: 'Enter current password' }]"
          />
          <van-field
            v-model="newPassword"
            type="password"
            label="New"
            placeholder="8-20 chars, letters and digits"
            :rules="newPasswordRules"
          />
          <van-field
            v-model="confirmPassword"
            type="password"
            label="Confirm"
            placeholder="Repeat the new password"
            :rules="confirmRules"
          />
        </van-cell-group>

        <div class="page__actions">
          <van-button
            round
            block
            type="primary"
            native-type="submit"
            :loading="loading"
          >
            Confirm
          </van-button>
          <van-button
            round
            block
            plain
            type="default"
            :disabled="loading"
            @click="onSignOut"
          >
            Sign out
          </van-button>
        </div>
      </van-form>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { showFailToast, showSuccessToast } from 'vant';
import { useAuthStore } from '@/stores/auth';

const NEW_PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d!@#$%^&*._-]{8,20}$/;

const auth = useAuthStore();
const router = useRouter();

const oldPassword = ref('');
const newPassword = ref('');
const confirmPassword = ref('');
const loading = ref(false);

const newPasswordRules = [
  { required: true, message: 'Enter the new password' },
  {
    validator: (value: string) =>
      NEW_PASSWORD_RULE.test(value) ||
      '8-20 chars, must include letters and digits',
  },
];

const confirmRules = [
  { required: true, message: 'Repeat the new password' },
  {
    validator: (value: string) =>
      value === newPassword.value || 'The two passwords do not match',
  },
];

async function onSubmit(): Promise<void> {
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
  auth.clear();
  await router.replace({ name: 'login' });
}
</script>
