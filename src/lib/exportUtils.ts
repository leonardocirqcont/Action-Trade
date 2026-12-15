import * as XLSX from 'xlsx';
import PptxGenJS from 'pptxgenjs';
import { jsPDF } from 'jspdf';
import {
  formatDateBR,
  formatDateTimeBR,
  formatTimeBR,
} from '@/src/lib/validators';
import {
  getBrandLogoCroppedDataUrl,
  getCachedBrandLogoDataUrl,
} from '@/src/lib/brandLogo';
import {
  formatMinutesAsHours,
  type HrDailyRecord,
  type HrPromoterBankSummary,
  type HrWeeklyScheduleRow,
} from '@/src/lib/hrCalculations';
import type { PDV, VisitExecution } from '@/src/types/action';

export interface StockShelfLifeRow {
  visitId: string;
  date: string;
  collectedAt: string;
  pdvId: string;
  pdvName: string;
  pdvChain: string;
  promoterName: string;
  productName: string;
  sku: string;
  erpCode: string;
  ean: string;
  stockGondola: number;
  stockDeposito: number;
  stockTotal: number;
  expiryDate: string;
  expiryLabel: string;
  expiryStatus: 'expired' | 'warning' | 'ok' | 'none';
  sourceLabel: string;
}

function formatResponseValue(val: string | number | boolean | null): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'boolean') return val ? 'Sim' : 'Não';
  return String(val);
}

/**
 * Gera planilha Excel (.xlsx) estruturada com metadados da visita + respostas das pesquisas + sugestão de pedido.
 */
