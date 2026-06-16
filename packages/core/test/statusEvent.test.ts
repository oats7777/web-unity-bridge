import { describe, expect, it, vi } from 'vitest';

import { StatusEventMethod } from '@/methods/statusEvent';

describe('StatusEventMethod (P0-6: error channel)', () => {
  it('emits typed error events to registered listeners', () => {
    const status = new StatusEventMethod();
    const onError = vi.fn();
    const failure = new Error('boom');

    status.addEventListener('error', onError);
    status.emit('error', failure);

    expect(onError).toHaveBeenCalledWith(failure);
  });

  it('still delivers progress and loaded events', () => {
    const status = new StatusEventMethod();
    const onProgress = vi.fn();
    const onLoaded = vi.fn();

    status.addEventListener('progress', onProgress);
    status.addEventListener('loaded', onLoaded);
    status.emit('progress', 0.5);
    status.emit('loaded', undefined);

    expect(onProgress).toHaveBeenCalledWith(0.5);
    expect(onLoaded).toHaveBeenCalledTimes(1);
  });
});
