import { beforeEach, describe, expect, it, vi } from 'vitest';

import EventMethod from '@/methods/event';

describe('EventMethod (P0-1: removeEventListener)', () => {
  let event: EventMethod;

  beforeEach(() => {
    event = new EventMethod();
  });

  it('removes a previously added listener so it no longer fires', () => {
    const callback = vi.fn();
    event.addEventListener({ eventName: 'SetScore', callback });

    event.removeEventListener({ eventName: 'SetScore', callback });
    event.dispatch('SetScore', 10);

    expect(callback).not.toHaveBeenCalled();
  });

  it('removes only the targeted listener and leaves the others intact', () => {
    const keep = vi.fn();
    const drop = vi.fn();
    event.addEventListener({ eventName: 'SetScore', callback: keep });
    event.addEventListener({ eventName: 'SetScore', callback: drop });

    event.removeEventListener({ eventName: 'SetScore', callback: drop });
    event.dispatch('SetScore', 1);

    expect(drop).not.toHaveBeenCalled();
    expect(keep).toHaveBeenCalledWith(1);
  });
});

describe('EventMethod (P0-2: per-instance registry, no global clobbering)', () => {
  it('installs a single shared global dispatcher that fans out to every instance', () => {
    const a = new EventMethod();
    const b = new EventMethod();
    const aCallback = vi.fn();
    const bCallback = vi.fn();
    a.addEventListener({ eventName: 'Ping', callback: aCallback });
    b.addEventListener({ eventName: 'Ping', callback: bCallback });

    window.dispatchUnityWebGLEvent('Ping', 42);

    expect(aCallback).toHaveBeenCalledWith(42);
    expect(bCallback).toHaveBeenCalledWith(42);
  });

  it('keeps surviving instances working after another instance is destroyed', () => {
    const a = new EventMethod();
    const b = new EventMethod();
    const aCallback = vi.fn();
    const bCallback = vi.fn();
    a.addEventListener({ eventName: 'Ping', callback: aCallback });
    b.addEventListener({ eventName: 'Ping', callback: bCallback });

    a.destroyEventListener();
    window.dispatchUnityWebGLEvent('Ping', 7);

    expect(aCallback).not.toHaveBeenCalled();
    expect(bCallback).toHaveBeenCalledWith(7);
  });

  it('returns the first defined value produced by any instance listener', () => {
    const a = new EventMethod();
    const b = new EventMethod();
    a.addEventListener({ eventName: 'Ask', callback: () => undefined });
    b.addEventListener({ eventName: 'Ask', callback: () => 'answer' });

    expect(window.dispatchUnityWebGLEvent('Ask')).toBe('answer');
  });
});
