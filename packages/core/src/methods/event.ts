import { createInstanceId, type InstanceDispatcher, registerInstance, unregisterInstance } from '@/methods/registry';
import { type UnityEventParameters } from '@/types/unity-event-parameters';

export interface EventListener {
  eventName: string;
  callback: (...parameters: Array<UnityEventParameters>) => UnityEventParameters;
}

class EventMethod implements InstanceDispatcher {
  public readonly instanceId: string;
  private eventListeners: Array<EventListener> = [];

  constructor(instanceId?: string) {
    this.instanceId = instanceId ?? createInstanceId();
    registerInstance(this.instanceId, this);
  }

  /**
   * Invokes this instance's listeners for an event. Called by the shared global
   * dispatcher or the per-instance router — not intended to be called directly.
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
    unregisterInstance(this.instanceId);
  };
}

export default EventMethod;
