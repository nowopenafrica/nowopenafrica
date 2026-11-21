/**
 * Where a fitted text block actually sits in a rendered spotlight canvas.
 *
 * The MP4 draws its animated headline on top of the cover still, which leaves
 * the headline out. Placing it from a fixed table put long headlines at a size
 * their box could not hold, so they spilled over the introduction. The canvas
 * has already fitted the headline to its box (Fit shrinks it until it fits), so
 * the video now copies that result: the same box, the same size, the same
 * vertical position.
 */
export interface MeasuredText {
  /** Fractions of the frame. */
  x: number; y: number; w: number; h: number;
  /** Font size as a fraction of the frame width (the video text unit). */
  size: number;
}

export function measureFitted(root: HTMLElement, key: string, frame: { width: number; height: number }): MeasuredText | null {
  const box = root.querySelector<HTMLElement>(`[data-fit="${key}"]`);
  const body = box?.firstElementChild as HTMLElement | null;
  if (!box || !body || !body.textContent?.trim()) return null;
  const r = root.getBoundingClientRect();
  if (!r.width || !r.height) return null;
  // The node may be drawn scaled (a preview); convert to output pixels.
  const sx = frame.width / r.width;
  const sy = frame.height / r.height;
  const o = box.getBoundingClientRect();
  const b = body.getBoundingClientRect();
  const px = parseFloat(box.style.fontSize) || parseFloat(getComputedStyle(box).fontSize);
  if (!px) return null;
  return {
    x: ((o.left - r.left) * sx) / frame.width,
    // The text block's own top: the canvas aligns it to the bottom or centre of its box.
    y: ((b.top - r.top) * sy) / frame.height,
    // A whisker wider so the video's own line-breaking never needs an extra line.
    w: Math.min(1, ((o.width * sx) / frame.width) * 1.015),
    h: ((b.height * sy) / frame.height),
    size: (px * sx) / frame.width,
  };
}
