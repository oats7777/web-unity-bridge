import { describe, expect, it, vi } from 'vitest';

import EventMethod from '@/methods/event';
import {
  acquireLoader,
  createInstanceId,
  registerCanvas,
  releaseLoader,
  unregisterCanvas,
} from '@/methods/registry';

interface BridgeWindow extends Window {
  __webUnityBridge?: {
    dispatch(id: string, eventName: string, ...args: unknown[]): unknown;
    dispatchByCanvas(canvas: object, eventName: string, ...args: unknown[]): unknown;
  };
}

const registryApi = () => (window as BridgeWindow).__webUnityBridge!;

describe('registry: per-instance routing (P0-2 full)', () => {
  it('routes a targeted dispatch to only the matching instance', () => {
    const a = new EventMethod();
    const b = new EventMethod();
    const aCallback = vi.fn();
    const bCallback = vi.fn();
    a.addEventListener({ eventName: 'Score', callback: aCallback });
    b.addEventListener({ eventName: 'Score', callback: bCallback });

    registryApi().dispatch(a.instanceId, 'Score', 99);

    expect(aCallback).toHaveBeenCalledWith(99);
    expect(bCallback).not.toHaveBeenCalled();
  });

  it('routes by canvas to the instance that owns it', () => {
    const a = new EventMethod();
    const b = new EventMethod();
    const canvasA = document.createElement('canvas');
    const canvasB = document.createElement('canvas');
    registerCanvas(canvasA, a.instanceId);
    registerCanvas(canvasB, b.instanceId);

    const aCallback = vi.fn();
    const bCallback = vi.fn();
    a.addEventListener({ eventName: 'Hit', callback: aCallback });
    b.addEventListener({ eventName: 'Hit', callback: bCallback });

    registryApi().dispatchByCanvas(canvasB, 'Hit', 'x');

    expect(bCallback).toHaveBeenCalledWith('x');
    expect(aCallback).not.toHaveBeenCalled();
  });

  it('hands out unique instance ids', () => {
    const ids = new Set([createInstanceId(), createInstanceId(), createInstanceId()]);
    expect(ids.size).toBe(3);
  });

  it('ignores dispatch to an unknown or unregistered instance', () => {
    const a = new EventMethod();
    a.addEventListener({ eventName: 'Score', callback: vi.fn() });
    a.destroyEventListener();

    expect(() => registryApi().dispatch(a.instanceId, 'Score', 1)).not.toThrow();
    expect(registryApi().dispatch('does-not-exist', 'Score', 1)).toBeUndefined();
  });

  it('still fans the legacy global dispatcher out to every instance', () => {
    const a = new EventMethod();
    const b = new EventMethod();
    const aCallback = vi.fn();
    const bCallback = vi.fn();
    a.addEventListener({ eventName: 'Ping', callback: aCallback });
    b.addEventListener({ eventName: 'Ping', callback: bCallback });

    window.dispatchUnityWebGLEvent('Ping', 1);

    expect(aCallback).toHaveBeenCalledWith(1);
    expect(bCallback).toHaveBeenCalledWith(1);
  });

  it('forgets a canvas after unregister', () => {
    const a = new EventMethod();
    const canvas = document.createElement('canvas');
    registerCanvas(canvas, a.instanceId);
    const callback = vi.fn();
    a.addEventListener({ eventName: 'Hit', callback });

    unregisterCanvas(canvas);
    registryApi().dispatchByCanvas(canvas, 'Hit', 1);

    expect(callback).not.toHaveBeenCalled();
  });
});

describe('registry: loader ref-counting', () => {
  it('reports remaining references until the last release', () => {
    const url = 'https://example.com/Build/unity.loader.js';
    acquireLoader(url);
    acquireLoader(url);

    expect(releaseLoader(url)).toBe(1); // one instance still using it
    expect(releaseLoader(url)).toBe(0); // last release -> safe to remove
  });
});
