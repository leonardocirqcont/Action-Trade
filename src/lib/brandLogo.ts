export const BRAND_LOGO_URL =
  '/assets/aistudio/Gemini_Generated_Image_rmackprmackprmac_913982be.jpeg';

let cachedCroppedDataUrl: string | null = null;
let pendingPromise: Promise<string | null> | null = null;

/**
 * Carrega a imagem oficial da logo e gera uma versão recortada (540x540)
 * para uso nítido em marcas d'água, PDFs e apresentações PowerPoint.
 */
export function getBrandLogoCroppedDataUrl(): Promise<string | null> {
  if (cachedCroppedDataUrl) {
    return Promise.resolve(cachedCroppedDataUrl);
  }
  if (pendingPromise) {
    return pendingPromise;
  }
  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve(null);
  }

  pendingPromise = new Promise<string | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const size = Math.min(img.width, img.height);
        const cropSize = Math.round(size * 0.54);
        const sx = Math.round((img.width - cropSize) / 2);
        const sy = Math.round((img.height - cropSize) / 2);

        const outSize = 360;
        const canvas = document.createElement('canvas');
        canvas.width = outSize;
        canvas.height = outSize;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, outSize, outSize);
        ctx.drawImage(img, sx, sy, cropSize, cropSize, 0, 0, outSize, outSize);
        cachedCroppedDataUrl = canvas.toDataURL('image/png');
        resolve(cachedCroppedDataUrl);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = BRAND_LOGO_URL;
  });

  return pendingPromise;
}

export function getCachedBrandLogoDataUrl(): string | null {
  return cachedCroppedDataUrl;
}

// Pré-carrega em segundo plano no navegador para estar pronta em exportações síncronas (PDF)
if (typeof window !== 'undefined') {
  void getBrandLogoCroppedDataUrl();
}
