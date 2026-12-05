import React, { useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  Presentation,
  Filter,
  Lock,
  AlertCircle,
  FileDown,
} from 'lucide-react';
import {
  buildExcelBlob,
  buildOrderSuggestionPdfBlob,
  buildPhotoBookPptxBlob,
  triggerBrowserDownload,
} from '@/src/lib/exportUtils';
import {
  formatDateBR,
  formatTimeBR,
  getTodayISO,
} from '@/src/lib/validators';
import type { PDV, UserProfile, VisitExecution } from '@/src/types/action';

interface ReportsCenterProps {
  visits: VisitExecution[];
  promoters: UserProfile[];
  pdvs: PDV[];
}

export function ReportsCenter({
  visits,
  promoters,
  pdvs,
}: ReportsCenterProps) {
  const [startDate, setStartDate] = useState(getTodayISO());
  const [endDate, setEndDate] = useState(getTodayISO());
  const [promoterId, setPromoterId] = useState('');
  const [chain, setChain] = useState('');
  const [pdvId, setPdvId] = useState('');
  const [exportingPpt, setExportingPpt] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const chains = useMemo(
    () => Array.from(new Set(pdvs.map((p) => p.chain))),
    [pdvs]
  );

  const filteredVisits = useMemo(() => {
    return visits.filter((v) => {
      if (startDate && v.date < startDate) return false;
      if (endDate && v.date > endDate) return false;
      if (promoterId && v.promoterId !== promoterId) return false;
      if (chain && v.pdvChain !== chain) return false;
      if (pdvId && v.pdvId !== pdvId) return false;
      return true;
    });
  }, [visits, startDate, endDate, promoterId, chain, pdvId]);

  const handleExportExcel = () => {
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
      `Planilha Excel gerada com ${filteredVisits.length} visita(s).`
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
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#0F172A] tracking-tight">
            Relatórios e Exportações
          </h1>
          <p className="text-sm text-slate-500">
            Exporte planilhas Excel estruturadas e Books Fotográficos em PowerPoint
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#10B981] hover:bg-emerald-600 text-white font-bold text-sm whitespace-nowrap min-h-[44px]"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Exportar Excel (.xlsx)</span>
          </button>
          <button
            type="button"
            onClick={handleExportPptx}
            disabled={exportingPpt}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white font-bold text-sm disabled:opacity-60 whitespace-nowrap min-h-[44px]"
          >
            <Presentation className="w-4 h-4" />
            <span>
              {exportingPpt ? 'Gerando PPTX...' : 'Exportar Book Fotos (.pptx)'}
            </span>
          </button>
        </div>
      </div>

      {feedback && (
        <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A] bg-white border border-slate-200 px-4 py-3 rounded-xl">
          <AlertCircle className="w-4 h-4 text-[#F97316] shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Filtros Avançados */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-600">
          <Filter className="w-4 h-4 text-[#F97316]" />
          <span>Filtros de Pesquisa</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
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
      </div>

      {/* Prévia Tabular */}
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
              filteredVisits.map((v) => (
                <tr key={v.id} className="hover:bg-slate-50 transition-colors">
                  <td className="py-3 px-4 font-mono text-xs">
                    {formatDateBR(v.date)}
                  </td>
                  <td className="py-3 px-4 font-bold text-[#0F172A]">
                    {v.promoterName}
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-bold text-[#0F172A]">{v.pdvName}</div>
                    <div className="text-xs text-slate-500">{v.pdvChain}</div>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs">
                    {formatTimeBR(v.checkInAt)} → {formatTimeBR(v.checkOutAt)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-semibold">
                    {v.durationMinutes ?? 0} min
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-semibold">
                    {v.photos.length}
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
                            `ACTION_Pedido_${v.pdvName.replace(/\s+/g, '_')}_${v.date}.pdf`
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
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
