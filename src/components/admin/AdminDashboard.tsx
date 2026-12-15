import React, { useState } from 'react';
import {
  CalendarCheck,
  CheckCircle2,
  Clock,
  TrendingUp,
  MapPin,
  Eye,
  Lock,
  X,
  FileDown,
} from 'lucide-react';
import {
  buildOrderSuggestionPdfBlob,
  triggerBrowserDownload,
} from '@/src/lib/exportUtils';
import {
  formatDateBR,
  formatDateTimeBR,
  formatTimeBR,
  getTodayISO,
  sanitizeFileNamePart,
} from '@/src/lib/validators';
import type {
  PDV,
  RoutePlan,
  UserProfile,
  VisitExecution,
} from '@/src/types/action';

interface AdminDashboardProps {
  routes: RoutePlan[];
  visits: VisitExecution[];
  pdvs: PDV[];
  promoters: UserProfile[];
}

export function AdminDashboard({
  routes,
  visits,
  pdvs,
  promoters,
}: AdminDashboardProps) {
  const [auditVisit, setAuditVisit] = useState<VisitExecution | null>(null);
  const today = getTodayISO();

  const todayRoutes = routes.filter((r) => r.date === today);
  const totalScheduledToday = todayRoutes.reduce(
    (acc, r) => acc + r.stops.length,
    0
  );

  const todayVisits = visits.filter((v) => v.date === today);
  const completedToday = todayVisits.filter(
    (v) => v.status === 'completed'
  ).length;
  const inProgressToday = todayVisits.filter(
    (v) => v.status === 'in_progress'
  ).length;
  const adherenceRate =
    totalScheduledToday > 0
      ? Math.round((completedToday / totalScheduledToday) * 100)
      : 0;

  const recentFeed = [...visits]
    .sort((a, b) => {
      const timeA = a.checkOutAt || a.checkInAt || '';
      const timeB = b.checkOutAt || b.checkInAt || '';
      return timeB.localeCompare(timeA);
    })
    .slice(0, 12);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#0F172A] tracking-tight">
          Dashboard Gerencial
        </h1>
        <p className="text-sm text-slate-500 mt-0.5 tabular-nums">
          Monitoramento operacional em tempo real · {formatDateBR(today)} ·{' '}
          {pdvs.length} PDVs ativos
        </p>
      </div>

      {/* KPIs Operacionais */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-500">
              Visitas Programadas
            </span>
            <CalendarCheck className="w-5 h-5 text-[#0F172A]" />
          </div>
          <div className="text-3xl font-extrabold text-[#0F172A] tabular-nums">
            {totalScheduledToday}
          </div>
          <div className="text-xs text-slate-500 mt-1 tabular-nums">
            {promoters.filter((p) => p.active).length} promotor(es) ativo(s)
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-500">
              Visitas Concluídas
            </span>
            <CheckCircle2 className="w-5 h-5 text-[#10B981]" />
          </div>
          <div className="text-3xl font-extrabold text-[#10B981] tabular-nums">
            {completedToday}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Check-out e pesquisa enviados
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-500">
              Em Atendimento
            </span>
            <Clock className="w-5 h-5 text-[#F97316]" />
          </div>
          <div className="text-3xl font-extrabold text-[#F97316] tabular-nums">
            {inProgressToday}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Check-in ativo no PDV
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-500">
              Aderência ao Roteiro
            </span>
            <TrendingUp className="w-5 h-5 text-[#0F172A]" />
          </div>
          <div className="text-3xl font-extrabold text-[#0F172A] tabular-nums">
            {adherenceRate}%
          </div>
          <div className="w-full h-2 bg-slate-100 rounded-full mt-2.5 overflow-hidden">
            <div
              className="h-full bg-[#10B981] transition-all"
              style={{ width: `${Math.min(100, adherenceRate)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Feed em Tempo Real */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-bold text-base text-[#0F172A]">
              Feed de Check-ins e Check-outs
            </h2>
            <p className="text-xs text-slate-500">
              Coordenadas GPS, horários e auditoria de pesquisas bloqueadas
            </p>
          </div>
        </div>

        {recentFeed.length === 0 ? (
          <div className="p-10 text-center text-slate-500 text-sm">
            Nenhum check-in registrado hoje. Acesse com o perfil de Promotor
            para iniciar o roteiro programado.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {recentFeed.map((visit) => (
              <div
                key={visit.id}
                className="p-4 md:px-5 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-md ${
                        visit.status === 'completed'
                          ? 'bg-emerald-50 text-[#10B981] border border-emerald-200'
                          : 'bg-orange-50 text-[#F97316] border border-orange-200'
                      }`}
                    >
                      {visit.status === 'completed' ? (
                        <CheckCircle2 className="w-3 h-3" />
                      ) : (
                        <Clock className="w-3 h-3" />
                      )}
                      {visit.status === 'completed'
                        ? 'Concluída'
                        : 'Em Atendimento'}
                    </span>

                    {visit.locked && (
                      <span className="inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-md bg-slate-900 text-white">
                        <Lock className="w-3 h-3" /> Bloqueada
                      </span>
                    )}

                    <span className="font-bold text-sm text-[#0F172A]">
                      {visit.pdvName}
                    </span>
                  </div>

                  <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
                    <span className="font-semibold text-slate-800">
                      {visit.promoterName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Check-in: {formatTimeBR(visit.checkInAt)}</span>
                    {visit.checkOutAt && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          Check-out: {formatTimeBR(visit.checkOutAt)} (
                          {visit.durationMinutes ?? 0} min)
                        </span>
                      </>
                    )}
                  </div>

                  {visit.checkInGeo && (
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono">
                      <MapPin className="w-3.5 h-3.5 text-[#F97316] shrink-0" />
                      <span>
                        {visit.checkInGeo.latitude.toFixed(5)},{' '}
                        {visit.checkInGeo.longitude.toFixed(5)}
                      </span>
                      {visit.checkInGpsSimulated && (
                        <span className="font-sans text-[11px] font-bold px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                          GPS Simulado (Fallback)
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => setAuditVisit(visit)}
                        className="inline-flex items-center gap-1 font-sans text-[#F97316] font-semibold hover:underline"
                      >
                        Ver no Mapa
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setAuditVisit(visit)}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-bold text-[#0F172A] hover:bg-slate-100 shrink-0 whitespace-nowrap min-h-[40px]"
                >
                  <Eye className="w-4 h-4" />
                  Auditar Visita
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal de Auditoria do Admin */}
      {auditVisit && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200">
            <div className="px-5 py-4 bg-[#0F172A] text-white flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="font-bold text-lg truncate">
                  {auditVisit.pdvName}
                </h3>
                <p className="text-xs text-slate-300 tabular-nums">
                  Promotor: {auditVisit.promoterName} ·{' '}
                  {formatDateTimeBR(auditVisit.checkInAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAuditVisit(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-slate-800 shrink-0"
                aria-label="Fechar auditoria"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5">
              {auditVisit.checkInGeo && (
                <div className="rounded-xl overflow-hidden border border-slate-200 h-44 bg-slate-100">
                  <iframe
                    title="Mapa de Auditoria GPS"
                    className="w-full h-full border-0"
                    src={`https://www.openstreetmap.org/export/embed.html?bbox=${
                      auditVisit.checkInGeo.longitude - 0.004
                    },${auditVisit.checkInGeo.latitude - 0.004},${
                      auditVisit.checkInGeo.longitude + 0.004
                    },${
                      auditVisit.checkInGeo.latitude + 0.004
                    }&layer=mapnik&marker=${auditVisit.checkInGeo.latitude},${
                      auditVisit.checkInGeo.longitude
                    }`}
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 p-3.5 rounded-xl border border-slate-200 tabular-nums">
                <div>
                  <span className="text-slate-500">Check-in:</span>{' '}
                  <strong className="font-mono">
                    {formatDateTimeBR(auditVisit.checkInAt)}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">Check-out:</span>{' '}
                  <strong className="font-mono">
                    {formatDateTimeBR(auditVisit.checkOutAt)}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">Permanência:</span>{' '}
                  <strong>{auditVisit.durationMinutes ?? 0} min</strong>
                </div>
                <div>
                  <span className="text-slate-500">Distância do PDV:</span>{' '}
                  <strong>{auditVisit.checkInDistanceMeters ?? 0} m</strong>
                  {auditVisit.checkInGpsSimulated && (
                    <span className="ml-2 inline-block px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-bold text-[11px]">
                      GPS Simulado (Fallback)
                    </span>
                  )}
                </div>
              </div>

              {auditVisit.responses.length > 0 && (
                <div>
                  <h4 className="font-bold text-sm text-[#0F172A] mb-2">
                    Respostas da Pesquisa ({auditVisit.surveyTitle})
                  </h4>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                    {auditVisit.responses.map((r) => (
                      <div
                        key={r.fieldId}
                        className="px-3.5 py-2.5 flex justify-between gap-4 text-sm"
                      >
                        <span className="text-slate-600">{r.fieldLabel}</span>
                        <span className="font-bold text-[#0F172A] text-right tabular-nums">
                          {typeof r.value === 'boolean'
                            ? r.value
                              ? 'Sim'
                              : 'Não'
                            : String(r.value ?? '-')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {(auditVisit.productEntries || []).length > 0 && (
                <div>
                  <h4 className="font-bold text-sm text-[#0F172A] mb-2">
                    Produtos Lidos via Código de Barras (
                    {auditVisit.productEntries!.length})
                  </h4>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl text-xs">
                    {auditVisit.productEntries!.map((pe) => (
                      <div
                        key={pe.id}
                        className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div>
                          <div className="font-bold text-[#0F172A]">
                            {pe.productName}
                          </div>
                          <div className="font-mono text-slate-500">
                            EAN: {pe.ean || '-'} · SKU: {pe.sku}
                          </div>
                        </div>
                        <div className="text-right font-mono">
                          <div className="font-bold text-[#0F172A]">
                            Gôndola: {pe.stockGondola} · Dep: {pe.stockDeposito}
                          </div>
                          {pe.expiryDate && (
                            <div className="text-slate-600">
                              Validade: {formatDateBR(pe.expiryDate)}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {(auditVisit.competitorEntries || []).length > 0 && (
                <div>
                  <h4 className="font-bold text-sm text-[#0F172A] mb-2">
                    Itens de Concorrência (
                    {auditVisit.competitorEntries!.length})
                  </h4>
                  <div className="space-y-2">
                    {auditVisit.competitorEntries!.map((ce) => (
                      <div
                        key={ce.id}
                        className="p-3 border border-slate-200 rounded-xl flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-mono text-slate-500">
                            EAN: {ce.ean}
                          </div>
                          <div className="font-bold text-[#0F172A] text-sm">
                            {ce.productName}
                          </div>
                          <div className="font-mono font-bold text-[#0F172A] mt-0.5">
                            R$ {ce.price.toFixed(2).replace('.', ',')} · Ponto
                            Extra: {ce.hasExtraPoint ? 'Sim' : 'Não'}
                            {ce.extraPointLocation
                              ? ` (${ce.extraPointLocation})`
                              : ''}
                          </div>
                        </div>
                        {ce.photoDataUrl && (
                          <img
                            src={ce.photoDataUrl}
                            alt={ce.productName}
                            referrerPolicy="no-referrer"
                            className="w-16 h-16 rounded-lg object-cover border border-slate-200 shrink-0"
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {auditVisit.orderSuggestion && (
                <div className="space-y-3 pt-2 border-t border-slate-200">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-bold text-sm text-[#0F172A]">
                      Sugestão de Pedido de Reposição
                    </h4>
                    <button
                      type="button"
                      onClick={() => {
                        const blob = buildOrderSuggestionPdfBlob(auditVisit);
                        triggerBrowserDownload(
                          blob,
                          `ACTION_Pedido_${sanitizeFileNamePart(
                            auditVisit.pdvName,
                            'PDV'
                          )}_${auditVisit.date}.pdf`
                        );
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F172A] text-white text-xs font-bold hover:bg-slate-800"
                    >
                      <FileDown className="w-3.5 h-3.5 text-[#F97316]" />
                      <span>Baixar PDF</span>
                    </button>
                  </div>

                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl text-xs">
                    {auditVisit.orderSuggestion.items
                      .filter((i) => i.suggestedQty > 0)
                      .map((item) => (
                        <div
                          key={item.productId}
                          className="px-3.5 py-2 flex items-center justify-between gap-3"
                        >
                          <span className="font-medium text-slate-700">
                            {item.productName}
                          </span>
                          <span className="font-mono font-bold text-[#F97316] shrink-0">
                            +{item.suggestedQty} {item.unit} (Est:{' '}
                            {item.collectedStock})
                          </span>
                        </div>
                      ))}
                  </div>

                  {auditVisit.orderSuggestion.managerSignatureDataUrl && (
                    <div className="border border-slate-200 rounded-xl p-3 bg-slate-50 space-y-1.5">
                      <div className="text-xs font-bold text-slate-700">
                        Assinatura do Gerente:{' '}
                        {auditVisit.orderSuggestion.managerName ||
                          'Não informado'}
                      </div>
                      <img
                        src={auditVisit.orderSuggestion.managerSignatureDataUrl}
                        alt="Assinatura do Gerente"
                        referrerPolicy="no-referrer"
                        className="h-24 object-contain bg-white rounded-lg border border-slate-200 px-2"
                      />
                    </div>
                  )}
                </div>
              )}

              {auditVisit.photos.length > 0 && (
                <div>
                  <h4 className="font-bold text-sm text-[#0F172A] mb-2">
                    Evidências Fotográficas ({auditVisit.photos.length})
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {auditVisit.photos.map((photo, idx) => (
                      <div
                        key={idx}
                        className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50"
                      >
                        <div className="px-3 py-2 text-xs font-bold bg-white border-b border-slate-200 text-[#0F172A]">
                          {photo.category}
                        </div>
                        <img
                          src={photo.dataUrl}
                          alt={photo.category}
                          referrerPolicy="no-referrer"
                          className="w-full h-48 object-cover"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
