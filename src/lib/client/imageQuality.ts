'use client';

/**
 * Estimates how sharp a photo is (variance of the Laplacian on a downscaled grayscale copy).
 * Sharp scanned pages score in the thousands; a photo blurred with a radius of 4+ scores under ~200.
 * Used to warn before sending a blurry document to Document AI.
 */
export async function sharpnessScore(file: File): Promise<number | null> {
  if (!file.type.startsWith('image/')) return null;
  try {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('image load failed'));
        el.src = url;
      });
      const maxSide = 512;
      const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      if (w < 64 || h < 64) return null;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;
      ctx.drawImage(img, 0, 0, w, h);
      const data = ctx.getImageData(0, 0, w, h).data;
      const gray = new Float32Array(w * h);
      for (let i = 0; i < w * h; i++) {
        gray[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
      }
      let sum = 0;
      let sumSq = 0;
      let n = 0;
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const i = y * w + x;
          const lap = -4 * gray[i] + gray[i - w] + gray[i + w] + gray[i - 1] + gray[i + 1];
          sum += lap;
          sumSq += lap * lap;
          n++;
        }
      }
      if (n === 0) return null;
      const mean = sum / n;
      return sumSq / n - mean * mean;
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    return null;
  }
}

export const BLUR_WARN_THRESHOLD = 200;
