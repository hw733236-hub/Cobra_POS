import { reactive } from 'vue';

/**
 * Global feedback layer.
 *
 * One card style for every confirm / result message in the app: the same
 * surface, radius and 56px pill buttons used by the payment success alert.
 * Toasts, dialogs and confirmations all resolve here so no screen can drift
 * back to a different button or dialog style.
 */
export type FeedbackTone = 'success' | 'error' | 'info' | 'danger';

export type FeedbackActionVariant = 'filled' | 'outlined' | 'tonal' | 'danger';

export interface FeedbackAction {
  label: string;
  value: boolean;
  variant: FeedbackActionVariant;
}

export interface FeedbackView {
  id: number;
  tone: FeedbackTone;
  icon: string;
  title: string;
  message?: string;
  amountFen?: number;
  detail?: string;
  actions: FeedbackAction[];
  dismissible: boolean;
  duration: number;
}

export const feedbackState = reactive<{ current: FeedbackView | null }>({
  current: null,
});

let resolver: ((value: boolean) => void) | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let seq = 0;

function clearTimer(): void {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
}

/** Close the current card and settle its promise. */
export function settleFeedback(value: boolean): void {
  clearTimer();
  feedbackState.current = null;
  const resolve = resolver;
  resolver = null;
  if (resolve) {
    resolve(value);
  }
}

function open(view: Omit<FeedbackView, 'id'>): Promise<boolean> {
  // A newer message replaces whatever is on screen; never carry an old answer.
  if (feedbackState.current) {
    settleFeedback(false);
  }
  feedbackState.current = { ...view, id: ++seq };
  if (view.duration > 0) {
    timer = setTimeout(() => settleFeedback(true), view.duration);
  }
  return new Promise<boolean>((resolve) => {
    resolver = resolve;
  });
}

export interface ToastInput {
  message: string;
  duration?: number;
}

function normalizeToast(input: string | ToastInput): ToastInput {
  return typeof input === 'string' ? { message: input } : input;
}

/** Short confirmation of a completed action, auto-dismissed. */
export function showSuccessToast(input: string | ToastInput): void {
  const { message, duration } = normalizeToast(input);
  void open({
    tone: 'success',
    icon: 'check',
    title: message,
    actions: [],
    dismissible: true,
    duration: duration ?? 1700,
  });
}

/** Something failed; stays a little longer because it needs reading. */
export function showFailToast(input: string | ToastInput): void {
  const { message, duration } = normalizeToast(input);
  void open({
    tone: 'error',
    icon: 'error',
    title: message,
    actions: [],
    dismissible: true,
    duration: duration ?? 2600,
  });
}

export interface DialogOptions {
  title: string;
  message?: string;
  confirmButtonText?: string;
  icon?: string;
  amountFen?: number;
  detail?: string;
}

/** Information that needs one acknowledgement (e.g. a generated password). */
export async function showDialog(options: DialogOptions): Promise<void> {
  await open({
    tone: 'info',
    icon: options.icon ?? 'info',
    title: options.title,
    message: options.message,
    amountFen: options.amountFen,
    detail: options.detail,
    actions: [
      { label: options.confirmButtonText ?? 'OK', value: true, variant: 'filled' },
    ],
    dismissible: true,
    duration: 0,
  });
}

export interface ConfirmOptions extends DialogOptions {
  cancelButtonText?: string;
  /** Legacy hook kept so existing calls can mark a destructive action. */
  className?: string;
  danger?: boolean;
}

/**
 * Two-button confirmation. Rejects when cancelled, matching the previous
 * `showConfirmDialog` contract so existing try/catch call sites stay valid.
 */
export async function showConfirmDialog(
  options: ConfirmOptions,
): Promise<void> {
  const danger =
    options.danger ?? Boolean(options.className?.includes('app-dialog--danger'));
  const confirmed = await open({
    tone: danger ? 'danger' : 'info',
    icon: options.icon ?? (danger ? 'warning' : 'help'),
    title: options.title,
    message: options.message,
    amountFen: options.amountFen,
    detail: options.detail,
    actions: [
      {
        label: options.cancelButtonText ?? 'Cancel',
        value: false,
        variant: 'outlined',
      },
      {
        label: options.confirmButtonText ?? 'Confirm',
        value: true,
        variant: danger ? 'danger' : 'filled',
      },
    ],
    dismissible: true,
    duration: 0,
  });
  if (!confirmed) {
    throw new Error('cancel');
  }
}

export interface SuccessAlertOptions {
  title: string;
  message?: string;
  amountFen?: number;
  detail?: string;
  duration?: number;
}

/** The headline success card (payment, and any flow that needs a pause). */
export function showSuccessAlert(
  options: SuccessAlertOptions,
): Promise<boolean> {
  return open({
    tone: 'success',
    icon: 'check',
    title: options.title,
    message: options.message,
    amountFen: options.amountFen,
    detail: options.detail,
    actions: [],
    dismissible: false,
    duration: options.duration ?? 1800,
  });
}
