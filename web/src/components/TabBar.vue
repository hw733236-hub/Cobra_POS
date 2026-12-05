<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuthStore } from '@/stores/auth';

withDefaults(defineProps<{ mobileNav?: boolean }>(), { mobileNav: true });

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();

const tabs = [
  { label: 'POS', to: '/register', icon: 'point_of_sale' },
  { label: 'Orders', to: '/orders', icon: 'receipt_long' },
  { label: 'Products', to: '/products', icon: 'inventory_2' },
  { label: 'Settings', to: '/settings', icon: 'settings' },
] as const;

const active = computed(() => {
  const match = tabs.find(
    (tab) => route.path === tab.to || route.path.startsWith(`${tab.to}/`),
  );
  return match ? match.to : '/register';
});

const initials = computed(() => {
  const name = auth.displayName || 'Cashier';
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((part) => part.charAt(0).toUpperCase()).join('');
});

function go(path: string) {
  if (route.path !== path) {
    void router.push(path);
  }
}
</script>

<template>
  <!-- Desktop: fixed side navigation, the way a counter POS is laid out. -->
  <nav class="sidebar" aria-label="Primary">
    <div class="sidebar__brand">
      <img
        class="sidebar__logo"
        src="/brand/cobra-logo.png"
        alt=""
        width="32"
        height="32"
      />
      <span class="sidebar__brand-text">
        <span class="sidebar__name">Cobra POS</span>
        <span class="sidebar__store">
          <span class="md-icon md-icon--sm">storefront</span>
          Main store
        </span>
      </span>
    </div>

    <div class="sidebar__nav">
      <button
        v-for="tab in tabs"
        :key="tab.to"
        type="button"
        class="sidebar__link"
        :class="{ 'sidebar__link--on': active === tab.to }"
        @click="go(tab.to)"
      >
        <span class="md-icon">{{ tab.icon }}</span>
        <span class="sidebar__label">{{ tab.label }}</span>
      </button>
    </div>

    <div class="sidebar__foot">
      <span class="sidebar__avatar">{{ initials }}</span>
      <span class="sidebar__who">
        <span class="sidebar__cashier">{{ auth.displayName || 'Cashier' }}</span>
        <span class="sidebar__account">{{ auth.profile?.account || '—' }}</span>
      </span>
    </div>
  </nav>

  <!-- Mobile: M3 navigation bar. -->
  <nav v-if="mobileNav" class="m3-navbar tabbar" aria-label="Primary">
    <button
      v-for="tab in tabs"
      :key="tab.to"
      type="button"
      class="m3-navbar__item"
      :class="{ 'm3-navbar__item--active': active === tab.to }"
      @click="go(tab.to)"
    >
      <span class="m3-navbar__pill">
        <span class="md-icon">{{ tab.icon }}</span>
      </span>
      {{ tab.label }}
    </button>
  </nav>
</template>

<style scoped>
.sidebar {
  display: none;
}

@media (min-width: 1024px) {
  .sidebar {
    position: fixed;
    top: 0;
    left: 0;
    bottom: 0;
    z-index: 30;
    display: flex;
    flex-direction: column;
    width: 240px;
    padding: 16px 12px;
    background: var(--md-surface-container-low);
    border-right: 1px solid var(--md-outline-variant);
  }

  .sidebar__brand {
    display: flex;
    align-items: center;
    gap: 10px;
    height: 48px;
    padding: 0 8px;
    margin-bottom: 20px;
  }

  .sidebar__logo {
    width: 32px;
    height: 32px;
    flex: none;
    object-fit: contain;
  }

  .sidebar__brand-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
    line-height: 1.25;
  }

  .sidebar__name {
    font-size: 0.9375rem;
    font-weight: 600;
    color: var(--md-on-surface);
  }

  .sidebar__store {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 0.75rem;
    color: var(--md-on-surface-variant);
  }

  .sidebar__store .md-icon {
    font-size: 14px;
  }

  .sidebar__nav {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .sidebar__link {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    height: 44px;
    padding: 0 12px;
    border: none;
    border-radius: 12px;
    background: transparent;
    color: var(--md-on-surface-variant);
    font-family: inherit;
    font-size: 0.875rem;
    font-weight: 500;
    text-align: left;
    cursor: pointer;
    transition:
      background-color var(--md-duration-short) var(--md-ease-standard),
      color var(--md-duration-short) var(--md-ease-standard);
  }

  .sidebar__link:hover {
    background: var(--md-surface-container-high);
    color: var(--md-on-surface);
  }

  .sidebar__link--on {
    background: var(--md-secondary-container);
    color: var(--md-on-secondary-container);
    font-weight: 600;
  }

  .sidebar__label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .sidebar__foot {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-top: auto;
    padding: 12px 8px 4px;
    border-top: 1px solid var(--md-outline-variant);
  }

  .sidebar__avatar {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    flex: none;
    border-radius: var(--md-shape-full);
    background: var(--md-primary-container);
    color: var(--md-on-primary-container);
    font-size: 0.8125rem;
    font-weight: 600;
  }

  .sidebar__who {
    display: flex;
    flex-direction: column;
    min-width: 0;
    line-height: 1.3;
  }

  .sidebar__cashier {
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--md-on-surface);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .sidebar__account {
    font-family: var(--cobra-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
    font-size: 0.75rem;
    letter-spacing: 0.04em;
    color: var(--md-on-surface-variant);
  }

  /* The bottom navigation is replaced by the side navigation on desktop. */
  .tabbar {
    display: none;
  }
}
</style>