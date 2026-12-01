<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import type { ActionSheetAction } from 'vant';
import {
  showConfirmDialog,
  showDialog,
  showFailToast,
  showSuccessToast,
} from 'vant';

import {
  createUser,
  listUsers,
  resetUserPassword,
  updateUser,
  type UserDto,
} from '@/api/users';
import { useAuthStore } from '@/stores/auth';

const router = useRouter();
const auth = useAuthStore();

const users = ref<UserDto[]>([]);
const loading = ref(true);
const showAdd = ref(false);
const newName = ref('');
const saving = ref(false);

const showActions = ref(false);
const activeUser = ref<UserDto | null>(null);

const isManager = computed(() => auth.role === 'manager');

const actions = computed<ActionSheetAction[]>(() => {
  if (!activeUser.value) {
    return [];
  }
  return [
    { name: 'Reset password' },
    {
      name:
        activeUser.value.status === 'active' ? 'Disable account' : 'Enable account',
    },
  ];
});

onMounted(() => {
  if (isManager.value) {
    void load();
  } else {
    loading.value = false;
  }
});

async function load(): Promise<void> {
  loading.value = true;
  try {
    users.value = await listUsers();
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Load failed');
  } finally {
    loading.value = false;
  }
}

function goBack(): void {
  router.back();
}

function roleLabel(user: UserDto): string {
  return user.role === 'manager' ? 'Manager' : 'Staff';
}

function formatDateTime(iso: string | null): string {
  if (!iso) {
    return 'Never';
  }
  const d = new Date(iso);
  const pad = (v: number) => v.toString().padStart(2, '0');
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}`
  );
}

function openAdd(): void {
  newName.value = '';
  showAdd.value = true;
}

async function onAdd(): Promise<void> {
  if (!newName.value.trim()) {
    showFailToast('Please enter a name');
    return;
  }
  saving.value = true;
  try {
    const created = await createUser(newName.value.trim());
    showAdd.value = false;
    await load();
    showDialog({
      title: 'Staff created',
      message: `Account: ${created.account}\nInitial password: ${created.initialPassword}`,
    });
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Create failed');
  } finally {
    saving.value = false;
  }
}

function openActions(user: UserDto): void {
  if (user.role === 'manager') {
    return;
  }
  activeUser.value = user;
  showActions.value = true;
}

async function onSelectAction(action: ActionSheetAction): Promise<void> {
  const user = activeUser.value;
  showActions.value = false;
  if (!user) {
    return;
  }
  if (action.name === 'Reset password') {
    await onReset(user);
    return;
  }
  await onToggleStatus(user);
}

async function onReset(user: UserDto): Promise<void> {
  try {
    await showConfirmDialog({
      title: 'Reset password',
      message: `Reset password for ${user.name}?`,
    });
  } catch {
    return;
  }
  try {
    const result = await resetUserPassword(user.id);
    await load();
    showDialog({
      title: 'Password reset',
      message: `Initial password: ${result.initialPassword}`,
    });
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Reset failed');
  }
}

async function onToggleStatus(user: UserDto): Promise<void> {
  const next = user.status === 'active' ? 'disabled' : 'active';
  try {
    await showConfirmDialog({
      title: next === 'disabled' ? 'Disable account' : 'Enable account',
      message: `${next === 'disabled' ? 'Disable' : 'Enable'} ${user.name}?`,
    });
  } catch {
    return;
  }
  try {
    await updateUser(user.id, { status: next });
    await load();
    showSuccessToast(next === 'disabled' ? 'Account disabled' : 'Account enabled');
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Update failed');
  }
}
</script>

<template>
  <div class="page staff page--narrow">
    <van-nav-bar title="Staff" left-arrow @click-left="goBack" />

    <template v-if="isManager">
      <van-cell-group inset class="staff__group">
        <van-cell
          v-for="user in users"
          :key="user.id"
          :title="user.name"
          :label="`${user.account} · ${roleLabel(user)} · Last login ${formatDateTime(user.lastLoginAt)}`"
          :is-link="user.role !== 'manager'"
          @click="openActions(user)"
        >
          <template #value>
            <van-tag :type="user.status === 'active' ? 'success' : 'default'">
              {{ user.status === 'active' ? 'Active' : 'Disabled' }}
            </van-tag>
          </template>
        </van-cell>
      </van-cell-group>

      <van-loading v-if="loading" class="staff__loading" />

      <van-empty v-else-if="users.length === 0" description="No staff" />

      <div class="staff__actions">
        <van-button block round type="primary" icon="plus" @click="openAdd">
          Add staff
        </van-button>
      </div>
    </template>

    <van-empty v-else description="Managers only" />

    <van-popup v-model:show="showAdd" position="bottom" round>
      <div class="add">
        <div class="add__title">Add staff</div>
        <van-field
          v-model="newName"
          label="Name"
          placeholder="Staff name"
          maxlength="40"
        />
        <div class="add__actions">
          <van-button block plain @click="showAdd = false">Cancel</van-button>
          <van-button block type="primary" :loading="saving" @click="onAdd">
            Create
          </van-button>
        </div>
      </div>
    </van-popup>

    <van-action-sheet
      v-model:show="showActions"
      :actions="actions"
      cancel-text="Cancel"
      @select="onSelectAction"
    />
  </div>
</template>

<style scoped>
.staff {
  padding-bottom: calc(24px + var(--cobra-safe-bottom));
}

.staff__group {
  margin-top: 12px;
}

.staff__loading {
  display: flex;
  justify-content: center;
  padding: 48px 0;
}

.staff__actions {
  padding: 24px 16px 0;
}

.add {
  padding: 20px 0 24px;
}

.add__title {
  margin-bottom: 8px;
  font-size: 16px;
  font-weight: 600;
  text-align: center;
}

.add__actions {
  display: flex;
  gap: 12px;
  padding: 20px 16px 0;
}
</style>
