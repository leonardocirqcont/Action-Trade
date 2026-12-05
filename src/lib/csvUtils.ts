import { triggerBrowserDownload } from '@/src/lib/exportUtils';

function escapeCsvCell(value: string | number | boolean, delimiter: string): string {
  const str = String(value ?? '');
  if (
    str.includes(delimiter) ||
    str.includes('"') ||
    str.includes('\n') ||
    str.includes('\r')
  ) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Gera e baixa um arquivo CSV padrão com BOM UTF-8 (compatível com Excel PT-BR)
 * contendo cabeçalhos e uma linha de exemplo preenchida.
 */
export function downloadCsvTemplate(
  fileName: string,
  headers: string[],
  exampleRows: Array<Array<string | number | boolean>>
): void {
  const delimiter = ';';
  const lines = [
    headers.map((h) => escapeCsvCell(h, delimiter)).join(delimiter),
    ...exampleRows.map((row) =>
      row.map((cell) => escapeCsvCell(cell, delimiter)).join(delimiter)
    ),
  ];

  const csvContent = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  triggerBrowserDownload(blob, fileName);
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        result.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
  }
  result.push(current.trim());
  return result;
}

/**
 * Lê e interpreta um arquivo CSV enviado pelo usuário, detectando automaticamente
 * delimitador ';' (Excel PT-BR) ou ',' (padrão internacional).
 */
export async function parseCsvFile(file: File): Promise<{
  headers: string[];
  rows: Record<string, string>[];
}> {
  const rawText = await file.text();
  const text = rawText.replace(/^\uFEFF/, '');
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) {
    return { headers: [], rows: [] };
  }

  const headerLine = lines[0];
  const semicolonCount = (headerLine.match(/;/g) || []).length;
  const commaCount = (headerLine.match(/,/g) || []).length;
  const delimiter = semicolonCount >= commaCount ? ';' : ',';

  const headers = splitCsvLine(headerLine, delimiter).map((h) =>
    h.trim().toLowerCase()
  );

  const rows: Record<string, string>[] = [];
  for (let i = 1; i < lines.length; i++) {
    const values = splitCsvLine(lines[i], delimiter);
    if (values.every((v) => v === '')) continue;
    const record: Record<string, string> = {};
    headers.forEach((h, idx) => {
      record[h] = (values[idx] ?? '').trim();
    });
    rows.push(record);
  }

  return { headers, rows };
}
