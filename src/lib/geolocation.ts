import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import type { GeoPoint } from '@/src/types/action';

export type GeolocationFailureReason =
  | 'permission_denied'
  | 'insecure_context'
  | 'services_disabled'
  | 'unavailable'
  | 'timeout'
  | 'unsupported';

export interface CaptureGeoResult {
  ok: boolean;
  geo?: GeoPoint;
  reason?: GeolocationFailureReason;
  message?: string;
}

function getBrowserPosition(options: PositionOptions): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

function classifyErrorMessage(rawMessage: string): GeolocationFailureReason | null {
  const msg = rawMessage.toLowerCase();
  if (msg.includes('secure origin') || msg.includes('https')) {
    return 'insecure_context';
  }
  if (
    msg.includes('location services') ||
    msg.includes('services are not enabled') ||
    msg.includes('provider disabled') ||
    msg.includes('gps disabled')
  ) {
    return 'services_disabled';
  }
  if (msg.includes('denied') || msg.includes('permission')) {
    return 'permission_denied';
  }
  if (msg.includes('timeout') || msg.includes('timed out')) {
    return 'timeout';
  }
  return null;
}

function buildFriendlyError(reason: GeolocationFailureReason): string {
  switch (reason) {
    case 'insecure_context':
      return 'O navegador bloqueia a localização em conexões HTTP na rede local. Para usar o GPS real no navegador, acesse via localhost no PC ou HTTPS; no celular, utilize o App Android (APK).';
    case 'services_disabled':
      return 'O GPS / Localização do aparelho está desativado. Ative a localização nas configurações rápidas do dispositivo e tente novamente.';
    case 'permission_denied':
      return 'Permissão de localização negada. Libere o acesso à Localização nas configurações do navegador (ícone de cadeado na barra de endereço) ou nas permissões do App no Android.';
    case 'timeout':
      return 'Tempo esgotado ao buscar sinal de GPS. Tente novamente próximo a uma janela/área aberta ou com Wi-Fi ativado.';
    case 'unavailable':
      return 'Sinal de localização indisponível neste dispositivo no momento.';
    case 'unsupported':
      return 'Geolocalização não suportada neste dispositivo ou navegador.';
  }
}

export async function captureCurrentPosition(): Promise<CaptureGeoResult> {
  // 1. Ambiente Nativo Android / iOS (Capacitor APK)
  if (Capacitor.isNativePlatform()) {
    let useHighAccuracy = true;
    try {
      let perm = await Geolocation.checkPermissions();
      if (perm.location !== 'granted' && perm.coarseLocation !== 'granted') {
        perm = await Geolocation.requestPermissions({
          permissions: ['location', 'coarseLocation'],
        });
      }

      if (perm.location !== 'granted' && perm.coarseLocation !== 'granted') {
        return {
          ok: false,
          reason: 'permission_denied',
          message: buildFriendlyError('permission_denied'),
        };
      }

      useHighAccuracy = perm.location === 'granted';
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : String(err || '');
      const reason = classifyErrorMessage(rawMsg) || 'services_disabled';
      return {
        ok: false,
        reason,
        message: buildFriendlyError(reason),
      };
    }

    try {
      const pos = await Geolocation.getCurrentPosition({
        enableHighAccuracy: useHighAccuracy,
        timeout: 10000,
        maximumAge: 30000,
        enableLocationFallback: true,
      });
      return {
        ok: true,
        geo: {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          capturedAt: new Date().toISOString(),
        },
      };
    } catch (firstErr) {
      const firstMsg =
        firstErr instanceof Error ? firstErr.message : String(firstErr || '');
      const firstReason = classifyErrorMessage(firstMsg);
      if (firstReason === 'permission_denied' || firstReason === 'services_disabled') {
        return {
          ok: false,
          reason: firstReason,
          message: buildFriendlyError(firstReason),
        };
      }

      // Fallback para precisão padrão (Wi-Fi / Rede celular / Coarse) caso GPS de alta precisão falhe em ambientes fechados
      try {
        const fallbackPos = await Geolocation.getCurrentPosition({
          enableHighAccuracy: false,
          timeout: 12000,
          maximumAge: 120000,
          enableLocationFallback: true,
        });
        return {
          ok: true,
          geo: {
            latitude: fallbackPos.coords.latitude,
            longitude: fallbackPos.coords.longitude,
            accuracy: fallbackPos.coords.accuracy,
            capturedAt: new Date().toISOString(),
          },
        };
      } catch (secondErr) {
        const secondMsg =
          secondErr instanceof Error
            ? secondErr.message
            : String(secondErr || '');
        const secondReason = classifyErrorMessage(secondMsg) || 'unavailable';
        return {
          ok: false,
          reason: secondReason,
          message: buildFriendlyError(secondReason),
        };
      }
    }
  }

  // 2. Ambiente Web / Browser / PWA / Preview
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return {
      ok: false,
      reason: 'unsupported',
      message: buildFriendlyError('unsupported'),
    };
  }

  if (typeof window !== 'undefined' && window.isSecureContext === false) {
    return {
      ok: false,
      reason: 'insecure_context',
      message: buildFriendlyError('insecure_context'),
    };
  }

  if (navigator.permissions && typeof navigator.permissions.query === 'function') {
    try {
      const status = await navigator.permissions.query({ name: 'geolocation' });
      if (status.state === 'denied') {
        return {
          ok: false,
          reason: 'permission_denied',
          message: buildFriendlyError('permission_denied'),
        };
      }
    } catch {
      // Alguns navegadores/WebViews não suportam query('geolocation') — segue com getCurrentPosition
    }
  }

  try {
    const pos = await getBrowserPosition({
      enableHighAccuracy: true,
      timeout: 8000,
      maximumAge: 30000,
    });
    return {
      ok: true,
      geo: {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
        capturedAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    const geoErr = err as GeolocationPositionError | undefined;
    const rawMsg = geoErr?.message || '';
    const msgReason = classifyErrorMessage(rawMsg);

    if (msgReason === 'insecure_context') {
      return {
        ok: false,
        reason: 'insecure_context',
        message: buildFriendlyError('insecure_context'),
      };
    }

    if (geoErr?.code === 1) {
      return {
        ok: false,
        reason: 'permission_denied',
        message: buildFriendlyError('permission_denied'),
      };
    }

    // Estágio 2: tenta novamente sem enableHighAccuracy (essencial em PCs Windows, laptops e lojas fechadas)
    try {
      const fallbackPos = await getBrowserPosition({
        enableHighAccuracy: false,
        timeout: 10000,
        maximumAge: 120000,
      });
      return {
        ok: true,
        geo: {
          latitude: fallbackPos.coords.latitude,
          longitude: fallbackPos.coords.longitude,
          accuracy: fallbackPos.coords.accuracy,
          capturedAt: new Date().toISOString(),
        },
      };
    } catch (err2) {
      const geoErr2 = err2 as GeolocationPositionError | undefined;
      const reason2: GeolocationFailureReason =
        geoErr2?.code === 1
          ? classifyErrorMessage(geoErr2.message || '') || 'permission_denied'
          : geoErr2?.code === 3
          ? 'timeout'
          : 'unavailable';
      return {
        ok: false,
        reason: reason2,
        message: buildFriendlyError(reason2),
      };
    }
  }
}
