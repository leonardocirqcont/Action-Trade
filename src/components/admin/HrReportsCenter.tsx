import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  Clock,
  CheckCircle2,
  AlertTriangle,
  FileSpreadsheet,
  Filter,
  MapPin,
  Scale,
  Timer,
  X,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
} from 'lucide-react';
import {
  addDaysISO,
  buildHrDailyRecords,
  buildHrPromoterBankSummaries,
  buildHrWeeklySchedule,
  formatMinutesAsHours,
  getMondayOfWeekISO,
  getScheduleShortLabel,
  type HrLaborConfig,
  type WeeklyWorkloadHours,
  type WorkSchedulePattern,
} from '@/src/lib/hrCalculations';
import {
  buildHrWeeklyScheduleExcelBlob,
  buildHrWorkedHoursBankExcelBlob,
  buildWorkdayExcelBlob,
  triggerBrowserDownload,
} from '@/src/lib/exportUtils';
import {
  formatCPF,
  formatDateBR,
  formatTimeBR,
  getTodayISO,
} from '@/src/lib/validators';
import type {
  PDV,
  RoutePlan,
  UserProfile,
  VisitExecution,
} from '@/src/types/action';

interface HrReportsCenterProps {
  visits: VisitExecution[];
  promoters: UserProfile[];
  pdvs: PDV[];
  routes: RoutePlan[];
}

type HrReportTab = 'schedule_5x2' | 'worked_hours' | 'checkin_checkout';

