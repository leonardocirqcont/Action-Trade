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
  ScanBarcode,
  Tags,
  Trash2,
  Edit3,
  Package,
} from 'lucide-react';
import { BarcodeScannerModal } from '@/src/components/promoter/BarcodeScannerModal';
import { CompetitorSurveyPanel } from '@/src/components/promoter/CompetitorSurveyPanel';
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
  formatDateBR,
  formatDateTimeBR,
  formatTimeBR,
  sanitizeFileNamePart,
} from '@/src/lib/validators';
import { applyPhotoWatermark } from '@/src/lib/watermark';
import { captureCurrentPosition } from '@/src/lib/geolocation';
import type {
  CompetitorSurveyEntry,
  GeoPoint,
  OrderSuggestion,
  PhotoEvidence,
  Product,
  ProductSurveyEntry,
  Supplier,
  SurveyResponseValue,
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
  const [activeSubTab, setActiveSubTab] = useState<
    'survey' | 'competitor' | 'order'
  >(survey.surveyCategory === 'competitor' ? 'competitor' : 'survey');
  const [elapsedMin, setElapsedMin] = useState(0);
  const [processingPhotoField, setProcessingPhotoField] = useState<
    string | null
  >(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [sharingStatus, setSharingStatus] = useState<string | null>(null);
  const [shareFallback, setShareFallback] =
    useState<WhatsAppShareResult | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Estado do leitor de código de barras integrado ao cadastro de produtos
  const [productScannerOpen, setProductScannerOpen] = useState(false);
  const [activeScannedProduct, setActiveScannedProduct] =
    useState<Product | null>(null);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [entryStockGondola, setEntryStockGondola] = useState(0);
  const [entryStockDeposito, setEntryStockDeposito] = useState(0);
  const [entryExpiryDate, setEntryExpiryDate] = useState('');
  const [entryResponses, setEntryResponses] = useState<SurveyResponseValue[]>(
    []
  );

  const isLocked = visit.locked;
  const productEntries = visit.productEntries || [];
  const competitorEntries = visit.competitorEntries || [];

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

  const handleUpdateCompetitorEntries = async (
    entries: CompetitorSurveyEntry[]
  ) => {
    if (isLocked) return;
    const nextVisit: VisitExecutionType = {
      ...visit,
      competitorEntries: entries,
    };
    setVisit(nextVisit);
    await onSaveDraft(nextVisit);
  };

  const handleOpenProductFromScan = (_code: string, matched?: Product) => {
    setProductScannerOpen(false);
    if (!matched) return;

    const existing = productEntries.find((e) => e.productId === matched.id);
    setActiveScannedProduct(matched);
    if (existing) {
      setEditingEntryId(existing.id);
      setEntryStockGondola(existing.stockGondola);
      setEntryStockDeposito(existing.stockDeposito);
      setEntryExpiryDate(existing.expiryDate || '');
      setEntryResponses(existing.responses);
    } else {
      setEditingEntryId(null);
      setEntryStockGondola(0);
      setEntryStockDeposito(0);
      setEntryExpiryDate('');
      setEntryResponses(
        survey.fields
          .filter((f) => f.type !== 'photo')
          .map((f) => ({
            fieldId: f.id,
            fieldLabel: f.label,
            fieldType: f.type,
            value: f.type === 'boolean' ? null : '',
          }))
      );
    }
  };

  const handleEditProductEntry = (entry: ProductSurveyEntry) => {
    const matched = products.find((p) => p.id === entry.productId);
    if (!matched) return;
    setActiveScannedProduct(matched);
    setEditingEntryId(entry.id);
    setEntryStockGondola(entry.stockGondola);
    setEntryStockDeposito(entry.stockDeposito);
    setEntryExpiryDate(entry.expiryDate || '');
    setEntryResponses(entry.responses);
  };

  const handleSaveProductEntry = async () => {
    if (isLocked || !activeScannedProduct) return;
    const sup = suppliers.find(
      (s) => s.id === activeScannedProduct.supplierId
    );
    const entry: ProductSurveyEntry = {
      id:
        editingEntryId ||
        `prod_entry_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      productId: activeScannedProduct.id,
      sku: activeScannedProduct.sku,
      erpCode: activeScannedProduct.erpCode,
      ean: activeScannedProduct.ean,
      productName: activeScannedProduct.name,
      supplierName: sup?.name,
      unit: activeScannedProduct.unit,
      scannedAt: new Date().toISOString(),
      stockGondola: Math.max(0, entryStockGondola),
      stockDeposito: Math.max(0, entryStockDeposito),
      expiryDate: entryExpiryDate || undefined,
      responses: entryResponses,
    };

    const nextEntries = editingEntryId
      ? productEntries.map((e) => (e.id === editingEntryId ? entry : e))
      : [
          ...productEntries.filter(
            (e) => e.productId !== activeScannedProduct.id
          ),
          entry,
        ];

    const totalCollected = entry.stockGondola + entry.stockDeposito;
    let nextOrderSuggestion = visit.orderSuggestion;
    if (nextOrderSuggestion) {
      nextOrderSuggestion = {
        ...nextOrderSuggestion,
        items: nextOrderSuggestion.items.map((item) =>
          item.productId === activeScannedProduct.id
            ? {
                ...item,
                collectedStock: totalCollected,
                suggestedQty: Math.max(0, item.idealStock - totalCollected),
              }
            : item
        ),
      };
    }

    const nextVisit: VisitExecutionType = {
      ...visit,
      productEntries: nextEntries,
      orderSuggestion: nextOrderSuggestion,
    };
    setVisit(nextVisit);
    await onSaveDraft(nextVisit);

    setActiveScannedProduct(null);
    setEditingEntryId(null);
    setEntryStockGondola(0);
    setEntryStockDeposito(0);
    setEntryExpiryDate('');
    setEntryResponses([]);
  };

  const handleRemoveProductEntry = async (entryId: string) => {
    if (isLocked) return;
    const nextVisit: VisitExecutionType = {
      ...visit,
      productEntries: productEntries.filter((e) => e.id !== entryId),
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
    e.target.value = '';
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

    // Se o promotor utilizou o leitor de código de barras para coletar produtos,
    // campos genéricos de estoque/validade ou respondidos por produto já são considerados atendidos
    if (productEntries.length > 0) {
      if (
        f.type === 'expiry_date' &&
        productEntries.some((pe) => Boolean(pe.expiryDate))
      ) {
        return false;
      }
      if (
        f.type === 'number' &&
        /estoque|gôndola|gondola|depósito|deposito/i.test(f.label)
      ) {
        return false;
      }
      const answeredInProduct = productEntries.some((pe) => {
        const resp = pe.responses.find((r) => r.fieldId === f.id);
        if (!resp) return false;
        if (f.type === 'boolean')
          return resp.value !== null && resp.value !== '';
        return (
          resp.value !== '' && resp.value !== null && resp.value !== undefined
        );
      });
      if (answeredInProduct) return false;
    }

    const val = getResponseValue(f.id);
    if (f.type === 'boolean') return val === null || val === '';
    return val === '' || val === null || val === undefined;
  });

  const isCompetitorSurvey = survey.surveyCategory === 'competitor';
  const canCheckout = isCompetitorSurvey
    ? competitorEntries.length > 0 && missingRequiredFields.length === 0
    : missingRequiredFields.length === 0;

  const handleFinalizeAndCheckout = async () => {
    if (isLocked || !canCheckout) return;
    setSubmitting(true);

    const finalizeWithGeo = async (
      geo?: GeoPoint,
      outSimulated = false
    ) => {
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
        checkOutGpsSimulated: outSimulated || Boolean(visit.checkInGpsSimulated && !geo),
        durationMinutes,
        synced: false,
      };
      setVisit(finalized);
      await onFinalizeAndLock(finalized);
      setSubmitting(false);
    };

    try {
      const geoRes = await captureCurrentPosition();
      await finalizeWithGeo(
        geoRes.ok ? geoRes.geo : visit.checkInGeo,
        !geoRes.ok
      );
    } catch {
      await finalizeWithGeo(visit.checkInGeo, true);
    }
  };

  const handleShareExcelWhatsApp = async () => {
    setSharingStatus('Gerando Excel (.xlsx)...');
    setShareFallback(null);
    try {
      const blob = buildExcelBlob([visit]);
      const fileName = `ACTION_${sanitizeFileNamePart(visit.pdvName, 'PDV')}_${visit.date}.xlsx`;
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
      const totalPhotosCount =
        visit.photos.length +
        competitorEntries.filter((c) => Boolean(c.photoDataUrl)).length;
      const blob = await buildPhotoBookPptxBlob(
        [visit],
        `PDV: ${visit.pdvName} · Promotor: ${visit.promoterName} · Data: ${visit.date}`
      );
      const fileName = `ACTION_Book_${sanitizeFileNamePart(visit.pdvName, 'PDV')}_${visit.date}.pptx`;
      const summary = `*ACTION - Book Fotográfico*\nPDV: ${visit.pdvName}\nPromotor: ${visit.promoterName}\nFotos enviadas: ${totalPhotosCount}`;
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
      const fileName = `ACTION_Pedido_${sanitizeFileNamePart(visit.pdvName, 'PDV')}_${visit.date}.pdf`;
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

        {/* Guias: Pesquisa em Loja | Concorrência | Sugestão de Pedido */}
        <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl">
          <button
            type="button"
            onClick={() => setActiveSubTab('survey')}
            className={`min-h-[44px] px-2 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
              activeSubTab === 'survey'
                ? 'bg-white text-[#0F172A] shadow-sm'
                : 'text-slate-600 hover:text-[#0F172A]'
            }`}
          >
            <ClipboardList className="w-4 h-4 text-[#F97316] shrink-0" />
            <span className="truncate">Pesquisa em Loja</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('competitor')}
            className={`min-h-[44px] px-2 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
              activeSubTab === 'competitor'
                ? 'bg-white text-[#0F172A] shadow-sm'
                : 'text-slate-600 hover:text-[#0F172A]'
            }`}
          >
            <Tags className="w-4 h-4 text-[#F97316] shrink-0" />
            <span className="truncate">
              Concorrência
              {competitorEntries.length > 0
                ? ` (${competitorEntries.length})`
                : ''}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('order')}
            className={`min-h-[44px] px-2 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
              activeSubTab === 'order'
                ? 'bg-white text-[#0F172A] shadow-sm'
                : 'text-slate-600 hover:text-[#0F172A]'
            }`}
          >
            <PackageCheck className="w-4 h-4 text-[#10B981] shrink-0" />
            <span className="truncate">Sugestão Pedido</span>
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
      ) : activeSubTab === 'competitor' ? (
        <CompetitorSurveyPanel
          visit={visit}
          products={products}
          isLocked={isLocked}
          onUpdateCompetitorEntries={handleUpdateCompetitorEntries}
        />
      ) : (
        <>
          {/* Leitor de Código de Barras Integrado ao Cadastro de Produtos */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-base text-[#0F172A] flex items-center gap-2">
                  <Package className="w-5 h-5 text-[#F97316]" />
                  <span>Coleta por Produto (Código de Barras)</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Leia o código de barras com a câmera para identificar o
                  produto cadastrado e registrar estoque, validade (shelf life) e
                  respostas.
                </p>
              </div>

              {!isLocked && (
                <button
                  type="button"
                  onClick={() => setProductScannerOpen(true)}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0F172A] hover:bg-slate-800 text-white font-bold text-xs flex items-center justify-center gap-2 transition whitespace-nowrap shrink-0"
                >
                  <ScanBarcode className="w-4 h-4 text-[#F97316]" />
                  <span>Ler Código de Barras (Câmera)</span>
                </button>
              )}
            </div>

            {/* Formulário do Produto Identificado */}
            {activeScannedProduct && !isLocked && (
              <div className="rounded-xl border-2 border-[#F97316]/40 bg-orange-50/40 p-4 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-mono font-bold text-[#F97316]">
                      EAN: {activeScannedProduct.ean || '-'} · SKU:{' '}
                      {activeScannedProduct.sku}
                      {activeScannedProduct.erpCode
                        ? ` · ERP: ${activeScannedProduct.erpCode}`
                        : ''}
                    </div>
                    <div className="font-extrabold text-sm text-[#0F172A]">
                      {activeScannedProduct.name}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveScannedProduct(null);
                      setEditingEntryId(null);
                    }}
                    className="text-xs font-bold text-slate-500 hover:text-slate-700"
                  >
                    Cancelar
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="bg-white rounded-xl border border-slate-200 p-3 space-y-1.5">
                    <label className="block text-xs font-bold text-slate-600">
                      Estoque Gôndola ({activeScannedProduct.unit})
                    </label>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setEntryStockGondola((v) => Math.max(0, v - 1))
                        }
                        className="w-10 h-10 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center"
                        aria-label="Diminuir gôndola"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <input
                        type="number"
                        min={0}
                        value={entryStockGondola}
                        onChange={(e) =>
                          setEntryStockGondola(
                            Math.max(0, Number(e.target.value) || 0)
                          )
                        }
                        className="flex-1 text-center py-2 rounded-lg border border-slate-300 font-mono font-bold text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setEntryStockGondola((v) => v + 1)}
                        className="w-10 h-10 rounded-lg bg-[#0F172A] text-white flex items-center justify-center"
                        aria-label="Aumentar gôndola"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="bg-white rounded-xl border border-slate-200 p-3 space-y-1.5">
                    <label className="block text-xs font-bold text-slate-600">
                      Estoque Depósito ({activeScannedProduct.unit})
                    </label>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setEntryStockDeposito((v) => Math.max(0, v - 1))
                        }
                        className="w-10 h-10 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center"
                        aria-label="Diminuir depósito"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <input
                        type="number"
                        min={0}
                        value={entryStockDeposito}
                        onChange={(e) =>
                          setEntryStockDeposito(
                            Math.max(0, Number(e.target.value) || 0)
                          )
                        }
                        className="flex-1 text-center py-2 rounded-lg border border-slate-300 font-mono font-bold text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setEntryStockDeposito((v) => v + 1)}
                        className="w-10 h-10 rounded-lg bg-[#0F172A] text-white flex items-center justify-center"
                        aria-label="Aumentar depósito"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="bg-white rounded-xl border border-slate-200 p-3 space-y-1.5">
                    <label className="block text-xs font-bold text-slate-600">
                      Data de Validade (Shelf Life)
                    </label>
                    <input
                      type="date"
                      value={entryExpiryDate}
                      onChange={(e) => setEntryExpiryDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono font-semibold"
                    />
                    {entryExpiryDate && (() => {
                      const st = checkExpiryStatus(entryExpiryDate);
                      if (st.status === 'none') return null;
                      return (
                        <div
                          className={`text-[11px] font-bold px-2 py-1 rounded ${
                            st.status === 'expired'
                              ? 'bg-red-50 text-[#EF4444]'
                              : st.status === 'warning'
                              ? 'bg-amber-50 text-amber-800'
                              : 'bg-emerald-50 text-[#10B981]'
                          }`}
                        >
                          {st.label}
                        </div>
                      );
                    })()}
                  </div>
                </div>

                {/* Campos adicionais da pesquisa vinculados a este produto */}
                {entryResponses.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {entryResponses.map((resp) => (
                      <div
                        key={resp.fieldId}
                        className="bg-white rounded-xl border border-slate-200 p-2.5 space-y-1"
                      >
                        <label className="block text-[11px] font-bold text-slate-600">
                          {resp.fieldLabel}
                        </label>
                        {resp.fieldType === 'boolean' ? (
                          <div className="grid grid-cols-2 gap-1.5">
                            {[
                              { label: 'Sim', val: true },
                              { label: 'Não', val: false },
                            ].map((opt) => (
                              <button
                                key={opt.label}
                                type="button"
                                onClick={() =>
                                  setEntryResponses((prev) =>
                                    prev.map((r) =>
                                      r.fieldId === resp.fieldId
                                        ? { ...r, value: opt.val }
                                        : r
                                    )
                                  )
                                }
                                className={`py-1.5 rounded-lg text-xs font-bold border ${
                                  resp.value === opt.val
                                    ? 'bg-[#0F172A] text-white border-[#0F172A]'
                                    : 'bg-slate-50 text-slate-600 border-slate-200'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        ) : (
                          <input
                            type={
                              resp.fieldType === 'number'
                                ? 'number'
                                : resp.fieldType === 'expiry_date'
                                ? 'date'
                                : 'text'
                            }
                            value={
                              resp.value === null ? '' : String(resp.value)
                            }
                            onChange={(e) =>
                              setEntryResponses((prev) =>
                                prev.map((r) =>
                                  r.fieldId === resp.fieldId
                                    ? {
                                        ...r,
                                        value:
                                          resp.fieldType === 'number'
                                            ? e.target.value === ''
                                              ? ''
                                              : Number(e.target.value)
                                            : e.target.value,
                                      }
                                    : r
                                )
                              )
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono"
                          />
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => void handleSaveProductEntry()}
                  className="w-full min-h-[44px] py-2.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white font-bold text-sm transition"
                >
                  {editingEntryId
                    ? 'Atualizar Dados do Produto'
                    : 'Salvar Produto na Pesquisa'}
                </button>
              </div>
            )}

            {/* Lista de Produtos Lidos na Pesquisa */}
            {productEntries.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="text-xs font-bold text-slate-600 tabular-nums">
                  Produtos Coletados via Código de Barras ({productEntries.length})
                </div>
                <div className="space-y-2">
                  {productEntries.map((entry) => {
                    const exp = checkExpiryStatus(entry.expiryDate || '');
                    const total = entry.stockGondola + entry.stockDeposito;
                    return (
                      <div
                        key={entry.id}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="text-[11px] font-mono text-slate-500">
                            EAN: {entry.ean || '-'} · SKU: {entry.sku}
                            {entry.erpCode ? ` · ERP: ${entry.erpCode}` : ''}
                          </div>
                          <div className="font-bold text-sm text-[#0F172A] truncate">
                            {entry.productName}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-xs pt-0.5">
                            <span className="font-mono font-bold text-[#0F172A]">
                              Gôndola: {entry.stockGondola} · Depósito:{' '}
                              {entry.stockDeposito} · Total: {total}{' '}
                              {entry.unit}
                            </span>
                            {entry.expiryDate && (
                              <span
                                className={`font-bold px-2 py-0.5 rounded text-[11px] ${
                                  exp.status === 'expired'
                                    ? 'bg-red-50 text-[#EF4444] border border-red-200'
                                    : exp.status === 'warning'
                                    ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                    : 'bg-emerald-50 text-[#10B981] border border-emerald-200'
                                }`}
                              >
                                Val: {formatDateBR(entry.expiryDate)}
                              </span>
                            )}
                          </div>
                        </div>

                        {!isLocked && (
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleEditProductEntry(entry)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-[#0F172A] hover:bg-slate-50"
                            >
                              <Edit3 className="w-3.5 h-3.5 text-[#F97316]" />
                              <span>Editar</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleRemoveProductEntry(entry.id)
                              }
                              className="p-1.5 rounded-lg border border-red-200 bg-white text-[#EF4444] hover:bg-red-50"
                              aria-label="Remover produto"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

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
              {isCompetitorSurvey && competitorEntries.length === 0
                ? 'Registre ao menos 1 item na guia Concorrência para liberar o Check-out.'
                : `Itens obrigatórios (*) pendentes na pesquisa para liberar o Check-out: ${missingRequiredFields
                    .map((f) => f.label)
                    .join(', ')}`}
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

      <BarcodeScannerModal
        open={productScannerOpen}
        products={products}
        allowUnregistered={false}
        title="Identificar Produto por Código de Barras"
        subtitle="Aponte a câmera para o EAN do produto cadastrado para iniciar a coleta"
        onClose={() => setProductScannerOpen(false)}
        onDetected={handleOpenProductFromScan}
      />
    </div>
  );
}
