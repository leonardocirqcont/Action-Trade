import React, { useRef, useState } from 'react';
import { Download, Upload, CheckCircle2, AlertCircle } from 'lucide-react';
import { downloadCsvTemplate, parseCsvFile } from '@/src/lib/csvUtils';

export interface CsvImportResult {
  importedCount: number;
  errors: string[];
}

interface CsvImportExportBarProps {
  entityLabel: string;
  templateFileName: string;
  headers: string[];
  exampleRows: Array<Array<string | number | boolean>>;
  onImportRows: (rows: Record<string, string>[]) => Promise<CsvImportResult>;
}

export function CsvImportExportBar({
  entityLabel,
  templateFileName,
  headers,
  exampleRows,
  onImportRows,
}: CsvImportExportBarProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<CsvImportResult | null>(null);

  const handleExportTemplate = () => {
    downloadCsvTemplate(templateFileName, headers, exampleRows);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    setResult(null);
    try {
      const parsed = await parseCsvFile(file);
      if (parsed.rows.length === 0) {
        setResult({
          importedCount: 0,
          errors: ['O arquivo CSV está vazio ou não possui linhas de dados.'],
        });
      } else {
        const res = await onImportRows(parsed.rows);
        setResult(res);
      }
    } catch {
      setResult({
        importedCount: 0,
        errors: ['Erro ao ler o arquivo CSV. Verifique o formato UTF-8.'],
      });
    } finally {
      setImporting(false);
      if (inputRef.current) {
        inputRef.current.value = '';
      }
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-600">
          <span className="font-bold text-[#0F172A]">
            Carga em Lote ({entityLabel}):
          </span>{' '}
          Baixe o modelo padrão, preencha no Excel e importe o CSV para
          cadastrar automaticamente.
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportTemplate}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-[#0F172A] text-xs font-bold whitespace-nowrap min-h-[38px]"
          >
            <Download className="w-3.5 h-3.5 text-[#0F172A]" />
            <span>Exportar CSV Padrão</span>
          </button>

          <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0F172A] hover:bg-slate-800 text-white text-xs font-bold cursor-pointer whitespace-nowrap min-h-[38px]">
            <Upload className="w-3.5 h-3.5 text-[#F97316]" />
            <span>{importing ? 'Importando...' : 'Importar CSV'}</span>
            <input
              ref={inputRef}
              type="file"
              accept=".csv,text/csv"
              disabled={importing}
              onChange={handleFileChange}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {result && (
        <div
          className={`rounded-xl px-3.5 py-2.5 text-xs border space-y-1 ${
            result.importedCount > 0 && result.errors.length === 0
              ? 'bg-emerald-50 border-emerald-200 text-[#10B981]'
              : result.importedCount > 0
              ? 'bg-amber-50 border-amber-200 text-amber-800'
              : 'bg-red-50 border-red-200 text-[#EF4444]'
          }`}
        >
          <div className="flex items-center gap-1.5 font-bold">
            {result.importedCount > 0 ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>
              {result.importedCount} registro(s) importado(s) com sucesso.
            </span>
          </div>
          {result.errors.length > 0 && (
            <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
              {result.errors.slice(0, 5).map((err, i) => (
                <li key={i}>{err}</li>
              ))}
              {result.errors.length > 5 && (
                <li>E mais {result.errors.length - 5} aviso(s).</li>
              )}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
