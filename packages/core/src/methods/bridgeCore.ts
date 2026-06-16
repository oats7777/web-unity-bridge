import { LOAD_STATUS, type UnityLoaderStatus } from '@/config/unity-loader-status';
import { CanvasMethod } from '@/methods/canvas';
import EventMethod, { type EventListener } from '@/methods/event';
import { createInstanceId, registerCanvas, unregisterCanvas } from '@/methods/registry';
import { ScriptLoaderMethod } from '@/methods/scriptLoader';
import { EventCallback, StatusEventMap, StatusEventMethod } from '@/methods/statusEvent';
import type { UnityConfig } from '@/types/unity-config';
import type { UnityEventParameters } from '@/types/unity-event-parameters';
import type { UnityInstance } from '@/types/unity-instance';
import { isBrowserEnvironment } from '@/utils/browser';

/** A value that can be sent into Unity via SendMessage (objects are JSON-encoded). */
type SendableParameter = string | number | object;

interface QueuedMessage {
  objectName: string;
  methodName: string;
  parameter?: string | number;
}

/**
 * Default event map: every event name maps to a raw Unity parameter. Pass your
 * own map (`new BridgeCore<{ GameOver: number }>(...)`) for compile-time-checked
 * `on`/`off` payloads.
 */
type DefaultEventMap = Record<string, UnityEventParameters>;

class BridgeCore<TEvents extends Record<string, unknown> = DefaultEventMap> {
  private scriptLoader: ScriptLoaderMethod;
  private config: UnityConfig;
  private canvasMethod: CanvasMethod | null = null;
  private event: EventMethod;
  private statusEvent: StatusEventMethod;
  private root: HTMLElement | HTMLCanvasElement | OffscreenCanvas;
  private renderTarget: HTMLCanvasElement | OffscreenCanvas | null = null;

  private readyPromise: Promise<void>;
  private resolveReady!: () => void;
  private rejectReady!: (error: Error) => void;
  private readySettled = false;
  private sendQueue: Array<QueuedMessage> = [];

  /** Stable, page-unique id for this instance (used by per-instance event routing). */
  public readonly instanceId: string;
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
    this.instanceId = createInstanceId();
    this.event = new EventMethod(this.instanceId);
    this.scriptLoader = new ScriptLoaderMethod(config);
    this.statusEvent = new StatusEventMethod();

    this.readyPromise = new Promise<void>((resolve, reject) => {
      this.resolveReady = resolve;
      this.rejectReady = reject;
    });
    // Mark the promise as handled so an early error never surfaces as an
    // unhandled rejection when the consumer hasn't called whenReady() yet.
    void this.readyPromise.catch(() => undefined);

    // A canvas — HTMLCanvasElement or OffscreenCanvas — is used directly as the
    // Unity render target. Only a non-canvas container gets a managed child
    // canvas. HTMLCanvasElement extends HTMLElement, so it must be excluded here
    // to avoid nesting a <canvas> inside the canvas the caller provided.
    if (this.root instanceof HTMLCanvasElement) {
      this.renderTarget = this.root;
    } else if (this.root instanceof HTMLElement) {
      this.canvasMethod = new CanvasMethod(this.root);
      this.renderTarget = this.canvasMethod.canvas;
    } else {
      this.renderTarget = this.root;
    }
    if (this.renderTarget !== null) {
      registerCanvas(this.renderTarget, this.instanceId);
    }

    this.removeEventListener = this.event.removeEventListener;
    this.addEventListener = this.event.addEventListener;

    // Start loading last: scriptLoader.load() can synchronously notify this
    // instance (e.g. an already-cached or immediately-failing script), so every
    // field it touches (readyPromise, renderTarget, listeners) must be set first.
    this.scriptLoader.subscribe(this);
    this.scriptLoader.load();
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
        (this.renderTarget as HTMLCanvasElement) ?? (this.root as HTMLCanvasElement),
        this.config,
        this.onProgress
      );
      this.status = LOAD_STATUS.Loaded;
      this.flushSendQueue();
      this.settleReadySuccess();
    } catch (error) {
      this.setError(error instanceof Error ? error : new Error(String(error)));
    }
  };

  private setError = (error: Error) => {
    this.status = LOAD_STATUS.Error;
    this.statusEvent.emit('error', error);
    this.settleReadyError(error);
  };

  private settleReadySuccess = () => {
    if (this.readySettled) return;
    this.readySettled = true;
    this.resolveReady();
  };

  private settleReadyError = (error: Error) => {
    if (this.readySettled) return;
    this.readySettled = true;
    this.rejectReady(error);
  };

  private onProgress = (progression: number) => {
    this.progression = progression;
    this.statusEvent.emit('progress', progression);

    if (progression === 1) {
      this.statusEvent.emit('loaded', undefined);
    }
  };

  /**
   * Resolves once Unity has finished loading, or rejects if loading failed (or
   * the bridge was unloaded first). Safe to call any number of times.
   */
  public whenReady = (): Promise<void> => this.readyPromise;

  /**
   * Sends a message into Unity. Objects are JSON-encoded automatically. If Unity
   * has not finished loading, the message is queued and flushed on load.
   */
  public send = (objectName: string, methodName: string, parameter?: SendableParameter) => {
    const marshalled = typeof parameter === 'object' && parameter !== null ? JSON.stringify(parameter) : parameter;

    if (this.status === LOAD_STATUS.Loaded && this.unityInstance !== null) {
      this.unityInstance.SendMessage(objectName, methodName, marshalled);
    } else {
      this.sendQueue.push({ objectName, methodName, parameter: marshalled });
    }
  };

  private flushSendQueue = () => {
    if (this.unityInstance === null) return;
    const queued = this.sendQueue;
    this.sendQueue = [];
    for (const message of queued) {
      this.unityInstance.SendMessage(message.objectName, message.methodName, message.parameter);
    }
  };

  /** Subscribe to an event dispatched from Unity. Typed by the instance's event map. */
  public on = <K extends keyof TEvents & string>(eventName: K, callback: (payload: TEvents[K]) => void) => {
    this.event.addEventListener({ eventName, callback: callback as EventListener['callback'] });
  };

  /** Unsubscribe a previously registered `on` listener (same callback reference). */
  public off = <K extends keyof TEvents & string>(eventName: K, callback: (payload: TEvents[K]) => void) => {
    this.event.removeEventListener({ eventName, callback: callback as EventListener['callback'] });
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
      this.settleReadyError(new Error('Bridge unloaded before Unity finished loading'));
      this.event.destroyEventListener();
      this.statusEvent.destroyEventListener();
      if (this.renderTarget !== null) {
        unregisterCanvas(this.renderTarget);
      }
      this.canvasMethod?.unmount();
      this.scriptLoader.remove();
      this.sendQueue = [];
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
