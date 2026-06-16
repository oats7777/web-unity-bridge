import { type UnityEventParameters } from '@/types/unity-event-parameters';

interface EventListener {
  eventName: string;
  callback: (...parameters: Array<UnityEventParameters>) => UnityEventParameters;
}

const REGISTRY_KEY = '__webUnityBridge';

interface BridgeRegistry {
  instances: Set<EventMethod>;
}

type RegistryWindow = Window & { [REGISTRY_KEY]?: BridgeRegistry };

/**
 * Returns the shared, page-level bridge registry, creating it (and installing
 * the single global `window.dispatchUnityWebGLEvent`) on first use.
 *
 * Unity's `.jslib` can only call a single global function, so historically each
 * instance overwrote `window.dispatchUnityWebGLEvent` — the last instance won
 * and every other instance went deaf, and any instance unmounting deleted the
 * dispatcher for the survivors. Instead we install the global dispatcher exactly
 * once and fan an event out to every registered instance, so multiple Unity
 * instances can coexist on one page without clobbering each other.
 */
const getRegistry = (): BridgeRegistry => {
  const registryWindow = window as RegistryWindow;
  let registry = registryWindow[REGISTRY_KEY];

  if (registry === undefined) {
    const created: BridgeRegistry = { instances: new Set<EventMethod>() };
    registry = created;
    registryWindow[REGISTRY_KEY] = created;

    window.dispatchUnityWebGLEvent = (eventName: string, ...parameters: Array<UnityEventParameters>) => {
      let returnValue: UnityEventParameters = undefined;
      created.instances.forEach(instance => {
        const value = instance.dispatch(eventName, ...parameters);
        if (returnValue === undefined && value !== undefined) {
          returnValue = value;
        }
      });
      return returnValue;
    };
  }

  return registry;
};

class EventMethod {
  private eventListeners: Array<EventListener> = [];

  constructor() {
    getRegistry().instances.add(this);
  }

  /**
   * Invokes this instance's listeners for an event. Called by the shared global
   * dispatcher — not intended to be called directly.
   * @internal
   */
  dispatch = (eventName: string, ...parameters: Array<UnityEventParameters>): UnityEventParameters => {
    let returnValue: UnityEventParameters = undefined;
    this.eventListeners.forEach(eventListener => {
      if (eventListener.eventName === eventName) {
        returnValue = eventListener.callback(...parameters);
      }
    });
    return returnValue;
  };

  addEventListener = ({ eventName, callback }: EventListener) => {
    this.eventListeners = [
      ...this.eventListeners,
      {
        eventName,
        callback,
      },
    ];
  };

  removeEventListener = ({ eventName, callback }: EventListener) => {
    this.eventListeners = this.eventListeners.filter(
      eventListener => eventListener.eventName !== eventName || eventListener.callback !== callback
    );
  };

  destroyEventListener = () => {
    this.eventListeners = [];
    (window as RegistryWindow)[REGISTRY_KEY]?.instances.delete(this);
  };
}

export default EventMethod;
