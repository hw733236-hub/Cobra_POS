<script setup lang="ts">
import AppAlert from '@/components/AppAlert.vue';
</script>

<template>
  <router-view v-slot="{ Component, route }">
    <transition name="md-page" mode="out-in">
      <component :is="Component" :key="route.path" />
    </transition>
  </router-view>
  <AppAlert />
</template>

<style scoped>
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
