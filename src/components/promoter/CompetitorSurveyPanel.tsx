import React, { useState } from 'react';
import {
  ScanBarcode,
  Camera,
  CheckCircle2,
  Trash2,
  Tags,
  AlertCircle,
  Plus,
} from 'lucide-react';
import { BarcodeScannerModal } from '@/src/components/promoter/BarcodeScannerModal';
import { applyPhotoWatermark } from '@/src/lib/watermark';
import { formatTimeBR } from '@/src/lib/validators';
import type {
  CompetitorSurveyEntry,
  Product,
  VisitExecution,
} from '@/src/types/action';

interface CompetitorSurveyPanelProps {
  visit: VisitExecution;
  products: Product[];
  isLocked: boolean;
  onUpdateCompetitorEntries: (
    entries: CompetitorSurveyEntry[]
  ) => Promise<void>;
}

export function CompetitorSurveyPanel({
  visit,
  products,
  isLocked,
  onUpdateCompetitorEntries,
}: CompetitorSurveyPanelProps) {
  const entries = visit.competitorEntries || [];

  const [scannerOpen, setScannerOpen] = useState(false);
  const [ean, setEan] = useState('');
  const [matchedProductId, setMatchedProductId] = useState<string | undefined>(
    undefined
  );
  const [productName, setProductName] = useState('');
  const [brandOrCompetitor, setBrandOrCompetitor] = useState('');
  const [price, setPrice] = useState('');
  const [hasExtraPoint, setHasExtraPoint] = useState<boolean | null>(null);
  const [extraPointLocation, setExtraPointLocation] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | undefined>(
    undefined
  );
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handleBarcodeDetected = (code: string, matched?: Product) => {
    setEan(code);
    setMatchedProductId(matched?.id);
    if (matched) {
      setProductName(matched.name);
      setBrandOrCompetitor(matched.category || '');
    }
    setFormError(null);
    setScannerOpen(false);
  };

  const handleCapturePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isLocked) return;
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setFormError(null);
    setProcessingPhoto(true);
    try {
      const watermarked = await applyPhotoWatermark(file, {
        pdvName: visit.pdvName,
        category: 'Concorrência - Execução em Loja',
        promoterName: visit.promoterName,
        coords: visit.checkInGeo
          ? {
              latitude: visit.checkInGeo.latitude,
              longitude: visit.checkInGeo.longitude,
            }
          : undefined,
      });
      setPhotoDataUrl(watermarked);
    } catch {
      setFormError('Não foi possível processar a foto da execução.');
    } finally {
      setProcessingPhoto(false);
    }
  };

  const handleAddEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLocked) return;

    if (!ean.trim()) {
      setFormError('Leia ou informe o código de barras do produto primeiro.');
      return;
    }
    if (!productName.trim()) {
      setFormError('Informe o nome do produto pesquisado.');
      return;
    }
    const parsedPrice = Number(price.replace(',', '.'));
    if (price.trim() === '' || Number.isNaN(parsedPrice) || parsedPrice < 0) {
      setFormError('Informe o preço válido do produto (R$).');
      return;
    }
    if (hasExtraPoint === null) {
      setFormError('Responda se o produto possui ponto extra (Sim ou Não).');
      return;
    }

    setFormError(null);
    const nextEntry: CompetitorSurveyEntry = {
      id: `comp_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      ean: ean.trim(),
      matchedProductId,
      productName: productName.trim(),
      brandOrCompetitor: brandOrCompetitor.trim() || undefined,
      price: parsedPrice,
      hasExtraPoint,
      extraPointLocation: hasExtraPoint
        ? extraPointLocation.trim() || undefined
        : undefined,
      photoDataUrl,
      capturedAt: new Date().toISOString(),
    };

    await onUpdateCompetitorEntries([...entries, nextEntry]);

    // Limpa formulário para o próximo produto concorrente
    setEan('');
    setMatchedProductId(undefined);
    setProductName('');
    setBrandOrCompetitor('');
    setPrice('');
    setHasExtraPoint(null);
    setExtraPointLocation('');
    setPhotoDataUrl(undefined);
  };

  const handleRemoveEntry = async (id: string) => {
    if (isLocked) return;
    await onUpdateCompetitorEntries(entries.filter((item) => item.id !== id));
  };

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-bold text-base text-[#0F172A] flex items-center gap-2">
              <Tags className="w-5 h-5 text-[#F97316]" />
              <span>Pesquisa de Concorrência</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Leia o código de barras do produto e registre preço, ponto extra e
              foto da execução em loja.
            </p>
          </div>

          {!isLocked && (
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0F172A] hover:bg-slate-800 text-white font-bold text-xs flex items-center gap-2 transition whitespace-nowrap"
            >
              <ScanBarcode className="w-4 h-4 text-[#F97316]" />
              <span>Ler Código de Barras</span>
            </button>
          )}
        </div>

        {!isLocked && (
          <form
            onSubmit={handleAddEntry}
            className="space-y-4 pt-3 border-t border-slate-100"
          >
            {formError && (
              <div className="flex items-center gap-2 text-xs font-bold text-[#EF4444] bg-red-50 border border-red-200 p-3 rounded-xl">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Código de Barras (EAN) *
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={ean}
                    onChange={(e) => setEan(e.target.value)}
                    placeholder="Bipe ou digite o EAN"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-mono bg-slate-50 min-h-[44px]"
                  />
                  <button
                    type="button"
                    onClick={() => setScannerOpen(true)}
                    className="px-3 rounded-xl bg-[#F97316] text-white flex items-center justify-center shrink-0 min-h-[44px]"
                    aria-label="Abrir leitor de código de barras"
                  >
                    <ScanBarcode className="w-4 h-4" />
                  </button>
                </div>
                {matchedProductId && (
                  <p className="text-[11px] font-bold text-[#10B981] mt-1">
                    Produto identificado no cadastro
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Produto Concorrente / Referência *
                </label>
                <input
                  type="text"
                  value={productName}
                  onChange={(e) => setProductName(e.target.value)}
                  placeholder="Nome do produto"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Marca / Fabricante (opcional)
                </label>
                <input
                  type="text"
                  value={brandOrCompetitor}
                  onChange={(e) => setBrandOrCompetitor(e.target.value)}
                  placeholder="Ex: Marca Concorrente X"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm min-h-[44px]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  1. Preço do Produto (R$) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-base font-mono font-bold bg-white min-h-[44px]"
                />
              </div>

              <div>
                <span className="block text-xs font-bold text-slate-600 mb-1">
                  2. Tem Ponto Extra? *
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    { label: 'Sim', value: true },
                    { label: 'Não', value: false },
                  ].map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => setHasExtraPoint(opt.value)}
                      className={`min-h-[44px] py-2.5 rounded-xl font-bold text-sm border transition ${
                        hasExtraPoint === opt.value
                          ? 'bg-[#0F172A] text-white border-[#0F172A]'
                          : 'bg-slate-50 text-slate-700 border-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {hasExtraPoint === true && (
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Local do Ponto Extra (opcional)
                </label>
                <input
                  type="text"
                  value={extraPointLocation}
                  onChange={(e) => setExtraPointLocation(e.target.value)}
                  placeholder="Ex: Ponta de Gôndola, Ilha Central, Check-stand..."
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm min-h-[44px]"
                />
              </div>
            )}

            {/* 3. Foto da execução em loja */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-600">
                  3. Foto da Execução em Loja (opcional / recomendada)
                </span>
                {photoDataUrl && (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-[#10B981]">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Foto capturada
                  </span>
                )}
              </div>

              {photoDataUrl && (
                <img
                  src={photoDataUrl}
                  alt="Execução de concorrência em loja"
                  referrerPolicy="no-referrer"
                  className="w-full max-h-64 object-cover rounded-xl border border-slate-200"
                />
              )}

              <label className="w-full min-h-[48px] py-3 rounded-xl border-2 border-dashed border-slate-300 hover:border-[#F97316] bg-slate-50 flex items-center justify-center gap-2 text-xs font-bold text-[#0F172A] cursor-pointer transition-colors">
                <Camera className="w-4 h-4 text-[#F97316]" />
                <span>
                  {processingPhoto
                    ? 'Aplicando marca d’água...'
                    : photoDataUrl
                    ? 'Refazer Foto da Execução'
                    : 'Tirar Foto da Execução em Loja'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={handleCapturePhoto}
                />
              </label>
            </div>

            <button
              type="submit"
              className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white font-bold text-sm flex items-center justify-center gap-2 transition"
            >
              <Plus className="w-4 h-4" />
              <span>Registrar Pesquisa de Concorrência</span>
            </button>
          </form>
        )}
      </div>

      {/* Lista de registros de concorrência coletados na visita */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <h3 className="font-bold text-sm text-[#0F172A] tabular-nums">
          Itens Coletados na Concorrência ({entries.length})
        </h3>

        {entries.length === 0 ? (
          <div className="text-center py-6 text-xs text-slate-400">
            Nenhum item de concorrência registrado nesta visita.
          </div>
        ) : (
          <div className="space-y-3">
            {entries.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-slate-200 p-3.5 flex flex-col sm:flex-row gap-3 justify-between"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="text-[11px] font-mono text-slate-500">
                    EAN: {item.ean} · {formatTimeBR(item.capturedAt)}
                  </div>
                  <div className="font-bold text-sm text-[#0F172A]">
                    {item.productName}
                    {item.brandOrCompetitor
                      ? ` (${item.brandOrCompetitor})`
                      : ''}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs pt-1">
                    <span className="font-mono font-extrabold text-[#0F172A]">
                      Preço: R$ {item.price.toFixed(2).replace('.', ',')}
                    </span>
                    <span
                      className={`font-bold px-2 py-0.5 rounded-md ${
                        item.hasExtraPoint
                          ? 'bg-emerald-50 text-[#10B981] border border-emerald-200'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      Ponto Extra: {item.hasExtraPoint ? 'Sim' : 'Não'}
                      {item.extraPointLocation
                        ? ` (${item.extraPointLocation})`
                        : ''}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  {item.photoDataUrl && (
                    <img
                      src={item.photoDataUrl}
                      alt={item.productName}
                      referrerPolicy="no-referrer"
                      className="w-16 h-16 rounded-lg object-cover border border-slate-200"
                    />
                  )}
                  {!isLocked && (
                    <button
                      type="button"
                      onClick={() => handleRemoveEntry(item.id)}
                      className="p-2 rounded-lg border border-red-200 text-[#EF4444] hover:bg-red-50"
                      aria-label="Remover item"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <BarcodeScannerModal
        open={scannerOpen}
        products={products}
        allowUnregistered={true}
        title="Código de Barras (Concorrência)"
        subtitle="Leia o código de barras do produto para preencher automaticamente"
        onClose={() => setScannerOpen(false)}
        onDetected={handleBarcodeDetected}
      />
    </div>
  );
}
