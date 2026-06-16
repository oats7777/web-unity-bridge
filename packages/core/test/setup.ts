import { afterEach } from 'vitest';

/**
 * A controllable ResizeObserver stub. happy-dom does not implement one, and
 * tests need to trigger resize callbacks deterministically. The latest set of
 * live instances is exposed so tests can drive `trigger()`.
 */
export class TestResizeObserver implements ResizeObserver {
  static instances: TestResizeObserver[] = [];

  public callback: ResizeObserverCallback;
  private observed = new Set<Element>();

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
    TestResizeObserver.instances.push(this);
  }

  observe(target: Element): void {
    this.observed.add(target);
  }

  unobserve(target: Element): void {
    this.observed.delete(target);
  }

  disconnect(): void {
    this.observed.clear();
  }

  /** Test helper: fire the callback with a fake content-box of the given size. */
  trigger(width: number, height: number): void {
    const entries = Array.from(this.observed).map(
      target =>
        ({
          target,
          contentRect: { width, height, top: 0, left: 0, right: width, bottom: height, x: 0, y: 0 },
        }) as unknown as ResizeObserverEntry
    );
    this.callback(entries, this);
  }
}

(globalThis as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver =
  TestResizeObserver as unknown as typeof ResizeObserver;

afterEach(() => {
  // Reset the shared page-level bridge state so instances never leak across tests.
  const w = window as unknown as Record<string, unknown>;
  delete w.__webUnityBridge;
  delete w.dispatchUnityWebGLEvent;
  delete w.createUnityInstance;
  TestResizeObserver.instances = [];
  document.body.innerHTML = '';
  document.head.innerHTML = '';
});