export function HrReportsCenter({
  visits,
  promoters,
  pdvs,
  routes,
}: HrReportsCenterProps) {
  const [activeTab, setActiveTab] = useState<HrReportTab>('schedule_5x2');
  const [schedulePattern, setSchedulePattern] =
    useState<WorkSchedulePattern>('6x1_mon_sat_4h');
  const [weeklyHours, setWeeklyHours] = useState<WeeklyWorkloadHours>(44);
  const [dailyToleranceMinutes, setDailyToleranceMinutes] = useState(10);
  const [standardBreakMinutes, setStandardBreakMinutes] = useState(60);

  const [weekMondayIso, setWeekMondayIso] = useState(() =>
    getMondayOfWeekISO(getTodayISO())
  );
  const [startDate, setStartDate] = useState(() =>
    getMondayOfWeekISO(getTodayISO())
  );
  const [endDate, setEndDate] = useState(() => getTodayISO());
  const [promoterId, setPromoterId] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [mapModalVisit, setMapModalVisit] = useState<VisitExecution | null>(
    null
  );

  const scheduleLabel = useMemo(
    () => getScheduleShortLabel(schedulePattern),
    [schedulePattern]
  );

  const laborConfig: HrLaborConfig = useMemo(
    () => ({
      weeklyHours,
      schedulePattern,
      dailyToleranceMinutes,
      standardBreakMinutes,
    }),
    [weeklyHours, schedulePattern, dailyToleranceMinutes, standardBreakMinutes]
  );

  const filteredPromoters = useMemo(
    () =>
      promoterId
        ? promoters.filter((p) => p.id === promoterId)
        : promoters,
    [promoters, promoterId]
  );

  const filteredVisits = useMemo(() => {
    return visits
      .filter((v) => {
        if (startDate && v.date < startDate) return false;
        if (endDate && v.date > endDate) return false;
        if (promoterId && v.promoterId !== promoterId) return false;
        return true;
      })
      .sort((a, b) => {
        const cmp = b.date.localeCompare(a.date);
        if (cmp !== 0) return cmp;
        return (a.checkInAt || '').localeCompare(b.checkInAt || '');
      });
  }, [visits, startDate, endDate, promoterId]);

  // 1. Escala Semanal 5x2
  const weeklyScheduleRows = useMemo(
    () =>
      buildHrWeeklySchedule(
        filteredPromoters,
        routes,
        visits,
        pdvs,
        weekMondayIso,
        laborConfig
      ),
    [filteredPromoters, routes, visits, pdvs, weekMondayIso, laborConfig]
  );

  // 2. Horas Trabalhadas e Banco de Horas CLT
  const dailyRecords = useMemo(
    () => buildHrDailyRecords(filteredVisits, pdvs, laborConfig),
    [filteredVisits, pdvs, laborConfig]
  );

  const bankSummaries = useMemo(
    () =>
      buildHrPromoterBankSummaries(
        filteredPromoters,
        dailyRecords,
        startDate,
        endDate,
        laborConfig
      ),
    [filteredPromoters, dailyRecords, startDate, endDate, laborConfig]
  );

  const dateRangeInvalid =
    activeTab !== 'schedule_5x2' &&
    Boolean(startDate && endDate && startDate > endDate);

  // 3. Check-in e Check-out (Detalhamento PDV + GPS)
  const checkinRows = useMemo(() => {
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

  const handleExportSchedule = () => {
    const blob = buildHrWeeklyScheduleExcelBlob(
      weeklyScheduleRows,
      weekMondayIso,
      scheduleLabel
    );
    triggerBrowserDownload(
      blob,
      `ACTION_RH_Escala_Semanal_${weekMondayIso}.xlsx`
    );
    setFeedback(
      `Planilha de ${scheduleLabel} exportada (semana de ${formatDateBR(
        weekMondayIso
      )}).`
    );
  };

  const handleExportWorkedHours = () => {
    const blob = buildHrWorkedHoursBankExcelBlob(
      bankSummaries,
      dailyRecords,
      weeklyHours,
      scheduleLabel
    );
    triggerBrowserDownload(
      blob,
      `ACTION_RH_Horas_BancoHoras_${startDate}_a_${endDate}.xlsx`
    );
    setFeedback(
      `Planilha de Horas Trabalhadas e Banco de Horas exportada (${dailyRecords.length} apuração(ões) diária(s)).`
    );
  };

  const handleExportCheckinCheckout = () => {
    if (filteredVisits.length === 0) {
      setFeedback('Nenhum registro de check-in/check-out no período.');
      return;
    }
    const blob = buildWorkdayExcelBlob(filteredVisits, pdvs);
    triggerBrowserDownload(
      blob,
      `ACTION_RH_CheckIn_CheckOut_${startDate}_a_${endDate}.xlsx`
    );
    setFeedback(
      `Planilha de Check-in e Check-out exportada com ${filteredVisits.length} registro(s).`
    );
  };

  const totalBankMinutes = bankSummaries.reduce(
    (acc, s) => acc + s.totalBankBalanceMinutes,
    0
  );
  const totalWorkedMinutes = bankSummaries.reduce(
    (acc, s) => acc + s.totalNetWorkedMinutes,
    0
  );
  const totalAlerts = bankSummaries.reduce((acc, s) => acc + s.alertCount, 0);

  return (
    <div className="space-y-6">
      {/* Cabeçalho RH */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#0F172A] tracking-tight">
            Portal RH · Ponto, Jornada e Escalas
          </h1>
          <p className="text-sm text-slate-500">
            Controle de Banco de Horas, Jornada Diária e Escalas (Seg–Sex /
            Seg–Sáb / Ter–Sáb) conforme normas trabalhistas (CLT / Portaria MTP
            671)
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {activeTab === 'schedule_5x2' && (
            <button
              type="button"
              onClick={handleExportSchedule}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#10B981] hover:bg-emerald-600 text-white font-bold text-sm whitespace-nowrap min-h-[44px]"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Exportar Escala (.xlsx)</span>
            </button>
          )}
          {activeTab === 'worked_hours' && (
            <button
              type="button"
              onClick={handleExportWorkedHours}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#10B981] hover:bg-emerald-600 text-white font-bold text-sm whitespace-nowrap min-h-[44px]"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Exportar Banco de Horas (.xlsx)</span>
            </button>
          )}
          {activeTab === 'checkin_checkout' && (
            <button
              type="button"
              onClick={handleExportCheckinCheckout}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#10B981] hover:bg-emerald-600 text-white font-bold text-sm whitespace-nowrap min-h-[44px]"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Exportar Check-in/Out (.xlsx)</span>
            </button>
          )}
        </div>
      </div>

      {/* Seletor dos 3 Relatórios do RH */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-1.5 bg-white rounded-2xl border border-slate-200">
        {[
          {
            id: 'schedule_5x2' as HrReportTab,
            label: 'Escala Semanal',
            icon: CalendarDays,
          },
          {
            id: 'worked_hours' as HrReportTab,
            label: 'Horas Trabalhadas & Banco',
            icon: Timer,
          },
          {
            id: 'checkin_checkout' as HrReportTab,
            label: 'Check-in e Check-out',
            icon: Clock,
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTab(tab.id);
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
              <span>{tab.label}</span>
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

      {/* Parâmetros Trabalhistas e Filtros */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
            <Scale className="w-4 h-4 text-[#F97316]" />
            <span>Parâmetros de Jornada (CLT / Escalas) e Filtros</span>
          </div>
          <span className="text-[11px] font-semibold text-slate-500">
            Tolerância Art. 58 §1º (±{dailyToleranceMinutes} min) · Interjornada
            mín. 11h (Art. 66)
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {activeTab === 'schedule_5x2' ? (
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Semana da Escala (Seg a Dom)
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setWeekMondayIso((prev) => addDaysISO(prev, -7))
                  }
                  className="p-2.5 rounded-xl border border-slate-300 hover:bg-slate-50"
                  title="Semana anterior"
                  aria-label="Semana anterior"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <input
                  type="date"
                  value={weekMondayIso}
                  onChange={(e) =>
                    setWeekMondayIso(getMondayOfWeekISO(e.target.value))
                  }
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono font-bold"
                />
                <button
                  type="button"
                  onClick={() =>
                    setWeekMondayIso((prev) => addDaysISO(prev, 7))
                  }
                  className="p-2.5 rounded-xl border border-slate-300 hover:bg-slate-50"
                  title="Próxima semana"
                  aria-label="Próxima semana"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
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
              Promotor / Colaborador
            </label>
            <select
              value={promoterId}
              onChange={(e) => setPromoterId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
            >
              <option value="">Todos ({promoters.length})</option>
              {promoters.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              Modelo de Escala / Dias Úteis
            </label>
            <select
              value={schedulePattern}
              onChange={(e) =>
                setSchedulePattern(e.target.value as WorkSchedulePattern)
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white font-semibold"
            >
              <option value="6x1_mon_sat_4h">
                Seg a Sáb (6x1 · Sábado 4h · Folga Dom)
              </option>
              <option value="6x1_mon_sat_even">
                Seg a Sáb (6x1 · Carga Igual · Folga Dom)
              </option>
              <option value="5x2_tue_sat">
                Ter a Sáb (5x2 · Inclui Sábado · Folga Dom/Seg)
              </option>
              <option value="5x2_mon_fri">
                Seg a Sex (5x2 · Folga Sáb/Dom)
              </option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              Carga Horária Semanal
            </label>
            <select
              value={weeklyHours}
              onChange={(e) =>
                setWeeklyHours(Number(e.target.value) as WeeklyWorkloadHours)
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white font-semibold"
            >
              {schedulePattern === '6x1_mon_sat_4h' && (
                <>
                  <option value={44}>44h/sem (8h00 Seg–Sex + 4h00 Sáb)</option>
                  <option value={40}>40h/sem (7h12 Seg–Sex + 4h00 Sáb)</option>
                  <option value={36}>36h/sem (6h24 Seg–Sex + 4h00 Sáb)</option>
                </>
              )}
              {schedulePattern === '6x1_mon_sat_even' && (
                <>
                  <option value={44}>44h/sem (7h20/dia Seg–Sáb)</option>
                  <option value={40}>40h/sem (6h40/dia Seg–Sáb)</option>
                  <option value={36}>36h/sem (6h00/dia Seg–Sáb)</option>
                </>
              )}
              {schedulePattern === '5x2_tue_sat' && (
                <>
                  <option value={44}>44h/sem (8h48/dia Ter–Sáb)</option>
                  <option value={40}>40h/sem (8h00/dia Ter–Sáb)</option>
                  <option value={36}>36h/sem (7h12/dia Ter–Sáb)</option>
                </>
              )}
              {schedulePattern === '5x2_mon_fri' && (
                <>
                  <option value={44}>44h/sem (8h48/dia Seg–Sex)</option>
                  <option value={40}>40h/sem (8h00/dia Seg–Sex)</option>
                  <option value={36}>36h/sem (7h12/dia Seg–Sex)</option>
                </>
              )}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              Intervalo Intrajornada (&gt;6h)
            </label>
            <select
              value={standardBreakMinutes}
              onChange={(e) =>
                setStandardBreakMinutes(Number(e.target.value))
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
            >
              <option value={60}>1h00 padrão (Art. 71 CLT)</option>
              <option value={45}>45 min (ACT / CCT)</option>
              <option value={30}>30 min (ACT / CCT)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 pt-1 border-t border-slate-100">
          <span className="inline-flex items-center gap-1 font-semibold text-slate-600">
            <Filter className="w-3.5 h-3.5 text-[#F97316]" />
            Tolerância diária CLT:
          </span>
          {[10, 5, 0].map((tol) => (
            <button
              key={tol}
              type="button"
              onClick={() => setDailyToleranceMinutes(tol)}
              className={`px-2.5 py-1 rounded-lg font-bold border ${
                dailyToleranceMinutes === tol
                  ? 'bg-[#0F172A] text-white border-[#0F172A]'
                  : 'bg-slate-50 text-slate-600 border-slate-200'
              }`}
            >
              ±{tol} min/dia
            </button>
          ))}
        </div>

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

      {/* RELATÓRIO 1: ESCALA SEMANAL (5x2) */}
      {activeTab === 'schedule_5x2' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs font-semibold text-slate-500">
                Escala Avaliada
              </div>
              <div className="text-base font-extrabold font-mono text-[#0F172A] mt-1">
                {formatDateBR(weekMondayIso)} a{' '}
                {formatDateBR(addDaysISO(weekMondayIso, 6))}
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs font-semibold text-slate-500">
                Regulares na Escala
              </div>
              <div className="text-2xl font-extrabold font-mono text-[#10B981] mt-1 tabular-nums">
                {weeklyScheduleRows.filter((r) => r.compliant5x2).length}
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs font-semibold text-slate-500">
                Com Trabalho em Folga/DSR
              </div>
              <div className="text-2xl font-extrabold font-mono text-[#F97316] mt-1 tabular-nums">
                {
                  weeklyScheduleRows.filter((r) => r.restDaysWorkedCount > 0)
                    .length
                }
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs font-semibold text-slate-500">
                Alertas CLT na Semana
              </div>
              <div className="text-2xl font-extrabold font-mono text-[#EF4444] mt-1 tabular-nums">
                {weeklyScheduleRows.filter((r) => r.alerts.length > 0).length}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-bold text-slate-500">
                  <th className="py-3.5 px-4 min-w-[180px]">Colaborador</th>
                  {weeklyScheduleRows[0]?.weekDays.map((d) => (
                    <th
                      key={d.date}
                      className={`py-3 px-2.5 text-center min-w-[105px] ${
                        d.isRestDay ? 'bg-slate-100 text-slate-700' : ''
                      }`}
                    >
                      <div>{d.weekdayShort}</div>
                      <div className="font-mono text-[11px] font-normal">
                        {formatDateBR(d.date).slice(0, 5)}
                      </div>
                      {d.isRestDay && (
                        <div className="text-[9px] uppercase tracking-wider text-[#F97316] mt-0.5">
                          Folga / DSR
                        </div>
                      )}
                    </th>
                  ))}
                  <th className="py-3 px-3 text-right min-w-[115px]">
                    Total Semana
                  </th>
                  <th className="py-3 px-4 min-w-[160px]">
                    Conformidade Escala
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {weeklyScheduleRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={10}
                      className="py-10 text-center text-slate-400 text-sm"
                    >
                      Nenhum promotor encontrado.
                    </td>
                  </tr>
                ) : (
                  weeklyScheduleRows.map((row) => (
                    <tr key={row.promoter.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div className="font-bold text-sm text-[#0F172A]">
                          {row.promoter.name}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {formatCPF(row.promoter.cpf)} · {row.daysWorkedCount}
                          /{row.maxWorkdaysPerWeek} dias
                        </div>
                      </td>

                      {row.weekDays.map((cell) => (
                        <td
                          key={cell.date}
                          className={`py-2.5 px-2 text-center align-top ${
                            cell.isRestDay ? 'bg-slate-50/70' : ''
                          }`}
                        >
                          {cell.status === 'worked' && (
                            <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-1.5">
                              <div className="font-mono font-bold text-[#0F172A]">
                                {formatMinutesAsHours(cell.netWorkedMinutes)}
                              </div>
                              <div className="font-mono text-[10px] text-slate-600">
                                {formatTimeBR(cell.firstCheckInAt).slice(0, 5)}–
                                {formatTimeBR(cell.lastCheckOutAt).slice(0, 5)}
                              </div>
                              <div className="text-[10px] text-[#10B981] font-bold">
                                {cell.executedVisits} PDV(s)
                              </div>
                            </div>
                          )}

                          {cell.status === 'worked_rest' && (
                            <div className="rounded-lg bg-amber-50 border border-amber-300 p-1.5">
                              <div className="font-mono font-bold text-amber-900">
                                {formatMinutesAsHours(cell.netWorkedMinutes)}
                              </div>
                              <div className="font-mono text-[10px] text-amber-900/80">
                                {formatTimeBR(cell.firstCheckInAt).slice(0, 5)}–
                                {formatTimeBR(cell.lastCheckOutAt).slice(0, 5)}
                              </div>
                              <div className="text-[10px] font-extrabold text-[#F97316]">
                                DSR / Extra
                              </div>
                              <div className="text-[10px] text-amber-800">
                                {cell.executedVisits} PDV(s)
                              </div>
                            </div>
                          )}

                          {cell.status === 'rest' && (
                            <span className="inline-block px-2 py-1 rounded bg-slate-100 text-slate-500 font-bold text-[10px]">
                              FOLGA
                            </span>
                          )}

                          {cell.status === 'planned_pending' && (
                            <div className="rounded-lg bg-blue-50 border border-blue-200 p-1.5 text-blue-800">
                              <div className="font-bold text-[10px]">
                                Escalado
                              </div>
                              <div className="text-[10px]">
                                {cell.plannedStops} PDV(s)
                              </div>
                            </div>
                          )}

                          {cell.status === 'absent' && (
                            <span className="text-slate-300 font-mono">-</span>
                          )}
                        </td>
                      ))}

                      <td className="py-3 px-3 text-right font-mono">
                        <div className="font-extrabold text-[#0F172A]">
                          {formatMinutesAsHours(row.totalNetMinutes)}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          Meta: {formatMinutesAsHours(row.weeklyTargetMinutes)}
                        </div>
                        <div
                          className={`text-[11px] font-bold ${
                            row.weeklyBalanceMinutes >= 0
                              ? 'text-[#10B981]'
                              : 'text-[#EF4444]'
                          }`}
                        >
                          {formatMinutesAsHours(row.weeklyBalanceMinutes, true)}
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        {row.compliant5x2 ? (
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-50 text-[#10B981] border border-emerald-200 font-bold text-[11px]">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Regular</span>
                          </span>
                        ) : (
                          <div className="space-y-1">
                            {row.alerts.map((a, idx) => (
                              <div
                                key={idx}
                                className="inline-flex items-start gap-1 px-2 py-0.5 rounded bg-red-50 text-[#EF4444] border border-red-200 font-bold text-[10px] leading-tight"
                              >
                                <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                                <span>{a}</span>
                              </div>
                            ))}
                          </div>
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

      {/* RELATÓRIO 2: HORAS TRABALHADAS & BANCO DE HORAS */}
      {activeTab === 'worked_hours' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs font-semibold text-slate-500">
                Horas Líquidas Apuradas
              </div>
              <div className="text-2xl font-extrabold font-mono text-[#0F172A] mt-1 tabular-nums">
                {formatMinutesAsHours(totalWorkedMinutes)}
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs font-semibold text-slate-500">
                Saldo Consolidado Banco
              </div>
              <div
                className={`text-2xl font-extrabold font-mono mt-1 tabular-nums ${
                  totalBankMinutes >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                }`}
              >
                {formatMinutesAsHours(totalBankMinutes, true)}
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs font-semibold text-slate-500">
                Jornadas Diárias Registradas
              </div>
              <div className="text-2xl font-extrabold font-mono text-[#0F172A] mt-1 tabular-nums">
                {dailyRecords.length}
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs font-semibold text-slate-500">
                Ocorrências / Alertas CLT
              </div>
              <div className="text-2xl font-extrabold font-mono text-[#EF4444] mt-1 tabular-nums">
                {totalAlerts}
              </div>
            </div>
          </div>

          {/* Consolidado Banco de Horas por Colaborador */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between flex-wrap gap-2">
              <h2 className="font-bold text-sm text-[#0F172A]">
                Consolidado de Horas Trabalhadas &amp; Banco de Horas por
                Colaborador
              </h2>
              <span className="text-xs text-slate-500 font-medium">
                Regime {weeklyHours}h/semana · {scheduleLabel}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-bold text-slate-500 bg-slate-50/50">
                    <th className="py-3 px-4">Colaborador</th>
                    <th className="py-3 px-4 text-right">Dias Trab. / Úteis</th>
                    <th className="py-3 px-4 text-right">Carga Prevista</th>
                    <th className="py-3 px-4 text-right">Horas Líquidas</th>
                    <th className="py-3 px-4 text-right">Intervalo Deduzido</th>
                    <th className="py-3 px-4 text-right">Extras DSR/Folga</th>
                    <th className="py-3 px-4 text-right">Saldo Banco Horas</th>
                    <th className="py-3 px-4">Alertas CLT</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {bankSummaries.length === 0 ? (
                    <tr>
                      <td
                        colSpan={8}
                        className="py-8 text-center text-slate-400"
                      >
                        Nenhum colaborador para exibir.
                      </td>
                    </tr>
                  ) : (
                    bankSummaries.map((s) => (
                      <tr key={s.promoterId} className="hover:bg-slate-50">
                        <td className="py-3 px-4">
                          <div className="font-bold text-[#0F172A]">
                            {s.promoterName}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {formatCPF(s.promoterCpf)}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold">
                          {s.daysWorked} / {s.scheduledWorkdaysInPeriod}
                          {s.restDaysWorked > 0 && (
                            <span className="block text-[10px] text-[#F97316]">
                              +{s.restDaysWorked} em folga
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-slate-600">
                          {formatMinutesAsHours(s.totalTargetMinutes)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-extrabold text-[#0F172A]">
                          {formatMinutesAsHours(s.totalNetWorkedMinutes)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-slate-500">
                          {formatMinutesAsHours(s.totalBreakMinutes)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-[#F97316]">
                          {formatMinutesAsHours(s.totalDsrExtraMinutes)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-extrabold">
                          <span
                            className={`px-2 py-1 rounded-md text-xs ${
                              s.totalBankBalanceMinutes > 0
                                ? 'bg-emerald-50 text-[#10B981] border border-emerald-200'
                                : s.totalBankBalanceMinutes < 0
                                ? 'bg-red-50 text-[#EF4444] border border-red-200'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {formatMinutesAsHours(
                              s.totalBankBalanceMinutes,
                              true
                            )}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          {s.alertsList.length === 0 ? (
                            <span className="inline-flex items-center gap-1 text-[#10B981] font-bold">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Regular
                            </span>
                          ) : (
                            <div className="space-y-1">
                              {s.alertsList.map((al, i) => (
                                <div
                                  key={i}
                                  className="text-[11px] font-bold text-[#EF4444]"
                                >
                                  · {al}
                                </div>
                              ))}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Apuração Diária CLT */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50">
              <h2 className="font-bold text-sm text-[#0F172A]">
                Apuração Diária de Jornada e Intrajornada (Art. 58 / Art. 71 CLT)
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-bold text-slate-500 bg-slate-50/50">
                    <th className="py-3 px-4">Data</th>
                    <th className="py-3 px-4">Colaborador</th>
                    <th className="py-3 px-4">Entrada / Saída</th>
                    <th className="py-3 px-4 text-right">Jornada Bruta</th>
                    <th className="py-3 px-4 text-right">Intervalo</th>
                    <th className="py-3 px-4 text-right">Horas Líquidas</th>
                    <th className="py-3 px-4 text-right">Saldo Dia</th>
                    <th className="py-3 px-4">Auditoria CLT</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dailyRecords.length === 0 ? (
                    <tr>
                      <td
                        colSpan={8}
                        className="py-8 text-center text-slate-400"
                      >
                        Nenhuma jornada diária registrada no período.
                      </td>
                    </tr>
                  ) : (
                    dailyRecords.map((r) => (
                      <tr
                        key={`${r.date}_${r.promoterId}`}
                        className="hover:bg-slate-50"
                      >
                        <td className="py-3 px-4 font-mono text-xs">
                          <div className="font-bold text-[#0F172A]">
                            {formatDateBR(r.date)}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {r.weekdayShort}
                            {r.isRestDay5x2 ? ' · Folga / DSR' : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-bold text-[#0F172A]">
                          {r.promoterName}
                          <div className="text-[11px] font-normal text-slate-500">
                            {r.pdvsCount} PDV(s) visitado(s)
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs">
                          {formatTimeBR(r.firstCheckInAt)} →{' '}
                          {formatTimeBR(r.lastCheckOutAt)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-slate-600">
                          {formatMinutesAsHours(r.grossMinutes)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-slate-500">
                          {formatMinutesAsHours(r.breakMinutes)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-extrabold text-[#0F172A]">
                          {formatMinutesAsHours(r.netWorkedMinutes)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold">
                          <span
                            className={
                              r.bankBalanceMinutes > 0
                                ? 'text-[#10B981]'
                                : r.bankBalanceMinutes < 0
                                ? 'text-[#EF4444]'
                                : 'text-slate-500'
                            }
                          >
                            {formatMinutesAsHours(r.bankBalanceMinutes, true)}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          {r.alerts.length === 0 ? (
                            <span className="text-[#10B981] font-bold">
                              Conforme CLT
                            </span>
                          ) : (
                            <div className="space-y-0.5">
                              {r.alerts.map((al, i) => (
                                <div
                                  key={i}
                                  className="text-[11px] font-bold text-[#EF4444]"
                                >
                                  {al}
                                </div>
                              ))}
                            </div>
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

      {/* RELATÓRIO 3: CHECK-IN E CHECK-OUT (CONTROLE DE JORNADA & GPS) */}
      {activeTab === 'checkin_checkout' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs font-semibold text-slate-500">
                Marcações (Check-in/Out)
              </div>
              <div className="text-2xl font-extrabold font-mono text-[#0F172A] mt-1 tabular-nums">
                {checkinRows.length}
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs font-semibold text-slate-500">
                Jornadas Diárias
              </div>
              <div className="text-2xl font-extrabold font-mono text-[#0F172A] mt-1 tabular-nums">
                {dailyRecords.length}
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs font-semibold text-slate-500">
                GPS Confirmado no Raio
              </div>
              <div className="text-2xl font-extrabold font-mono text-[#10B981] mt-1 tabular-nums">
                {checkinRows.filter((r) => r.geoConfirmed).length}
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs font-semibold text-slate-500">
                Fora do Raio / Auditoria
              </div>
              <div className="text-2xl font-extrabold font-mono text-[#EF4444] mt-1 tabular-nums">
                {checkinRows.filter((r) => !r.geoConfirmed).length}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50">
              <h2 className="font-bold text-sm text-[#0F172A]">
                Espelho de Check-in e Check-out com Confirmação de
                Geolocalização
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-bold text-slate-500 bg-slate-50/50">
                    <th className="py-3 px-4">Data</th>
                    <th className="py-3 px-4">Colaborador</th>
                    <th className="py-3 px-4">PDV</th>
                    <th className="py-3 px-4">Check-in / GPS</th>
                    <th className="py-3 px-4">Check-out / GPS</th>
                    <th className="py-3 px-4 text-right">Duração</th>
                    <th className="py-3 px-4">Validação GPS</th>
                    <th className="py-3 px-4 text-right">Mapa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {checkinRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={8}
                        className="py-10 text-center text-slate-400"
                      >
                        Nenhum check-in encontrado para o período selecionado.
                      </td>
                    </tr>
                  ) : (
                    checkinRows.map(
                      ({ visit: v, tolerance, dist, gpsStatus }) => (
                        <tr key={v.id} className="hover:bg-slate-50">
                          <td className="py-3 px-4 font-mono text-xs">
                            {formatDateBR(v.date)}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-bold text-[#0F172A]">
                              {v.promoterName}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500">
                              CPF: {formatCPF(v.promoterCpf)}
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

      {/* Modal Mapa GPS */}
      {mapModalVisit && mapModalVisit.checkInGeo && (
        <div className="fixed inset-0 z-50 bg-slate-900/75 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl border border-slate-200">
            <div className="bg-[#0F172A] text-white px-5 py-4 flex items-center justify-between">
              <div>
                <div className="text-xs font-bold text-[#F97316]">
                  Comprovante de Ponto GPS · {formatDateBR(mapModalVisit.date)}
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
                  title="Localização Ponto RH"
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
                  <span className="text-slate-500 block">Check-in:</span>
                  <strong className="text-[#0F172A]">
                    {formatTimeBR(mapModalVisit.checkInAt)}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Check-out:</span>
                  <strong className="text-[#0F172A]">
                    {formatTimeBR(mapModalVisit.checkOutAt)}
                  </strong>
                </div>
                <div className="col-span-2 text-slate-600">
                  Coords: {mapModalVisit.checkInGeo.latitude.toFixed(6)},{' '}
                  {mapModalVisit.checkInGeo.longitude.toFixed(6)}
                  {mapModalVisit.checkInDistanceMeters !== undefined
                    ? ` (Distância: ${mapModalVisit.checkInDistanceMeters}m)`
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
    </div>
  );
}
