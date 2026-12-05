<script setup lang="ts">
// Brand mark: ink tile + cream C on the light UI, cream tile + ink C on dark.
// `display: contents` keeps the inner img as the real box, so callers can keep
// sizing / rounding the image with their own class.
defineProps<{
  size: number;
  alt?: string;
  imgClass?: string;
}>();
</script>

<template>
  <picture style="display: contents">
    <source media="(prefers-color-scheme: dark)" srcset="/brand/cobra-logo-cream.png" />
    <img
      :class="imgClass"
      src="/brand/cobra-logo.png"
      :alt="alt ?? ''"
      :width="size"
      :height="size"
      decoding="async"
    />
  </picture>
</template>