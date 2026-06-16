import { createCanvas, resizeCanvas } from '@/utils/canvas';

const unityCanvasIdPrefix = 'unity-webgl-canvas';

class CanvasMethod {
  private resizeObserver: ResizeObserver;
  private root: HTMLElement;

  public canvas: HTMLCanvasElement;

  constructor(root: HTMLElement) {
    const { canvas } = createCanvas();
    this.root = root;
    this.canvas = canvas;
    this.resizeObserver = new ResizeObserver(this.resizeCanvas);
    this.canvas.id = unityCanvasIdPrefix;
    this.resizeObserver.observe(this.root);
    this.root.appendChild(this.canvas);
  }

  private resizeCanvas = (entries: Array<ResizeObserverEntry>) => {
    const { canvas } = this;
    for (const entry of entries) {
      resizeCanvas({ entry, canvas });
    }
  };

  public unmount = () => {
    this.resizeObserver.disconnect();
    if (this.canvas.parentNode === this.root) {
      this.root.removeChild(this.canvas);
    }
  };
}

export { CanvasMethod };
