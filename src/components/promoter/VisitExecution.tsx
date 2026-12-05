import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Lock,
  AlertTriangle,
  FileSpreadsheet,
  Presentation,
  FileDown,
  Clock,
  Send,
  Minus,
  Plus,
  ExternalLink,
  ClipboardList,
  PackageCheck,
} from 'lucide-react';
import { OrderSuggestionPanel } from '@/src/components/promoter/OrderSuggestionPanel';
import {
  buildExcelBlob,
  buildOrderSuggestionPdfBlob,
  buildPhotoBookPptxBlob,
  shareFileViaWhatsApp,
  type WhatsAppShareResult,
} from '@/src/lib/exportUtils';
import {
  checkExpiryStatus,
  formatDateTimeBR,
  formatTimeBR,
} from '@/src/lib/validators';
import { applyPhotoWatermark } from '@/src/lib/watermark';
import type {
  GeoPoint,
  OrderSuggestion,
  PhotoEvidence,
  Product,
  Supplier,
  SurveyTemplate,
  VisitExecution as VisitExecutionType,
} from '@/src/types/action';

interface VisitExecutionProps {
  visit: VisitExecutionType;
  survey: SurveyTemplate;
  products: Product[];
  suppliers: Supplier[];
  onSaveDraft: (updated: VisitExecutionType) => Promise<void>;
  onFinalizeAndLock: (finalized: VisitExecutionType) => Promise<void>;
  onBack: () => void;
}

