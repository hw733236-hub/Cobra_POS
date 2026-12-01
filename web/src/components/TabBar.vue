<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';

const route = useRoute();
const router = useRouter();

const tabs = [
  { label: 'Register', to: '/register' },
  { label: 'Orders', to: '/orders' },
  { label: 'Products', to: '/products' },
  { label: 'Settings', to: '/settings' },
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

function onChange(name: string | number) {
  go(String(name));
}
</script>

<template>
  <!-- Desktop: fixed top navigation. -->
  <nav class="topnav">
    <div class="topnav__brand">Cobra POS</div>
    <div class="topnav__links">
      <button
        v-for="tab in tabs"
        :key="tab.to"
        type="button"
        class="topnav__link"
        :class="{ 'topnav__link--on': active === tab.to }"
        @click="go(tab.to)"
      >
        {{ tab.label }}
      </button>
    </div>
  </nav>

  <!-- Mobile: bottom tab bar. -->
  <van-tabbar class="tabbar" :model-value="active" @change="onChange">
    <van-tabbar-item v-for="tab in tabs" :key="tab.to" :name="tab.to">
      {{ tab.label }}
    </van-tabbar-item>
  </van-tabbar>
</template>

<style scoped>
.topnav {
  display: none;
}

@media (min-width: 1024px) {
  .topnav {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    z-index: 20;
    display: flex;
    align-items: center;
    gap: 24px;
    height: 56px;
    padding: 0 24px;
    background: var(--cobra-surface);
    border-bottom: 1px solid var(--cobra-border);
  }

  .topnav__brand {
    font-size: 17px;
    font-weight: 700;
    color: var(--cobra-primary);
  }

  .topnav__links {
    display: flex;
    gap: 4px;
  }

  .topnav__link {
    padding: 8px 16px;
    border: none;
    border-radius: 8px;
    background: transparent;
    color: var(--cobra-text-muted);
    font-size: 14px;
    cursor: pointer;
  }

  .topnav__link:hover {
    background: var(--cobra-bg);
    color: var(--cobra-text);
  }

  .topnav__link--on {
    background: var(--cobra-bg);
    color: var(--cobra-primary);
    font-weight: 600;
  }

  /* The bottom tab bar is replaced by the top navigation on desktop. */
  .tabbar {
    display: none;
  }
}
</style>
