<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import {
  createBackup,
  deleteBackup,
  downloadBackup,
  formatBytes,
  getBackupStatus,
} from '@/api/backup';
import type { BackupStatusDto } from '@/api/backup';
import { useAuthStore } from '@/stores/auth';
import {
  showConfirmDialog,
  showFailToast,
  showSuccessToast,
} from '@/utils/feedback';

const router = useRouter();
const auth = useAuthStore();

const loading = ref(true);
const busy = ref(false);
const status = ref<BackupStatusDto | null>(null);

const isManager = computed(() => auth.role === 'manager');
const files = computed(() => status.value?.files ?? []);

const lastBackupLabel = computed(() => {
  const iso = status.value?.lastBackupAt;
  if (!iso) {
    return 'No backup yet';
  }
  const date = new Date(iso);
  return `${date.toLocaleDateString()} ${date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  })}`;
});

const scheduleLabel = computed(() => {
  const at = status.value?.autoBackupAt ?? '02:00';
  const keep = status.value?.keep ?? 14;
  return `Every day at ${at} · keep last ${keep}`;
});

onMounted(() => {
  void load();
});

async function load(): Promise<void> {
  loading.value = true;
  try {
    status.value = await getBackupStatus();
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Load failed');
  } finally {
    loading.value = false;
  }
}

async function backupNow(): Promise<void> {
  if (!isManager.value || busy.value) {
    return;
  }
  busy.value = true;
  try {
    const file = await createBackup();
    await load();
    showSuccessToast(`Backup created · ${formatBytes(file.sizeBytes)}`);
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Backup failed');
  } finally {
    busy.value = false;
  }
}

async function download(name: string): Promise<void> {
  try {
    await downloadBackup(name);
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Download failed');
  }
}

async function remove(name: string): Promise<void> {
  try {
    await showConfirmDialog({
      title: 'Delete backup',
      message: `Delete ${name}? This cannot be undone.`,
      confirmButtonText: 'Delete',
      danger: true,
    });
  } catch {
    return;
  }
  try {
    await deleteBackup(name);
    await load();
    showSuccessToast('Backup deleted');
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Delete failed');
  }
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  return `${date.toLocaleDateString()} ${date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  })}`;
}

function goBack(): void {
  router.back();
}
</script>

<template>
  <div class="page backup page--narrow">
    <header class="backup__appbar">
      <button
        type="button"
        class="m3-icon-btn"
        aria-label="Back to settings"
        @click="goBack"
      >
        <span class="md-icon">arrow_back</span>
      </button>
      <div class="backup__appbar-title">
        <h1>Database backup</h1>
        <span>Daily full backup of the store database</span>
      </div>
      <span class="backup__appbar-spacer" />
    </header>

    <main v-if="!loading" class="backup__main">
      <section class="backup__hero">
        <span class="backup__hero-icon md-icon">database</span>
        <div>
          <span class="backup__hero-label">Last backup</span>
          <h2>{{ lastBackupLabel }}</h2>
          <p>{{ scheduleLabel }}</p>
        </div>
      </section>

      <section
        v-if="status && !status.configured"
        class="backup__warning"
        role="alert"
      >
        <span class="md-icon">error</span>
        <span>
          mysqldump was not found on this computer, so automatic backup is
          paused. Install the MySQL client tools (Laragon) or set
          MYSQLDUMP_PATH in server/.env.
        </span>
      </section>

      <section class="backup__card">
        <div class="backup__card-head">
          <h2>Run a backup</h2>
          <span v-if="!isManager" class="backup__badge">Manager only</span>
        </div>
        <p class="backup__card-support">
          A full SQL dump of
          <strong>{{ status?.database || 'the store database' }}</strong>
          is written to the backup folder. Restore with
          <code>mysql &lt; file.sql</code>.
        </p>
        <button
          v-if="isManager"
          type="button"
          class="m3-btn m3-btn--filled m3-btn--block"
          :disabled="busy || !status?.configured"
          @click="backupNow"
        >
          <span class="md-icon">save</span>
          {{ busy ? 'Backing up…' : 'Back up now' }}
        </button>
        <p v-else class="backup__readonly">
          Only a manager can create or delete backups.
        </p>
      </section>

      <section class="backup__card">
        <div class="backup__card-head">
          <h2>Backup files</h2>
          <span class="backup__count">{{ files.length }}</span>
        </div>

        <p v-if="files.length === 0" class="backup__empty">
          No backup files yet. The first automatic backup runs at
          {{ status?.autoBackupAt || '02:00' }}.
        </p>

        <ul v-else class="backup__list">
          <li v-for="file in files" :key="file.name" class="backup__item">
            <span class="backup__item-icon md-icon">description</span>
            <span class="backup__item-body">
              <span class="backup__item-name">{{ file.name }}</span>
              <span class="backup__item-meta">
                {{ formatTime(file.createdAt) }} ·
                {{ formatBytes(file.sizeBytes) }}
              </span>
            </span>
            <button
              type="button"
              class="m3-icon-btn"
              :aria-label="`Download ${file.name}`"
              @click="download(file.name)"
            >
              <span class="md-icon">download</span>
            </button>
            <button
              v-if="isManager"
              type="button"
              class="m3-icon-btn backup__item-delete"
              :aria-label="`Delete ${file.name}`"
              @click="remove(file.name)"
            >
              <span class="md-icon">delete</span>
            </button>
          </li>
        </ul>
      </section>

      <section class="backup__notes">
        <div class="backup__note">
          <span class="md-icon">schedule</span>
          <span>
            The server runs a full backup once a day and keeps the newest
            {{ status?.keep ?? 14 }} files; older dumps are deleted
            automatically.
          </span>
        </div>
        <div class="backup__note">
          <span class="md-icon">folder</span>
          <span>
            Folder: {{ status?.directory || 'server/backups' }}
          </span>
        </div>
        <div class="backup__note">
          <span class="md-icon">warning</span>
          <span>
            Backups live on the same computer as the database. Copy the newest
            file to an external drive or cloud storage every week.
          </span>
        </div>
      </section>
    </main>

    <div v-else class="backup__loading">
      <span class="md-icon">database</span>
      <p class="md-support">Loading backups…</p>
    </div>
  </div>
