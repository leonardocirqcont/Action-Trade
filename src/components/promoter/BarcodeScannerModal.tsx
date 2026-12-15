import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser';
import {
  Camera,
  X,
  Search,
  AlertCircle,
  CheckCircle2,
  ScanBarcode,
} from 'lucide-react';
import type { Product } from '@/src/types/action';

interface BarcodeScannerModalProps {
  open: boolean;
  products: Product[];
  allowUnregistered?: boolean;
  title?: string;
  subtitle?: string;
  onClose: () => void;
  onDetected: (code: string, matchedProduct?: Product) => void;
}

export function matchProductByBarcode(
  code: string,
  products: Product[]
): Product | undefined {
  const clean = code.trim();
  if (!clean) return undefined;
  const lower = clean.toLowerCase();
  return products.find(
    (p) =>
      p.ean.trim() === clean ||
      p.sku.trim().toLowerCase() === lower ||
      (p.erpCode || '').trim().toLowerCase() === lower
  );
}

export function BarcodeScannerModal({
  open,
  products,
  allowUnregistered = false,
  title = 'Leitor de Código de Barras',
  subtitle = 'Aponte a câmera do celular para o código de barras (EAN) do produto',
  onClose,
  onDetected,
}: BarcodeScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const handledRef = useRef(false);
  const productsRef = useRef(products);
  const onDetectedRef = useRef(onDetected);

  useEffect(() => {
    productsRef.current = products;
  }, [products]);

  useEffect(() => {
    onDetectedRef.current = onDetected;
  }, [onDetected]);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualInput, setManualInput] = useState('');
  const [notFoundCode, setNotFoundCode] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    handledRef.current = false;
    setCameraError(null);
    setNotFoundCode(null);
    setManualInput('');

    let cancelled = false;
    const reader = new BrowserMultiFormatReader();

    const startCamera = async () => {
      if (!videoRef.current) return;
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia
      ) {
        setCameraError(
          'Câmera indisponível neste navegador. Digite o código de barras abaixo ou selecione o produto.'
        );
        return;
      }

      try {
        const controls = await reader.decodeFromConstraints(
          {
            video: {
              facingMode: { ideal: 'environment' },
            },
            audio: false,
          },
          videoRef.current,
          (result) => {
            if (cancelled || handledRef.current || !result) return;
            const code = result.getText().trim();
            if (!code) return;

            const matched = matchProductByBarcode(code, productsRef.current);
            if (matched || allowUnregistered) {
              handledRef.current = true;
              controlsRef.current?.stop();
              onDetectedRef.current(code, matched);
            } else {
              setNotFoundCode(code);
              setManualInput(code);
            }
          }
        );

        if (cancelled) {
          controls.stop();
          return;
        }
        controlsRef.current = controls;
        setCameraActive(true);
      } catch {
        if (!cancelled) {
          setCameraActive(false);
          setCameraError(
            'Não foi possível iniciar a câmera traseira (verifique as permissões). Digite o código manualmente ou escolha o produto na lista.'
          );
        }
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      setCameraActive(false);
      controlsRef.current?.stop();
      controlsRef.current = null;
      const videoEl = videoRef.current;
      const stream = videoEl?.srcObject as MediaStream | null;
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
        if (videoEl) videoEl.srcObject = null;
      }
    };
  }, [open, allowUnregistered]);

  const filteredProducts = useMemo(() => {
    const q = manualInput.trim().toLowerCase();
    const active = products.filter((p) => p.active);
    if (!q) return active.slice(0, 8);
    return active
      .filter(
        (p) =>
          p.ean.includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.erpCode || '').toLowerCase().includes(q) ||
          p.name.toLowerCase().includes(q)
      )
      .slice(0, 10);
  }, [manualInput, products]);

  if (!open) return null;

  const handleManualConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    const code = manualInput.trim();
    if (!code) return;
    const matched = matchProductByBarcode(code, products);
    if (matched || allowUnregistered) {
      controlsRef.current?.stop();
      onDetected(code, matched);
    } else {
      setNotFoundCode(code);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/80 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-lg w-full max-h-[92vh] overflow-y-auto shadow-2xl border border-slate-200">
        <div className="bg-[#0F172A] text-white px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#F97316] flex items-center justify-center shrink-0">
              <ScanBarcode className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="font-extrabold text-base leading-tight">
                {title}
              </h2>
              <p className="text-[11px] text-slate-300">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              controlsRef.current?.stop();
              onClose();
            }}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-slate-800 text-slate-300"
            aria-label="Fechar leitor"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Visor da Câmera */}
          <div className="relative rounded-xl overflow-hidden bg-slate-950 border border-slate-300 aspect-video flex items-center justify-center">
            <video
              ref={videoRef}
              className="w-full h-full object-cover"
              muted
              playsInline
            />
            {cameraActive && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="w-3/4 h-24 border-2 border-[#F97316] rounded-xl shadow-[0_0_0_9999px_rgba(15,23,42,0.35)] flex items-center justify-center">
                  <div className="w-full h-0.5 bg-[#F97316]/80" />
                </div>
              </div>
            )}
            {!cameraActive && !cameraError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-white text-xs gap-2">
                <Camera className="w-6 h-6 text-[#F97316] animate-pulse" />
                <span>Iniciando câmera...</span>
              </div>
            )}
          </div>

          {cameraError && (
            <div className="flex items-start gap-2 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 p-3 rounded-xl">
              <AlertCircle className="w-4 h-4 text-[#F97316] shrink-0 mt-0.5" />
              <span>{cameraError}</span>
            </div>
          )}

          {notFoundCode && (
            <div className="flex items-start gap-2 text-xs font-bold text-[#EF4444] bg-red-50 border border-red-200 p-3 rounded-xl">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Código <strong className="font-mono">{notFoundCode}</strong> não
                encontrado no cadastro de produtos. Verifique ou selecione o
                produto abaixo.
              </span>
            </div>
          )}

          {/* Entrada manual / busca por código */}
          <form onSubmit={handleManualConfirm} className="space-y-2">
            <label className="block text-xs font-bold text-slate-600">
              Ou digite / bipe o EAN, SKU, Cód. ERP ou nome do produto:
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={manualInput}
                  onChange={(e) => {
                    setManualInput(e.target.value);
                    setNotFoundCode(null);
                  }}
                  placeholder="Ex: 7891000100101 ou SS-AGU-500"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 text-sm font-mono bg-white min-h-[44px]"
                />
              </div>
              <button
                type="submit"
                disabled={!manualInput.trim()}
                className="px-4 py-2.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-50 text-white text-xs font-bold whitespace-nowrap min-h-[44px]"
              >
                Confirmar
              </button>
            </div>
          </form>

          {/* Lista rápida de produtos cadastrados */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-slate-500">
              Produtos Cadastrados ({filteredProducts.length})
            </div>
            <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
              {filteredProducts.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-400">
                  Nenhum produto correspondente no cadastro.
                </div>
              ) : (
                filteredProducts.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      controlsRef.current?.stop();
                      onDetected(p.ean || p.sku, p);
                    }}
                    className="w-full text-left px-3 py-2.5 hover:bg-slate-50 flex items-center justify-between gap-2 transition"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-xs text-[#0F172A] truncate">
                        {p.name}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">
                        EAN: {p.ean || '-'} · SKU: {p.sku}
                        {p.erpCode ? ` · ERP: ${p.erpCode}` : ''}
                      </div>
                    </div>
                    <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0" />
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
