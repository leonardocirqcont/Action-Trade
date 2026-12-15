import React, { useEffect, useState } from 'react';
import {
  Plus,
  ArrowUp,
  ArrowDown,
  Trash2,
  Calendar,
  Store,
  AlertCircle,
  Edit2,
} from 'lucide-react';
import { formatDateBR, getTodayISO, onlyDigits } from '@/src/lib/validators';
import {
  CsvImportExportBar,
  type CsvImportResult,
} from '@/src/components/admin/CsvImportExportBar';
import type {
  PDV,
  RoutePlan,
  RouteStop,
  SurveyTemplate,
  UserProfile,
} from '@/src/types/action';

interface RouteManagerProps {
  tenantId: string;
  routes: RoutePlan[];
  promoters: UserProfile[];
  pdvs: PDV[];
  surveys: SurveyTemplate[];
  onSaveRoute: (route: RoutePlan) => Promise<void>;
  onDeleteRoute: (id: string) => Promise<void>;
}

export function RouteManager({
  tenantId,
  routes,
  promoters,
  pdvs,
  surveys,
  onSaveRoute,
  onDeleteRoute,
}: RouteManagerProps) {
  const [editingRoute, setEditingRoute] = useState<RoutePlan | null>(null);
  const [promoterId, setPromoterId] = useState(promoters[0]?.id || '');
  const [date, setDate] = useState(getTodayISO());
  const [selectedStops, setSelectedStops] = useState<RouteStop[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<RoutePlan | null>(null);

  useEffect(() => {
    if (!promoterId && promoters.length > 0) {
      setPromoterId(promoters[0].id);
    }
  }, [promoters, promoterId]);

  const startEditRoute = (route: RoutePlan) => {
    setEditingRoute(route);
    setPromoterId(route.promoterId);
    setDate(route.date);
    setSelectedStops(
      route.stops.slice().sort((a, b) => a.order - b.order)
    );
    setFormError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const cancelEditRoute = () => {
    setEditingRoute(null);
    setSelectedStops([]);
    setDate(getTodayISO());
    setFormError(null);
  };

  const addStop = (pdvId: string) => {
    if (selectedStops.some((s) => s.pdvId === pdvId)) return;
    const defaultSurvey = surveys[0]?.id ? [surveys[0].id] : [];
    setSelectedStops((prev) => [
      ...prev,
      { pdvId, order: prev.length + 1, surveyTemplateIds: defaultSurvey },
    ]);
    setFormError(null);
  };

  const moveStop = (index: number, direction: -1 | 1) => {
    const nextIdx = index + direction;
    if (nextIdx < 0 || nextIdx >= selectedStops.length) return;
    const copy = [...selectedStops];
    const temp = copy[index];
    copy[index] = copy[nextIdx];
    copy[nextIdx] = temp;
    setSelectedStops(copy.map((s, idx) => ({ ...s, order: idx + 1 })));
  };

  const removeStop = (pdvId: string) => {
    setSelectedStops((prev) =>
      prev
        .filter((s) => s.pdvId !== pdvId)
        .map((s, idx) => ({ ...s, order: idx + 1 }))
    );
  };

  const updateStopSurvey = (pdvId: string, surveyId: string) => {
    setSelectedStops((prev) =>
      prev.map((s) =>
        s.pdvId === pdvId ? { ...s, surveyTemplateIds: [surveyId] } : s
      )
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoterId) {
      setFormError('Selecione um promotor para o roteiro.');
      return;
    }
    if (selectedStops.length === 0) {
      setFormError('Adicione ao menos 1 PDV ao roteiro sequencial.');
      return;
    }
    setFormError(null);
    await onSaveRoute({
      id: editingRoute?.id || `route_${Date.now()}`,
      tenantId,
      promoterId,
      date,
      stops: selectedStops.map((s, idx) => ({ ...s, order: idx + 1 })),
      createdAt: editingRoute?.createdAt || new Date().toISOString(),
    });
    setEditingRoute(null);
    setSelectedStops([]);
  };

  const handleImportCsv = async (
    rows: Record<string, string>[]
  ): Promise<CsvImportResult> => {
    let importedCount = 0;
    const errors: string[] = [];
    const grouped = new Map<
      string,
      { promoterId: string; date: string; stops: RouteStop[] }
    >();

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const promCpf = onlyDigits(r['promoter_cpf'] || r['cpf_promotor'] || '');
      const routeDate = (r['data'] || getTodayISO()).trim();
      const pdvRef = (r['pdv_cnpj_ou_nome'] || r['pdv'] || '').trim();
      const orderNum = Number(r['ordem'] || 1) || 1;
      const surveyRef = (r['pesquisa_titulo'] || '').trim();

      const prom = promoters.find((p) => p.cpf === promCpf);
      if (!prom) {
        errors.push(`Linha ${i + 2}: Promotor CPF "${r['promoter_cpf'] || ''}" não encontrado.`);
        continue;
      }

      const pdv = pdvs.find(
        (p) =>
          (onlyDigits(pdvRef) && onlyDigits(p.cnpj) === onlyDigits(pdvRef)) ||
          p.fantasyName.toLowerCase() === pdvRef.toLowerCase()
      );
      if (!pdv) {
        errors.push(`Linha ${i + 2}: PDV "${pdvRef}" não encontrado.`);
        continue;
      }

      const matchedSurvey =
        surveys.find(
          (s) => s.title.toLowerCase() === surveyRef.toLowerCase()
        ) || surveys[0];

      const key = `${prom.id}__${routeDate}`;
      const existingGroup = grouped.get(key) || {
        promoterId: prom.id,
        date: routeDate,
        stops: [],
      };
      if (!existingGroup.stops.some((s) => s.pdvId === pdv.id)) {
        existingGroup.stops.push({
          pdvId: pdv.id,
          order: orderNum,
          surveyTemplateIds: matchedSurvey ? [matchedSurvey.id] : [],
        });
      }
      grouped.set(key, existingGroup);
    }

    for (const [key, grp] of grouped.entries()) {
      const sortedStops = grp.stops
        .sort((a, b) => a.order - b.order)
        .map((s, idx) => ({ ...s, order: idx + 1 }));
      await onSaveRoute({
        id: `route_csv_${key}_${Date.now()}`,
        tenantId,
        promoterId: grp.promoterId,
        date: grp.date,
        stops: sortedStops,
        createdAt: new Date().toISOString(),
      });
      importedCount++;
    }

    return { importedCount, errors };
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#0F172A] tracking-tight">
          Cadastro de Roteiros
        </h1>
        <p className="text-sm text-slate-500">
          Defina a agenda de visitas por promotor e a ordem sequencial de atendimento
        </p>
      </div>

      <CsvImportExportBar
        entityLabel="Roteiros"
        templateFileName="ACTION_Modelo_Roteiros.csv"
        headers={[
          'promoter_cpf',
          'data',
          'pdv_cnpj_ou_nome',
          'ordem',
          'pesquisa_titulo',
        ]}
        exampleRows={[
          [
            promoters[0]?.cpf || '98765432100',
            getTodayISO(),
            pdvs[0]?.fantasyName || 'Supermercado Horizonte - Centro',
            1,
            surveys[0]?.title || 'Auditoria Padrão Bebidas Serra Sul',
          ],
          [
            promoters[0]?.cpf || '98765432100',
            getTodayISO(),
            pdvs[1]?.fantasyName || 'Atacadão Paulista - Marginal',
            2,
            surveys[0]?.title || 'Auditoria Padrão Bebidas Serra Sul',
          ],
        ]}
        onImportRows={handleImportCsv}
      />

      {/* Construtor de Roteiro */}
      <form
        onSubmit={handleSave}
        className="bg-white rounded-2xl border border-slate-200 p-5 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-base text-[#0F172A]">
            {editingRoute
              ? 'Editar Roteiro Sequencial'
              : 'Montar Novo Roteiro Sequencial'}
          </h2>
          {editingRoute && (
            <button
              type="button"
              onClick={cancelEditRoute}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
            >
              Cancelar Edição
            </button>
          )}
        </div>

        {formError && (
          <div className="flex items-center gap-2 text-xs font-bold text-[#EF4444] bg-red-50 border border-red-200 p-3 rounded-xl">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              Promotor *
            </label>
            <select
              value={promoterId}
              onChange={(e) => setPromoterId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white min-h-[44px]"
            >
              <option value="">Selecione o promotor...</option>
              {promoters.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.region}){!p.active ? ' [Inativo]' : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              Data da Visita *
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white font-mono min-h-[44px]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Lista de PDVs disponíveis */}
          <div className="border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="text-xs font-bold text-slate-600">
              1. Escolha os PDVs cadastrados
            </div>
            <div className="max-h-64 overflow-y-auto space-y-2">
              {pdvs.map((pdv) => {
                const added = selectedStops.some((s) => s.pdvId === pdv.id);
                return (
                  <div
                    key={pdv.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-100"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#0F172A] truncate">
                        {pdv.fantasyName}
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {pdv.chain} · {pdv.city}/{pdv.state}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={added}
                      onClick={() => addStop(pdv.id)}
                      className="px-3 py-1.5 rounded-lg bg-[#0F172A] text-white text-xs font-bold disabled:opacity-40 inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {added ? 'Incluído' : 'Adicionar'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Ordem sequencial */}
          <div className="border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="text-xs font-bold text-slate-600">
              2. Sequência de Atendimento &amp; Pesquisa Vinculada
            </div>
            {selectedStops.length === 0 ? (
              <div className="text-sm text-slate-400 py-10 text-center">
                Adicione PDVs ao lado para definir a ordem (Loja 1, Loja 2...).
              </div>
            ) : (
              <div className="space-y-2.5">
                {selectedStops.map((stop, idx) => {
                  const pdv = pdvs.find((p) => p.id === stop.pdvId);
                  return (
                    <div
                      key={stop.pdvId}
                      className="p-3 rounded-xl bg-orange-50/50 border border-orange-200 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-6 h-6 rounded-full bg-[#F97316] text-white text-xs font-extrabold flex items-center justify-center shrink-0 tabular-nums">
                            {stop.order}
                          </span>
                          <span className="font-bold text-sm text-[#0F172A] truncate">
                            {pdv?.fantasyName}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => moveStop(idx, -1)}
                            className="p-1.5 rounded bg-white border border-slate-200 hover:bg-slate-100"
                            aria-label="Mover para cima"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveStop(idx, 1)}
                            className="p-1.5 rounded bg-white border border-slate-200 hover:bg-slate-100"
                            aria-label="Mover para baixo"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeStop(stop.pdvId)}
                            className="p-1.5 rounded bg-white border border-red-200 text-[#EF4444] hover:bg-red-50"
                            aria-label="Remover loja"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <select
                        value={stop.surveyTemplateIds[0] || ''}
                        onChange={(e) =>
                          updateStopSurvey(stop.pdvId, e.target.value)
                        }
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                      >
                        {surveys.map((s) => (
                          <option key={s.id} value={s.id}>
                            Pesquisa: {s.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2">
          {editingRoute && (
            <button
              type="button"
              onClick={cancelEditRoute}
              className="px-5 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-bold text-sm min-h-[44px]"
            >
              Cancelar
            </button>
          )}
          <button
            type="submit"
            className="px-6 py-2.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white font-bold text-sm min-h-[44px]"
          >
            {editingRoute
              ? 'Atualizar Roteiro'
              : 'Salvar Roteiro Programado'}
          </button>
        </div>
      </form>

      {/* Roteiros Cadastrados */}
      <div className="space-y-3">
        <h2 className="font-bold text-base text-[#0F172A] tabular-nums">
          Roteiros Programados ({routes.length})
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {routes.map((route) => {
            const prom = promoters.find((p) => p.id === route.promoterId);
            return (
              <div
                key={route.id}
                className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#F97316] font-mono">
                      <Calendar className="w-3.5 h-3.5" />
                      <span>{formatDateBR(route.date)}</span>
                    </div>
                    <h3 className="font-bold text-base text-[#0F172A] mt-0.5">
                      {prom?.name || 'Promotor'}
                    </h3>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => startEditRoute(route)}
                      className="p-2 rounded-lg text-[#0F172A] hover:bg-slate-100"
                      aria-label="Editar roteiro"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteConfirm(route)}
                      className="p-2 rounded-lg text-[#EF4444] hover:bg-red-50"
                      aria-label="Excluir roteiro"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  {route.stops
                    .slice()
                    .sort((a, b) => a.order - b.order)
                    .map((s) => {
                      const pdv = pdvs.find((p) => p.id === s.pdvId);
                      return (
                        <div
                          key={s.pdvId}
                          className="flex items-center gap-2 text-xs bg-slate-50 px-3 py-2 rounded-lg border border-slate-100"
                        >
                          <span className="font-extrabold font-mono text-[#0F172A]">
                            #{s.order}
                          </span>
                          <Store className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="font-semibold text-slate-700 truncate">
                            {pdv?.fantasyName || s.pdvId}
                          </span>
                        </div>
                      );
                    })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {deleteConfirm && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex items-center gap-2.5 text-[#EF4444]">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <h3 className="font-extrabold text-base text-[#0F172A]">
                Excluir Roteiro?
              </h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Deseja excluir o roteiro de{' '}
              <strong className="text-[#0F172A]">
                {formatDateBR(deleteConfirm.date)}
              </strong>{' '}
              com {deleteConfirm.stops.length} loja(s)?
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteConfirm(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = deleteConfirm;
                  setDeleteConfirm(null);
                  await onDeleteRoute(target.id);
                }}
                className="px-4 py-2 rounded-xl bg-[#EF4444] hover:bg-red-600 text-white text-xs font-bold"
              >
                Confirmar Exclusão
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
