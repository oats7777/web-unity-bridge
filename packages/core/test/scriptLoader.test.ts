import { beforeEach, describe, expect, it, vi } from 'vitest';

import { LOAD_STATUS } from '@/config/unity-loader-status';
import { ScriptLoaderMethod } from '@/methods/scriptLoader';

const findLoaderScripts = (src: string) =>
  Array.from(document.querySelectorAll<HTMLScriptElement>('script[src]')).filter(
    script => script.getAttribute('src') === src
  );

describe('ScriptLoaderMethod (P0-5: URL normalization & handler dedup)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('appends exactly one loader script', () => {
    const loader = new ScriptLoaderMethod({ loaderUrl: 'Build/unity.loader.js' } as never);
    loader.load();

    expect(findLoaderScripts('Build/unity.loader.js')).toHaveLength(1);
  });

  it('does not create a duplicate script when a relative URL resolves to an existing absolute one', () => {
    const first = new ScriptLoaderMethod({ loaderUrl: 'Build/unity.loader.js' } as never);
    first.load();

    // A second instance configured with an absolute URL pointing at the same file
    // must reuse the existing <script>, not append a second one.
    const absolute = new URL('Build/unity.loader.js', window.location.href).href;
    const second = new ScriptLoaderMethod({ loaderUrl: absolute } as never);
    second.load();

    const all = Array.from(document.querySelectorAll<HTMLScriptElement>('script[src]')).filter(
      script => script.src === absolute
    );
    expect(all).toHaveLength(1);
  });

  it('treats an in-flight existing script as loading, not failed', () => {
    // Seed an already-present, still-loading loader script (as another instance
    // would have created it). Done directly so the assertion is independent of
    // happy-dom's inability to actually fetch external scripts.
    const inFlight = document.createElement('script');
    inFlight.src = 'Build/unity.loader.js';
    inFlight.setAttribute('data-status', LOAD_STATUS.Loading);
    document.body.appendChild(inFlight);

    const loader = new ScriptLoaderMethod({ loaderUrl: 'Build/unity.loader.js' } as never);
    loader.load();

    // Must adopt the in-flight script (no duplicate) and stay in Loading.
    expect(loader.status).toBe(LOAD_STATUS.Loading);
    expect(findLoaderScripts('Build/unity.loader.js')).toHaveLength(1);
  });

  it('notifies observers once (no double-fire) when the script loads', () => {
    const loader = new ScriptLoaderMethod({ loaderUrl: 'Build/unity.loader.js' } as never);
    const observer = { update: vi.fn() };
    loader.subscribe(observer);
    loader.load();

    const script = findLoaderScripts('Build/unity.loader.js')[0];
    script.dispatchEvent(new Event('load'));

    const loadedCalls = observer.update.mock.calls.filter(call => call[0] === LOAD_STATUS.Loaded);
    expect(loadedCalls).toHaveLength(1);
    expect(loader.status).toBe(LOAD_STATUS.Loaded);
  });

  it('reports Idle when no loaderUrl is configured', () => {
    const loader = new ScriptLoaderMethod({ loaderUrl: '' } as never);
    loader.load();

    expect(loader.status).toBe(LOAD_STATUS.Idle);
  });
});