export function buildExcelBlob(visits: VisitExecution[]): Blob {
  const dynamicLabels = Array.from(
    new Set(visits.flatMap((v) => v.responses.map((r) => r.fieldLabel)))
  );

  const rows = visits.map((v) => {
    const orderTotalQty =
      v.orderSuggestion?.items.reduce((acc, i) => acc + i.suggestedQty, 0) ?? 0;

    const base: Record<string, string | number> = {
      Data: v.date,
      Promotor: v.promoterName,
      CPF_Promotor: v.promoterCpf,
      PDV: v.pdvName,
      Bandeira_Rede: v.pdvChain,
      CNPJ_PDV: v.pdvCnpj,
      Cidade_UF: v.pdvCityState,
      Fornecedor: v.supplierName || '-',
      Pesquisa: v.surveyTitle,
      Status: v.locked ? 'BLOQUEADA / ENVIADA' : v.status,
      CheckIn_Hora: formatTimeBR(v.checkInAt),
      CheckIn_GPS: v.checkInGeo
        ? `${v.checkInGeo.latitude.toFixed(6)}, ${v.checkInGeo.longitude.toFixed(6)}`
        : '-',
      CheckOut_Hora: formatTimeBR(v.checkOutAt),
      CheckOut_GPS: v.checkOutGeo
        ? `${v.checkOutGeo.latitude.toFixed(6)}, ${v.checkOutGeo.longitude.toFixed(6)}`
        : '-',
      Permanencia_Minutos: v.durationMinutes ?? 0,
      Qtd_Fotos:
        v.photos.length +
        (v.competitorEntries?.filter((c) => Boolean(c.photoDataUrl)).length ??
          0),
      Qtd_Produtos_Bipados: v.productEntries?.length ?? 0,
      Qtd_Itens_Concorrencia: v.competitorEntries?.length ?? 0,
      Sugestao_Pedido_Qtd_Total: orderTotalQty,
      Gerente_Assinatura: v.orderSuggestion?.managerName || '-',
    };

    for (const label of dynamicLabels) {
      const found = v.responses.find((r) => r.fieldLabel === label);
      base[label] = found ? formatResponseValue(found.value) : '';
    }

    return base;
  });

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Visitas_ACTION');

  const arrayBuffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  return new Blob([arrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

/**
 * Gera planilha Excel (.xlsx) para Controle de Jornada de Trabalho:
 * Aba 1: Detalhamento Check-in/Check-out e confirmação de Geolocalização por PDV.
 * Aba 2: Resumo diário por Promotor (1º Check-in, Último Check-out e horas em loja).
 */
export function buildWorkdayExcelBlob(
  visits: VisitExecution[],
  pdvs: PDV[]
): Blob {
  const sorted = [...visits].sort((a, b) => {
    const cmpDate = b.date.localeCompare(a.date);
    if (cmpDate !== 0) return cmpDate;
    return (a.checkInAt || '').localeCompare(b.checkInAt || '');
  });

  const detailRows = sorted.map((v) => {
    const pdv = pdvs.find((p) => p.id === v.pdvId);
    const tolerance = v.pdvToleranceMeters ?? pdv?.toleranceMeters ?? 150;
    const dist = v.checkInDistanceMeters;
    const isSimulated = Boolean(v.checkInGpsSimulated);
    const geoStatus = !v.checkInGeo
      ? 'Sem GPS'
      : isSimulated
      ? 'GPS Simulado (Fallback)'
      : dist === undefined
      ? 'GPS Registrado'
      : dist <= tolerance
      ? 'Confirmado no Raio'
      : 'Fora do Raio (Auditoria)';

    const checkOutCoords = v.checkOutGeo
      ? `${v.checkOutGeo.latitude.toFixed(6)}, ${v.checkOutGeo.longitude.toFixed(6)}${
          v.checkOutGpsSimulated ? ' (Simulado)' : ''
        }`
      : '-';

    return {
      Data: formatDateBR(v.date),
      Promotor: v.promoterName,
      CPF: v.promoterCpf,
      PDV: v.pdvName,
      Rede: v.pdvChain,
      CheckIn_Hora: formatTimeBR(v.checkInAt),
      CheckIn_GPS: v.checkInGeo
        ? `${v.checkInGeo.latitude.toFixed(6)}, ${v.checkInGeo.longitude.toFixed(6)}`
        : '-',
      Distancia_PDV_m: dist ?? '-',
      Raio_Tolerancia_m: tolerance,
      Confirmacao_Geolocalizacao: geoStatus,
      CheckOut_Hora: formatTimeBR(v.checkOutAt),
      CheckOut_GPS: checkOutCoords,
      Permanencia_Minutos: v.durationMinutes ?? 0,
      Status: v.locked ? 'Concluída' : 'Em andamento',
    };
  });

  // Agrupamento diário por (date, promoterId)
  const dayMap = new Map<
    string,
    {
      date: string;
      promoterName: string;
      promoterCpf: string;
      pdvsCount: number;
      firstIn?: string;
      lastOut?: string;
      totalMinutes: number;
      insideRadius: number;
      simulatedGps: number;
      outsideRadius: number;
    }
  >();

  for (const v of sorted) {
    const key = `${v.date}__${v.promoterId}`;
    const pdv = pdvs.find((p) => p.id === v.pdvId);
    const tolerance = v.pdvToleranceMeters ?? pdv?.toleranceMeters ?? 150;
    const isSimulated = Boolean(v.checkInGpsSimulated);
    const isInside =
      !isSimulated &&
      Boolean(v.checkInGeo) &&
      (v.checkInDistanceMeters === undefined ||
        v.checkInDistanceMeters <= tolerance);

    const curr = dayMap.get(key) || {
      date: v.date,
      promoterName: v.promoterName,
      promoterCpf: v.promoterCpf,
      pdvsCount: 0,
      totalMinutes: 0,
      insideRadius: 0,
      simulatedGps: 0,
      outsideRadius: 0,
    };

    curr.pdvsCount += 1;
    curr.totalMinutes += v.durationMinutes ?? 0;
    if (v.checkInAt && (!curr.firstIn || v.checkInAt < curr.firstIn)) {
      curr.firstIn = v.checkInAt;
    }
    if (v.checkOutAt && (!curr.lastOut || v.checkOutAt > curr.lastOut)) {
      curr.lastOut = v.checkOutAt;
    }
    if (isSimulated) curr.simulatedGps += 1;
    else if (isInside) curr.insideRadius += 1;
    else curr.outsideRadius += 1;

    dayMap.set(key, curr);
  }

  const summaryRows = Array.from(dayMap.values()).map((d) => {
    const hrs = Math.floor(d.totalMinutes / 60);
    const mins = d.totalMinutes % 60;
    return {
      Data: formatDateBR(d.date),
      Promotor: d.promoterName,
      CPF: d.promoterCpf,
      Lojas_Visitadas: d.pdvsCount,
      Primeiro_CheckIn: formatTimeBR(d.firstIn),
      Ultimo_CheckOut: formatTimeBR(d.lastOut),
      Permanencia_Total_Min: d.totalMinutes,
      Total_Horas_Em_Loja: `${hrs}h ${String(mins).padStart(2, '0')}m`,
      CheckIns_Dentro_Raio: d.insideRadius,
      CheckIns_GPS_Simulado: d.simulatedGps,
      CheckIns_Fora_Raio: d.outsideRadius,
    };
  });

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(detailRows),
    'Jornada_Detalhada_GPS'
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(summaryRows),
    'Resumo_Diario_Jornada'
  );

  const arrayBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([arrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

/**
 * Gera planilha Excel (.xlsx) da Escala Semanal (5x2 ou 6x1 com Sábado) para visão do RH.
 */
export function buildHrWeeklyScheduleExcelBlob(
  rows: HrWeeklyScheduleRow[],
  weekMondayIso: string,
  scheduleLabel = 'Escala Semanal'
): Blob {
  const sheetRows = rows.map((row) => {
    const obj: Record<string, string | number> = {
      Semana_Inicio: formatDateBR(weekMondayIso),
      Escala_Jornada: scheduleLabel,
      Promotor: row.promoter.name,
      CPF: row.promoter.cpf,
      Regiao: row.promoter.region,
      Dias_Trabalhados: `${row.daysWorkedCount}/${row.maxWorkdaysPerWeek}`,
      Dias_Em_Folga_DSR: row.restDaysWorkedCount,
      Horas_Liquidas_Semana: formatMinutesAsHours(row.totalNetMinutes),
      Meta_Semanal: formatMinutesAsHours(row.weeklyTargetMinutes),
      Saldo_Semanal_Banco: formatMinutesAsHours(row.weeklyBalanceMinutes, true),
      Conformidade_Escala: row.compliant5x2 ? 'Regular' : 'Atenção CLT',
    };

    for (const day of row.weekDays) {
      const col = `${day.weekdayShort}_${formatDateBR(day.date).slice(0, 5)}`;
      if (day.status === 'worked' || day.status === 'worked_rest') {
        obj[col] = `${formatTimeBR(day.firstCheckInAt)}-${formatTimeBR(
          day.lastCheckOutAt
        )} (${formatMinutesAsHours(day.netWorkedMinutes)})`;
      } else if (day.status === 'rest') {
        obj[col] = 'FOLGA / DSR';
      } else if (day.status === 'planned_pending') {
        obj[col] = `Previsto (${day.plannedStops} PDVs)`;
      } else {
        obj[col] = 'Sem registro';
      }
    }

    obj.Alertas_CLT = row.alerts.length > 0 ? row.alerts.join(' | ') : 'Sem ocorrências';
    return obj;
  });

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(sheetRows),
    'Escala_Semanal_RH'
  );
  const arrayBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([arrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

/**
 * Gera planilha Excel (.xlsx) de Horas Trabalhadas & Banco de Horas CLT (Resumo + Apuração Diária).
 */
export function buildHrWorkedHoursBankExcelBlob(
  summaries: HrPromoterBankSummary[],
  dailyRecords: HrDailyRecord[],
  weeklyHours: number,
  scheduleLabel = 'Escala Semanal'
): Blob {
  const summaryRows = summaries.map((s) => ({
    Promotor: s.promoterName,
    CPF: s.promoterCpf,
    Regiao: s.region,
    Regime_Jornada: `${weeklyHours}h/semana · ${scheduleLabel}`,
    Dias_Uteis_Periodo: s.scheduledWorkdaysInPeriod,
    Dias_Trabalhados: s.daysWorked,
    Dias_Folga_DSR_Trabalhados: s.restDaysWorked,
    Carga_Prevista_Periodo: formatMinutesAsHours(s.totalTargetMinutes),
    Horas_Liquidas_Trabalhadas: formatMinutesAsHours(s.totalNetWorkedMinutes),
    Horas_Em_PDVs: formatMinutesAsHours(s.totalInStoreMinutes),
    Intervalo_Intrajornada_Deduzido: formatMinutesAsHours(s.totalBreakMinutes),
    Horas_Extras_DSR: formatMinutesAsHours(s.totalDsrExtraMinutes),
    Saldo_Banco_Horas: formatMinutesAsHours(s.totalBankBalanceMinutes, true),
    GPS_Confirmado: s.confirmedGpsCount,
    GPS_Fora_Raio: s.outsideGpsCount,
    Ocorrencias_CLT:
      s.alertsList.length > 0 ? s.alertsList.join(' | ') : 'Regular',
  }));

  const detailRows = dailyRecords.map((r) => ({
    Data: formatDateBR(r.date),
    Dia_Semana: r.weekdayShort,
    Tipo_Dia: r.isRestDay5x2 ? 'Folga / DSR' : 'Dia Útil',
    Promotor: r.promoterName,
    CPF: r.promoterCpf,
    PDVs_Visitados: r.pdvsCount,
    Entrada_1_CheckIn: formatTimeBR(r.firstCheckInAt),
    Saida_Ultimo_CheckOut: formatTimeBR(r.lastCheckOutAt),
    Jornada_Bruta: formatMinutesAsHours(r.grossMinutes),
    Intervalo_Intrajornada: formatMinutesAsHours(r.breakMinutes),
    Horas_Liquidas: formatMinutesAsHours(r.netWorkedMinutes),
    Meta_Diaria: formatMinutesAsHours(r.targetMinutes),
    Saldo_Dia_Banco_Horas: formatMinutesAsHours(r.bankBalanceMinutes, true),
    GPS_OK: r.confirmedGpsCount,
    GPS_Fora_Raio: r.outsideGpsCount,
    Observacoes_CLT: r.alerts.length > 0 ? r.alerts.join(' | ') : 'Regular',
  }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(summaryRows),
    'Banco_de_Horas_Resumo'
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(detailRows),
    'Apuracao_Diaria_CLT'
  );

  const arrayBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([arrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

/**
 * Gera planilha Excel (.xlsx) exclusivamente do dia exato selecionado para Estoque & Shelf Life,
 * garantindo que pesquisas de dias distintos nunca sejam somadas.
 */
export function buildStockShelfLifeExcelBlob(
  rows: StockShelfLifeRow[],
  exactDate: string
): Blob {
  const sheetRows = rows.map((r) => ({
    Data_Exata_Pesquisa: formatDateBR(r.date || exactDate),
    Hora_Coleta: formatTimeBR(r.collectedAt),
    PDV: r.pdvName,
    Rede: r.pdvChain,
    Promotor: r.promoterName,
    Origem: r.sourceLabel,
    Produto: r.productName,
    SKU: r.sku || '-',
    Cod_ERP: r.erpCode || '-',
    EAN: r.ean || '-',
    Estoque_Gondola: r.stockGondola,
    Estoque_Deposito: r.stockDeposito,
    Estoque_Total_Dia: r.stockTotal,
    Data_Validade: r.expiryDate ? formatDateBR(r.expiryDate) : '-',
    Status_Shelf_Life: r.expiryLabel || '-',
  }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(sheetRows),
    'Estoque_ShelfLife_Dia'
  );
  const arrayBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([arrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

/**
 * Gera planilha Excel (.xlsx) da Pesquisa de Concorrência.
 */
export function buildCompetitorExcelBlob(visits: VisitExecution[]): Blob {
  const rows: Record<string, string | number>[] = [];

  for (const v of visits) {
    for (const c of v.competitorEntries || []) {
      rows.push({
        Data: formatDateBR(v.date),
        Hora: formatTimeBR(c.capturedAt),
        PDV: v.pdvName,
        Rede: v.pdvChain,
        Promotor: v.promoterName,
        EAN: c.ean,
        Produto: c.productName,
        Marca_Concorrente: c.brandOrCompetitor || '-',
        Preco_RS: Number(c.price.toFixed(2)),
        Tem_Ponto_Extra: c.hasExtraPoint ? 'Sim' : 'Não',
        Local_Ponto_Extra: c.extraPointLocation || '-',
        Possui_Foto_Execucao: c.photoDataUrl ? 'Sim' : 'Não',
      });
    }
  }

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(rows),
    'Pesquisa_Concorrencia'
  );
  const arrayBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([arrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

/**
 * Gera apresentação PowerPoint (.pptx) profissional com Capa e Fotos lado a lado em alta resolução
 * (incluindo fotos de execução da Concorrência).
 */
export async function buildPhotoBookPptxBlob(
  visits: VisitExecution[],
  filterSummary: string
): Promise<Blob> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';
  pptx.author = 'ACTION Trade Marketing';
  pptx.title = 'Book Fotográfico - ACTION';

  const logoDataUrl = await getBrandLogoCroppedDataUrl();

  const cover = pptx.addSlide();
  cover.background = { color: '0F172A' };

  cover.addShape(pptx.ShapeType.rect, {
    x: 0,
    y: 0,
    w: 0.35,
    h: 5.625,
    fill: { color: 'F97316' },
  });

  if (logoDataUrl) {
    cover.addImage({
      data: logoDataUrl,
      x: 0.9,
      y: 0.55,
      w: 1.25,
      h: 1.25,
    });
  }

  cover.addText('ACTION', {
    x: logoDataUrl ? 2.35 : 0.9,
    y: 1.0,
    w: 7,
    h: 0.6,
    fontSize: 24,
    bold: true,
    color: 'F97316',
  });

  cover.addText('Book Fotográfico - ACTION', {
    x: 0.9,
    y: 2.05,
    w: 8.5,
    h: 1.0,
    fontSize: 38,
    bold: true,
    color: 'FFFFFF',
  });

  cover.addText(
    `Relatório Operacional de Execução em Pontos de Venda\n${filterSummary}\nGerado em: ${new Date().toLocaleString('pt-BR')}`,
    {
      x: 0.9,
      y: 3.25,
      w: 8.5,
      h: 1.4,
      fontSize: 15,
      color: 'CBD5E1',
      lineSpacingMultiple: 1.35,
    }
  );

  for (const visit of visits) {
    const competitorPhotos = (visit.competitorEntries || [])
      .filter((c) => Boolean(c.photoDataUrl))
      .map((c) => ({
        category: `Concorrência - ${c.productName}`,
        label: `R$ ${c.price.toFixed(2).replace('.', ',')} · Ponto Extra: ${
          c.hasExtraPoint ? 'Sim' : 'Não'
        }`,
        dataUrl: c.photoDataUrl!,
        capturedAt: c.capturedAt,
      }));

    const allPhotos = [...visit.photos, ...competitorPhotos];
    if (allPhotos.length === 0) continue;

    for (let i = 0; i < allPhotos.length; i += 2) {
      const pair = allPhotos.slice(i, i + 2);
      const slide = pptx.addSlide();
      slide.background = { color: 'F8FAFC' };

      slide.addShape(pptx.ShapeType.rect, {
        x: 0,
        y: 0,
        w: 10,
        h: 0.85,
        fill: { color: '0F172A' },
      });

      slide.addShape(pptx.ShapeType.rect, {
        x: 0,
        y: 0.85,
        w: 10,
        h: 0.06,
        fill: { color: 'F97316' },
      });

      if (logoDataUrl) {
        slide.addImage({
          data: logoDataUrl,
          x: 9.05,
          y: 0.1,
          w: 0.65,
          h: 0.65,
        });
      }

      slide.addText(`${visit.pdvName} (${visit.pdvChain})`, {
        x: 0.4,
        y: 0.12,
        w: 8.4,
        h: 0.35,
        fontSize: 16,
        bold: true,
        color: 'FFFFFF',
      });

      slide.addText(
        `Promotor: ${visit.promoterName}  |  Data/Hora: ${formatDateTimeBR(
          visit.checkInAt || visit.lockedAt
        )}  |  Permanência: ${visit.durationMinutes ?? 0} min`,
        {
          x: 0.4,
          y: 0.48,
          w: 8.4,
          h: 0.28,
          fontSize: 10.5,
          color: 'CBD5E1',
        }
      );

      pair.forEach((photo, idx) => {
        const xPos = idx === 0 ? 0.4 : 5.1;
        const cardW = 4.5;

        slide.addShape(pptx.ShapeType.rect, {
          x: xPos,
          y: 1.15,
          w: cardW,
          h: 4.15,
          fill: { color: 'FFFFFF' },
          line: { color: 'E2E8F0', width: 1 },
        });

        slide.addText(photo.category || photo.label, {
          x: xPos + 0.15,
          y: 1.25,
          w: cardW - 0.3,
          h: 0.35,
          fontSize: 12,
          bold: true,
          color: '0F172A',
        });

        slide.addImage({
          data: photo.dataUrl,
          x: xPos + 0.15,
          y: 1.65,
          w: cardW - 0.3,
          h: 3.15,
          sizing: { type: 'contain', w: cardW - 0.3, h: 3.15 },
        });

        slide.addText(`Capturada em: ${formatDateTimeBR(photo.capturedAt)}`, {
          x: xPos + 0.15,
          y: 4.92,
          w: cardW - 0.3,
          h: 0.25,
          fontSize: 9.5,
          color: '64748B',
        });
      });
    }
  }

  const output = await pptx.write({ outputType: 'blob' });
  return output as Blob;
}

/**
 * Gera documento PDF corporativo (.pdf) da Sugestão de Pedido de Reposição,
 * incluindo tabela de produtos, totais e assinatura digital do Gerente da Loja.
 */
export function buildOrderSuggestionPdfBlob(visit: VisitExecution): Blob {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 14;
  const suggestion = visit.orderSuggestion;
  const items = suggestion?.items.filter((i) => i.suggestedQty > 0) || [];
  const allItems = items.length > 0 ? items : suggestion?.items || [];

  // Cabeçalho Corporativo
  doc.setFillColor(15, 23, 42); // #0F172A
  doc.rect(0, 0, pageW, 28, 'F');
  doc.setFillColor(249, 115, 22); // #F97316
  doc.rect(0, 28, pageW, 2, 'F');

  const pdfLogo = getCachedBrandLogoDataUrl();
  const titleX = pdfLogo ? margin + 23 : margin;
  if (pdfLogo) {
    doc.addImage(pdfLogo, 'PNG', margin, 4, 19, 19);
  }

  doc.setTextColor(249, 115, 22);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('ACTION', titleX, 11);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.text('Sugestão de Pedido de Reposição', titleX, 19);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225);
  doc.text(`Emitido em ${new Date().toLocaleString('pt-BR')}`, pageW - margin, 11, {
    align: 'right',
  });

  // Dados do PDV e Visita
  let y = 38;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(visit.pdvName, margin, y);

  y += 5.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Rede: ${visit.pdvChain}  |  CNPJ: ${visit.pdvCnpj}  |  Cidade/UF: ${visit.pdvCityState}`,
    margin,
    y
  );

  y += 5;
  doc.text(
    `Promotor: ${visit.promoterName}  |  Data da Visita: ${formatDateBR(visit.date)}${
      visit.supplierName ? `  |  Fornecedor: ${visit.supplierName}` : ''
    }`,
    margin,
    y
  );

  y += 8;

  // Cabeçalho da Tabela de Produtos
  const drawTableHeader = (posY: number) => {
    doc.setFillColor(241, 245, 249);
    doc.rect(margin, posY, pageW - margin * 2, 8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text('SKU / ERP', margin + 2, posY + 5.5);
    doc.text('Produto', margin + 30, posY + 5.5);
    doc.text('Un.', margin + 108, posY + 5.5);
    doc.text('Est. Atual', margin + 122, posY + 5.5);
    doc.text('Ideal', margin + 144, posY + 5.5);
    doc.text('Sugestão', margin + 162, posY + 5.5);
  };

  drawTableHeader(y);
  y += 10;

  let totalQty = 0;
  let totalValue = 0;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);

  if (allItems.length === 0) {
    doc.setTextColor(100, 116, 139);
    doc.text('Nenhum item incluído nesta sugestão de pedido.', margin + 2, y + 4);
    y += 12;
  } else {
    for (const item of allItems) {
      if (y > 240) {
        doc.addPage();
        y = 18;
        drawTableHeader(y);
        y += 10;
      }

      const productLines = doc.splitTextToSize(item.productName, 74);
      const codeHeight = item.erpCode ? 9.5 : 7;
      const rowHeight = Math.max(codeHeight, productLines.length * 4.2 + 2);

      doc.setTextColor(15, 23, 42);
      doc.setFontSize(8.5);
      doc.text(item.sku || '-', margin + 2, y + 4);
      if (item.erpCode) {
        doc.setFontSize(7);
        doc.setTextColor(100, 116, 139);
        doc.text(`ERP: ${item.erpCode}`, margin + 2, y + 7.8);
        doc.setFontSize(8.5);
        doc.setTextColor(15, 23, 42);
      }

      doc.text(productLines, margin + 30, y + 4);
      doc.text(item.unit || 'UN', margin + 108, y + 4);
      doc.text(String(item.collectedStock), margin + 127, y + 4);
      doc.text(String(item.idealStock), margin + 146, y + 4);

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(249, 115, 22);
      doc.text(String(item.suggestedQty), margin + 167, y + 4);
      doc.setFont('helvetica', 'normal');

      totalQty += item.suggestedQty;
      totalValue += item.suggestedQty * (item.unitPrice || 0);

      doc.setDrawColor(226, 232, 240);
      doc.line(margin, y + rowHeight, pageW - margin, y + rowHeight);
      y += rowHeight + 1.5;
    }
  }

  // Totais
  y += 4;
  if (y > 235) {
    doc.addPage();
    y = 20;
  }

  doc.setFillColor(248, 250, 252);
  doc.rect(margin, y, pageW - margin * 2, 14, 'F');
  doc.setDrawColor(203, 213, 225);
  doc.rect(margin, y, pageW - margin * 2, 14, 'S');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(`Total Sugerido: ${totalQty} unidade(s)/caixa(s)`, margin + 4, y + 8.5);
  if (totalValue > 0) {
    doc.text(
      `Valor Estimado: R$ ${totalValue.toFixed(2).replace('.', ',')}`,
      pageW - margin - 4,
      y + 8.5,
      { align: 'right' }
    );
  }
  y += 20;

  if (suggestion?.notes?.trim()) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('Observações da Reposição:', margin, y);
    y += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    const notesLines = doc.splitTextToSize(suggestion.notes.trim(), pageW - margin * 2);
    doc.text(notesLines, margin, y);
    y += notesLines.length * 4.5 + 6;
  }

  // Bloco de Assinatura do Gerente da Loja
  if (y > 235) {
    doc.addPage();
    y = 20;
  }

  doc.setDrawColor(203, 213, 225);
  doc.rect(margin, y, pageW - margin * 2, 42, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Validação e Assinatura do Gerente da Loja', margin + 4, y + 6.5);

  if (suggestion?.managerSignatureDataUrl) {
    try {
      doc.addImage(
        suggestion.managerSignatureDataUrl,
        'PNG',
        margin + 4,
        y + 9,
        75,
        22
      );
    } catch {
      // Fallback caso imagem seja inválida
    }
  } else {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(148, 163, 184);
    doc.text('(Sem assinatura digital registrada)', margin + 4, y + 20);
  }

  doc.setDrawColor(148, 163, 184);
  doc.line(margin + 4, y + 32, margin + 95, y + 32);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `Gerente: ${suggestion?.managerName || 'Não informado'}`,
    margin + 4,
    y + 37.5
  );
  if (suggestion?.signedAt) {
    doc.text(
      `Assinado em: ${formatDateTimeBR(suggestion.signedAt)}`,
      pageW - margin - 4,
      y + 37.5,
      { align: 'right' }
    );
  }

  return doc.output('blob');
}

export function triggerBrowserDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export interface WhatsAppShareResult {
  mode: 'shared_native' | 'downloaded';
  fileName: string;
  waUrl: string;
}

export async function shareFileViaWhatsApp(
  blob: Blob,
  fileName: string,
  summaryText: string
): Promise<WhatsAppShareResult> {
  const file = new File([blob], fileName, { type: blob.type });
  const waUrl = `https://wa.me/?text=${encodeURIComponent(
    `${summaryText}\n\n(Arquivo "${fileName}" baixado no dispositivo — anexe nesta conversa para concluir o envio.)`
  )}`;

  if (
    typeof navigator !== 'undefined' &&
    'share' in navigator &&
    'canShare' in navigator &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({
        title: fileName,
        text: summaryText,
        files: [file],
      });
      return { mode: 'shared_native', fileName, waUrl };
    } catch {
      // Fallback para download + link WhatsApp
    }
  }

  triggerBrowserDownload(blob, fileName);
  return { mode: 'downloaded', fileName, waUrl };
}
