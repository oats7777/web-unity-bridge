import { type UnityEventParameters } from '@/types/unity-event-parameters';

const REGISTRY_KEY = '__webUnityBridge';

/** Anything that can receive an event for a single bridge instance. */
export interface InstanceDispatcher {
  dispatch(eventName: string, ...parameters: Array<UnityEventParameters>): UnityEventParameters;
}

/**
 * Page-level state shared by every bridge instance, plus the public API that
 * Unity `.jslib` code can call to route an event to a specific instance.
 */
interface BridgeRegistry {
  instances: Map<string, InstanceDispatcher>;
  canvases: Map<object, string>;
  loaderRefs: Map<string, number>;
  nextId: number;
  /** Route an event to a single instance by its id. */
  dispatch(instanceId: string, eventName: string, ...parameters: Array<UnityEventParameters>): UnityEventParameters;
  /** Route an event to the instance that owns the given canvas (e.g. `Module.canvas`). */
  dispatchByCanvas(canvas: object, eventName: string, ...parameters: Array<UnityEventParameters>): UnityEventParameters;
}

type RegistryWindow = Window & { [REGISTRY_KEY]?: BridgeRegistry };

/**
 * Returns the shared registry, creating it on first use. Creation also installs
 * the single global `window.dispatchUnityWebGLEvent`, which fans an event out to
 * every live instance for backward compatibility with existing `.jslib` builds.
 * New builds can instead target one instance via `window.__webUnityBridge`.
 */
function getRegistry(): BridgeRegistry {
  const registryWindow = window as RegistryWindow;
  const existing = registryWindow[REGISTRY_KEY];
  if (existing !== undefined) return existing;

  const registry: BridgeRegistry = {
    instances: new Map<string, InstanceDispatcher>(),
    canvases: new Map<object, string>(),
    loaderRefs: new Map<string, number>(),
    nextId: 0,
    dispatch(instanceId, eventName, ...parameters) {
      return registry.instances.get(instanceId)?.dispatch(eventName, ...parameters);
    },
    dispatchByCanvas(canvas, eventName, ...parameters) {
      const instanceId = registry.canvases.get(canvas);
      return instanceId === undefined ? undefined : registry.dispatch(instanceId, eventName, ...parameters);
    },
  };
  registryWindow[REGISTRY_KEY] = registry;

  window.dispatchUnityWebGLEvent = (eventName: string, ...parameters: Array<UnityEventParameters>) => {
    let returnValue: UnityEventParameters = undefined;
    registry.instances.forEach(instance => {
      const value = instance.dispatch(eventName, ...parameters);
      if (returnValue === undefined && value !== undefined) {
        returnValue = value;
      }
    });
    return returnValue;
  };

  return registry;
}

/** Allocates a process-unique id for a new bridge instance. */
export function createInstanceId(): string {
  const registry = getRegistry();
  registry.nextId += 1;
  return `wub-${registry.nextId}`;
}

export function registerInstance(instanceId: string, dispatcher: InstanceDispatcher): void {
  getRegistry().instances.set(instanceId, dispatcher);
}

export function unregisterInstance(instanceId: string): void {
  getRegistry().instances.delete(instanceId);
}

export function registerCanvas(canvas: object, instanceId: string): void {
  getRegistry().canvases.set(canvas, instanceId);
}

export function unregisterCanvas(canvas: object): void {
  getRegistry().canvases.delete(canvas);
}

/** Records that an instance is using the loader script at `resolvedUrl`. */
export function acquireLoader(resolvedUrl: string): void {
  const refs = getRegistry().loaderRefs;
  refs.set(resolvedUrl, (refs.get(resolvedUrl) ?? 0) + 1);
}

/**
 * Drops one reference to the loader script at `resolvedUrl`.
 * @returns the number of instances still using it; `0` means the caller may
 * safely remove the `<script>` element.
 */
export function releaseLoader(resolvedUrl: string): number {
  const refs = getRegistry().loaderRefs;
  const remaining = (refs.get(resolvedUrl) ?? 1) - 1;
  if (remaining <= 0) {
    refs.delete(resolvedUrl);
    return 0;
  }
  refs.set(resolvedUrl, remaining);
  return remaining;
}
