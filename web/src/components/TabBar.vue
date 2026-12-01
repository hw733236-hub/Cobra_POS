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

function onChange(name: string | number) {
  const path = String(name);
  if (route.path !== path) {
    void router.push(path);
  }
}
</script>

<template>
  <van-tabbar :model-value="active" @change="onChange">
    <van-tabbar-item v-for="tab in tabs" :key="tab.to" :name="tab.to">
      {{ tab.label }}
    </van-tabbar-item>
  </van-tabbar>
</template>
