<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';

const route = useRoute();
const router = useRouter();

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

function go(path: string) {
  if (route.path !== path) {
    void router.push(path);
  }
}
</script>

<template>
  <!-- Desktop: fixed top navigation. -->
  <nav class="topnav">
    <div class="topnav__brand">
      <img
        class="topnav__logo"
        src="/brand/cobra-logo.png"
        alt="Cobra POS"
        width="28"
        height="28"
      />
      <span>Cobra POS</span>
    </div>
    <div class="topnav__links">
      <button
        v-for="tab in tabs"
        :key="tab.to"
        type="button"
        class="topnav__link"
        :class="{ 'topnav__link--on': active === tab.to }"
        @click="go(tab.to)"
      >
        <span class="md-icon md-icon--sm">{{ tab.icon }}</span>
        {{ tab.label }}
      </button>
    </div>
    <span class="topnav__spacer" />
    <div class="topnav__store">
      <span class="md-icon md-icon--sm">storefront</span>
      Main store
    </div>
  </nav>

  <!-- Mobile: M3 navigation bar. -->
  <nav class="m3-navbar tabbar" aria-label="Primary">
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
.topnav {
  display: none;
}

@media (min-width: 1024px) {
  .topnav {
    position: fixed;
    top: 12px;
    left: 0;
    right: 0;
    z-index: 30;
    display: flex;
    align-items: center;
    gap: 16px;
    width: calc(100% - 48px);
    max-width: 1180px;
    height: 64px;
    margin: 0 auto;
    padding: 0 20px;
    background: var(--md-surface-container);
    border: 1px solid var(--md-outline-variant);
    border-radius: 50px;
    box-shadow: var(--cobra-nav-shadow);
  }

  .topnav__brand {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 18px;
    font-weight: 600;
    color: var(--md-primary);
  }

  .topnav__brand .md-icon {
    font-size: 24px;
  }

  .topnav__logo {
    width: 28px;
    height: 28px;
    flex: none;
    object-fit: contain;
  }

  .topnav__links {
    display: flex;
    gap: 4px;
  }

  .topnav__link {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    height: 40px;
    padding: 0 16px;
    border: none;
    border-radius: var(--md-shape-full);
    background: transparent;
    color: var(--md-on-surface-variant);
    font-family: inherit;
    font-size: 14px;
    font-weight: 500;
    cursor: pointer;
    transition: background-color var(--md-duration-short) var(--md-ease-standard);
  }

  .topnav__link:hover {
    background: var(--md-surface-container-high);
    color: var(--md-on-surface);
  }

  .topnav__link--on {
    background: var(--md-secondary-container);
    color: var(--md-on-secondary-container);
    font-weight: 600;
  }

  .topnav__spacer {
    flex: 1;
  }

  .topnav__store {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--md-on-surface-variant);
    font-size: 13px;
  }

  /* The bottom navigation is replaced by the top navigation on desktop. */
  .tabbar {
    display: none;
  }
}
</style>
