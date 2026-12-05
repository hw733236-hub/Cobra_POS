<script setup lang="ts">
import { computed } from 'vue';

import { feedbackState, settleFeedback } from '@/utils/feedback';
import { formatMoney } from '@/utils/money';

const current = computed(() => feedbackState.current);
</script>

<template>
  <Transition name="app-alert">
    <div
      v-if="current"
      class="app-alert"
      role="alertdialog"
      aria-modal="true"
      aria-live="assertive"
      @click.self="current.dismissible && settleFeedback(false)"
    >
      <div class="app-alert__card" :class="`app-alert__card--${current.tone}`">
        <span class="app-alert__badge">
          <span class="md-icon">{{ current.icon }}</span>
        </span>

        <h2
          class="app-alert__title"
          :class="{ 'app-alert__title--long': current.title.length > 34 }"
        >
          {{ current.title }}
        </h2>

        <p v-if="current.amountFen !== undefined" class="app-alert__amount">
          {{ formatMoney(current.amountFen) }}
        </p>

        <p v-if="current.message" class="app-alert__message">
          {{ current.message }}
        </p>

        <p v-if="current.detail" class="app-alert__meta">
          {{ current.detail }}
        </p>

        <div v-if="current.actions.length" class="app-alert__actions">
          <button
            v-for="action in current.actions"
            :key="action.label"
            type="button"
            class="m3-btn app-alert__action"
            :class="{
              'm3-btn--filled': action.variant === 'filled',
              'm3-btn--outlined': action.variant === 'outlined',
              'm3-btn--tonal': action.variant === 'tonal',
              'm3-btn--danger': action.variant === 'danger',
            }"
            @click="settleFeedback(action.value)"
          >
            {{ action.label }}
          </button>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.app-alert {
  position: fixed;
  inset: 0;
  z-index: 4000;
  display: grid;
  place-items: center;
  padding: 24px;
  background: rgb(0 0 0 / 40%);
}

.app-alert__card {
  width: min(340px, 100%);
  padding: 28px 24px 24px;
  border-radius: var(--md-shape-xl);
  background: var(--md-surface-container-high);
  box-shadow: 0 18px 48px rgb(0 0 0 / 26%);
  text-align: center;
  animation: app-alert-pop 260ms var(--md-ease-spring);
}

.app-alert__badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 64px;
  height: 64px;
  border-radius: var(--md-shape-full);
  background: var(--md-primary-container);
  color: var(--md-primary);
}

.app-alert__card--error .app-alert__badge,
.app-alert__card--danger .app-alert__badge {
  background: var(--md-error-container);
  color: var(--md-error);
}

.app-alert__card--info .app-alert__badge {
  background: var(--md-secondary-container);
  color: var(--md-on-secondary-container);
}

.app-alert__badge .md-icon {
  font-size: 34px;
}

.app-alert__title {
  margin: 16px 0 0;
  font-size: 1.25rem;
  font-weight: 600;
  line-height: 1.35;
  color: var(--md-on-surface);
  text-wrap: pretty;
}

/* A whole sentence reads as a message, not as a headline. */
.app-alert__title--long {
  font-size: 1rem;
  font-weight: 500;
  line-height: 1.45;
}

.app-alert__amount {
  margin: 6px 0 0;
  font-size: 1.75rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.4px;
  color: var(--md-on-surface);
}

.app-alert__message {
  margin: 10px 0 0;
  font-size: 0.9375rem;
  line-height: 1.5;
  color: var(--md-on-surface-variant);
  text-wrap: pretty;
}

.app-alert__meta {
  margin: 8px 0 0;
  font-size: 0.8125rem;
  color: var(--md-on-surface-variant);
  word-break: break-all;
}

.app-alert__actions {
  display: flex;
  gap: 12px;
  margin-top: 20px;
}

.app-alert__action {
  flex: 1;
  min-width: 0;
  padding: 0 10px;
}

/* Keep both labels on one line on very narrow phones by stacking. */
@media (max-width: 359px) {
  .app-alert__actions {
    flex-direction: column;
  }
}

.app-alert-enter-active,
.app-alert-leave-active {
  transition: opacity 200ms ease;
}

.app-alert-enter-from,
.app-alert-leave-to {
  opacity: 0;
}

@keyframes app-alert-pop {
  from {
    opacity: 0;
    transform: scale(0.92);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .app-alert__card {
    animation: none;
  }
}
</style>
