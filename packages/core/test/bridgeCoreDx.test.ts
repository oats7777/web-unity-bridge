import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BridgeCore } from '@/methods/bridgeCore';

const LOADER_URL = 'Build/unity.loader.js';
const CONFIG = {
  loaderUrl: LOADER_URL,
  dataUrl: 'Build/unity.data',
  frameworkUrl: 'Build/unity.framework.js',
  codeUrl: 'Build/unity.wasm',
};

interface BridgeWindow extends Window {
  __webUnityBridge?: {
    dispatch(id: string, eventName: string, ...args: unknown[]): unknown;
  };
}

// happy-dom cannot fetch an external <script> and synchronously fires `error` on
// any it sees, so the real async load path can't be exercised here. Seeding a
// script with a known data-status drives the loader deterministically through
// its "loader already present" code path. No handler is attached to the seeded
// element until ScriptLoaderMethod adopts it, so the spurious error is inert.
const seedLoaderScript = (status: 'Loaded' | 'Loading') => {
  const script = document.createElement('script');
  script.src = LOADER_URL;
  script.setAttribute('data-status', status);
  document.body.appendChild(script);
  return script;
};

const loaderScripts = () =>
  Array.from(document.querySelectorAll<HTMLScriptElement>('script[src]')).filter(
    s => s.getAttribute('src') === LOADER_URL
  );

const makeUnityInstance = () => ({
  SendMessage: vi.fn(),
  SetFullscreen: vi.fn(),
  Quit: vi.fn().mockResolvedValue(undefined),
});

describe('BridgeCore DX', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  describe('whenReady()', () => {
    it('resolves once Unity finishes loading', async () => {
      window.createUnityInstance = vi.fn().mockResolvedValue(makeUnityInstance());
      seedLoaderScript('Loaded');
      const bridge = new BridgeCore(document.createElement('div'), CONFIG);

      await expect(bridge.whenReady()).resolves.toBeUndefined();
    });

    it('rejects when createUnityInstance fails', async () => {
      window.createUnityInstance = vi.fn().mockRejectedValue(new Error('boom'));
      seedLoaderScript('Loaded');
      const bridge = new BridgeCore(document.createElement('div'), CONFIG);

      await expect(bridge.whenReady()).rejects.toThrow('boom');
    });

    it('rejects if the bridge is unloaded before loading completes', async () => {
      window.createUnityInstance = vi.fn();
      seedLoaderScript('Loading'); // in-flight: bridge stays in Loading
      const bridge = new BridgeCore(document.createElement('div'), CONFIG);
      const ready = bridge.whenReady();

      await bridge.unload();

      await expect(ready).rejects.toThrow(/unloaded/i);
    });
  });

  describe('send()', () => {
    it('queues messages before load and flushes them in order afterwards', async () => {
      const instance = makeUnityInstance();
      window.createUnityInstance = vi.fn().mockResolvedValue(instance);
      const script = seedLoaderScript('Loading'); // start in-flight so sends queue
      const bridge = new BridgeCore(document.createElement('div'), CONFIG);

      bridge.send('GameManager', 'Start');
      bridge.send('Player', 'SetProfile', { name: 'Ada' });
      expect(instance.SendMessage).not.toHaveBeenCalled();

      script.dispatchEvent(new Event('load')); // loader finishes -> flush queue
      await bridge.whenReady();

      expect(instance.SendMessage).toHaveBeenNthCalledWith(1, 'GameManager', 'Start', undefined);
      expect(instance.SendMessage).toHaveBeenNthCalledWith(2, 'Player', 'SetProfile', JSON.stringify({ name: 'Ada' }));
    });

    it('sends straight through once loaded', async () => {
      const instance = makeUnityInstance();
      window.createUnityInstance = vi.fn().mockResolvedValue(instance);
      seedLoaderScript('Loaded');
      const bridge = new BridgeCore(document.createElement('div'), CONFIG);
      await bridge.whenReady();

      bridge.send('GameManager', 'SetLevel', 3);

      expect(instance.SendMessage).toHaveBeenLastCalledWith('GameManager', 'SetLevel', 3);
    });
  });

  describe('on()/off() with per-instance routing', () => {
    it('delivers a targeted dispatch only to the addressed instance', () => {
      window.createUnityInstance = vi.fn();
      const a = new BridgeCore<{ Hit: number }>(document.createElement('div'), CONFIG);
      const b = new BridgeCore<{ Hit: number }>(document.createElement('div'), CONFIG);
      const aCallback = vi.fn();
      const bCallback = vi.fn();
      a.on('Hit', aCallback);
      b.on('Hit', bCallback);

      (window as BridgeWindow).__webUnityBridge!.dispatch(a.instanceId, 'Hit', 7);

      expect(aCallback).toHaveBeenCalledWith(7);
      expect(bCallback).not.toHaveBeenCalled();
    });

    it('off() stops further delivery', () => {
      window.createUnityInstance = vi.fn();
      const bridge = new BridgeCore<{ Hit: number }>(document.createElement('div'), CONFIG);
      const callback = vi.fn();
      bridge.on('Hit', callback);
      bridge.off('Hit', callback);

      window.dispatchUnityWebGLEvent('Hit', 1);

      expect(callback).not.toHaveBeenCalled();
    });
  });

  describe('shared loader ref-counting across instances', () => {
    it('keeps the loader script until the last instance unloads', async () => {
      window.createUnityInstance = vi.fn().mockResolvedValue(makeUnityInstance());
      const a = new BridgeCore(document.createElement('div'), CONFIG);
      const b = new BridgeCore(document.createElement('div'), CONFIG);

      // Both instances share a single loader <script>.
      expect(loaderScripts()).toHaveLength(1);

      await a.unload();
      expect(loaderScripts()).toHaveLength(1); // b still uses it

      await b.unload();
      expect(loaderScripts()).toHaveLength(0); // last release removes it
    });
  });

  describe('instanceId', () => {
    it('assigns a unique id per instance', () => {
      window.createUnityInstance = vi.fn();
      const a = new BridgeCore(document.createElement('div'), CONFIG);
      const b = new BridgeCore(document.createElement('div'), CONFIG);

      expect(a.instanceId).toBeTruthy();
      expect(a.instanceId).not.toBe(b.instanceId);
    });
  });
});
