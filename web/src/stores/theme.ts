import { defineStore } from 'pinia';
import { computed, ref } from 'vue';

/** `system` follows the OS, `light` / `dark` are explicit user choices. */
export type ThemeMode = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'cobra_theme';
const DARK_QUERY = '(prefers-color-scheme: dark)';
const THEME_COLORS = { light: '#fbf8ff', dark: '#121318' } as const;

function readMode(): ThemeMode {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'system') {
      return saved;
    }
  } catch {
    // localStorage may be blocked (private mode); fall back to the system theme.
  }
  return 'system';
}

function systemPrefersDark(): boolean {
  return window.matchMedia(DARK_QUERY).matches;
}

function paint(isDark: boolean): void {
  const root = document.documentElement;
  root.dataset.theme = isDark ? 'dark' : 'light';
  const meta = document.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"]',
  );
  // The static tags carry media queries; the runtime one wins by coming last.
  if (meta) {
    meta.removeAttribute('media');
    meta.content = THEME_COLORS[isDark ? 'dark' : 'light'];
  }
}

export const useThemeStore = defineStore('theme', () => {
  const mode = ref<ThemeMode>(readMode());
  const systemDark = ref(systemPrefersDark());

  const isDark = computed(
    () => mode.value === 'dark' || (mode.value === 'system' && systemDark.value),
  );

  let media: MediaQueryList | null = null;

  function apply(): void {
    paint(isDark.value);
  }

  function setMode(next: ThemeMode): void {
    mode.value = next;
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage failures: the choice still applies for this session.
    }
    apply();
  }

  function toggle(value: boolean): void {
    setMode(value ? 'dark' : 'light');
  }

  function init(): void {
    apply();
    if (media) {
      return;
    }
    media = window.matchMedia(DARK_QUERY);
    media.addEventListener('change', (event) => {
      systemDark.value = event.matches;
      apply();
    });
  }

  return { mode, systemDark, isDark, setMode, toggle, init };
});