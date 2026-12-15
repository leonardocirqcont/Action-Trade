import React, { useState } from 'react';
import {
  MapPin,
  Lock,
  CheckCircle2,
  Play,
  Navigation,
  Clock,
  ChevronRight,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import {
  formatDateBR,
  getTodayISO,
  haversineDistanceMeters,
  formatTimeBR,
} from '@/src/lib/validators';
import { captureCurrentPosition } from '@/src/lib/geolocation';
import type {
  GeoPoint,
  PDV,
  RoutePlan,
  SurveyTemplate,
  SyncStatusSummary,
  UserProfile,
  VisitExecution,
} from '@/src/types/action';

interface PromoterHomeProps {
  mode: 'today_route' | 'history';
  user: UserProfile;
  routes: RoutePlan[];
  pdvs: PDV[];
  surveys: SurveyTemplate[];
  visits: VisitExecution[];
  syncStatus?: SyncStatusSummary | null;
  isOnline?: boolean;
  syncing?: boolean;
  onManualSync?: () => Promise<void>;
  onStartOrOpenVisit: (visit: VisitExecution) => void;
}

export function PromoterHome({
  mode,
  user,
  routes,
  pdvs,
  surveys,
  visits,
  syncStatus,
  isOnline = true,
  syncing = false,
  onManualSync,
  onStartOrOpenVisit,
}: PromoterHomeProps) {
  const [checkingInPdvId, setCheckingInPdvId] = useState<string | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [geoConfirmModal, setGeoConfirmModal] = useState<{
    pdv: PDV;
    order: number;
    routeId: string;
    survey: SurveyTemplate;
    geo: GeoPoint;
    distance: number;
    simulatedFallback: boolean;
    geoErrorMessage?: string;
  } | null>(null);
  const [retryingGeo, setRetryingGeo] = useState(false);

  const today = getTodayISO();

  if (mode === 'history') {
    const mySubmitted = visits
      .filter((v) => v.promoterId === user.id && v.locked)
      .sort((a, b) => (b.lockedAt || '').localeCompare(a.lockedAt || ''));

    return (
      <div className="space-y-4">
        <div>
          <h1 className="text-xl font-extrabold text-[#0F172A] tracking-tight">
            Pesquisas Enviadas
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Histórico imutável de visitas concluídas em modo somente leitura
          </p>
        </div>

        {mySubmitted.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
            Você ainda não finalizou nenhuma pesquisa.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {mySubmitted.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => onStartOrOpenVisit(v)}
                className="w-full text-left bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between gap-3 hover:border-slate-300 active:scale-[0.99] transition min-h-[68px]"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-900 text-white">
                      <Lock className="w-3 h-3" /> BLOQUEADA / ENVIADA
                    </span>
                    <span className="text-xs font-mono text-slate-500">
                      {formatDateBR(v.date)}
                    </span>
                  </div>
                  <div className="font-bold text-[#0F172A] truncate">
                    {v.pdvName}
                  </div>
                  <div className="text-xs text-slate-500 font-mono tabular-nums">
                    {formatTimeBR(v.checkInAt)} → {formatTimeBR(v.checkOutAt)} ·{' '}
                    {v.photos.length +
                      (v.competitorEntries?.filter((c) => Boolean(c.photoDataUrl))
                        .length || 0)}{' '}
                    foto(s)
                  </div>
                </div>
                <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  const todayRoutes = routes.filter(
    (r) => r.promoterId === user.id && r.date === today
  );
  const todayRoute = todayRoutes[0];

  const orderedStops = todayRoutes
    .flatMap((r) => r.stops.map((s) => ({ ...s, routeId: r.id })))
    .sort((a, b) => a.order - b.order);

  const getStopVisit = (pdvId: string) =>
    visits.find(
      (v) =>
        v.promoterId === user.id && v.date === today && v.pdvId === pdvId
    );

  const handleRequestCheckIn = async (
    pdv: PDV,
    order: number,
    routeId: string,
    surveyTemplateIds: string[]
  ) => {
    const survey =
      surveys.find((s) => surveyTemplateIds.includes(s.id)) || surveys[0];
    if (!survey) {
      setRouteError(
        'Nenhuma pesquisa vinculada a este PDV. Contate o Administrador.'
      );
      return;
    }
    setRouteError(null);
    setCheckingInPdvId(pdv.id);

    const proceedWithGeo = (
      geo: GeoPoint,
      simulatedFallback: boolean,
      geoErrorMessage?: string
    ) => {
      const distance = haversineDistanceMeters(
        geo.latitude,
        geo.longitude,
        pdv.latitude,
        pdv.longitude
      );
      setCheckingInPdvId(null);
      setGeoConfirmModal({
        pdv,
        order,
        routeId,
        survey,
        geo,
        distance,
        simulatedFallback,
        geoErrorMessage,
      });
    };

    try {
      const result = await captureCurrentPosition();
      if (result.ok && result.geo) {
        proceedWithGeo(result.geo, false);
      } else {
        proceedWithGeo(
          {
            latitude: pdv.latitude,
            longitude: pdv.longitude,
            accuracy: 15,
            capturedAt: new Date().toISOString(),
          },
          true,
          result.message
        );
      }
    } catch {
      proceedWithGeo(
        {
          latitude: pdv.latitude,
          longitude: pdv.longitude,
          accuracy: 15,
          capturedAt: new Date().toISOString(),
        },
        true
      );
    }
  };

  const handleRetryGeoInModal = async () => {
    if (!geoConfirmModal) return;
    setRetryingGeo(true);
    try {
      const result = await captureCurrentPosition();
      if (result.ok && result.geo) {
        const distance = haversineDistanceMeters(
          result.geo.latitude,
          result.geo.longitude,
          geoConfirmModal.pdv.latitude,
          geoConfirmModal.pdv.longitude
        );
        setGeoConfirmModal({
          ...geoConfirmModal,
          geo: result.geo,
          distance,
          simulatedFallback: false,
          geoErrorMessage: undefined,
        });
      } else {
        setGeoConfirmModal({
          ...geoConfirmModal,
          geoErrorMessage: result.message || geoConfirmModal.geoErrorMessage,
        });
      }
    } finally {
      setRetryingGeo(false);
    }
  };

  const confirmCheckIn = () => {
    if (!geoConfirmModal) return;
    const {
      pdv,
      order,
      routeId,
      survey,
      geo,
      distance,
      simulatedFallback,
    } = geoConfirmModal;

    const newVisit: VisitExecution = {
      id: `visit_${user.id}_${pdv.id}_${today}_${Date.now()}`,
      tenantId: user.tenantId,
      routeId,
      promoterId: user.id,
      promoterName: user.name,
      promoterCpf: user.cpf,
      pdvId: pdv.id,
      pdvName: pdv.fantasyName,
      pdvChain: pdv.chain,
      pdvCityState: `${pdv.city}/${pdv.state}`,
      pdvCnpj: pdv.cnpj,
      pdvToleranceMeters: pdv.toleranceMeters,
      date: today,
      order,
      status: 'in_progress',
      locked: false,
      checkInAt: new Date().toISOString(),
      checkInGeo: geo,
      checkInDistanceMeters: distance,
      checkInGpsSimulated: simulatedFallback,
      surveyTemplateId: survey.id,
      surveyTitle: survey.title,
      surveyCategory: survey.surveyCategory,
      supplierId: survey.supplierId,
      supplierName: survey.supplierName,
      responses: survey.fields
        .filter((f) => f.type !== 'photo')
        .map((f) => ({
          fieldId: f.id,
          fieldLabel: f.label,
          fieldType: f.type,
          value: f.type === 'boolean' ? null : '',
        })),
      photos: [],
      synced: false,
    };

    setGeoConfirmModal(null);
    onStartOrOpenVisit(newVisit);
  };

  const completedCount = orderedStops.filter(
    (s) => getStopVisit(s.pdvId)?.status === 'completed'
  ).length;

  return (
    <div className="space-y-5">
      {/* Resumo do Roteiro do Dia + Botão de Sincronização Manual */}
      <div className="bg-[#0F172A] text-white rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-bold text-[#F97316] font-mono">
            Roteiro do Dia · {formatDateBR(today)}
          </div>
          <h1 className="text-xl font-extrabold mt-1">Olá, {user.name}</h1>
          <p className="text-xs text-slate-300 mt-0.5">
            Siga a sequência oficial das lojas programadas abaixo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="bg-slate-800/80 px-4 py-2.5 rounded-xl">
            <div className="text-[11px] text-slate-400">Progresso</div>
            <div className="text-base font-extrabold font-mono tabular-nums">
              {completedCount}/{orderedStops.length} lojas
            </div>
          </div>

          {onManualSync && (
            <button
              type="button"
              disabled={!isOnline || syncing}
              onClick={() => void onManualSync()}
              className="min-h-[48px] px-4 py-2.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-50 text-white font-bold text-xs flex items-center gap-2 transition whitespace-nowrap"
            >
              <RefreshCw
                className={`w-4 h-4 shrink-0 ${syncing ? 'animate-spin' : ''}`}
              />
              <div className="text-left">
                <div>
                  {syncing ? 'Sincronizando...' : 'Sincronizar Agora'}
                </div>
                <div className="text-[10px] font-mono font-normal text-orange-100">
                  {syncStatus?.lastSyncedAt
                    ? `Sinc: ${formatTimeBR(syncStatus.lastSyncedAt)} · v${
                        syncStatus.syncedAdminVersion
                      }`
                    : 'Sincronização manual'}
                </div>
              </div>
            </button>
          )}
        </div>
      </div>

      {syncStatus?.syncRequired && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs font-bold text-amber-900 bg-amber-50 border border-amber-300 p-3.5 rounded-xl">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-[#F97316] shrink-0" />
            <span>
              Nova atualização do Administrador ({syncStatus.lastUpdatedSummary}
              ). Sincronize o APK para liberar os atendimentos.
            </span>
          </div>
          {onManualSync && (
            <button
              type="button"
              disabled={!isOnline || syncing}
              onClick={() => void onManualSync()}
              className="px-3.5 py-2 rounded-lg bg-[#F97316] text-white font-bold text-xs whitespace-nowrap shrink-0"
            >
              Sincronizar Agora
            </button>
          )}
        </div>
      )}

      {routeError && (
        <div className="flex items-center gap-2 text-xs font-bold text-[#EF4444] bg-red-50 border border-red-200 p-3 rounded-xl">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{routeError}</span>
        </div>
      )}

      {orderedStops.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          Nenhum roteiro programado para hoje ({formatDateBR(today)}).
          Solicite ao seu Administrador.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {orderedStops.map((stop, idx) => {
            const pdv = pdvs.find((p) => p.id === stop.pdvId);
            if (!pdv) return null;

            const existingVisit = getStopVisit(pdv.id);
            const previousStop = idx > 0 ? orderedStops[idx - 1] : null;
            const previousVisit = previousStop
              ? getStopVisit(previousStop.pdvId)
              : null;

            const isSequenceUnlocked =
              idx === 0 || previousVisit?.status === 'completed';

            const status = existingVisit?.status || 'pending';

            return (
              <div
                key={`${stop.routeId}_${stop.order}_${pdv.id}`}
                className={`bg-white rounded-2xl border p-4 flex flex-col justify-between gap-4 transition ${
                  status === 'in_progress'
                    ? 'border-[#F97316] ring-2 ring-orange-100'
                    : status === 'completed'
                    ? 'border-[#10B981]'
                    : 'border-slate-200'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl font-extrabold text-sm font-mono flex items-center justify-center shrink-0 ${
                        status === 'completed'
                          ? 'bg-[#10B981] text-white'
                          : status === 'in_progress'
                          ? 'bg-[#F97316] text-white'
                          : 'bg-[#0F172A] text-white'
                      }`}
                    >
                      {stop.order}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-500">
                        {pdv.chain}
                      </div>
                      <h3 className="font-bold text-base text-[#0F172A] leading-snug">
                        {pdv.fantasyName}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {pdv.address}, {pdv.neighborhood} · {pdv.city}/
                        {pdv.state}
                      </p>
                    </div>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-md shrink-0 whitespace-nowrap ${
                      status === 'completed'
                        ? 'bg-emerald-50 text-[#10B981] border border-emerald-200'
                        : status === 'in_progress'
                        ? 'bg-orange-50 text-[#F97316] border border-orange-200'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {status === 'completed'
                      ? 'Concluído'
                      : status === 'in_progress'
                      ? 'Em Atendimento'
                      : 'Pendente'}
                  </span>
                </div>

                {status === 'pending' && (
                  <button
                    type="button"
                    disabled={
                      !isSequenceUnlocked ||
                      checkingInPdvId === pdv.id ||
                      Boolean(syncStatus?.syncRequired)
                    }
                    onClick={() =>
                      handleRequestCheckIn(
                        pdv,
                        stop.order,
                        stop.routeId,
                        stop.surveyTemplateIds
                      )
                    }
                    className="w-full min-h-[48px] py-3 rounded-xl bg-[#F97316] hover:bg-[#EA580C] disabled:bg-slate-200 disabled:text-slate-500 text-white font-bold text-sm flex items-center justify-center gap-2 transition"
                  >
                    {syncStatus?.syncRequired ? (
                      <>
                        <Lock className="w-4 h-4" />
                        <span>Sincronização Obrigatória Pendente</span>
                      </>
                    ) : !isSequenceUnlocked ? (
                      <>
                        <Lock className="w-4 h-4" />
                        <span>
                          Conclua a Loja #{previousStop?.order ?? stop.order - 1}{' '}
                          primeiro
                        </span>
                      </>
                    ) : checkingInPdvId === pdv.id ? (
                      <>
                        <Navigation className="w-4 h-4 animate-spin" />
                        <span>Capturando GPS...</span>
                      </>
                    ) : (
                      <>
                        <MapPin className="w-4 h-4" />
                        <span>Fazer Check-in</span>
                      </>
                    )}
                  </button>
                )}

                {status === 'in_progress' && existingVisit && (
                  <button
                    type="button"
                    onClick={() => onStartOrOpenVisit(existingVisit)}
                    className="w-full min-h-[48px] py-3 rounded-xl bg-[#0F172A] hover:bg-slate-800 text-white font-bold text-sm flex items-center justify-center gap-2 transition"
                  >
                    <Play className="w-4 h-4 text-[#F97316]" />
                    <span>Continuar Pesquisa no PDV</span>
                  </button>
                )}

                {status === 'completed' && existingVisit && (
                  <button
                    type="button"
                    onClick={() => onStartOrOpenVisit(existingVisit)}
                    className="w-full min-h-[44px] py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[#10B981] font-bold text-xs flex items-center justify-center gap-2 hover:bg-emerald-100/60 transition"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Visita Concluída · Abrir / Enviar WhatsApp</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal de Confirmação de Check-in GPS */}
      {geoConfirmModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full overflow-hidden shadow-2xl border border-slate-200">
            <div className="bg-[#0F172A] text-white px-5 py-4">
              <div className="text-xs font-bold text-[#F97316]">
                Confirmação de Check-in GPS
              </div>
              <h3 className="font-bold text-lg mt-0.5">
                {geoConfirmModal.pdv.fantasyName}
              </h3>
            </div>

            <div className="p-5 space-y-4">
              <div className="rounded-xl overflow-hidden border border-slate-200 h-44 bg-slate-100">
                <iframe
                  title="Mapa de Confirmação Check-in"
                  className="w-full h-full border-0"
                  src={`https://www.openstreetmap.org/export/embed.html?bbox=${
                    geoConfirmModal.geo.longitude - 0.004
                  },${geoConfirmModal.geo.latitude - 0.004},${
                    geoConfirmModal.geo.longitude + 0.004
                  },${
                    geoConfirmModal.geo.latitude + 0.004
                  }&layer=mapnik&marker=${geoConfirmModal.geo.latitude},${
                    geoConfirmModal.geo.longitude
                  }`}
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs bg-slate-50 p-3.5 rounded-xl border border-slate-200 tabular-nums">
                <div className="flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-[#F97316] shrink-0" />
                  <span>
                    Hora:{' '}
                    <strong className="font-mono">
                      {new Date().toLocaleTimeString('pt-BR')}
                    </strong>
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-[#10B981] shrink-0" />
                  <span>
                    Distância:{' '}
                    <strong className="font-mono">
                      {geoConfirmModal.distance}m
                    </strong>
                  </span>
                </div>
                <div className="col-span-2 text-slate-500 font-mono">
                  Coords: {geoConfirmModal.geo.latitude.toFixed(6)},{' '}
                  {geoConfirmModal.geo.longitude.toFixed(6)}
                </div>
              </div>

              {geoConfirmModal.simulatedFallback && (
                <div className="text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 p-3 rounded-xl space-y-2">
                  <div>
                    {geoConfirmModal.geoErrorMessage ||
                      'GPS real indisponível neste dispositivo/preview; coordenadas do PDV aplicadas como referência para permitir o atendimento.'}
                  </div>
                  <button
                    type="button"
                    disabled={retryingGeo}
                    onClick={() => void handleRetryGeoInModal()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F172A] text-white text-xs font-bold disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${retryingGeo ? 'animate-spin' : ''}`}
                    />
                    <span>
                      {retryingGeo ? 'Buscando GPS...' : 'Tentar GPS Novamente'}
                    </span>
                  </button>
                </div>
              )}

              {geoConfirmModal.distance >
                geoConfirmModal.pdv.toleranceMeters && (
                <div className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 p-2.5 rounded-xl">
                  Atenção: você está a {geoConfirmModal.distance}m do PDV
                  (tolerância: {geoConfirmModal.pdv.toleranceMeters}m). O
                  check-in ficará marcado para auditoria.
                </div>
              )}

              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setGeoConfirmModal(null)}
                  className="flex-1 min-h-[44px] py-2.5 rounded-xl border border-slate-300 font-bold text-sm"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={confirmCheckIn}
                  className="flex-1 min-h-[44px] py-2.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white font-bold text-sm"
                >
                  Confirmar Entrada
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
