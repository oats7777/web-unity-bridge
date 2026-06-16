import { describe, expect, it, vi } from 'vitest';

import { CanvasMethod } from '@/methods/canvas';
import { TestResizeObserver } from './setup';

describe('CanvasMethod (P0-4: no infinite rAF loop)', () => {
  it('does not schedule any requestAnimationFrame on construction or resize', () => {
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame');
    const root = document.createElement('div');
    document.body.appendChild(root);

    const canvasMethod = new CanvasMethod(root);
    const observer = TestResizeObserver.instances.at(-1);
    observer?.trigger(800, 600);

    expect(rafSpy).not.toHaveBeenCalled();
    expect(canvasMethod.canvas.parentNode).toBe(root);

    rafSpy.mockRestore();
  });

  it('detaches the canvas and disconnects the observer on unmount', () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    const canvasMethod = new CanvasMethod(root);
    const observer = TestResizeObserver.instances.at(-1);
    const disconnectSpy = vi.spyOn(observer!, 'disconnect');

    canvasMethod.unmount();

    expect(disconnectSpy).toHaveBeenCalledTimes(1);
    expect(canvasMethod.canvas.parentNode).toBeNull();
  });
});
