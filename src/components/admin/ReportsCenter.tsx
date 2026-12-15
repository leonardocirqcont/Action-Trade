import React, { useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  Presentation,
  Filter,
  Lock,
  AlertCircle,
  FileDown,
  Clock,
  MapPin,
  PackageSearch,
  Tags,
  LayoutGrid,
  CheckCircle2,
  AlertTriangle,
  Calendar,
  Eye,
  X,
} from 'lucide-react';
import {
  buildCompetitorExcelBlob,
  buildExcelBlob,
  buildOrderSuggestionPdfBlob,
  buildPhotoBookPptxBlob,
  buildStockShelfLifeExcelBlob,
  buildWorkdayExcelBlob,
  triggerBrowserDownload,
  type StockShelfLifeRow,
} from '@/src/lib/exportUtils';
import {
  checkExpiryStatus,
  formatDateBR,
  formatTimeBR,
  getTodayISO,
  sanitizeFileNamePart,
} from '@/src/lib/validators';
import type { PDV, UserProfile, VisitExecution } from '@/src/types/action';

interface ReportsCenterProps {
  visits: VisitExecution[];
  promoters: UserProfile[];
  pdvs: PDV[];
  hideWorkdayTab?: boolean;
}

type ReportTab = 'workday' | 'stock_shelf' | 'competitor' | 'overview';

