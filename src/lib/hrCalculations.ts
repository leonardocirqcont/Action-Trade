import type { PDV, RoutePlan, UserProfile, VisitExecution } from '@/src/types/action';

export type WeeklyWorkloadHours = 44 | 40 | 36;

export interface HrLaborConfig {
  weeklyHours: WeeklyWorkloadHours;
  dailyToleranceMinutes: number; // Art. 58 §1º CLT (padrão 10 min/dia)
  standardBreakMinutes: number; // Art. 71 CLT (padrão 60 min para jornada > 6h)
}

export interface HrDailyRecord {
  date: string;
  weekdayIndex: number; // 0=Dom .. 6=Sáb
  weekdayShort: string;
  isRestDay5x2: boolean; // Sáb ou Dom na escala 5x2 padrão
  promoterId: string;
  promoterName: string;
  promoterCpf: string;
  pdvsCount: number;
  firstCheckInAt?: string;
  lastCheckOutAt?: string;
  grossMinutes: number;
  inStoreMinutes: number;
  breakMinutes: number;
  breakDetectedBetweenPdvs: boolean;
  netWorkedMinutes: number;
  targetMinutes: number;
  bankBalanceMinutes: number; // Saldo diário no Banco de Horas (+ crédito / - débito)
  dsrExtraMinutes: number; // Horas trabalhadas em folga/DSR 5x2
  confirmedGpsCount: number;
  outsideGpsCount: number;
  alerts: string[];
}

export interface HrPromoterBankSummary {
  promoterId: string;
  promoterName: string;
  promoterCpf: string;
  region: string;
  daysWorked: number;
  scheduledWorkdaysInPeriod: number;
  restDaysWorked: number;
  totalTargetMinutes: number;
  totalNetWorkedMinutes: number;
  totalInStoreMinutes: number;
  totalBreakMinutes: number;
  totalBankBalanceMinutes: number;
  totalDsrExtraMinutes: number;
  confirmedGpsCount: number;
  outsideGpsCount: number;
  alertCount: number;
  alertsList: string[];
}

export interface HrWeeklyDayCell {
  date: string;
  weekdayShort: string;
  isRestDay: boolean;
  plannedStops: number;
  executedVisits: number;
  firstCheckInAt?: string;
  lastCheckOutAt?: string;
  netWorkedMinutes: number;
  bankBalanceMinutes: number;
  status: 'worked' | 'worked_rest' | 'planned_pending' | 'rest' | 'absent';
  alerts: string[];
}

export interface HrWeeklyScheduleRow {
  promoter: UserProfile;
  weekDays: HrWeeklyDayCell[];
  daysWorkedCount: number;
  restDaysWorkedCount: number;
  totalNetMinutes: number;
  weeklyTargetMinutes: number;
  weeklyBalanceMinutes: number;
  compliant5x2: boolean;
  alerts: string[];
}

const WEEKDAY_SHORTS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export function getDailyTargetMinutes(weeklyHours: WeeklyWorkloadHours): number {
  if (weeklyHours === 44) return 528; // 8h48/dia Seg-Sex = 44h/sem
  if (weeklyHours === 40) return 480; // 8h00/dia Seg-Sex = 40h/sem
  return 432; // 7h12/dia Seg-Sex = 36h/sem
}

export function formatMinutesAsHours(totalMinutes: number, showSign = false): string {
  const sign =
    totalMinutes < 0 ? '-' : showSign && totalMinutes > 0 ? '+' : '';
  const abs = Math.abs(Math.round(totalMinutes));
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `${sign}${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m`;
}

export function getMondayOfWeekISO(dateIso: string): string {
  const base = new Date(`${dateIso}T12:00:00`);
  if (Number.isNaN(base.getTime())) return dateIso;
  const day = base.getDay(); // 0=Dom, 1=Seg .. 6=Sáb
  const diffToMonday = day === 0 ? -6 : 1 - day;
  base.setDate(base.getDate() + diffToMonday);
  return toLocalISODate(base);
}

export function addDaysISO(dateIso: string, days: number): string {
  const dt = new Date(`${dateIso}T12:00:00`);
  dt.setDate(dt.getDate() + days);
  return toLocalISODate(dt);
}

