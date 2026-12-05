<script setup lang="ts">
// Brand mark: ink tile + cream C on the light UI, cream tile + ink C on dark.
// `display: contents` keeps the inner img as the real box, so callers can keep
// sizing / rounding the image with their own class.
import { computed } from 'vue';

import { useThemeStore } from '@/stores/theme';

defineProps<{
  size: number;
  alt?: string;
  imgClass?: string;
}>();

const theme = useThemeStore();

// Driven by the theme store (not prefers-color-scheme) so the Settings switch
// also flips the logo.
const src = computed(() =>
  theme.isDark ? '/brand/cobra-logo-cream.png' : '/brand/cobra-logo.png',
);
</script>

<template>
  <picture style="display: contents">
    <img
      :class="imgClass"
      :src="src"
      :alt="alt ?? ''"
      :width="size"
      :height="size"
      decoding="async"
    />
  </picture>
</template>