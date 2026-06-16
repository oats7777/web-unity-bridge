import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BridgeCore } from '@/methods/bridgeCore';

const LOADER_URL = 'Build/unity.loader.js';
const CONFIG = {
  loaderUrl: LOADER_URL,
  dataUrl: 'Build/unity.data',
  frameworkUrl: 'Build/unity.framework.js',
  codeUrl: 'Build/unity.wasm',
};

/** Fire the loader script's `load` event so BridgeCore proceeds to createUnityInstance. */
const completeLoaderScript = () => {
  const script = Array.from(document.querySelectorAll<HTMLScriptElement>('script[src]')).find(
    s => s.getAttribute('src') === LOADER_URL
  );
  script?.dispatchEvent(new Event('load'));
};

const makeUnityInstance = (overrides: Partial<{ Quit: () => Promise<void> }> = {}) => ({
  SendMessage: vi.fn(),
  SetFullscreen: vi.fn(),
  Quit: overrides.Quit ?? vi.fn().mockResolvedValue(undefined),
});

describe('BridgeCore', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  describe('P0-3: load error handling & status transitions', () => {
    it('transitions status to Loaded and exposes the instance on success', async () => {
      const instance = makeUnityInstance();
      window.createUnityInstance = vi.fn().mockResolvedValue(instance);

      const container = document.createElement('div');
      const bridge = new BridgeCore(container, CONFIG);
      completeLoaderScript();

      await vi.waitFor(() => expect(bridge.status).toBe('Loaded'));
      expect(bridge.unityInstance).toBe(instance);
    });

    it('transitions to Error and emits a typed error when createUnityInstance rejects', async () => {
      const failure = new Error('wasm boom');
      window.createUnityInstance = vi.fn().mockRejectedValue(failure);
      const onError = vi.fn();

      const container = document.createElement('div');
      const bridge = new BridgeCore(container, CONFIG);
      bridge.statusAddEventListener('error', onError);
      completeLoaderScript();

      await vi.waitFor(() => expect(bridge.status).toBe('Error'));
      expect(onError).toHaveBeenCalledWith(failure);
      expect(bridge.unityInstance).toBeNull();
    });

    it('emits an error when the loader script itself fails', async () => {
      window.createUnityInstance = vi.fn();
      const onError = vi.fn();

      const container = document.createElement('div');
      const bridge = new BridgeCore(container, CONFIG);
      bridge.statusAddEventListener('error', onError);

      const script = Array.from(document.querySelectorAll<HTMLScriptElement>('script[src]')).find(
        s => s.getAttribute('src') === LOADER_URL
      );
      script?.dispatchEvent(new Event('error'));

      await vi.waitFor(() => expect(bridge.status).toBe('Error'));
      expect(onError).toHaveBeenCalledOnce();
      expect(window.createUnityInstance).not.toHaveBeenCalled();
    });
  });

  describe('P0-7: canvas root is used directly without nesting', () => {
    it('passes a provided HTMLCanvasElement straight to Unity and adds no child canvas', async () => {
      const instance = makeUnityInstance();
      const createUnityInstance = vi.fn().mockResolvedValue(instance);
      window.createUnityInstance = createUnityInstance;

      const canvas = document.createElement('canvas');
      document.body.appendChild(canvas);
      new BridgeCore(canvas, CONFIG);
      completeLoaderScript();

      await vi.waitFor(() => expect(createUnityInstance).toHaveBeenCalled());
      expect(createUnityInstance.mock.calls[0][0]).toBe(canvas);
      expect(canvas.querySelector('canvas')).toBeNull();
    });

    it('creates a managed child canvas for a non-canvas container', async () => {
      const instance = makeUnityInstance();
      const createUnityInstance = vi.fn().mockResolvedValue(instance);
      window.createUnityInstance = createUnityInstance;

      const container = document.createElement('div');
      document.body.appendChild(container);
      new BridgeCore(container, CONFIG);
      completeLoaderScript();

      await vi.waitFor(() => expect(createUnityInstance).toHaveBeenCalled());
      const renderTarget = createUnityInstance.mock.calls[0][0] as HTMLElement;
      expect(renderTarget.tagName).toBe('CANVAS');
      expect(renderTarget.parentNode).toBe(container);
    });
  });

  describe('P0-8: unload tears down in a Unity-safe order', () => {
    it('quits Unity before detaching the canvas, then cleans up', async () => {
      const container = document.createElement('div');
      document.body.appendChild(container);

      let canvasAttachedDuringQuit: boolean | null = null;
      const instance = makeUnityInstance({
        Quit: vi.fn().mockImplementation(async () => {
          // At this point the canvas Unity rendered into must still be attached.
          canvasAttachedDuringQuit = container.querySelector('canvas') !== null;
        }),
      });
      window.createUnityInstance = vi.fn().mockResolvedValue(instance);

      const bridge = new BridgeCore(container, CONFIG);
      completeLoaderScript();
      await vi.waitFor(() => expect(bridge.status).toBe('Loaded'));

      await bridge.unload();

      expect(instance.Quit).toHaveBeenCalledOnce();
      expect(canvasAttachedDuringQuit).toBe(true);
      expect(container.querySelector('canvas')).toBeNull();
      expect(bridge.unityInstance).toBeNull();
      expect(bridge.status).toBe('Idle');
    });

    it('still completes teardown when Quit rejects', async () => {
      const container = document.createElement('div');
      document.body.appendChild(container);
      const instance = makeUnityInstance({ Quit: vi.fn().mockRejectedValue(new Error('quit failed')) });
      window.createUnityInstance = vi.fn().mockResolvedValue(instance);

      const bridge = new BridgeCore(container, CONFIG);
      completeLoaderScript();
      await vi.waitFor(() => expect(bridge.status).toBe('Loaded'));

      await expect(bridge.unload()).resolves.toBeUndefined();
      expect(container.querySelector('canvas')).toBeNull();
      expect(bridge.unityInstance).toBeNull();
    });
  });
});
