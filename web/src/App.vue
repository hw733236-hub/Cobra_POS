<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import AppAlert from '@/components/AppAlert.vue';
import TabBar from '@/components/TabBar.vue';

const route = useRoute();

// The four primary tabs keep the mobile bottom bar; every other screen is a
// sub-page and stays bar-free on phones exactly as before.
const TAB_ROUTES = ['/register', '/orders', '/products', '/settings'];

const showShell = computed(() => route.path !== '/login');
const primaryTab = computed(() => TAB_ROUTES.includes(route.path));
</script>

<template>
  <div class="shell" :class="{ 'shell--nav': showShell }">
    <router-view v-slot="{ Component, route: current }">
      <transition name="md-page" mode="out-in">
        <component :is="Component" :key="current.path" />
      </transition>
    </router-view>
  </div>
  <TabBar v-if="showShell" :mobile-nav="primaryTab" />
  <AppAlert />
</template>

<style scoped>
.shell {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 100vh;
}

@media (min-width: 1024px) {
  /* Desktop shell: fixed 240px side rail, content takes the rest. */
  .shell--nav {
    padding-left: var(--shell-side, 240px);
  }
}

.md-page-enter-active,
.md-page-leave-active {
  transition:
    opacity 180ms cubic-bezier(0.2, 0, 0, 1),
    transform 220ms cubic-bezier(0.2, 0, 0, 1);
}

.md-page-enter-from {
  opacity: 0;
  transform: translateY(8px) scale(0.99);
}

.md-page-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(1.01);
}
</style>