function toLocalISODate(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function enumerateDatesISO(startDate: string, endDate: string): string[] {
  if (!startDate || !endDate || startDate > endDate) return [];
  const result: string[] = [];
  let cursor = startDate;
  let guard = 0;
  while (cursor <= endDate && guard < 180) {
    result.push(cursor);
    cursor = addDaysISO(cursor, 1);
    guard++;
  }
  return result;
}

export function buildHrDailyRecords(
  visits: VisitExecution[],
  pdvs: PDV[],
  config: HrLaborConfig
): HrDailyRecord[] {
  const dailyTarget = getDailyTargetMinutes(config.weeklyHours);

  // Agrupa por promoterId + date
  const grouped = new Map<string, VisitExecution[]>();
  for (const v of visits) {
    const key = `${v.promoterId}__${v.date}`;
    const list = grouped.get(key) || [];
    list.push(v);
    grouped.set(key, list);
  }

  const rawRecords: HrDailyRecord[] = [];

  for (const [, dayVisits] of grouped.entries()) {
    const sorted = [...dayVisits].sort((a, b) =>
      (a.checkInAt || '').localeCompare(b.checkInAt || '')
    );
    const first = sorted[0];
    const dt = new Date(`${first.date}T12:00:00`);
    const weekdayIndex = Number.isNaN(dt.getTime()) ? 1 : dt.getDay();
    const weekdayShort = WEEKDAY_SHORTS[weekdayIndex] || '-';
    const isRestDay5x2 = weekdayIndex === 0 || weekdayIndex === 6;

    let firstCheckInAt: string | undefined;
    let lastCheckOutAt: string | undefined;
    let inStoreMinutes = 0;
    let confirmedGpsCount = 0;
    let outsideGpsCount = 0;

    for (const v of sorted) {
      if (v.checkInAt && (!firstCheckInAt || v.checkInAt < firstCheckInAt)) {
        firstCheckInAt = v.checkInAt;
      }
      const outTime = v.checkOutAt || v.lockedAt;
      if (outTime && (!lastCheckOutAt || outTime > lastCheckOutAt)) {
        lastCheckOutAt = outTime;
      }

      if (typeof v.durationMinutes === 'number' && v.durationMinutes > 0) {
        inStoreMinutes += v.durationMinutes;
      } else if (v.checkInAt && outTime) {
        const diff = Math.max(
          0,
          Math.round(
            (new Date(outTime).getTime() - new Date(v.checkInAt).getTime()) /
              60000
          )
        );
        inStoreMinutes += diff;
      }

      const pdv = pdvs.find((p) => p.id === v.pdvId);
      const tolerance = v.pdvToleranceMeters ?? pdv?.toleranceMeters ?? 150;
      const geoConfirmed =
        Boolean(v.checkInGeo) &&
        (v.checkInDistanceMeters === undefined ||
          v.checkInDistanceMeters <= tolerance);
      if (geoConfirmed) confirmedGpsCount += 1;
      else outsideGpsCount += 1;
    }

    let grossMinutes = inStoreMinutes;
    if (firstCheckInAt && lastCheckOutAt) {
      const span = Math.round(
        (new Date(lastCheckOutAt).getTime() -
          new Date(firstCheckInAt).getTime()) /
          60000
      );
      if (span > 0) {
        grossMinutes = Math.max(span, inStoreMinutes);
      }
    }

    // Detecção de intervalo intrajornada real entre visitas consecutivas (>= 30 min)
    let detectedGap = 0;
    for (let i = 1; i < sorted.length; i++) {
      const prevOut = sorted[i - 1].checkOutAt || sorted[i - 1].lockedAt;
      const currIn = sorted[i].checkInAt;
      if (prevOut && currIn) {
        const gap = Math.round(
          (new Date(currIn).getTime() - new Date(prevOut).getTime()) / 60000
        );
        if (gap >= 30 && gap <= 180) {
          detectedGap = Math.max(detectedGap, gap);
        }
      }
    }

    const breakDetectedBetweenPdvs = detectedGap >= 30;
    let breakMinutes = 0;
    const alerts: string[] = [];

    if (grossMinutes > 360) {
      // CLT Art. 71: jornada > 6h exige intervalo mínimo de 1h (60 min)
      breakMinutes = breakDetectedBetweenPdvs
        ? Math.max(detectedGap, config.standardBreakMinutes)
        : config.standardBreakMinutes;
      if (!breakDetectedBetweenPdvs && sorted.length > 1) {
        alerts.push('Intervalo < 1h entre PDVs (Art. 71 CLT)');
      }
    } else if (grossMinutes > 240) {
      // Jornada > 4h até 6h: intervalo de 15 min
      breakMinutes = breakDetectedBetweenPdvs ? detectedGap : 15;
    }

    const netWorkedMinutes = Math.max(0, grossMinutes - breakMinutes);
    const targetMinutes = isRestDay5x2 ? 0 : dailyTarget;
    const rawDiff = netWorkedMinutes - targetMinutes;

    let bankBalanceMinutes = 0;
    let dsrExtraMinutes = 0;

    if (isRestDay5x2) {
      bankBalanceMinutes = netWorkedMinutes;
      dsrExtraMinutes = netWorkedMinutes;
      if (netWorkedMinutes > 0) {
        alerts.push('Trabalho em dia de folga/DSR (Escala 5x2)');
      }
    } else {
      // Art. 58 §1º CLT: tolerância de até 10 min diários (5 na entrada + 5 na saída)
      bankBalanceMinutes =
        Math.abs(rawDiff) <= config.dailyToleranceMinutes ? 0 : rawDiff;
      if (rawDiff > 120) {
        alerts.push('Excesso > 2h extras no dia (Art. 59 CLT)');
      }
    }

    if (outsideGpsCount > 0) {
      alerts.push(`${outsideGpsCount} ponto(s) fora do raio GPS`);
    }

    rawRecords.push({
      date: first.date,
      weekdayIndex,
      weekdayShort,
      isRestDay5x2,
      promoterId: first.promoterId,
      promoterName: first.promoterName,
      promoterCpf: first.promoterCpf,
      pdvsCount: sorted.length,
      firstCheckInAt,
      lastCheckOutAt,
      grossMinutes,
      inStoreMinutes,
      breakMinutes,
      breakDetectedBetweenPdvs,
      netWorkedMinutes,
      targetMinutes,
      bankBalanceMinutes,
      dsrExtraMinutes,
      confirmedGpsCount,
      outsideGpsCount,
      alerts,
    });
  }

  // Verifica descanso interjornada mínimo de 11h entre dias consecutivos (Art. 66 CLT)
  const byPromoter = new Map<string, HrDailyRecord[]>();
  for (const r of rawRecords) {
    const arr = byPromoter.get(r.promoterId) || [];
    arr.push(r);
    byPromoter.set(r.promoterId, arr);
  }

  for (const [, list] of byPromoter.entries()) {
    list.sort((a, b) => a.date.localeCompare(b.date));
    for (let i = 1; i < list.length; i++) {
      const prev = list[i - 1];
      const curr = list[i];
      if (prev.lastCheckOutAt && curr.firstCheckInAt) {
        const restHours =
          (new Date(curr.firstCheckInAt).getTime() -
            new Date(prev.lastCheckOutAt).getTime()) /
          3600000;
        if (restHours > 0 && restHours < 11) {
          curr.alerts.push(
            `Interjornada ${restHours.toFixed(1)}h (< 11h Art. 66 CLT)`
          );
        }
      }
    }
  }

  return rawRecords.sort((a, b) => {
    const cmp = b.date.localeCompare(a.date);
    return cmp !== 0 ? cmp : a.promoterName.localeCompare(b.promoterName);
  });
}

export function buildHrPromoterBankSummaries(
  promoters: UserProfile[],
  dailyRecords: HrDailyRecord[],
  startDate: string,
  endDate: string,
  config: HrLaborConfig
): HrPromoterBankSummary[] {
  const dailyTarget = getDailyTargetMinutes(config.weeklyHours);
  const allDates = enumerateDatesISO(startDate, endDate);
  const scheduledWorkdaysInPeriod = allDates.filter((d) => {
    const day = new Date(`${d}T12:00:00`).getDay();
    return day !== 0 && day !== 6;
  }).length;

  return promoters
    .map((p) => {
      const recs = dailyRecords.filter((r) => r.promoterId === p.id);
      const daysWorked = recs.length;
      const restDaysWorked = recs.filter((r) => r.isRestDay5x2).length;
      const totalNetWorkedMinutes = recs.reduce(
        (acc, r) => acc + r.netWorkedMinutes,
        0
      );
      const totalInStoreMinutes = recs.reduce(
        (acc, r) => acc + r.inStoreMinutes,
        0
      );
      const totalBreakMinutes = recs.reduce(
        (acc, r) => acc + r.breakMinutes,
        0
      );
      const totalDsrExtraMinutes = recs.reduce(
        (acc, r) => acc + r.dsrExtraMinutes,
        0
      );
      const totalTargetMinutes = scheduledWorkdaysInPeriod * dailyTarget;
      const totalBankBalanceMinutes = recs.reduce(
        (acc, r) => acc + r.bankBalanceMinutes,
        0
      );
      const confirmedGpsCount = recs.reduce(
        (acc, r) => acc + r.confirmedGpsCount,
        0
      );
      const outsideGpsCount = recs.reduce(
        (acc, r) => acc + r.outsideGpsCount,
        0
      );
      const alertsList = Array.from(new Set(recs.flatMap((r) => r.alerts)));

      return {
        promoterId: p.id,
        promoterName: p.name,
        promoterCpf: p.cpf,
        region: p.region,
        daysWorked,
        scheduledWorkdaysInPeriod,
        restDaysWorked,
        totalTargetMinutes,
        totalNetWorkedMinutes,
        totalInStoreMinutes,
        totalBreakMinutes,
        totalBankBalanceMinutes,
        totalDsrExtraMinutes,
        confirmedGpsCount,
        outsideGpsCount,
        alertCount: alertsList.length,
        alertsList,
      };
    })
    .sort((a, b) => a.promoterName.localeCompare(b.promoterName));
}

export function buildHrWeeklySchedule(
  promoters: UserProfile[],
  routes: RoutePlan[],
  visits: VisitExecution[],
  pdvs: PDV[],
  weekMondayIso: string,
  config: HrLaborConfig
): HrWeeklyScheduleRow[] {
  const weekDates = Array.from({ length: 7 }, (_, idx) =>
    addDaysISO(weekMondayIso, idx)
  );
  const weekEndIso = weekDates[6];
  const weekVisits = visits.filter(
    (v) => v.date >= weekMondayIso && v.date <= weekEndIso
  );
  const dailyRecords = buildHrDailyRecords(weekVisits, pdvs, config);
  const weeklyTargetMinutes = config.weeklyHours * 60;

  return promoters
    .map((promoter) => {
      const cells: HrWeeklyDayCell[] = weekDates.map((dateIso, idx) => {
        const isRestDay = idx >= 5; // Sáb (5) e Dom (6) = Folga 5x2
        const route = routes.find(
          (r) => r.promoterId === promoter.id && r.date === dateIso
        );
        const plannedStops = route?.stops.length || 0;
        const rec = dailyRecords.find(
          (r) => r.promoterId === promoter.id && r.date === dateIso
        );

        let status: HrWeeklyDayCell['status'] = 'absent';
        if (rec) {
          status = isRestDay ? 'worked_rest' : 'worked';
        } else if (isRestDay) {
          status = 'rest';
        } else if (plannedStops > 0) {
          status = 'planned_pending';
        }

        const weekdayIndex = new Date(`${dateIso}T12:00:00`).getDay();
        return {
          date: dateIso,
          weekdayShort: WEEKDAY_SHORTS[weekdayIndex] || '',
          isRestDay,
          plannedStops,
          executedVisits: rec?.pdvsCount || 0,
          firstCheckInAt: rec?.firstCheckInAt,
          lastCheckOutAt: rec?.lastCheckOutAt,
          netWorkedMinutes: rec?.netWorkedMinutes || 0,
          bankBalanceMinutes: rec?.bankBalanceMinutes || 0,
          status,
          alerts: rec?.alerts || [],
        };
      });

      const daysWorkedCount = cells.filter(
        (c) => c.status === 'worked' || c.status === 'worked_rest'
      ).length;
      const restDaysWorkedCount = cells.filter(
        (c) => c.status === 'worked_rest'
      ).length;
      const totalNetMinutes = cells.reduce(
        (acc, c) => acc + c.netWorkedMinutes,
        0
      );
      const weeklyBalanceMinutes = totalNetMinutes - weeklyTargetMinutes;

      const rowAlerts = Array.from(new Set(cells.flatMap((c) => c.alerts)));
      if (daysWorkedCount > 5) {
        rowAlerts.unshift(
          `Violação Escala 5x2: ${daysWorkedCount} dias trabalhados na semana`
        );
      }
      if (restDaysWorkedCount > 0 && daysWorkedCount <= 5) {
        rowAlerts.unshift('Trabalho registrado em dia de folga/DSR');
      }

      return {
        promoter,
        weekDays: cells,
        daysWorkedCount,
        restDaysWorkedCount,
        totalNetMinutes,
        weeklyTargetMinutes,
        weeklyBalanceMinutes,
        compliant5x2:
          daysWorkedCount <= 5 &&
          restDaysWorkedCount === 0 &&
          rowAlerts.length === 0,
        alerts: rowAlerts,
      };
    })
    .sort((a, b) => a.promoter.name.localeCompare(b.promoter.name));
}
