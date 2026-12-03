import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  feedbackState,
  settleFeedback,
  showConfirmDialog,
  showDialog,
  showFailToast,
  showSuccessToast,
} from '../feedback';

describe('feedback', () => {
  beforeEach(() => {
    settleFeedback(false);
    vi.useRealTimers();
  });

  it('shows a success toast and dismisses itself', async () => {
    vi.useFakeTimers();
    showSuccessToast('Refund policy saved');

    expect(feedbackState.current?.tone).toBe('success');
    expect(feedbackState.current?.title).toBe('Refund policy saved');
    expect(feedbackState.current?.actions).toEqual([]);

    await vi.advanceTimersByTimeAsync(1700);
    expect(feedbackState.current).toBeNull();
  });

  it('keeps failures on screen longer than confirmations', async () => {
    vi.useFakeTimers();
    showFailToast('Enter a whole number');

    expect(feedbackState.current?.tone).toBe('error');

    await vi.advanceTimersByTimeAsync(1700);
    expect(feedbackState.current?.tone).toBe('error');

    await vi.advanceTimersByTimeAsync(900);
    expect(feedbackState.current).toBeNull();
  });

  it('waits for an acknowledgement on a dialog', async () => {
    vi.useFakeTimers();
    let done = false;
    void showDialog({ title: 'Account created', message: '10000042 / abc123' })
      .then(() => {
        done = true;
      });

    expect(feedbackState.current?.actions).toHaveLength(1);
    expect(feedbackState.current?.actions[0].label).toBe('OK');

    await vi.advanceTimersByTimeAsync(5000);
    expect(done).toBe(false);
    expect(feedbackState.current).not.toBeNull();

    settleFeedback(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe(true);
    expect(feedbackState.current).toBeNull();
  });

  it('marks destructive confirmations with a danger tone', async () => {
    const pending = showConfirmDialog({
      title: 'Delete product',
      message: 'This cannot be undone.',
      confirmButtonText: 'Delete',
      className: 'app-dialog--danger',
    });
    pending.catch(() => undefined);

    expect(feedbackState.current?.tone).toBe('danger');
    expect(feedbackState.current?.actions.map((action) => action.variant)).toEqual([
      'outlined',
      'danger',
    ]);
    expect(feedbackState.current?.actions.map((action) => action.label)).toEqual([
      'Cancel',
      'Delete',
    ]);

    settleFeedback(false);
    await expect(pending).rejects.toThrow('cancel');
  });

  it('resolves a confirmation when the action is taken', async () => {
    const pending = showConfirmDialog({
      title: 'Save changes?',
      confirmButtonText: 'Save',
    });

    expect(feedbackState.current?.tone).toBe('info');
    settleFeedback(true);
    await expect(pending).resolves.toBeUndefined();
  });

  it('settles a replaced confirmation instead of leaving it pending', async () => {
    const pending = showConfirmDialog({ title: 'Save changes?' });
    pending.catch(() => undefined);

    showSuccessToast('Saved');
    expect(feedbackState.current?.tone).toBe('success');
    await expect(pending).rejects.toThrow('cancel');
  });
});
