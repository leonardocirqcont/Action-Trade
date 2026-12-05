import * as XLSX from 'xlsx';
import PptxGenJS from 'pptxgenjs';
import { jsPDF } from 'jspdf';
import {
  formatDateBR,
  formatDateTimeBR,
  formatTimeBR,
} from '@/src/lib/validators';
import type { VisitExecution } from '@/src/types/action';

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
      Qtd_Fotos: v.photos.length,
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
 * Gera apresentação PowerPoint (.pptx) profissional com Capa e Fotos lado a lado em alta resolução.
 */
export async function buildPhotoBookPptxBlob(
  visits: VisitExecution[],
  filterSummary: string
): Promise<Blob> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';
  pptx.author = 'ACTION Trade Marketing';
  pptx.title = 'Book Fotográfico - ACTION';

  const cover = pptx.addSlide();
  cover.background = { color: '0F172A' };

  cover.addShape(pptx.ShapeType.rect, {
    x: 0,
    y: 0,
    w: 0.35,
    h: 5.625,
    fill: { color: 'F97316' },
  });

  cover.addText('ACTION', {
    x: 0.9,
    y: 1.2,
    w: 8,
    h: 0.6,
    fontSize: 22,
    bold: true,
    color: 'F97316',
  });

  cover.addText('Book Fotográfico - ACTION', {
    x: 0.9,
    y: 1.85,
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
      y: 3.1,
      w: 8.5,
      h: 1.4,
      fontSize: 15,
      color: 'CBD5E1',
      lineSpacingMultiple: 1.35,
    }
  );

  for (const visit of visits) {
    if (visit.photos.length === 0) continue;

    for (let i = 0; i < visit.photos.length; i += 2) {
      const pair = visit.photos.slice(i, i + 2);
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

      slide.addText(`${visit.pdvName} (${visit.pdvChain})`, {
        x: 0.4,
        y: 0.12,
        w: 6.5,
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
          w: 9.2,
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

  doc.setTextColor(249, 115, 22);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('ACTION', margin, 11);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.text('Sugestão de Pedido de Reposição', margin, 19);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225);
  doc.text(`Emitido em ${new Date().toLocaleString('pt-BR')}`, pageW - margin, 19, {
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
