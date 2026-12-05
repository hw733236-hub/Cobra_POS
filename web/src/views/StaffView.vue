<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { showConfirmDialog, showDialog, showFailToast, showSuccessToast } from '@/utils/feedback';

import {
  createUser,
  listUsers,
  resetUserPassword,
  signOutUser,
  updateUser,
  type UserDto,
} from '@/api/users';
import { useAuthStore } from '@/stores/auth';
import {
  PERMISSION_KEYS,
  PERMISSION_OPTIONS,
  PERMISSION_SHORT_LABELS,
  isManagerOrAbove,
  isSuperAdmin,
  permissionsForSubmit,
  permissionsOf,
  roleLabel,
  type PermissionKey,
} from '@/utils/permissions';
import { matchesStaffQuery } from '@/utils/staff';

const router = useRouter();
const auth = useAuthStore();

const users = ref<UserDto[]>([]);
const keyword = ref('');
const loading = ref(true);
const showAdd = ref(false);
const newName = ref('');
const newManager = ref(false);
const editingUser = ref<UserDto | null>(null);
const saving = ref(false);
const permissionChecks = ref<Record<PermissionKey, boolean>>(
  emptyPermissionChecks(),
);

const showActions = ref(false);
const activeUser = ref<UserDto | null>(null);

// Staff management 为经理级模块：超级管理员与经理可进入
const canManageStaff = computed(() => auth.isManagerOrAbove);
const canCreateManager = computed(() => auth.isManagerOrAbove);
const isEditing = computed(() => editingUser.value !== null);
const editingInitial = computed(
  () => editingUser.value?.name.charAt(0).toUpperCase() ?? '',
);
const sheetTitle = computed(() =>
  isEditing.value ? 'Edit access' : 'Add staff',
);
const sheetSupport = computed(() =>
  isEditing.value
    ? 'Choose which modules this staff member can use.'
    : 'A random 8-digit account and initial password will be generated.',
);
const activeCount = computed(
  () => users.value.filter((user) => user.status === 'active').length,
);
const filteredUsers = computed(() =>
  users.value.filter((user) =>
    matchesStaffQuery(user.name, user.account, keyword.value),
  ),
);
const resultLabel = computed(() => {
  if (!keyword.value.trim()) {
    return `${activeCount.value} active · ${users.value.length} total`;
  }
  const count = filteredUsers.value.length;
  return `${count} match${count === 1 ? '' : 'es'} · ${users.value.length} total`;
});

onMounted(() => {
  if (canManageStaff.value) {
    void load();
  } else {
    loading.value = false;
  }
});

function emptyPermissionChecks(): Record<PermissionKey, boolean> {
  return {
    inventory: false,
    purchases: false,
    suppliers: false,
    categories: false,
    finance: false,
    staff: false,
  };
}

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

/** 只有店员展示模块胶囊；经理与超级管理员视为全量权限 */
function visiblePermissions(user: UserDto): PermissionKey[] {
  if (isManagerOrAbove(user.role)) {
    return [];
  }
  const granted = permissionsOf(user);
  const chips: PermissionKey[] = [];
  if (granted.includes('inventory')) {
    chips.push('inventory');
  }
  if (granted.includes('finance')) {
    chips.push('finance');
  }
  return chips;
}

/** 超级管理员账号不能被经理编辑；经理账号也不能被下级编辑 */
function canEditUser(user: UserDto): boolean {
  if (isSuperAdmin(user.role)) {
    return auth.isSuperAdmin;
  }
  if (user.role === 'manager') {
    return auth.isManagerOrAbove;
  }
  return auth.isManagerOrAbove;
}

/** 能否打开该账号的操作面板（经理及以上可对任意账号执行 Force sign out） */
function canActOn(user: UserDto): boolean {
  if (isSuperAdmin(user.role)) {
    return auth.isSuperAdmin;
  }
  return auth.isManagerOrAbove;
}

