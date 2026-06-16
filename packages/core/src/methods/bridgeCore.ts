import { LOAD_STATUS, type UnityLoaderStatus } from '@/config/unity-loader-status';
import { CanvasMethod } from '@/methods/canvas';
import EventMethod from '@/methods/event';
import { ScriptLoaderMethod } from '@/methods/scriptLoader';
import { EventCallback, StatusEventMap, StatusEventMethod } from '@/methods/statusEvent';
import type { UnityConfig } from '@/types/unity-config';
import type { UnityInstance } from '@/types/unity-instance';
import { isBrowserEnvironment } from '@/utils/browser';

class BridgeCore {
  private scriptLoader: ScriptLoaderMethod;
  private config: UnityConfig;
  private canvasMethod: CanvasMethod | null = null;
  private event: EventMethod;
  private statusEvent: StatusEventMethod;
  private root: HTMLElement | HTMLCanvasElement | OffscreenCanvas;

  public status: UnityLoaderStatus = LOAD_STATUS.Loading;
  public progression = 0;
  public unityInstance: UnityInstance | null = null;
  public removeEventListener: EventMethod['removeEventListener'];
  public addEventListener: EventMethod['addEventListener'];

  constructor(root: HTMLElement | HTMLCanvasElement | OffscreenCanvas, config: UnityConfig) {
    if (isBrowserEnvironment !== true) {
      throw new Error('This method can only be used in the browser environment');
    }
    this.root = root;
    this.config = config;
    this.event = new EventMethod();
    this.scriptLoader = new ScriptLoaderMethod(config);
    this.statusEvent = new StatusEventMethod();
    this.scriptLoader.subscribe(this); // Add 'this' as an argument
    this.scriptLoader.load();

    // A canvas — HTMLCanvasElement or OffscreenCanvas — is used directly as the
    // Unity render target. Only a non-canvas container gets a managed child
    // canvas. HTMLCanvasElement extends HTMLElement, so it must be excluded here
    // to avoid nesting a <canvas> inside the canvas the caller provided.
    if (this.root instanceof HTMLElement && !(this.root instanceof HTMLCanvasElement)) {
      this.canvasMethod = new CanvasMethod(this.root);
    }

    this.removeEventListener = this.event.removeEventListener;
    this.addEventListener = this.event.addEventListener;
  }

  update = (status: UnityLoaderStatus) => {
    if (status === LOAD_STATUS.Loaded) {
      this.loadUnity();
    } else if (status === LOAD_STATUS.Error) {
      this.setError(new Error(`Failed to load the Unity loader script: ${this.config.loaderUrl}`));
    }
  };

  private loadUnity = async () => {
    try {
      this.unityInstance = await window.createUnityInstance(
        this.canvasMethod?.canvas ?? (this.root as HTMLCanvasElement),
        this.config,
        this.onProgress
      );
      this.status = LOAD_STATUS.Loaded;
    } catch (error) {
      this.setError(error instanceof Error ? error : new Error(String(error)));
    }
  };

  private setError = (error: Error) => {
    this.status = LOAD_STATUS.Error;
    this.statusEvent.emit('error', error);
  };

  private onProgress = (progression: number) => {
    this.progression = progression;
    this.statusEvent.emit('progress', progression);

    if (progression === 1) {
      this.statusEvent.emit('loaded', undefined);
    }
  };

  public statusAddEventListener = <T extends keyof StatusEventMap>(eventName: T, callback: EventCallback<T>) => {
    this.statusEvent.addEventListener(eventName, callback);
  };

  public statusRemoveEventListener = <T extends keyof StatusEventMap>(eventName: T, callback: EventCallback<T>) => {
    this.statusEvent.removeEventListener(eventName, callback);
  };

  /**
   * Quits the Unity instance and releases everything the bridge created.
   *
   * Teardown order matters: Unity must be fully quit *before* the canvas and
   * event listeners it relies on are removed, otherwise Unity's own input/resize
   * handlers can fire against detached nodes and crash. The returned promise
   * resolves once teardown is complete.
   */
  public unload = async () => {
    try {
      await this.unityInstance?.Quit();
    } catch (error) {
      // A failed Quit must not abort teardown or reject the unload — surface it
      // through the error channel (while listeners still exist) and tear down
      // everything else regardless.
      this.statusEvent.emit('error', error instanceof Error ? error : new Error(String(error)));
    } finally {
      this.event.destroyEventListener();
      this.statusEvent.destroyEventListener();
      this.canvasMethod?.unmount();
      this.scriptLoader.remove();
      this.unityInstance = null;
      this.status = LOAD_STATUS.Idle;
    }
  };

  /**
   * @deprecated Use {@link unload} instead, which can be awaited and tears down
   * in a Unity-safe order. Retained for backwards compatibility.
   */
  public unmount = () => {
    void this.unload();
  };
}

export { BridgeCore };