</template>

<style scoped>
.backup {
  padding-bottom: calc(32px + var(--cobra-safe-bottom));
  background: var(--md-surface);
}

.backup__appbar {
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 64px;
  padding: 8px 12px;
  background: var(--md-surface);
}

.backup__appbar-title {
  flex: 1;
  min-width: 0;
}

.backup__appbar-title h1 {
  margin: 0;
  font-size: 1.375rem;
  line-height: 1.75rem;
  font-weight: 500;
}

.backup__appbar-title span {
  display: block;
  overflow: hidden;
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
  line-height: 1rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.backup__appbar-spacer {
  width: 40px;
  flex: 0 0 40px;
}

.backup__main {
  width: 100%;
  max-width: 720px;
  margin: 0 auto;
  padding: 4px 16px 24px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.backup__hero {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 20px;
  border-radius: 28px;
  background: var(--md-primary-container);
  color: var(--md-on-primary-container);
}

.backup__hero-icon {
  flex: 0 0 auto;
  width: 56px;
  height: 56px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--md-shape-full);
  background: rgba(255, 255, 255, 0.24);
  font-size: 30px;
}

.backup__hero-label {
  display: block;
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.4px;
  text-transform: uppercase;
  opacity: 0.75;
}

.backup__hero h2 {
  margin: 2px 0 0;
  font-size: 1.375rem;
  line-height: 1.75rem;
  font-weight: 600;
}

.backup__hero p {
  margin: 2px 0 0;
  font-size: 0.8125rem;
  opacity: 0.85;
}

.backup__warning {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 14px 16px;
  border-radius: 20px;
  background: var(--md-error-container);
  color: var(--md-on-error-container);
  font-size: 0.8125rem;
  line-height: 1.25rem;
}

.backup__warning .md-icon {
  flex: 0 0 auto;
  font-size: 20px;
}

.backup__card {
  padding: 18px 16px;
  border-radius: 24px;
  background: var(--md-surface-container-low);
}

.backup__card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}

.backup__card-head h2 {
  margin: 0;
  font-size: 1rem;
  font-weight: 600;
}

.backup__badge,
.backup__count {
  padding: 2px 10px;
  border-radius: var(--md-shape-full);
  background: var(--md-secondary-container);
  color: var(--md-on-secondary-container);
  font-size: 0.75rem;
  font-weight: 600;
}

.backup__card-support {
  margin: 0 0 14px;
  color: var(--md-on-surface-variant);
  font-size: 0.8125rem;
  line-height: 1.25rem;
}

.backup__card-support code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.75rem;
}

.backup__readonly {
  margin: 0;
  color: var(--md-on-surface-variant);
  font-size: 0.8125rem;
}

.backup__empty {
  margin: 4px 0 0;
  color: var(--md-on-surface-variant);
  font-size: 0.8125rem;
  line-height: 1.25rem;
}

.backup__list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.backup__item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 8px 10px 12px;
  border-radius: 18px;
  background: var(--md-surface-container);
}

.backup__item-icon {
  flex: 0 0 auto;
  color: var(--md-on-surface-variant);
  font-size: 22px;
}

.backup__item-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.backup__item-name {
  overflow: hidden;
  font-size: 0.8125rem;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.backup__item-meta {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.backup__item-delete {
  color: var(--md-error);
}

.backup__notes {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 0 4px;
}

.backup__note {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
  line-height: 1.125rem;
  word-break: break-all;
}

.backup__note .md-icon {
  flex: 0 0 auto;
  font-size: 18px;
}

.backup__loading {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 64px 16px;
  color: var(--md-on-surface-variant);
}

.backup__loading .md-icon {
  font-size: 32px;
}

@media (min-width: 1024px) {
  .backup__main {
    max-width: 880px;
    padding: 12px 24px 32px;
  }
}
</style>