/** 模块授权只适用于店员 */
function isStaffAccount(user: UserDto | null): boolean {
  return !!user && user.role === 'staff';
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
  editingUser.value = null;
  newName.value = '';
  newManager.value = false;
  permissionChecks.value = emptyPermissionChecks();
  showAdd.value = true;
}

function openEditAccess(user: UserDto): void {
  if (isManagerOrAbove(user.role) || !canEditUser(user)) {
    return;
  }
  editingUser.value = user;
  newName.value = user.name;
  newManager.value = false;
  const retained = permissionsOf(user);
  permissionChecks.value = emptyPermissionChecks();
  for (const permission of retained) {
    permissionChecks.value[permission] = true;
  }
  showAdd.value = true;
}

function onPermissionChange(key: PermissionKey, event: Event): void {
  permissionChecks.value[key] = (event.target as HTMLInputElement).checked;
}

/** 提交时把 Stock 展开成 inventory / purchases / suppliers 三个字段 */
function selectedPermissions(): PermissionKey[] {
  return permissionsForSubmit(
    PERMISSION_KEYS.filter((key) => permissionChecks.value[key]),
  );
}

async function onSave(): Promise<void> {
  if (!isEditing.value && !newName.value.trim()) {
    showFailToast('Please enter a name');
    return;
  }
  saving.value = true;
  try {
    if (editingUser.value) {
      await updateUser(editingUser.value.id, {
        permissions: selectedPermissions(),
      });
      showAdd.value = false;
      await load();
      showSuccessToast('Staff access updated');
      return;
    }
    const created = await createUser({
      name: newName.value.trim(),
      role: newManager.value ? 'manager' : 'staff',
      permissions: newManager.value
        ? [...PERMISSION_KEYS]
        : selectedPermissions(),
    });
    showAdd.value = false;
    await load();
    showDialog({
      title: 'Staff created',
      message: `Account: ${created.account}\nInitial password: ${created.initialPassword}`,
    });
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Save failed');
  } finally {
    saving.value = false;
  }
}

function openActions(user: UserDto): void {
  // 超级管理员账号只有超级管理员能操作；其余账号经理及以上均可操作
  if (!canActOn(user)) {
    return;
  }
  activeUser.value = user;
  showActions.value = true;
}

async function editAccessSelected(): Promise<void> {
  const user = activeUser.value;
  if (!user) {
    return;
  }
  showActions.value = false;
  openEditAccess(user);
}

async function resetSelected(): Promise<void> {
  const user = activeUser.value;
  if (!user) {
    return;
  }
  showActions.value = false;
  await onReset(user);
}

async function signOutSelected(): Promise<void> {
  const user = activeUser.value;
  if (!user) {
    return;
  }
  showActions.value = false;
  await onForceSignOut(user);
}