export function ReportsCenter({
  visits,
  promoters,
  pdvs,
  hideWorkdayTab = false,
}: ReportsCenterProps) {
  const [reportTab, setReportTab] = useState<ReportTab>(
    hideWorkdayTab ? 'stock_shelf' : 'workday'
  );
  const effectiveReportTab: ReportTab =
    hideWorkdayTab && reportTab === 'workday' ? 'stock_shelf' : reportTab;

  // Filtros de período (usados em Jornada, Concorrência e Visão Geral)
  const [startDate, setStartDate] = useState(getTodayISO());
  const [endDate, setEndDate] = useState(getTodayISO());

  // Seletor estrito de Dia Exato (exclusivo para Estoque & Shelf Life — nunca soma dias)
  const [exactDate, setExactDate] = useState(getTodayISO());
  const [expiryFilter, setExpiryFilter] = useState<
    'all' | 'expired' | 'warning' | 'ok'
  >('all');

  // Filtros comuns
  const [promoterId, setPromoterId] = useState('');
  const [chain, setChain] = useState('');
  const [pdvId, setPdvId] = useState('');

  const [exportingPpt, setExportingPpt] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Modais de inspeção (Mapa GPS da jornada e Foto da Concorrência)
  const [mapModalVisit, setMapModalVisit] = useState<VisitExecution | null>(
    null
  );
  const [photoPreview, setPhotoPreview] = useState<{
    title: string;
    subtitle: string;
    dataUrl: string;
  } | null>(null);

  const chains = useMemo(
    () => Array.from(new Set(pdvs.map((p) => p.chain))),
    [pdvs]
  );

  const dateRangeInvalid =
    effectiveReportTab !== 'stock_shelf' &&
    Boolean(startDate && endDate && startDate > endDate);

  // Visitas filtradas por intervalo de datas
  const filteredVisits = useMemo(() => {
    return visits
      .filter((v) => {
        if (startDate && v.date < startDate) return false;
        if (endDate && v.date > endDate) return false;
        if (promoterId && v.promoterId !== promoterId) return false;
        if (chain && v.pdvChain !== chain) return false;
        if (pdvId && v.pdvId !== pdvId) return false;
        return true;
      })
      .sort((a, b) => {
        const cmpDate = b.date.localeCompare(a.date);
        if (cmpDate !== 0) return cmpDate;
        return (a.checkInAt || '').localeCompare(b.checkInAt || '');
      });
  }, [visits, startDate, endDate, promoterId, chain, pdvId]);

  // Datas disponíveis com pesquisas (úteis para seleção rápida do Dia Exato)
  const availableSurveyDates = useMemo(() => {
    const relevant = visits.filter((v) => {
      if (promoterId && v.promoterId !== promoterId) return false;
      if (chain && v.pdvChain !== chain) return false;
      if (pdvId && v.pdvId !== pdvId) return false;
      return true;
    });
    return Array.from(new Set(relevant.map((v) => v.date)))
      .sort((a, b) => b.localeCompare(a))
      .slice(0, 7);
  }, [visits, promoterId, chain, pdvId]);

  // --- DADOS DA GUIA 1: CONTROLE DE JORNADA (CHECK-IN / CHECK-OUT & GPS) ---
  const workdayRows = useMemo(() => {
    return filteredVisits.map((v) => {
      const pdv = pdvs.find((p) => p.id === v.pdvId);
      const tolerance = v.pdvToleranceMeters ?? pdv?.toleranceMeters ?? 150;
      const dist = v.checkInDistanceMeters;
      const isSimulated = Boolean(v.checkInGpsSimulated);
      const geoConfirmed =
        !isSimulated &&
        Boolean(v.checkInGeo) &&
        (dist === undefined || dist <= tolerance);
      const gpsStatus: 'confirmed' | 'simulated' | 'outside' | 'missing' =
        !v.checkInGeo
          ? 'missing'
          : isSimulated
          ? 'simulated'
          : geoConfirmed
          ? 'confirmed'
          : 'outside';

      return {
        visit: v,
        tolerance,
        dist,
        geoConfirmed,
        gpsStatus,
      };
    });
  }, [filteredVisits, pdvs]);

  const dailyWorkdaySummary = useMemo(() => {
    const map = new Map<
      string,
      {
        date: string;
        promoterId: string;
        promoterName: string;
        promoterCpf: string;
        pdvsCount: number;
        firstIn?: string;
        lastOut?: string;
        totalMinutes: number;
        confirmedGps: number;
        simulatedGps: number;
        outsideGps: number;
      }
    >();

    for (const row of workdayRows) {
      const v = row.visit;
      const key = `${v.date}__${v.promoterId}`;
      const curr = map.get(key) || {
        date: v.date,
        promoterId: v.promoterId,
        promoterName: v.promoterName,
        promoterCpf: v.promoterCpf,
        pdvsCount: 0,
        totalMinutes: 0,
        confirmedGps: 0,
        simulatedGps: 0,
        outsideGps: 0,
      };

      curr.pdvsCount += 1;
      curr.totalMinutes += v.durationMinutes ?? 0;
      if (v.checkInAt && (!curr.firstIn || v.checkInAt < curr.firstIn)) {
        curr.firstIn = v.checkInAt;
      }
      if (v.checkOutAt && (!curr.lastOut || v.checkOutAt > curr.lastOut)) {
        curr.lastOut = v.checkOutAt;
      }
      if (row.gpsStatus === 'confirmed') curr.confirmedGps += 1;
      else if (row.gpsStatus === 'simulated') curr.simulatedGps += 1;
      else curr.outsideGps += 1;

      map.set(key, curr);
    }

    return Array.from(map.values()).sort((a, b) =>
      b.date.localeCompare(a.date)
    );
  }, [workdayRows]);

  // --- DADOS DA GUIA 2: ESTOQUE & SHELF LIFE (APENAS DIA EXATO SELECIONADO) ---
  const exactDayStockRows = useMemo<StockShelfLifeRow[]>(() => {
    const dayVisits = visits.filter((v) => {
      if (v.date !== exactDate) return false;
      if (promoterId && v.promoterId !== promoterId) return false;
      if (chain && v.pdvChain !== chain) return false;
      if (pdvId && v.pdvId !== pdvId) return false;
      return true;
    });

    const rows: StockShelfLifeRow[] = [];

    for (const v of dayVisits) {
      const entries = v.productEntries || [];

      if (entries.length > 0) {
        for (const pe of entries) {
          const exp = checkExpiryStatus(pe.expiryDate || '');
          rows.push({
            visitId: v.id,
            date: v.date,
            collectedAt: pe.scannedAt || v.checkInAt || v.date,
            pdvId: v.pdvId,
            pdvName: v.pdvName,
            pdvChain: v.pdvChain,
            promoterName: v.promoterName,
            productName: pe.productName,
            sku: pe.sku,
            erpCode: pe.erpCode || '-',
            ean: pe.ean || '-',
            stockGondola: pe.stockGondola,
            stockDeposito: pe.stockDeposito,
            stockTotal: pe.stockGondola + pe.stockDeposito,
            expiryDate: pe.expiryDate || '',
            expiryLabel: exp.label || 'Não informada',
            expiryStatus: exp.status,
            sourceLabel: 'Código de Barras',
          });
        }
      }

      // Inclui também pesquisas com campos de estoque/validade do formulário geral (sem somar dias)
      const expiryResp = v.responses.find(
        (r) => r.fieldType === 'expiry_date' && String(r.value || '').trim()
      );
      const stockResps = v.responses.filter(
        (r) =>
          r.fieldType === 'number' &&
          r.value !== '' &&
          r.value !== null &&
          /estoque|gôndola|gondola|depósito|deposito|qtd|quantidade/i.test(
            r.fieldLabel
          )
      );

      if (entries.length === 0 && (expiryResp || stockResps.length > 0)) {
        const gondolaResp = stockResps.find((r) =>
          /gôndola|gondola|loja/i.test(r.fieldLabel)
        );
        const depositoResp = stockResps.find((r) =>
          /depósito|deposito/i.test(r.fieldLabel)
        );
        const fallbackFirst = stockResps[0];

        const gondolaQty = gondolaResp
          ? Number(gondolaResp.value) || 0
          : fallbackFirst
          ? Number(fallbackFirst.value) || 0
          : 0;
        const depositoQty = depositoResp ? Number(depositoResp.value) || 0 : 0;
        const expDateStr = expiryResp ? String(expiryResp.value || '') : '';
        const exp = checkExpiryStatus(expDateStr);

        rows.push({
          visitId: v.id,
          date: v.date,
          collectedAt: v.lockedAt || v.checkOutAt || v.checkInAt || v.date,
          pdvId: v.pdvId,
          pdvName: v.pdvName,
          pdvChain: v.pdvChain,
          promoterName: v.promoterName,
          productName: v.surveyTitle,
          sku: '-',
          erpCode: '-',
          ean: '-',
          stockGondola: gondolaQty,
          stockDeposito: depositoQty,
          stockTotal: gondolaQty + depositoQty,
          expiryDate: expDateStr,
          expiryLabel: exp.label || 'Não informada',
          expiryStatus: exp.status,
          sourceLabel: 'Formulário Geral',
        });
      }
    }

    return rows.filter((r) => {
      if (expiryFilter === 'all') return true;
      return r.expiryStatus === expiryFilter;
    });
  }, [visits, exactDate, promoterId, chain, pdvId, expiryFilter]);

  // --- DADOS DA GUIA 3: PESQUISA DE CONCORRÊNCIA ---
  const competitorRows = useMemo(() => {
    const items: Array<{
      visit: VisitExecution;
      entry: NonNullable<VisitExecution['competitorEntries']>[number];
    }> = [];

    for (const v of filteredVisits) {
      for (const entry of v.competitorEntries || []) {
        items.push({ visit: v, entry });
      }
    }
    return items;
  }, [filteredVisits]);

  const competitorAvgPrice = useMemo(() => {
    if (competitorRows.length === 0) return 0;
    const sum = competitorRows.reduce((acc, r) => acc + r.entry.price, 0);
    return sum / competitorRows.length;
  }, [competitorRows]);

  // --- EXPORTAÇÕES EXCEL E PPTX ---
  const handleExportWorkdayExcel = () => {
    if (filteredVisits.length === 0) {
      setFeedback('Nenhum registro de jornada encontrado para os filtros.');
      return;
    }
    const blob = buildWorkdayExcelBlob(filteredVisits, pdvs);
    triggerBrowserDownload(
      blob,
      `ACTION_Jornada_CheckInOut_${startDate}_a_${endDate}.xlsx`
    );
    setFeedback(
      `Planilha de Jornada gerada com ${filteredVisits.length} registro(s) e confirmação GPS.`
    );
  };

  const handleExportStockShelfExcel = () => {
    if (exactDayStockRows.length === 0) {
      setFeedback(
        `Nenhuma pesquisa de estoque/validade encontrada para o dia exato ${formatDateBR(
          exactDate
        )}.`
      );
      return;
    }
    const blob = buildStockShelfLifeExcelBlob(exactDayStockRows, exactDate);
    triggerBrowserDownload(
      blob,
      `ACTION_Estoque_ShelfLife_${exactDate}.xlsx`
    );
    setFeedback(
      `Planilha de Estoque & Shelf Life gerada exclusivamente para ${formatDateBR(
        exactDate
      )} (${exactDayStockRows.length} linha(s)).`
    );
  };

  const handleExportCompetitorExcel = () => {
    if (competitorRows.length === 0) {
      setFeedback('Nenhum item de concorrência encontrado para os filtros.');
      return;
    }
    const blob = buildCompetitorExcelBlob(filteredVisits);
    triggerBrowserDownload(
      blob,
      `ACTION_Concorrencia_${startDate}_a_${endDate}.xlsx`
    );
    setFeedback(
      `Planilha de Concorrência gerada com ${competitorRows.length} item(ns).`
    );
  };

  const handleExportGeneralExcel = () => {
    if (filteredVisits.length === 0) {
      setFeedback('Nenhuma visita encontrada para os filtros selecionados.');
      return;
    }
    setFeedback(null);
    const blob = buildExcelBlob(filteredVisits);
    triggerBrowserDownload(
      blob,
      `ACTION_Relatorio_${startDate}_a_${endDate}.xlsx`
    );
    setFeedback(
      `Planilha Excel geral gerada com ${filteredVisits.length} visita(s).`
    );
  };

  const handleExportPptx = async () => {
    if (filteredVisits.length === 0) {
      setFeedback('Nenhuma visita encontrada para gerar o Book Fotográfico.');
      return;
    }
    setFeedback(null);
    setExportingPpt(true);
    try {
      const summary = `Período: ${formatDateBR(startDate)} a ${formatDateBR(
        endDate
      )} · Visitas: ${filteredVisits.length}`;
      const blob = await buildPhotoBookPptxBlob(filteredVisits, summary);
      triggerBrowserDownload(
        blob,
        `ACTION_Book_Fotos_${startDate}_a_${endDate}.pptx`
      );
      setFeedback('Book Fotográfico PowerPoint (.pptx) gerado com sucesso.');
    } finally {
      setExportingPpt(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho e Botão Contextual */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#0F172A] tracking-tight">
            Relatórios e Exportações
          </h1>
          <p className="text-sm text-slate-500">
            Controle de Jornada GPS, Estoque &amp; Shelf Life por dia exato,
            Concorrência e Book Fotográfico
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          {effectiveReportTab === 'workday' && (
            <button
              type="button"
              onClick={handleExportWorkdayExcel}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#10B981] hover:bg-emerald-600 text-white font-bold text-sm whitespace-nowrap min-h-[44px]"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Exportar Excel Jornada (.xlsx)</span>
            </button>
          )}

          {effectiveReportTab === 'stock_shelf' && (
            <button
              type="button"
              onClick={handleExportStockShelfExcel}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#10B981] hover:bg-emerald-600 text-white font-bold text-sm whitespace-nowrap min-h-[44px]"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Exportar Excel Estoque/Validade (.xlsx)</span>
            </button>
          )}

          {effectiveReportTab === 'competitor' && (
            <button
              type="button"
              onClick={handleExportCompetitorExcel}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#10B981] hover:bg-emerald-600 text-white font-bold text-sm whitespace-nowrap min-h-[44px]"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Exportar Excel Concorrência (.xlsx)</span>
            </button>
          )}

          {effectiveReportTab === 'overview' && (
            <>
              <button
                type="button"
                onClick={handleExportGeneralExcel}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#10B981] hover:bg-emerald-600 text-white font-bold text-sm whitespace-nowrap min-h-[44px]"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Exportar Excel Geral (.xlsx)</span>
              </button>
              <button
                type="button"
                onClick={handleExportPptx}
                disabled={exportingPpt}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white font-bold text-sm disabled:opacity-60 whitespace-nowrap min-h-[44px]"
              >
                <Presentation className="w-4 h-4" />
                <span>
                  {exportingPpt
                    ? 'Gerando PPTX...'
                    : 'Exportar Book Fotos (.pptx)'}
                </span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Seletor de Tipo de Relatório */}
      <div
        className={`grid grid-cols-2 ${
          hideWorkdayTab ? 'lg:grid-cols-3' : 'lg:grid-cols-4'
        } gap-2 p-1.5 bg-white rounded-2xl border border-slate-200`}
      >
        {[
          ...(!hideWorkdayTab
            ? [
                {
                  id: 'workday' as ReportTab,
                  label: 'Check-in / Out (Jornada)',
                  icon: Clock,
                },
              ]
            : []),
          {
            id: 'stock_shelf' as ReportTab,
            label: 'Estoque & Shelf Life',
            icon: PackageSearch,
          },
          {
            id: 'competitor' as ReportTab,
            label: 'Concorrência',
            icon: Tags,
          },
          {
            id: 'overview' as ReportTab,
            label: 'Visão Geral & PPTX',
            icon: LayoutGrid,
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = effectiveReportTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setReportTab(tab.id);
                setFeedback(null);
              }}
              className={`min-h-[44px] px-3 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition ${
                active
                  ? 'bg-[#0F172A] text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-[#0F172A]'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  active ? 'text-[#F97316]' : 'text-slate-400'
                }`}
              />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {feedback && (
        <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A] bg-white border border-slate-200 px-4 py-3 rounded-xl">
          <AlertCircle className="w-4 h-4 text-[#F97316] shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Filtros Dinâmicos */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-600">
            <Filter className="w-4 h-4 text-[#F97316]" />
            <span>
              {effectiveReportTab === 'stock_shelf'
                ? 'Filtro por Dia Exato da Pesquisa (Nunca soma datas diferentes)'
                : 'Filtros do Relatório'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {effectiveReportTab === 'stock_shelf' ? (
            <>
              <div className="sm:col-span-2 lg:col-span-1">
                <label className="block text-xs font-bold text-[#F97316] mb-1">
                  Dia Exato da Pesquisa *
                </label>
                <input
                  type="date"
                  value={exactDate}
                  onChange={(e) => setExactDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border-2 border-[#F97316]/60 text-sm font-mono font-bold bg-orange-50/30"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Status Validade
                </label>
                <select
                  value={expiryFilter}
                  onChange={(e) =>
                    setExpiryFilter(
                      e.target.value as 'all' | 'expired' | 'warning' | 'ok'
                    )
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  <option value="all">Todas as Validades</option>
                  <option value="expired">Vencidos / Vence Hoje</option>
                  <option value="warning">Próximo ao Vencimento</option>
                  <option value="ok">Validade Regular</option>
                </select>
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Data Inicial
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Data Final
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              Promotor
            </label>
            <select
              value={promoterId}
              onChange={(e) => setPromoterId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
            >
              <option value="">Todos</option>
              {promoters.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              Rede / Bandeira
            </label>
            <select
              value={chain}
              onChange={(e) => setChain(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
            >
              <option value="">Todas</option>
              {chains.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              PDV
            </label>
            <select
              value={pdvId}
              onChange={(e) => setPdvId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
            >
              <option value="">Todos</option>
              {pdvs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fantasyName}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Atalhos de Datas Disponíveis para Estoque & Shelf Life */}
        {effectiveReportTab === 'stock_shelf' && (
          <div className="space-y-2.5 pt-2 border-t border-slate-100">
            <div className="flex items-start gap-2 text-xs text-[#0F172A] bg-slate-50 border border-slate-200 p-3 rounded-xl">
              <Calendar className="w-4 h-4 text-[#F97316] shrink-0 mt-0.5" />
              <span>
                Exibindo exclusivamente as pesquisas coletadas no dia exato{' '}
                <strong className="font-mono">{formatDateBR(exactDate)}</strong>
                . Estoques pesquisados em dias anteriores nunca são somados com
                coletas de hoje.
              </span>
            </div>

            {availableSurveyDates.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold text-slate-500">
                  Dias com pesquisa registrada:
                </span>
                {availableSurveyDates.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setExactDate(d)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold border transition ${
                      exactDate === d
                        ? 'bg-[#0F172A] text-white border-[#0F172A]'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {formatDateBR(d)}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {dateRangeInvalid && (
          <div className="flex items-center gap-2 text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 px-3.5 py-2.5 rounded-xl">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
            <span>
              A Data Inicial ({formatDateBR(startDate)}) está maior que a Data
              Final ({formatDateBR(endDate)}). Ajuste o período para visualizar os
              registros.
            </span>
          </div>
        )}
      </div>

      {/* GUIA 1: CHECK-IN E CHECK-OUT (CONTROLE DE JORNADA DE TRABALHO) */}
      {effectiveReportTab === 'workday' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs font-semibold text-slate-500">
                Registros de Ponto (PDVs)
              </div>
              <div className="text-2xl font-extrabold font-mono text-[#0F172A] mt-1 tabular-nums">
                {workdayRows.length}
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs font-semibold text-slate-500">
                Diárias (Promotor/Dia)
              </div>
              <div className="text-2xl font-extrabold font-mono text-[#0F172A] mt-1 tabular-nums">
                {dailyWorkdaySummary.length}
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs font-semibold text-slate-500">
                GPS Confirmado no Raio
              </div>
              <div className="text-2xl font-extrabold font-mono text-[#10B981] mt-1 tabular-nums">
                {workdayRows.filter((r) => r.geoConfirmed).length}
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs font-semibold text-slate-500">
                Fora do Raio / Auditoria
              </div>
              <div className="text-2xl font-extrabold font-mono text-[#EF4444] mt-1 tabular-nums">
                {workdayRows.filter((r) => !r.geoConfirmed).length}
              </div>
            </div>
          </div>

          {/* Resumo Diário de Jornada por Promotor */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50">
              <h2 className="font-bold text-sm text-[#0F172A]">
                Resumo Diário de Jornada por Promotor
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-bold text-slate-500 bg-slate-50/50">
                    <th className="py-3 px-4">Data</th>
                    <th className="py-3 px-4">Promotor</th>
                    <th className="py-3 px-4 text-right">PDVs</th>
                    <th className="py-3 px-4">1º Check-in</th>
                    <th className="py-3 px-4">Último Check-out</th>
                    <th className="py-3 px-4 text-right">Horas em Loja</th>
                    <th className="py-3 px-4">Validação GPS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dailyWorkdaySummary.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="py-8 text-center text-slate-400"
                      >
                        Nenhum registro de jornada no período selecionado.
                      </td>
                    </tr>
                  ) : (
                    dailyWorkdaySummary.map((d) => {
                      const hrs = Math.floor(d.totalMinutes / 60);
                      const mins = d.totalMinutes % 60;
                      return (
                        <tr
                          key={`${d.date}_${d.promoterId}`}
                          className="hover:bg-slate-50"
                        >
                          <td className="py-3 px-4 font-mono text-xs font-bold">
                            {formatDateBR(d.date)}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-bold text-[#0F172A]">
                              {d.promoterName}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500">
                              CPF: {d.promoterCpf}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold">
                            {d.pdvsCount}
                          </td>
                          <td className="py-3 px-4 font-mono text-xs font-bold text-[#0F172A]">
                            {formatTimeBR(d.firstIn)}
                          </td>
                          <td className="py-3 px-4 font-mono text-xs font-bold text-[#0F172A]">
                            {formatTimeBR(d.lastOut)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold text-[#0F172A]">
                            {hrs}h {String(mins).padStart(2, '0')}m
                          </td>
                          <td className="py-3 px-4 text-xs">
                            <span className="font-bold text-[#10B981]">
                              {d.confirmedGps} OK
                            </span>
                            {d.simulatedGps > 0 && (
                              <span className="ml-2 font-bold text-amber-700">
                                · {d.simulatedGps} Simulado
                              </span>
                            )}
                            {d.outsideGps > 0 && (
                              <span className="ml-2 font-bold text-[#EF4444]">
                                · {d.outsideGps} Fora do raio
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Detalhamento Dia a Dia por PDV com Confirmação de Geolocalização */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50">
              <h2 className="font-bold text-sm text-[#0F172A]">
                Detalhamento Dia a Dia: Horários e Confirmação GPS
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-bold text-slate-500 bg-slate-50/50">
                    <th className="py-3 px-4">Data</th>
                    <th className="py-3 px-4">Promotor</th>
                    <th className="py-3 px-4">PDV</th>
                    <th className="py-3 px-4">Check-in / GPS Entrada</th>
                    <th className="py-3 px-4">Check-out / GPS Saída</th>
                    <th className="py-3 px-4 text-right">Duração</th>
                    <th className="py-3 px-4">Confirmação GPS</th>
                    <th className="py-3 px-4 text-right">Mapa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {workdayRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={8}
                        className="py-8 text-center text-slate-400"
                      >
                        Nenhum check-in encontrado para os filtros aplicados.
                      </td>
                    </tr>
                  ) : (
                    workdayRows.map(
                      ({ visit: v, tolerance, dist, gpsStatus }) => (
                        <tr key={v.id} className="hover:bg-slate-50">
                          <td className="py-3 px-4 font-mono text-xs">
                            {formatDateBR(v.date)}
                          </td>
                          <td className="py-3 px-4 font-bold text-[#0F172A]">
                            {v.promoterName}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-bold text-[#0F172A]">
                              {v.pdvName}
                            </div>
                            <div className="text-xs text-slate-500">
                              {v.pdvChain}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-mono text-xs">
                            <div className="font-bold text-[#0F172A]">
                              {formatTimeBR(v.checkInAt)}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {v.checkInGeo
                                ? `${v.checkInGeo.latitude.toFixed(
                                    5
                                  )}, ${v.checkInGeo.longitude.toFixed(5)}`
                                : 'Sem GPS'}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-mono text-xs">
                            <div className="font-bold text-[#0F172A]">
                              {formatTimeBR(v.checkOutAt)}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {v.checkOutGeo
                                ? `${v.checkOutGeo.latitude.toFixed(
                                    5
                                  )}, ${v.checkOutGeo.longitude.toFixed(5)}`
                                : '-'}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold">
                            {v.durationMinutes ?? 0} min
                          </td>
                          <td className="py-3 px-4">
                            {gpsStatus === 'confirmed' ? (
                              <span className="inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded bg-emerald-50 text-[#10B981] border border-emerald-200">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>
                                  Confirmado
                                  {dist !== undefined ? ` (${dist}m)` : ''}
                                </span>
                              </span>
                            ) : gpsStatus === 'simulated' ? (
                              <span className="inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                <span>GPS Simulado (Fallback)</span>
                              </span>
                            ) : gpsStatus === 'missing' ? (
                              <span className="inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                <span>Sem GPS</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded bg-red-50 text-[#EF4444] border border-red-200">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                <span>
                                  Fora do raio
                                  {dist !== undefined
                                    ? ` (${dist}m / ${tolerance}m)`
                                    : ''}
                                </span>
                              </span>
                            )}
                          </td>
                        <td className="py-3 px-4 text-right">
                          {v.checkInGeo ? (
                            <button
                              type="button"
                              onClick={() => setMapModalVisit(v)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0F172A] text-white text-xs font-bold hover:bg-slate-800 whitespace-nowrap"
                            >
                              <MapPin className="w-3.5 h-3.5 text-[#F97316]" />
                              <span>Ver GPS</span>
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">-</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* GUIA 2: ESTOQUE & SHELF LIFE (DIA EXATO SELECIONADO) */}
      {effectiveReportTab === 'stock_shelf' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-500">
                <th className="py-3.5 px-4">Data / Hora</th>
                <th className="py-3.5 px-4">PDV</th>
                <th className="py-3.5 px-4">Promotor</th>
                <th className="py-3.5 px-4">Produto / Códigos</th>
                <th className="py-3.5 px-4 text-right">Gôndola</th>
                <th className="py-3.5 px-4 text-right">Depósito</th>
                <th className="py-3.5 px-4 text-right">Estoque Total (Dia)</th>
                <th className="py-3.5 px-4">Validade (Shelf Life)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {exactDayStockRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400 space-y-2">
                    <div>
                      Nenhuma pesquisa de estoque ou validade registrada no dia{' '}
                      <strong className="font-mono">
                        {formatDateBR(exactDate)}
                      </strong>{' '}
                      para os filtros selecionados.
                    </div>
                    {availableSurveyDates.length > 0 &&
                      availableSurveyDates[0] !== exactDate && (
                        <button
                          type="button"
                          onClick={() => setExactDate(availableSurveyDates[0])}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F172A] text-white text-xs font-bold hover:bg-slate-800"
                        >
                          <Calendar className="w-3.5 h-3.5 text-[#F97316]" />
                          <span>
                            Ir para última coleta (
                            {formatDateBR(availableSurveyDates[0])})
                          </span>
                        </button>
                      )}
                  </td>
                </tr>
              ) : (
                exactDayStockRows.map((row, idx) => (
                  <tr
                    key={`${row.visitId}_${row.sku}_${idx}`}
                    className="hover:bg-slate-50"
                  >
                    <td className="py-3 px-4 font-mono text-xs">
                      <div className="font-bold text-[#0F172A]">
                        {formatDateBR(row.date)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {formatTimeBR(row.collectedAt)}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-bold text-[#0F172A]">
                        {row.pdvName}
                      </div>
                      <div className="text-xs text-slate-500">
                        {row.pdvChain}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-700">
                      {row.promoterName}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-bold text-[#0F172A]">
                        {row.productName}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {row.sourceLabel}
                        {row.ean !== '-' ? ` · EAN: ${row.ean}` : ''}
                        {row.erpCode !== '-' ? ` · ERP: ${row.erpCode}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold">
                      {row.stockGondola}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold">
                      {row.stockDeposito}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-extrabold text-[#0F172A]">
                      {row.stockTotal}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-mono text-xs font-bold text-[#0F172A]">
                        {row.expiryDate ? formatDateBR(row.expiryDate) : '-'}
                      </div>
                      {row.expiryStatus !== 'none' && (
                        <span
                          className={`inline-block mt-0.5 text-[11px] font-bold px-2 py-0.5 rounded ${
                            row.expiryStatus === 'expired'
                              ? 'bg-red-50 text-[#EF4444] border border-red-200'
                              : row.expiryStatus === 'warning'
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : 'bg-emerald-50 text-[#10B981] border border-emerald-200'
                          }`}
                        >
                          {row.expiryLabel}
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* GUIA 3: PESQUISA DE CONCORRÊNCIA */}
      {effectiveReportTab === 'competitor' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs font-semibold text-slate-500">
                Itens Auditados
              </div>
              <div className="text-2xl font-extrabold font-mono text-[#0F172A] mt-1 tabular-nums">
                {competitorRows.length}
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs font-semibold text-slate-500">
                Preço Médio Coletado
              </div>
              <div className="text-2xl font-extrabold font-mono text-[#0F172A] mt-1 tabular-nums">
                R$ {competitorAvgPrice.toFixed(2).replace('.', ',')}
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs font-semibold text-slate-500">
                Com Ponto Extra
              </div>
              <div className="text-2xl font-extrabold font-mono text-[#F97316] mt-1 tabular-nums">
                {competitorRows.filter((r) => r.entry.hasExtraPoint).length}
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs font-semibold text-slate-500">
                Fotos de Execução
              </div>
              <div className="text-2xl font-extrabold font-mono text-[#10B981] mt-1 tabular-nums">
                {competitorRows.filter((r) => Boolean(r.entry.photoDataUrl)).length}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-500">
                  <th className="py-3.5 px-4">Data / Hora</th>
                  <th className="py-3.5 px-4">PDV / Rede</th>
                  <th className="py-3.5 px-4">Promotor</th>
                  <th className="py-3.5 px-4">EAN</th>
                  <th className="py-3.5 px-4">Produto Concorrente</th>
                  <th className="py-3.5 px-4 text-right">Preço</th>
                  <th className="py-3.5 px-4">Ponto Extra</th>
                  <th className="py-3.5 px-4 text-right">Foto Loja</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {competitorRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="py-10 text-center text-slate-400"
                    >
                      Nenhum registro de concorrência encontrado para os filtros
                      selecionados.
                    </td>
                  </tr>
                ) : (
                  competitorRows.map(({ visit: v, entry }) => (
                    <tr key={entry.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono text-xs">
                        <div className="font-bold text-[#0F172A]">
                          {formatDateBR(v.date)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {formatTimeBR(entry.capturedAt)}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-[#0F172A]">
                          {v.pdvName}
                        </div>
                        <div className="text-xs text-slate-500">
                          {v.pdvChain}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-700">
                        {v.promoterName}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-700">
                        {entry.ean}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-[#0F172A]">
                          {entry.productName}
                        </div>
                        {entry.brandOrCompetitor && (
                          <div className="text-xs text-slate-500">
                            {entry.brandOrCompetitor}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-extrabold text-[#0F172A]">
                        R$ {entry.price.toFixed(2).replace('.', ',')}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-block text-xs font-bold px-2 py-0.5 rounded ${
                            entry.hasExtraPoint
                              ? 'bg-emerald-50 text-[#10B981] border border-emerald-200'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {entry.hasExtraPoint ? 'Sim' : 'Não'}
                        </span>
                        {entry.extraPointLocation && (
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {entry.extraPointLocation}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {entry.photoDataUrl ? (
                          <button
                            type="button"
                            onClick={() =>
                              setPhotoPreview({
                                title: entry.productName,
                                subtitle: `${v.pdvName} · R$ ${entry.price
                                  .toFixed(2)
                                  .replace('.', ',')} · ${formatDateBR(v.date)}`,
                                dataUrl: entry.photoDataUrl!,
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0F172A] text-white text-xs font-bold hover:bg-slate-800"
                          >
                            <Eye className="w-3.5 h-3.5 text-[#F97316]" />
                            <span>Ver Foto</span>
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">-</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* GUIA 4: VISÃO GERAL & BOOK PPTX */}
      {effectiveReportTab === 'overview' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-500">
                <th className="py-3.5 px-4">Data</th>
                <th className="py-3.5 px-4">Promotor</th>
                <th className="py-3.5 px-4">PDV / Rede</th>
                <th className="py-3.5 px-4">Check-in / Out</th>
                <th className="py-3.5 px-4 text-right">Permanência</th>
                <th className="py-3.5 px-4 text-right">Fotos</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4 text-right">Pedido PDF</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredVisits.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    Nenhum registro encontrado para os filtros aplicados.
                  </td>
                </tr>
              ) : (
                filteredVisits.map((v) => {
                  const totalPhotos =
                    v.photos.length +
                    (v.competitorEntries?.filter((c) => Boolean(c.photoDataUrl))
                      .length ?? 0);
                  return (
                    <tr
                      key={v.id}
                      className="hover:bg-slate-50 transition-colors"
                    >
                      <td className="py-3 px-4 font-mono text-xs">
                        {formatDateBR(v.date)}
                      </td>
                      <td className="py-3 px-4 font-bold text-[#0F172A]">
                        {v.promoterName}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-[#0F172A]">
                          {v.pdvName}
                        </div>
                        <div className="text-xs text-slate-500">
                          {v.pdvChain}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs">
                        {formatTimeBR(v.checkInAt)} →{' '}
                        {formatTimeBR(v.checkOutAt)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold">
                        {v.durationMinutes ?? 0} min
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold">
                        {totalPhotos}
                      </td>
                      <td className="py-3 px-4">
                        {v.locked ? (
                          <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-md bg-slate-900 text-white">
                            <Lock className="w-3 h-3" /> Bloqueada
                          </span>
                        ) : (
                          <span className="text-xs font-bold px-2.5 py-0.5 rounded-md bg-orange-50 text-[#F97316] border border-orange-200">
                            Em andamento
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {v.orderSuggestion ? (
                          <button
                            type="button"
                            onClick={() => {
                              const blob = buildOrderSuggestionPdfBlob(v);
                              triggerBrowserDownload(
                                blob,
                                `ACTION_Pedido_${sanitizeFileNamePart(
                                  v.pdvName,
                                  'PDV'
                                )}_${v.date}.pdf`
                              );
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0F172A] text-white text-xs font-bold hover:bg-slate-800 whitespace-nowrap"
                          >
                            <FileDown className="w-3.5 h-3.5 text-[#F97316]" />
                            <span>PDF</span>
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">-</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal de Mapa GPS (Check-in / Check-out) */}
      {mapModalVisit && mapModalVisit.checkInGeo && (
        <div className="fixed inset-0 z-50 bg-slate-900/75 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl border border-slate-200">
            <div className="bg-[#0F172A] text-white px-5 py-4 flex items-center justify-between">
              <div>
                <div className="text-xs font-bold text-[#F97316]">
                  Confirmação de Geolocalização · {formatDateBR(mapModalVisit.date)}
                </div>
                <h3 className="font-bold text-base">
                  {mapModalVisit.promoterName} — {mapModalVisit.pdvName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setMapModalVisit(null)}
                className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300"
                aria-label="Fechar mapa"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div className="rounded-xl overflow-hidden border border-slate-200 h-60 bg-slate-100">
                <iframe
                  title="Localização Check-in Promotor"
                  className="w-full h-full border-0"
                  src={`https://www.openstreetmap.org/export/embed.html?bbox=${
                    mapModalVisit.checkInGeo.longitude - 0.004
                  },${mapModalVisit.checkInGeo.latitude - 0.004},${
                    mapModalVisit.checkInGeo.longitude + 0.004
                  },${
                    mapModalVisit.checkInGeo.latitude + 0.004
                  }&layer=mapnik&marker=${mapModalVisit.checkInGeo.latitude},${
                    mapModalVisit.checkInGeo.longitude
                  }`}
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5 text-xs bg-slate-50 p-3 rounded-xl border border-slate-200 font-mono">
                <div>
                  <span className="text-slate-500 block">Entrada:</span>
                  <strong className="text-[#0F172A]">
                    {formatTimeBR(mapModalVisit.checkInAt)}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Saída:</span>
                  <strong className="text-[#0F172A]">
                    {formatTimeBR(mapModalVisit.checkOutAt)}
                  </strong>
                </div>
                <div className="col-span-2 text-slate-600">
                  Coords Check-in:{' '}
                  {mapModalVisit.checkInGeo.latitude.toFixed(6)},{' '}
                  {mapModalVisit.checkInGeo.longitude.toFixed(6)}
                  {mapModalVisit.checkInDistanceMeters !== undefined
                    ? ` (Distância do PDV: ${mapModalVisit.checkInDistanceMeters}m)`
                    : ''}
                </div>
                {mapModalVisit.checkInGpsSimulated && (
                  <div className="col-span-2 font-sans text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded-lg">
                    Atenção: ponto registrado por fallback (GPS simulado) sem
                    leitura direta do sensor no aparelho.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Visualização de Foto da Concorrência */}
      {photoPreview && (
        <div className="fixed inset-0 z-50 bg-slate-900/80 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full overflow-hidden shadow-2xl border border-slate-200">
            <div className="bg-[#0F172A] text-white px-5 py-4 flex items-center justify-between">
              <div>
                <div className="text-xs font-bold text-[#F97316]">
                  {photoPreview.subtitle}
                </div>
                <h3 className="font-bold text-base">{photoPreview.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setPhotoPreview(null)}
                className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300"
                aria-label="Fechar foto"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 bg-slate-50">
              <img
                src={photoPreview.dataUrl}
                alt={photoPreview.title}
                referrerPolicy="no-referrer"
                className="w-full max-h-[70vh] object-contain rounded-xl border border-slate-200 bg-white"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
