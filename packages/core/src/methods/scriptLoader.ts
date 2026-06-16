import { LOAD_STATUS } from '@/config/unity-loader-status';
import type { UnityLoaderStatus } from '@/config/unity-loader-status';
import { Observable } from '@/methods/observable';
import { acquireLoader, releaseLoader } from '@/methods/registry';
import type { UnityConfig } from '@/types/unity-config';

class ScriptLoaderMethod extends Observable<UnityLoaderStatus> {
  public status: UnityLoaderStatus = LOAD_STATUS.Loading;
  public config: UnityConfig;

  constructor(config: UnityConfig) {
    super();
    this.config = config;
  }

  private setStatus = (status: UnityLoaderStatus) => {
    this.status = status;
    this.notifyObservers(status);
  };

  /**
   * Resolves the configured loader URL against the document base so the same
   * script is matched regardless of whether it was written as a relative or
   * absolute URL. Returns `null` when no loader URL is configured.
   */
  private resolvedLoaderUrl = (): string | null => {
    if (!this.config.loaderUrl) return null;
    return new URL(this.config.loaderUrl, window.location.href).href;
  };

  /** Finds an existing loader script by comparing fully-resolved `src` URLs. */
  private findScript = (resolvedUrl: string): HTMLScriptElement | null => {
    const scripts = Array.from(window.document.querySelectorAll<HTMLScriptElement>('script[src]'));
    return scripts.find(script => script.src === resolvedUrl) ?? null;
  };

  private handleLoad = (event: Event) => {
    (event.currentTarget as HTMLScriptElement | null)?.setAttribute('data-status', LOAD_STATUS.Loaded);
    this.setStatus(LOAD_STATUS.Loaded);
  };

  private handleError = (event: Event) => {
    (event.currentTarget as HTMLScriptElement | null)?.setAttribute('data-status', LOAD_STATUS.Error);
    this.setStatus(LOAD_STATUS.Error);
  };

  public load = () => {
    const resolvedUrl = this.resolvedLoaderUrl();
    if (resolvedUrl === null) {
      this.setStatus(LOAD_STATUS.Idle);
      return;
    }

    // Count this instance's use of the loader so a shared <script> is only
    // removed once the last instance unloads (see remove()).
    acquireLoader(resolvedUrl);

    const existing = this.findScript(resolvedUrl);

    if (existing === null) {
      const script = window.document.createElement('script');
      script.type = 'text/javascript';
      script.src = this.config.loaderUrl;
      script.async = true;
      script.setAttribute('data-status', LOAD_STATUS.Loading);
      script.addEventListener('load', this.handleLoad);
      script.addEventListener('error', this.handleError);
      window.document.body.appendChild(script);
      return;
    }

    // A script for this URL already exists. Honour its real state instead of
    // assuming failure: an in-flight script ('Loading') is awaited via events.
    const existingStatus = existing.getAttribute('data-status');
    if (existingStatus === LOAD_STATUS.Loaded) {
      this.setStatus(LOAD_STATUS.Loaded);
    } else if (existingStatus === LOAD_STATUS.Error) {
      this.setStatus(LOAD_STATUS.Error);
    } else {
      existing.addEventListener('load', this.handleLoad);
      existing.addEventListener('error', this.handleError);
    }
  };

  public remove = () => {
    const resolvedUrl = this.resolvedLoaderUrl();
    if (resolvedUrl === null) return;

    // Only physically remove the script once no other instance is using it.
    if (releaseLoader(resolvedUrl) === 0) {
      this.findScript(resolvedUrl)?.remove();
    }
    this.setStatus(LOAD_STATUS.Idle);
  };
}

export { ScriptLoaderMethod, LOAD_STATUS };