async function toggleStatusSelected(): Promise<void> {
  const user = activeUser.value;
  if (!user) {
    return;
  }
  showActions.value = false;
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

async function onForceSignOut(user: UserDto): Promise<void> {
  const device = user.activeDeviceName || 'their device';
  try {
    await showConfirmDialog({
      title: 'Force sign out',
      message: `Sign ${user.name} out of ${device}? Their current session ends immediately and they can sign in again here.`,
      confirmButtonText: 'Sign out',
    });
  } catch {
    return;
  }
  try {
    await signOutUser(user.id);
    await load();
    showSuccessToast('Signed out');
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Sign out failed');
  }
}

async function onToggleStatus(user: UserDto): Promise<void> {
  const next = user.status === 'active' ? 'disabled' : 'active';
  try {
    await showConfirmDialog({
      title: next === 'disabled' ? 'Disable account' : 'Enable account',
      message: `${next === 'disabled' ? 'Disable' : 'Enable'} ${user.name}?`,
      confirmButtonText: next === 'disabled' ? 'Disable' : 'Enable',
      className: next === 'disabled' ? 'app-dialog--danger' : 'app-dialog',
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
    <header class="staff__appbar">
      <button
        type="button"
        class="m3-icon-btn"
        aria-label="Back"
        @click="goBack"
      >
        <span class="md-icon">arrow_back</span>
      </button>
      <div class="staff__appbar-title">
        <h1>Staff</h1>
        <span>{{ users.length }} account(s)</span>
      </div>
      <button
        v-if="canManageStaff"
        type="button"
        class="m3-icon-btn"
        aria-label="Add staff"
        @click="openAdd"
      >
        <span class="md-icon">person_add</span>
      </button>
    </header>

    <main v-if="canManageStaff" class="staff__main">
      <div class="staff__search">
        <span class="md-icon staff__search-icon">search</span>
        <input
          v-model="keyword"
          type="search"
          class="staff__search-input"
          placeholder="Search name or staff ID"
          aria-label="Search staff by name or staff ID"
        />
      </div>

      <section class="staff__hero">
        <span class="staff__hero-icon md-icon">group</span>
        <div class="staff__hero-body">
          <span class="staff__hero-title">Team accounts</span>
          <span class="staff__hero-support">{{ resultLabel }}</span>
        </div>
      </section>

      <div v-if="filteredUsers.length" class="staff__list">
        <button
          v-for="user in filteredUsers"
          :key="user.id"
          type="button"
          class="staff__card"
          :class="{ 'staff__card--disabled': user.status !== 'active' }"
          @click="openActions(user)"
        >
          <span
            class="staff__avatar"
            :class="{
              'staff__avatar--manager': user.role === 'manager',
              'staff__avatar--super': isSuperAdmin(user.role),
            }"
          >
            {{ user.name.charAt(0).toUpperCase() }}
          </span>
          <span class="staff__body">
            <span class="staff__name-row">
              <span class="staff__name">{{ user.name }}</span>
              <span
                class="staff__role"
                :class="{
                  'staff__role--manager': user.role === 'manager',
                  'staff__role--super': isSuperAdmin(user.role),
                }"
              >
                {{ roleLabel(user.role) }}
              </span>
              <span
                v-for="permission in visiblePermissions(user)"
                :key="permission"
                class="staff__role staff__role--access"
              >
                {{ PERMISSION_SHORT_LABELS[permission] }}
              </span>
            </span>
            <span class="staff__account">{{ user.account }}</span>
            <span v-if="user.signedIn" class="staff__login staff__login--active">
              <span class="md-icon staff__login-icon">smartphone</span>
              Signed in on {{ user.activeDeviceName || 'a device' }}
            </span>
            <span v-else class="staff__login">
              Last login {{ formatDateTime(user.lastLoginAt) }}
            </span>
          </span>
          <span class="staff__trailing">
            <span
              class="staff__status"
              :class="{ 'staff__status--off': user.status !== 'active' }"
            >
              {{ user.status === 'active' ? 'Active' : 'Disabled' }}
            </span>
            <span
              v-if="canActOn(user)"
              class="md-icon staff__chevron"
              >more_horiz</span
            >
          </span>
        </button>
      </div>

      <div v-else-if="!loading && keyword.trim()" class="staff__empty">
        <span class="md-icon staff__empty-icon">search_off</span>
        <h2>No matches</h2>
        <p class="md-support">Try another name or staff ID.</p>
      </div>

      <div v-else-if="!loading" class="staff__empty">
        <span class="md-icon staff__empty-icon">group</span>
        <h2>No staff</h2>
        <p class="md-support">Add a cashier account to get started.</p>
      </div>

      <div v-else class="staff__loading">
        <p class="md-support">Loading staff…</p>
      </div>
    </main>

    <div v-else class="staff__empty">
      <span class="md-icon staff__empty-icon">lock</span>
      <h2>Staff access required</h2>
      <p class="md-support">Ask a manager to grant Staff management access.</p>
    </div>

    <van-popup v-model:show="showAdd" position="bottom" round>
      <div class="add" v-sheet-drag="() => (showAdd = false)">
        <span class="add__handle" />
        <div class="add__title">{{ sheetTitle }}</div>
        <p class="md-support add__support">{{ sheetSupport }}</p>

        <label v-if="!isEditing" class="m3-field add__field">
          <span class="m3-field__icon material-symbols-rounded">person</span>
          <span class="m3-field__body">
            <span class="m3-field__label">Staff name</span>
            <input
              v-model="newName"
              class="m3-field__input"
              type="text"
              maxlength="40"
              placeholder="Staff name"
            />
          </span>
        </label>

        <div v-else class="add__identity">
          <span class="add__identity-avatar">
            {{ editingInitial }}
          </span>
          <span class="add__identity-body">
            <span class="add__identity-name">{{ editingUser?.name }}</span>
            <span class="add__identity-account">{{ editingUser?.account }}</span>
          </span>
        </div>

        <section class="add__permissions" aria-labelledby="add-permissions-title">
          <div class="add__permissions-head">
            <span id="add-permissions-title" class="add__permissions-title">
              Module access
            </span>
            <span class="add__permissions-optional">Optional</span>
          </div>

          <label
            v-for="option in PERMISSION_OPTIONS"
            :key="option.key"
            class="add__perm"
            :class="{
              'add__perm--selected':
                newManager || permissionChecks[option.key],
            }"
          >
            <span class="add__check">
              <input
                type="checkbox"
                class="add__check-input"
                :checked="newManager || permissionChecks[option.key]"
                :disabled="newManager"
                @change="onPermissionChange(option.key, $event)"
              />
              <span class="md-icon add__check-icon">check</span>
            </span>
            <span class="add__perm-body">
              <span class="add__perm-title">{{ option.label }}</span>
              <span class="add__perm-support">
                {{
                  newManager
                    ? 'Included with manager access'
                    : option.description
                }}
              </span>
            </span>
          </label>

          <!-- 锁定项：只有展示作用，不能授予店员 -->
          <div class="add__perm add__perm--locked">
            <span class="add__check add__check--locked">
              <span class="md-icon add__check-icon">lock</span>
            </span>
            <span class="add__perm-body">
              <span class="add__perm-title">Payment accounts</span>
              <span class="add__perm-support">Super Admin only</span>
            </span>
          </div>
          <div class="add__perm add__perm--locked">
            <span class="add__check add__check--locked">
              <span class="md-icon add__check-icon">lock</span>
            </span>
            <span class="add__perm-body">
              <span class="add__perm-title">Categories</span>
              <span class="add__perm-support">Manager and Super Admin only</span>
            </span>
          </div>
          <div class="add__perm add__perm--locked">
            <span class="add__check add__check--locked">
              <span class="md-icon add__check-icon">lock</span>
            </span>
            <span class="add__perm-body">
              <span class="add__perm-title">Staff management</span>
              <span class="add__perm-support">Manager and Super Admin only</span>
            </span>
          </div>

          <label
            v-if="canCreateManager && !isEditing"
            class="add__perm add__perm--manager"
            :class="{ 'add__perm--selected': newManager }"
          >
            <span class="add__check">
              <input
                v-model="newManager"
                type="checkbox"
                class="add__check-input"
              />
              <span class="md-icon add__check-icon">check</span>
            </span>
            <span class="add__perm-body">
              <span class="add__perm-title">Manager access</span>
              <span class="add__perm-support">
                All modules, store settings and staff administration
              </span>
            </span>
          </label>
        </section>

        <div class="add__actions">
          <button
            type="button"
            class="m3-btn m3-btn--outlined m3-btn--block"
            @click="showAdd = false"
          >
            Cancel
          </button>
          <button
            type="button"
            class="m3-btn m3-btn--filled m3-btn--block"
            :disabled="saving"
            @click="onSave"
          >
            {{
              saving
                ? 'Saving…'
                : isEditing
                  ? 'Save access'
                  : 'Create account'
            }}
          </button>
        </div>
      </div>
    </van-popup>

    <van-popup v-model:show="showActions" position="bottom" round>
      <div class="m3-action-sheet" v-sheet-drag="() => (showActions = false)">
        <span class="m3-action-sheet__handle" />
        <div class="m3-action-sheet__head">
          <span class="md-icon m3-action-sheet__icon">badge</span>
          <div class="m3-action-sheet__identity">
            <h2>{{ activeUser?.name }}</h2>
            <p>
              {{ activeUser?.account }} ·
              {{ activeUser ? roleLabel(activeUser.role) : '' }}
            </p>
          </div>
          <button
            type="button"
            class="m3-action-sheet__close"
            aria-label="Close actions"
            @click="showActions = false"
          >
            <span class="md-icon">close</span>
          </button>
        </div>
        <div class="m3-action-sheet__actions">
          <button
            v-if="isStaffAccount(activeUser)"
            type="button"
            class="m3-action-row"
            @click="editAccessSelected"
          >
            <span class="md-icon m3-action-row__icon">admin_panel_settings</span>
            <span class="m3-action-row__label">Edit access</span>
            <span class="md-icon m3-action-row__chevron">chevron_right</span>
          </button>
          <button
            type="button"
            class="m3-action-row"
            :disabled="!activeUser?.signedIn"
            @click="signOutSelected"
          >
            <span class="md-icon m3-action-row__icon">logout</span>
            <span class="m3-action-row__label">
              {{ activeUser?.signedIn ? 'Force sign out' : 'Not signed in' }}
            </span>
            <span
              v-if="activeUser?.signedIn"
              class="md-icon m3-action-row__chevron"
              >chevron_right</span
            >
          </button>
          <button type="button" class="m3-action-row" @click="resetSelected">
            <span class="md-icon m3-action-row__icon">lock_reset</span>
            <span class="m3-action-row__label">Reset password</span>
            <span class="md-icon m3-action-row__chevron">chevron_right</span>
          </button>
          <button
            v-if="isStaffAccount(activeUser)"
            type="button"
            class="m3-action-row"
            :class="{ 'm3-action-row--danger': activeUser?.status === 'active' }"
            @click="toggleStatusSelected"
          >
            <span class="md-icon m3-action-row__icon">
              {{ activeUser?.status === 'active' ? 'block' : 'check_circle' }}
            </span>
            <span class="m3-action-row__label">
              {{ activeUser?.status === 'active' ? 'Disable account' : 'Enable account' }}
            </span>
            <span class="md-icon m3-action-row__chevron">chevron_right</span>
          </button>
        </div>
        <button
          type="button"
          class="m3-btn m3-btn--outlined m3-btn--block"
          @click="showActions = false"
        >
          Cancel
        </button>
      </div>
    </van-popup>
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

.add {
  padding: 20px 0 24px;
}

.add__title {
  margin-bottom: 8px;
  font-size: 1rem;
  font-weight: 600;
  text-align: center;
}

.add__actions {
  display: flex;
  gap: 12px;
  padding: 20px 16px 0;
}
</style>

<style scoped>
.staff {
  padding-bottom: calc(32px + var(--cobra-safe-bottom));
  background: var(--md-surface);
}

.staff__appbar {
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

.staff__appbar-title {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.staff__appbar-title h1 {
  margin: 0;
  font-size: 1.375rem;
  line-height: 1.75rem;
  font-weight: 500;
}

.staff__appbar-title span {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.staff__main {
  width: 100%;
  max-width: 680px;
  margin: 0 auto;
  padding: 8px 16px 24px;
}

.staff__search {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 56px;
  margin-bottom: 12px;
  padding: 0 16px;
  border-radius: var(--md-shape-full);
  background: var(--md-surface-container-high);
}

.staff__search:focus-within {
  outline: 2px solid var(--md-primary);
  outline-offset: 1px;
}

.staff__search-icon {
  color: var(--md-on-surface-variant);
  font-size: 22px;
}

.staff__search-input {
  flex: 1;
  min-width: 0;
  height: 100%;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--md-on-surface);
  font-family: inherit;
  font-size: 0.9375rem;
}

.staff__search-input::-webkit-search-cancel-button {
  appearance: none;
}

.staff__hero {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 16px;
  border-radius: var(--md-shape-xl);
  background: var(--md-tertiary-container);
  color: var(--md-on-tertiary-container);
}

.staff__hero-icon {
  flex: 0 0 auto;
  width: 48px;
  height: 48px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--md-shape-full);
  background: rgba(255, 255, 255, 0.28);
  font-size: 26px;
}

.staff__hero-body {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.staff__hero-title {
  font-size: 1.125rem;
  font-weight: 600;
}

.staff__hero-support {
  font-size: 0.75rem;
  opacity: 0.8;
}

.staff__list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 16px;
}

.staff__card {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
  border: 0;
  border-radius: var(--md-shape-xl);
  background: var(--md-surface-container-low);
  color: var(--md-on-surface);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}

.staff__card:hover {
  background: var(--md-surface-container);
}

.staff__card--disabled {
  opacity: 0.65;
}

.staff__avatar {
  flex: 0 0 auto;
  width: 46px;
  height: 46px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--md-shape-full);
  background: var(--md-secondary-container);
  color: var(--md-on-secondary-container);
  font-size: 1.125rem;
  font-weight: 600;
}

.staff__avatar--manager {
  background: var(--md-primary-container);
  color: var(--md-on-primary-container);
}

.staff__avatar--super {
  background: var(--md-tertiary-container);
  color: var(--md-on-tertiary-container);
}

.staff__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.staff__name-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 6px;
}

.staff__name {
  min-width: 0;
  max-width: 100%;
  font-size: 1rem;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.staff__role {
  flex: 0 0 auto;
  padding: 1px 7px;
  border-radius: var(--md-shape-full);
  background: var(--md-surface-container-highest);
  color: var(--md-on-surface-variant);
  font-size: 0.625rem;
  font-weight: 600;
  text-transform: uppercase;
}

.staff__role--manager {
  background: var(--md-primary-container);
  color: var(--md-on-primary-container);
}

.staff__role--super {
  background: var(--md-tertiary-container);
  color: var(--md-on-tertiary-container);
}

.staff__role--access {
  background: var(--md-secondary-container);
  color: var(--md-on-secondary-container);
  text-transform: none;
}

.staff__account {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
  font-family: ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace;
}

.staff__login {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.staff__login--active {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  color: var(--md-primary);
  font-weight: 600;
}

.staff__login-icon {
  font-size: 13px;
}

.staff__trailing {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
}

.staff__status {
  padding: 2px 8px;
  border-radius: var(--md-shape-full);
  background: var(--md-tertiary-container);
  color: var(--md-on-tertiary-container);
  font-size: 0.625rem;
  font-weight: 600;
  text-transform: uppercase;
}

.staff__status--off {
  background: var(--md-surface-container-highest);
  color: var(--md-on-surface-variant);
}

.staff__chevron {
  color: var(--md-outline);
  font-size: 1.125rem;
}

.staff__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 56px 24px;
  text-align: center;
}

.staff__empty-icon {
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

.staff__empty h2 {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 500;
}

.staff__empty .md-support {
  margin: 0;
}

.staff__loading .md-support {
  margin: 0;
}

.add {
  max-height: calc(100dvh - 24px);
  padding: 0 20px calc(24px + var(--cobra-safe-bottom));
  overflow-y: auto;
  overscroll-behavior: contain;
}

.add__handle {
  display: block;
  width: 32px;
  height: 4px;
  margin: 8px auto 12px;
  border-radius: 4px;
  background: var(--md-outline);
  opacity: 0.5;
}

.add__title {
  margin-bottom: 4px;
  font-size: 1.375rem;
  font-weight: 500;
}

.add__support {
  margin: 0 0 16px;
}

.add__field {
  margin: 0;
  padding: 0 16px;
  min-height: 56px;
}

.add__identity {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  border-radius: var(--md-shape-lg);
  background: var(--md-surface-container-low);
}

.add__identity-avatar {
  flex: 0 0 auto;
  width: 42px;
  height: 42px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--md-shape-full);
  background: var(--md-secondary-container);
  color: var(--md-on-secondary-container);
  font-size: 1.0625rem;
  font-weight: 600;
}

.add__identity-body {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.add__identity-name {
  font-size: 0.9375rem;
  font-weight: 600;
}

.add__identity-account {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
  font-family: ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace;
}

.add__permissions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 20px;
}

.add__permissions-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding: 0 2px;
}

.add__permissions-title {
  font-size: 0.875rem;
  font-weight: 600;
}

.add__permissions-optional {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.add__perm {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 12px 14px;
  border: 1px solid transparent;
  border-radius: var(--md-shape-lg);
  background: var(--md-surface-container-low);
  cursor: pointer;
  transition:
    background-color 0.18s ease,
    border-color 0.18s ease;
}

.add__perm:hover {
  background: var(--md-surface-container);
}

.add__perm--selected {
  border-color: color-mix(in srgb, var(--md-primary) 38%, transparent);
  background: color-mix(
    in srgb,
    var(--md-primary-container) 58%,
    var(--md-surface-container-low)
  );
}

.add__perm--manager {
  margin-top: 6px;
  border-color: color-mix(in srgb, var(--md-outline) 30%, transparent);
}

/* 锁定模块：只展示，不可勾选 */
.add__perm--locked {
  cursor: default;
  background: transparent;
  border-style: dashed;
  border-color: color-mix(in srgb, var(--md-outline) 34%, transparent);
}

.add__check--locked {
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--md-on-surface-variant);
}

.add__check--locked .add__check-icon {
  position: static;
  opacity: 1;
  font-size: 18px;
  color: var(--md-on-surface-variant);
}

.add__check {
  position: relative;
  flex: 0 0 auto;
  width: 24px;
  height: 24px;
  margin-top: 1px;
}

.add__check-input {
  width: 100%;
  height: 100%;
  margin: 0;
  border: 2px solid var(--md-outline);
  border-radius: 7px;
  outline: 0;
  background: var(--md-surface);
  appearance: none;
  cursor: pointer;
  transition:
    background-color 0.18s ease,
    border-color 0.18s ease,
    transform 0.18s ease;
}

.add__check-input:checked {
  border-color: var(--md-primary);
  background: var(--md-primary);
}

.add__check-input:focus-visible {
  outline: 2px solid var(--md-primary);
  outline-offset: 2px;
}

.add__check-input:disabled {
  border-color: color-mix(in srgb, var(--md-primary) 42%, transparent);
  background: color-mix(in srgb, var(--md-primary) 72%, transparent);
  cursor: default;
}

.add__check-icon {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--md-on-primary);
  font-size: 18px;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.15s ease;
}

.add__check-input:checked + .add__check-icon {
  opacity: 1;
}

.add__perm-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.add__perm-title {
  font-size: 0.875rem;
  font-weight: 600;
  line-height: 1.25rem;
}

.add__perm-support {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
  line-height: 1rem;
}

.add__actions {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 24px 0 0;
}

@media (min-width: 1024px) {
  .staff__appbar {
    padding: 8px 24px;
  }

  .staff__main {
    padding-top: 16px;
  }

  .add {
    max-width: 520px;
    margin: 0 auto;
  }
}
</style>

