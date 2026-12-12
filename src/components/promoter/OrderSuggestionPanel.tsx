import React, { useMemo, useState } from 'react';
import {
  FileDown,
  MessageCircle,
  Minus,
  Plus,
  RefreshCw,
  ExternalLink,
  PackageCheck,
  ScanBarcode,
} from 'lucide-react';
import { SignaturePad } from '@/src/components/promoter/SignaturePad';
import { BarcodeScannerModal } from '@/src/components/promoter/BarcodeScannerModal';
import {
  buildOrderSuggestionPdfBlob,
  shareFileViaWhatsApp,
  triggerBrowserDownload,
  type WhatsAppShareResult,
} from '@/src/lib/exportUtils';
import type {
  OrderSuggestion,
  OrderSuggestionItem,
  Product,
  Supplier,
  VisitExecution,
} from '@/src/types/action';

interface OrderSuggestionPanelProps {
  visit: VisitExecution;
  products: Product[];
  suppliers: Supplier[];
  isLocked: boolean;
  onUpdateOrderSuggestion: (suggestion: OrderSuggestion) => Promise<void>;
}

export function OrderSuggestionPanel({
  visit,
  products,
  suppliers,
  isLocked,
  onUpdateOrderSuggestion,
}: OrderSuggestionPanelProps) {
  const [showAllSuppliers, setShowAllSuppliers] = useState(!visit.supplierId);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [highlightedProductId, setHighlightedProductId] = useState<
    string | null
  >(null);
  const [shareResult, setShareResult] = useState<WhatsAppShareResult | null>(
    null
  );
  const [exporting, setExporting] = useState(false);

  // Coleta um estoque base da pesquisa caso o promotor já tenha preenchido algum campo numérico de estoque
  const defaultCollectedFromSurvey = useMemo(() => {
    const stockResp = visit.responses.find(
      (r) =>
        r.fieldType === 'number' &&
        r.fieldLabel.toLowerCase().includes('estoque') &&
        r.value !== '' &&
        r.value !== null
    );
    return stockResp ? Math.max(0, Number(stockResp.value) || 0) : 0;
  }, [visit.responses]);

  const buildInitialItems = (onlyVisitSupplier: boolean): OrderSuggestionItem[] => {
    const activeProducts = products.filter((p) => p.active);
    const scoped =
      onlyVisitSupplier && visit.supplierId
        ? activeProducts.filter((p) => p.supplierId === visit.supplierId)
        : activeProducts;

    return scoped.map((p) => {
      const clientTarget = p.clientStockTargets?.find(
        (t) => t.pdvId === visit.pdvId
      );
      const effectiveIdealStock = clientTarget
        ? clientTarget.idealStock
        : p.idealStock;
      const effectiveMinStock =
        clientTarget?.minStock !== undefined
          ? clientTarget.minStock
          : p.minStock;
      const hasClientCustomTarget = Boolean(clientTarget);

      const scannedEntry = visit.productEntries?.find(
        (e) => e.productId === p.id
      );

      const existing = visit.orderSuggestion?.items.find(
        (i) => i.productId === p.id
      );
      if (existing) {
        if (isLocked) return existing;
        const targetChanged = existing.idealStock !== effectiveIdealStock;
        return {
          ...existing,
          erpCode: p.erpCode || existing.erpCode || '',
          minStock: effectiveMinStock,
          idealStock: effectiveIdealStock,
          hasClientCustomTarget,
          suggestedQty: targetChanged
            ? Math.max(0, effectiveIdealStock - existing.collectedStock)
            : existing.suggestedQty,
        };
      }

      const sup = suppliers.find((s) => s.id === p.supplierId);
      const collected = scannedEntry
        ? scannedEntry.stockGondola + scannedEntry.stockDeposito
        : defaultCollectedFromSurvey;
      const suggested = Math.max(0, effectiveIdealStock - collected);

      return {
        productId: p.id,
        sku: p.sku,
        erpCode: p.erpCode || '',
        productName: p.name,
        supplierId: p.supplierId,
        supplierName: sup?.name || 'Geral',
        unit: p.unit,
        collectedStock: collected,
        minStock: effectiveMinStock,
        idealStock: effectiveIdealStock,
        suggestedQty: suggested,
        unitPrice: p.unitPrice,
        hasClientCustomTarget,
      };
    });
  };

  const currentSuggestion: OrderSuggestion = visit.orderSuggestion || {
    items: buildInitialItems(!showAllSuppliers),
    managerName: '',
    managerSignatureDataUrl: undefined,
    notes: '',
  };

  const displayedItems = useMemo(() => {
    const baseItems = buildInitialItems(!showAllSuppliers);
    if (!showAllSuppliers && visit.supplierId) {
      return baseItems.filter((i) => i.supplierId === visit.supplierId);
    }
    return baseItems;
  }, [
    showAllSuppliers,
    visit.supplierId,
    visit.pdvId,
    visit.orderSuggestion,
    visit.productEntries,
    products,
    suppliers,
    isLocked,
    defaultCollectedFromSurvey,
  ]);

  const persistSuggestion = async (patch: Partial<OrderSuggestion>) => {
    if (isLocked) return;
    const mergedItems = buildInitialItems(false);
    const next: OrderSuggestion = {
      ...currentSuggestion,
      items:
        visit.orderSuggestion && visit.orderSuggestion.items.length > 0
          ? visit.orderSuggestion.items
          : mergedItems,
      ...patch,
    };
    await onUpdateOrderSuggestion(next);
  };

  const handleUpdateStock = async (productId: string, newStock: number) => {
    if (isLocked) return;
    const safeStock = Math.max(0, newStock);
    const fullList = buildInitialItems(false).map((item) => {
      if (item.productId !== productId) return item;
      const suggested = Math.max(0, item.idealStock - safeStock);
      return {
        ...item,
        collectedStock: safeStock,
        suggestedQty: suggested,
      };
    });
    await persistSuggestion({ items: fullList });
  };

  const handleUpdateSuggestedQty = async (productId: string, newQty: number) => {
    if (isLocked) return;
    const safeQty = Math.max(0, newQty);
    const fullList = buildInitialItems(false).map((item) =>
      item.productId === productId ? { ...item, suggestedQty: safeQty } : item
    );
    await persistSuggestion({ items: fullList });
  };

  const handleRecalculateFromStock = async () => {
    if (isLocked) return;
    const recalculated = buildInitialItems(false).map((item) => {
      const scannedEntry = visit.productEntries?.find(
        (e) => e.productId === item.productId
      );
      const stock = scannedEntry
        ? scannedEntry.stockGondola + scannedEntry.stockDeposito
        : defaultCollectedFromSurvey;
      return {
        ...item,
        collectedStock: stock,
        suggestedQty: Math.max(0, item.idealStock - stock),
      };
    });
    await persistSuggestion({ items: recalculated });
  };

  const totalSuggestedUnits = displayedItems.reduce(
    (acc, i) => acc + i.suggestedQty,
    0
  );
  const totalEstimatedValue = displayedItems.reduce(
    (acc, i) => acc + i.suggestedQty * (i.unitPrice || 0),
    0
  );
  const itemsWithOrder = displayedItems.filter((i) => i.suggestedQty > 0).length;

  const buildVisitWithCurrentSuggestion = (): VisitExecution => ({
    ...visit,
    orderSuggestion: {
      ...currentSuggestion,
      items: displayedItems,
    },
  });

  const handleExportPdf = () => {
    setExporting(true);
    try {
      const blob = buildOrderSuggestionPdfBlob(
        buildVisitWithCurrentSuggestion()
      );
      const fileName = `ACTION_Pedido_${visit.pdvName.replace(/\s+/g, '_')}_${
        visit.date
      }.pdf`;
      triggerBrowserDownload(blob, fileName);
    } finally {
      setExporting(false);
    }
  };

  const handleSendPdfWhatsApp = async () => {
    setExporting(true);
    setShareResult(null);
    try {
      const blob = buildOrderSuggestionPdfBlob(
        buildVisitWithCurrentSuggestion()
      );
      const fileName = `ACTION_Pedido_${visit.pdvName.replace(/\s+/g, '_')}_${
        visit.date
      }.pdf`;
      const summary = `*ACTION - Sugestão de Pedido*\nPDV: ${visit.pdvName}\nPromotor: ${visit.promoterName}\nItens sugeridos: ${itemsWithOrder} (${totalSuggestedUnits} un/cx)\nGerente: ${
        currentSuggestion.managerName || 'Assinado na loja'
      }`;
      const res = await shareFileViaWhatsApp(blob, fileName, summary);
      if (res.mode === 'downloaded') {
        setShareResult(res);
      }
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Cabeçalho e Controles de Cálculo */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-bold text-base text-[#0F172A] flex items-center gap-2">
              <PackageCheck className="w-5 h-5 text-[#F97316]" />
              <span>Sugestão de Pedido de Reposição</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Com base no estoque coletado vs. estoque ideal cadastrado para cada
              produto.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isLocked && (
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-bold"
              >
                <ScanBarcode className="w-3.5 h-3.5" />
                <span>Ler Código de Barras</span>
              </button>
            )}
            {visit.supplierId && (
              <button
                type="button"
                onClick={() => setShowAllSuppliers((v) => !v)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-xs font-bold text-[#0F172A] hover:bg-slate-100"
              >
                {showAllSuppliers
                  ? `Filtrar: ${visit.supplierName}`
                  : 'Mostrar Todos os Produtos'}
              </button>
            )}
            {!isLocked && (
              <button
                type="button"
                onClick={handleRecalculateFromStock}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F172A] text-white text-xs font-bold hover:bg-slate-800"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Sincronizar Estoque ({defaultCollectedFromSurvey})</span>
              </button>
            )}
          </div>
        </div>

        {/* Resumo Numérico */}
        <div className="grid grid-cols-3 gap-3 pt-2 border-t border-slate-100 text-xs tabular-nums">
          <div>
            <div className="text-slate-500">SKUs p/ Reposição</div>
            <div className="text-lg font-extrabold text-[#0F172A] font-mono">
              {itemsWithOrder}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Qtd. Total Sugerida</div>
            <div className="text-lg font-extrabold text-[#F97316] font-mono">
              {totalSuggestedUnits}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Valor Estimado</div>
            <div className="text-lg font-extrabold text-[#10B981] font-mono">
              R$ {totalEstimatedValue.toFixed(2).replace('.', ',')}
            </div>
          </div>
        </div>
      </div>

      {/* Lista de Produtos para Sugestão */}
      {displayedItems.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          Nenhum produto cadastrado para este fornecedor. Cadastre produtos no
          painel Administrativo.
        </div>
      ) : (
        <div className="space-y-3">
          {(highlightedProductId
            ? [
                ...displayedItems.filter(
                  (i) => i.productId === highlightedProductId
                ),
                ...displayedItems.filter(
                  (i) => i.productId !== highlightedProductId
                ),
              ]
            : displayedItems
          ).map((item) => {
            const isCritical = item.collectedStock <= item.minStock;
            const isHighlighted = item.productId === highlightedProductId;
            return (
              <div
                key={item.productId}
                className={`bg-white rounded-2xl border p-4 space-y-3 ${
                  isHighlighted
                    ? 'border-[#F97316] ring-2 ring-orange-200'
                    : isCritical
                    ? 'border-amber-300'
                    : 'border-slate-200'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-xs text-slate-500 font-mono">
                      {item.sku}
                      {item.erpCode ? ` · ERP: ${item.erpCode}` : ''} ·{' '}
                      {item.supplierName} · Unid: {item.unit}
                    </div>
                    <h3 className="font-bold text-sm text-[#0F172A] mt-0.5">
                      {item.productName}
                    </h3>
                  </div>
                  <div className="text-right text-xs font-mono tabular-nums">
                    <div>
                      <span className="text-slate-500">
                        Mín: {item.minStock}
                      </span>
                      <span className="mx-1.5 text-slate-300">|</span>
                      <span className="font-bold text-[#0F172A]">
                        Ideal: {item.idealStock}
                      </span>
                    </div>
                    {item.hasClientCustomTarget && (
                      <div className="text-[11px] font-sans font-bold text-[#10B981] mt-0.5">
                        Ideal vinculado ao cliente
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Estoque Coletado ({item.unit})
                    </label>
                    <input
                      type="number"
                      min={0}
                      disabled={isLocked}
                      value={item.collectedStock}
                      onChange={(e) =>
                        handleUpdateStock(
                          item.productId,
                          Number(e.target.value) || 0
                        )
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono font-bold text-sm bg-white disabled:bg-slate-50 min-h-[42px]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#F97316] mb-1">
                      Sugestão de Pedido ({item.unit})
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() =>
                          handleUpdateSuggestedQty(
                            item.productId,
                            item.suggestedQty - 1
                          )
                        }
                        className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center disabled:opacity-50"
                        aria-label="Diminuir sugestão"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <input
                        type="number"
                        min={0}
                        disabled={isLocked}
                        value={item.suggestedQty}
                        onChange={(e) =>
                          handleUpdateSuggestedQty(
                            item.productId,
                            Number(e.target.value) || 0
                          )
                        }
                        className="flex-1 text-center py-2 rounded-xl border border-[#F97316]/50 font-mono font-extrabold text-sm text-[#0F172A] bg-orange-50/40 disabled:bg-slate-50 min-h-[42px]"
                      />
                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() =>
                          handleUpdateSuggestedQty(
                            item.productId,
                            item.suggestedQty + 1
                          )
                        }
                        className="w-10 h-10 rounded-xl bg-[#0F172A] text-white flex items-center justify-center disabled:opacity-50"
                        aria-label="Aumentar sugestão"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Observações e Assinatura Digital do Gerente */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <h3 className="font-bold text-base text-[#0F172A]">
          Assinatura do Gerente da Loja
        </h3>

        <div>
          <label className="block text-xs font-bold text-slate-600 mb-1">
            Observações do Pedido (opcional)
          </label>
          <textarea
            rows={2}
            disabled={isLocked}
            value={currentSuggestion.notes || ''}
            onChange={(e) => persistSuggestion({ notes: e.target.value })}
            placeholder="Ex: Entrega preferencial pela manhã..."
            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white disabled:bg-slate-50"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-600 mb-1">
            Nome do Gerente / Responsável pelo PDV
          </label>
          <input
            type="text"
            disabled={isLocked}
            value={currentSuggestion.managerName || ''}
            onChange={(e) => persistSuggestion({ managerName: e.target.value })}
            placeholder="Digite o nome completo do gerente"
            className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white disabled:bg-slate-50 min-h-[44px]"
          />
        </div>

        <div>
          <span className="block text-xs font-bold text-slate-600 mb-1.5">
            Assinatura Digital
          </span>
          <SignaturePad
            disabled={isLocked}
            value={currentSuggestion.managerSignatureDataUrl}
            onChange={(dataUrl) =>
              persistSuggestion({
                managerSignatureDataUrl: dataUrl,
                signedAt: dataUrl ? new Date().toISOString() : undefined,
              })
            }
          />
        </div>

        {/* Exportar PDF e Enviar via WhatsApp */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportPdf}
            className="min-h-[48px] py-3 px-4 rounded-xl bg-[#0F172A] hover:bg-slate-800 text-white font-bold text-sm flex items-center justify-center gap-2 transition"
          >
            <FileDown className="w-4 h-4 text-[#F97316]" />
            <span>Exportar Sugestão em PDF</span>
          </button>

          <button
            type="button"
            disabled={exporting}
            onClick={handleSendPdfWhatsApp}
            className="min-h-[48px] py-3 px-4 rounded-xl bg-[#10B981] hover:bg-emerald-600 text-white font-bold text-sm flex items-center justify-center gap-2 transition"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Enviar PDF no WhatsApp</span>
          </button>
        </div>

        {shareResult && (
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-slate-700">
              PDF <strong>{shareResult.fileName}</strong> baixado. Abra o
              WhatsApp para anexar e enviar:
            </div>
            <a
              href={shareResult.waUrl}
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

      <BarcodeScannerModal
        open={scannerOpen}
        products={products}
        allowUnregistered={false}
        title="Identificar Produto (Sugestão de Pedido)"
        subtitle="Leia o código de barras para localizar o produto e informar o estoque"
        onClose={() => setScannerOpen(false)}
        onDetected={(_code, matched) => {
          setScannerOpen(false);
          if (matched) {
            if (
              visit.supplierId &&
              matched.supplierId !== visit.supplierId &&
              !showAllSuppliers
            ) {
              setShowAllSuppliers(true);
            }
            setHighlightedProductId(matched.id);
          }
        }}
      />
    </div>
  );
}