export function VisitExecution({
  visit: initialVisit,
  survey,
  products,
  suppliers,
  onSaveDraft,
  onFinalizeAndLock,
  onBack,
}: VisitExecutionProps) {
  const [visit, setVisit] = useState<VisitExecutionType>(initialVisit);
  const [activeSubTab, setActiveSubTab] = useState<'survey' | 'order'>(
    'survey'
  );
  const [elapsedMin, setElapsedMin] = useState(0);
  const [processingPhotoField, setProcessingPhotoField] = useState<
    string | null
  >(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [sharingStatus, setSharingStatus] = useState<string | null>(null);
  const [shareFallback, setShareFallback] =
    useState<WhatsAppShareResult | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isLocked = visit.locked;

  useEffect(() => {
    if (!visit.checkInAt || isLocked) return;
    const updateTimer = () => {
      const diffMs = Date.now() - new Date(visit.checkInAt!).getTime();
      setElapsedMin(Math.max(0, Math.floor(diffMs / 60000)));
    };
    updateTimer();
    const id = setInterval(updateTimer, 15000);
    return () => clearInterval(id);
  }, [visit.checkInAt, isLocked]);

  const updateResponse = async (
    fieldId: string,
    value: string | number | boolean | null
  ) => {
    if (isLocked) return;
    const nextVisit: VisitExecutionType = {
      ...visit,
      responses: visit.responses.map((r) =>
        r.fieldId === fieldId ? { ...r, value } : r
      ),
    };
    setVisit(nextVisit);
    await onSaveDraft(nextVisit);
  };

  const handleUpdateOrderSuggestion = async (suggestion: OrderSuggestion) => {
    if (isLocked) return;
    const nextVisit: VisitExecutionType = {
      ...visit,
      orderSuggestion: suggestion,
    };
    setVisit(nextVisit);
    await onSaveDraft(nextVisit);
  };

  const getResponseValue = (fieldId: string) => {
    return visit.responses.find((r) => r.fieldId === fieldId)?.value ?? '';
  };

  const handlePhotoCapture = async (
    fieldId: string,
    category: string,
    label: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    if (isLocked) return;
    const file = e.target.files?.[0];
    if (!file) return;

    setPhotoError(null);
    setProcessingPhotoField(fieldId);
    try {
      const watermarkedDataUrl = await applyPhotoWatermark(file, {
        pdvName: visit.pdvName,
        category,
        promoterName: visit.promoterName,
        coords: visit.checkInGeo
          ? {
              latitude: visit.checkInGeo.latitude,
              longitude: visit.checkInGeo.longitude,
            }
          : undefined,
      });

      const newPhoto: PhotoEvidence = {
        fieldId,
        category,
        label,
        dataUrl: watermarkedDataUrl,
        capturedAt: new Date().toISOString(),
      };

      const filteredPhotos = visit.photos.filter((p) => p.fieldId !== fieldId);
      const nextVisit: VisitExecutionType = {
        ...visit,
        photos: [...filteredPhotos, newPhoto],
      };
      setVisit(nextVisit);
      await onSaveDraft(nextVisit);
    } catch {
      setPhotoError(
        'Não foi possível processar a imagem selecionada. Tente novamente.'
      );
    } finally {
      setProcessingPhotoField(null);
    }
  };

  const missingRequiredFields = survey.fields.filter((f) => {
    if (!f.required) return false;
    if (f.type === 'photo') {
      return !visit.photos.some((p) => p.fieldId === f.id);
    }
    const val = getResponseValue(f.id);
    if (f.type === 'boolean') return val === null || val === '';
    return val === '' || val === null || val === undefined;
  });

  const canCheckout = missingRequiredFields.length === 0;

  const handleFinalizeAndCheckout = async () => {
    if (isLocked || !canCheckout) return;
    setSubmitting(true);

    const finalizeWithGeo = async (geo?: GeoPoint) => {
      const checkOutIso = new Date().toISOString();
      const durationMinutes = visit.checkInAt
        ? Math.max(
            1,
            Math.round(
              (new Date(checkOutIso).getTime() -
                new Date(visit.checkInAt).getTime()) /
                60000
            )
          )
        : 1;

      const finalized: VisitExecutionType = {
        ...visit,
        status: 'completed',
        locked: true,
        lockedAt: checkOutIso,
        checkOutAt: checkOutIso,
        checkOutGeo: geo || visit.checkInGeo,
        durationMinutes,
        synced: false,
      };
      setVisit(finalized);
      await onFinalizeAndLock(finalized);
      setSubmitting(false);
    };

    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          finalizeWithGeo({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
            capturedAt: new Date().toISOString(),
          }),
        () => finalizeWithGeo(visit.checkInGeo),
        { enableHighAccuracy: true, timeout: 6000 }
      );
    } else {
      await finalizeWithGeo(visit.checkInGeo);
    }
  };

  const handleShareExcelWhatsApp = async () => {
    setSharingStatus('Gerando Excel (.xlsx)...');
    setShareFallback(null);
    try {
      const blob = buildExcelBlob([visit]);
      const fileName = `ACTION_${visit.pdvName.replace(/\s+/g, '_')}_${visit.date}.xlsx`;
      const summary = `*ACTION - Relatório de Visita*\nPDV: ${visit.pdvName}\nPromotor: ${visit.promoterName}\nData: ${visit.date}\nPermanência: ${visit.durationMinutes ?? 0} min`;
      const res = await shareFileViaWhatsApp(blob, fileName, summary);
      if (res.mode === 'downloaded') {
        setShareFallback(res);
      }
    } finally {
      setSharingStatus(null);
    }
  };

  const handleSharePptWhatsApp = async () => {
    setSharingStatus('Gerando Book PPT (.pptx)...');
    setShareFallback(null);
    try {
      const blob = await buildPhotoBookPptxBlob(
        [visit],
        `PDV: ${visit.pdvName} · Promotor: ${visit.promoterName} · Data: ${visit.date}`
      );
      const fileName = `ACTION_Book_${visit.pdvName.replace(/\s+/g, '_')}_${visit.date}.pptx`;
      const summary = `*ACTION - Book Fotográfico*\nPDV: ${visit.pdvName}\nPromotor: ${visit.promoterName}\nFotos enviadas: ${visit.photos.length}`;
      const res = await shareFileViaWhatsApp(blob, fileName, summary);
      if (res.mode === 'downloaded') {
        setShareFallback(res);
      }
    } finally {
      setSharingStatus(null);
    }
  };

  const handleShareOrderPdfWhatsApp = async () => {
    setSharingStatus('Gerando Pedido PDF (.pdf)...');
    setShareFallback(null);
    try {
      const blob = buildOrderSuggestionPdfBlob(visit);
      const fileName = `ACTION_Pedido_${visit.pdvName.replace(/\s+/g, '_')}_${visit.date}.pdf`;
      const summary = `*ACTION - Sugestão de Pedido*\nPDV: ${visit.pdvName}\nPromotor: ${visit.promoterName}\nGerente: ${
        visit.orderSuggestion?.managerName || 'Validado em loja'
      }`;
      const res = await shareFileViaWhatsApp(blob, fileName, summary);
      if (res.mode === 'downloaded') {
        setShareFallback(res);
      }
    } finally {
      setSharingStatus(null);
    }
  };

  return (
    <div className="space-y-5 max-w-4xl mx-auto">
      {/* Barra Superior */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-[#0F172A] hover:bg-slate-50 min-h-[44px]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Voltar ao Roteiro</span>
        </button>

        <div className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F172A] text-white text-xs font-bold font-mono tabular-nums">
          <Clock className="w-3.5 h-3.5 text-[#F97316]" />
          {isLocked
            ? `Permanência: ${visit.durationMinutes ?? 0} min`
            : `Em loja: ${elapsedMin} min`}
        </div>
      </div>

      {/* Cabeçalho da Loja */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <div className="space-y-1">
          <div className="text-xs font-bold text-[#F97316]">
            {visit.pdvChain} · {survey.title}
            {visit.supplierName ? ` · Fornecedor: ${visit.supplierName}` : ''}
          </div>
          <h1 className="text-xl font-extrabold text-[#0F172A]">
            {visit.pdvName}
          </h1>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            Check-in: {formatTimeBR(visit.checkInAt)}
            {visit.checkOutAt &&
              ` · Check-out: ${formatTimeBR(visit.checkOutAt)}`}
          </div>
        </div>

        {/* Guias: Pesquisa em Loja vs Sugestão de Pedido */}
        <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
          <button
            type="button"
            onClick={() => setActiveSubTab('survey')}
            className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition ${
              activeSubTab === 'survey'
                ? 'bg-white text-[#0F172A] shadow-sm'
                : 'text-slate-600 hover:text-[#0F172A]'
            }`}
          >
            <ClipboardList className="w-4 h-4 text-[#F97316]" />
            <span>Pesquisa em Loja</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('order')}
            className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition ${
              activeSubTab === 'order'
                ? 'bg-white text-[#0F172A] shadow-sm'
                : 'text-slate-600 hover:text-[#0F172A]'
            }`}
          >
            <PackageCheck className="w-4 h-4 text-[#10B981]" />
            <span>Sugestão de Pedido</span>
          </button>
        </div>
      </div>

      {/* Bloqueio e Compartilhamento Direto WhatsApp */}
      {isLocked && (
        <div className="bg-[#0F172A] text-white rounded-2xl p-5 space-y-4 border border-slate-800">
          <div className="flex items-start gap-3">
            <Lock className="w-6 h-6 text-[#10B981] shrink-0 mt-0.5" />
            <div>
              <div className="font-extrabold text-base">
                BLOQUEADA / ENVIADA
              </div>
              <p className="text-xs text-slate-300 mt-0.5 tabular-nums">
                Pesquisa finalizada em {formatDateTimeBR(visit.lockedAt)}.
                Edições e exclusões estão bloqueadas para o promotor.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={handleShareExcelWhatsApp}
              disabled={!!sharingStatus}
              className="min-h-[48px] py-3 px-4 rounded-xl bg-[#10B981] hover:bg-emerald-600 text-white font-bold text-xs flex items-center justify-center gap-2 transition"
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              <span>Enviar Excel no WhatsApp</span>
            </button>

            <button
              type="button"
              onClick={handleSharePptWhatsApp}
              disabled={!!sharingStatus}
              className="min-h-[48px] py-3 px-4 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white font-bold text-xs flex items-center justify-center gap-2 transition"
            >
              <Presentation className="w-4 h-4 shrink-0" />
              <span>Enviar Book PPT no WhatsApp</span>
            </button>

            <button
              type="button"
              onClick={handleShareOrderPdfWhatsApp}
              disabled={!!sharingStatus}
              className="min-h-[48px] py-3 px-4 rounded-xl bg-slate-700 hover:bg-slate-600 text-white font-bold text-xs flex items-center justify-center gap-2 transition"
            >
              <FileDown className="w-4 h-4 shrink-0 text-[#F97316]" />
              <span>Enviar Pedido PDF no WhatsApp</span>
            </button>
          </div>

          {sharingStatus && (
            <div className="text-xs text-center text-slate-300">
              {sharingStatus}
            </div>
          )}

          {shareFallback && (
            <div className="bg-slate-800 border border-slate-700 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-slate-200">
                Arquivo <strong>{shareFallback.fileName}</strong> baixado no
                dispositivo. Envie no WhatsApp agora:
              </div>
              <a
                href={shareFallback.waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#10B981] text-white text-xs font-bold whitespace-nowrap shrink-0"
              >
                <span>Abrir WhatsApp</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}
        </div>
      )}

      {activeSubTab === 'order' ? (
        <OrderSuggestionPanel
          visit={visit}
          products={products}
          suppliers={suppliers}
          isLocked={isLocked}
          onUpdateOrderSuggestion={handleUpdateOrderSuggestion}
        />
      ) : (
        <>
          {photoError && (
            <div className="flex items-center gap-2 text-xs font-bold text-[#EF4444] bg-red-50 border border-red-200 p-3 rounded-xl">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{photoError}</span>
            </div>
          )}

          {/* Campos Dinâmicos da Pesquisa */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {survey.fields.map((field) => {
              const val = getResponseValue(field.id);

              if (field.type === 'photo') {
                const photo = visit.photos.find((p) => p.fieldId === field.id);
                return (
                  <div
                    key={field.id}
                    className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 md:col-span-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-sm text-[#0F172A]">
                          {field.label}
                          {field.required && (
                            <span className="text-[#EF4444] ml-1">*</span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500">
                          Categoria: {field.photoCategory || field.label} ·
                          Marca d&apos;água automática
                        </div>
                      </div>
                      {photo && (
                        <CheckCircle2 className="w-5 h-5 text-[#10B981] shrink-0" />
                      )}
                    </div>

                    {photo && (
                      <img
                        src={photo.dataUrl}
                        alt={field.label}
                        referrerPolicy="no-referrer"
                        className="w-full max-h-72 object-cover rounded-xl border border-slate-200"
                      />
                    )}

                    {!isLocked && (
                      <label className="w-full min-h-[48px] py-3 rounded-xl border-2 border-dashed border-slate-300 hover:border-[#F97316] bg-slate-50 flex items-center justify-center gap-2 text-sm font-bold text-[#0F172A] cursor-pointer transition-colors">
                        <Camera className="w-5 h-5 text-[#F97316]" />
                        <span>
                          {processingPhotoField === field.id
                            ? 'Aplicando marca d’água...'
                            : photo
                            ? 'Refazer Foto na Câmera'
                            : 'Tirar Foto com Câmera'}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          className="hidden"
                          onChange={(e) =>
                            handlePhotoCapture(
                              field.id,
                              field.photoCategory || field.label,
                              field.label,
                              e
                            )
                          }
                        />
                      </label>
                    )}
                  </div>
                );
              }

              if (field.type === 'number') {
                const numVal = val === '' ? 0 : Number(val);
                return (
                  <div
                    key={field.id}
                    className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5"
                  >
                    <label className="block font-bold text-sm text-[#0F172A]">
                      {field.label}
                      {field.required && (
                        <span className="text-[#EF4444] ml-1">*</span>
                      )}
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() =>
                          updateResponse(field.id, Math.max(0, numVal - 1))
                        }
                        className="w-11 h-11 rounded-xl bg-slate-100 hover:bg-slate-200 flex items-center justify-center font-bold disabled:opacity-50"
                        aria-label="Diminuir"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <input
                        type="number"
                        disabled={isLocked}
                        value={val === null ? '' : String(val)}
                        onChange={(e) =>
                          updateResponse(
                            field.id,
                            e.target.value === '' ? '' : Number(e.target.value)
                          )
                        }
                        className="flex-1 text-center py-2.5 rounded-xl border border-slate-300 font-mono font-bold text-base bg-white disabled:bg-slate-50 min-h-[44px]"
                      />
                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() => updateResponse(field.id, numVal + 1)}
                        className="w-11 h-11 rounded-xl bg-[#0F172A] text-white hover:bg-slate-800 flex items-center justify-center font-bold disabled:opacity-50"
                        aria-label="Aumentar"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              }

              if (field.type === 'expiry_date') {
                const expiryAlert = checkExpiryStatus(String(val || ''));
                return (
                  <div
                    key={field.id}
                    className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5"
                  >
                    <label className="block font-bold text-sm text-[#0F172A]">
                      {field.label}
                      {field.required && (
                        <span className="text-[#EF4444] ml-1">*</span>
                      )}
                    </label>
                    <input
                      type="date"
                      disabled={isLocked}
                      value={String(val || '')}
                      onChange={(e) => updateResponse(field.id, e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono font-semibold bg-white disabled:bg-slate-50 min-h-[44px]"
                    />
                    {expiryAlert.status !== 'none' && (
                      <div
                        className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg ${
                          expiryAlert.status === 'expired'
                            ? 'bg-red-50 text-[#EF4444] border border-red-200'
                            : expiryAlert.status === 'warning'
                            ? 'bg-amber-50 text-amber-800 border border-amber-200'
                            : 'bg-emerald-50 text-[#10B981] border border-emerald-200'
                        }`}
                      >
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>{expiryAlert.label}</span>
                      </div>
                    )}
                  </div>
                );
              }

              if (field.type === 'boolean') {
                return (
                  <div
                    key={field.id}
                    className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5"
                  >
                    <label className="block font-bold text-sm text-[#0F172A]">
                      {field.label}
                      {field.required && (
                        <span className="text-[#EF4444] ml-1">*</span>
                      )}
                    </label>
                    <div className="grid grid-cols-2 gap-2.5">
                      {[
                        { label: 'Sim', value: true },
                        { label: 'Não', value: false },
                      ].map((opt) => (
                        <button
                          key={opt.label}
                          type="button"
                          disabled={isLocked}
                          onClick={() => updateResponse(field.id, opt.value)}
                          className={`min-h-[44px] py-2.5 rounded-xl font-bold text-sm border transition ${
                            val === opt.value
                              ? 'bg-[#0F172A] text-white border-[#0F172A]'
                              : 'bg-slate-50 text-slate-700 border-slate-200'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              }

              if (field.type === 'multiple_choice') {
                return (
                  <div
                    key={field.id}
                    className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5"
                  >
                    <label className="block font-bold text-sm text-[#0F172A]">
                      {field.label}
                      {field.required && (
                        <span className="text-[#EF4444] ml-1">*</span>
                      )}
                    </label>
                    <div className="space-y-2">
                      {(field.options || []).map((option) => (
                        <button
                          key={option}
                          type="button"
                          disabled={isLocked}
                          onClick={() => updateResponse(field.id, option)}
                          className={`w-full text-left min-h-[44px] px-3.5 py-2.5 rounded-xl font-semibold text-sm border transition ${
                            val === option
                              ? 'bg-[#F97316] text-white border-[#F97316]'
                              : 'bg-slate-50 text-slate-700 border-slate-200'
                          }`}
                        >
                          {option}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={field.id}
                  className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2 md:col-span-2"
                >
                  <label className="block font-bold text-sm text-[#0F172A]">
                    {field.label}
                    {field.required && (
                      <span className="text-[#EF4444] ml-1">*</span>
                    )}
                  </label>
                  <textarea
                    rows={3}
                    disabled={isLocked}
                    value={String(val || '')}
                    onChange={(e) => updateResponse(field.id, e.target.value)}
                    placeholder="Digite suas observações..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white disabled:bg-slate-50"
                  />
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Finalizar, Check-out e Bloquear Edição */}
      {!isLocked && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          {!canCheckout && (
            <div className="text-xs font-semibold text-[#EF4444] bg-red-50 border border-red-200 p-3 rounded-xl">
              Itens obrigatórios (*) pendentes na pesquisa para liberar o
              Check-out: {missingRequiredFields.map((f) => f.label).join(', ')}
            </div>
          )}

          <button
            type="button"
            disabled={!canCheckout || submitting}
            onClick={handleFinalizeAndCheckout}
            className="w-full min-h-[52px] py-3.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] disabled:bg-slate-200 disabled:text-slate-500 text-white font-extrabold text-base flex items-center justify-center gap-2 transition"
          >
            <Send className="w-5 h-5" />
            <span>
              {submitting
                ? 'Realizando Check-out...'
                : 'Finalizar e Enviar Pesquisa'}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
