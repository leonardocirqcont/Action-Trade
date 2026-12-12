import { getBrandLogoCroppedDataUrl } from '@/src/lib/brandLogo';

function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Processa a foto capturada da câmera/galeria e aplica marca d'água corporativa
 * no rodapé com Logo ACTION, Data, Hora, Nome do PDV e Categoria da foto.
 */
export async function applyPhotoWatermark(
  file: File,
  options: {
    pdvName: string;
    category: string;
    promoterName: string;
    coords?: { latitude: number; longitude: number };
  }
): Promise<string> {
  const logoDataUrl = await getBrandLogoCroppedDataUrl();
  const logoImg = logoDataUrl ? await loadImageElement(logoDataUrl) : null;

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler arquivo de imagem.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Formato de imagem inválido.'));
      img.onload = () => {
        const MAX_WIDTH = 1280;
        const scale = img.width > MAX_WIDTH ? MAX_WIDTH / img.width : 1;
        const width = Math.round(img.width * scale);
        const height = Math.round(img.height * scale);

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Contexto Canvas indisponível.'));
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);

        const barHeight = Math.max(68, Math.round(height * 0.12));
        const yStart = height - barHeight;

        ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
        ctx.fillRect(0, yStart, width, barHeight);

        ctx.fillStyle = '#F97316';
        ctx.fillRect(0, yStart, width, 4);

        const padX = Math.max(16, Math.round(width * 0.025));
        let textX = padX;

        if (logoImg) {
          const logoBox = Math.max(38, Math.round(barHeight * 0.72));
          const logoY = yStart + 4 + Math.round((barHeight - 4 - logoBox) / 2);
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.roundRect(padX, logoY, logoBox, logoBox, 8);
          ctx.fill();
          ctx.drawImage(logoImg, padX + 2, logoY + 2, logoBox - 4, logoBox - 4);
          textX = padX + logoBox + Math.round(padX * 0.65);
        }

        const fontLarge = Math.max(15, Math.round(barHeight * 0.26));
        const fontSmall = Math.max(12, Math.round(barHeight * 0.2));
        const nowText = new Date().toLocaleString('pt-BR');

        ctx.fillStyle = '#F97316';
        ctx.font = `bold ${fontLarge}px sans-serif`;
        ctx.fillText('ACTION', textX, yStart + Math.round(barHeight * 0.42));

        const actionTextWidth = ctx.measureText('ACTION  |  ').width;
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `bold ${fontLarge}px sans-serif`;
        ctx.fillText(
          `${options.pdvName} · ${options.category}`,
          textX + actionTextWidth,
          yStart + Math.round(barHeight * 0.42)
        );

        ctx.fillStyle = '#CBD5E1';
        ctx.font = `${fontSmall}px sans-serif`;
        const gpsPart = options.coords
          ? ` · GPS: ${options.coords.latitude.toFixed(5)}, ${options.coords.longitude.toFixed(5)}`
          : '';
        ctx.fillText(
          `${nowText} · Promotor: ${options.promoterName}${gpsPart}`,
          textX,
          yStart + Math.round(barHeight * 0.78)
        );

        resolve(canvas.toDataURL('image/jpeg', 0.84));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}
