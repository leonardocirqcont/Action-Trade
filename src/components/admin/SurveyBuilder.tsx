import React, { useState } from 'react';
import {
  Plus,
  Trash2,
  ClipboardList,
  Camera,
  AlertCircle,
  Building2,
  Tags,
  Edit2,
} from 'lucide-react';
import { onlyDigits } from '@/src/lib/validators';
import {
  CsvImportExportBar,
  type CsvImportResult,
} from '@/src/components/admin/CsvImportExportBar';
import type {
  PDV,
  Supplier,
  SurveyField,
  SurveyFieldType,
  SurveyTemplate,
} from '@/src/types/action';

interface SurveyBuilderProps {
  tenantId: string;
  surveys: SurveyTemplate[];
  pdvs: PDV[];
  suppliers: Supplier[];
  onSaveSurvey: (survey: SurveyTemplate) => Promise<void>;
  onDeleteSurvey: (id: string) => Promise<void>;
}

const FIELD_TYPE_LABELS: Record<SurveyFieldType, string> = {
  number: 'Quantidade Numérica (Estoque / Frente)',
  expiry_date: 'Data de Validade (com Alerta)',
  boolean: 'Sim / Não',
  multiple_choice: 'Múltipla Escolha',
  text: 'Texto Livre / Observações',
  photo: 'Captura / Upload de Foto',
};

export function SurveyBuilder({
  tenantId,
  surveys,
  pdvs,
  suppliers,
  onSaveSurvey,
  onDeleteSurvey,
}: SurveyBuilderProps) {
  const [editingSurvey, setEditingSurvey] = useState<SurveyTemplate | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [supplierId, setSupplierId] = useState(suppliers[0]?.id || '');
  const [surveyCategory, setSurveyCategory] = useState<'standard' | 'competitor'>('standard');
  const [linkedPdvIds, setLinkedPdvIds] = useState<string[]>([]);
  const [fields, setFields] = useState<SurveyField[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [filterSupplierId, setFilterSupplierId] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState<SurveyTemplate | null>(null);

  const [newLabel, setNewLabel] = useState('');
  const [newType, setNewType] = useState<SurveyFieldType>('number');
  const [newRequired, setNewRequired] = useState(true);
  const [newOptions, setNewOptions] = useState('Sim, Não');
  const [newPhotoCategory, setNewPhotoCategory] = useState('Fachada do PDV');

  const addField = () => {
    if (!newLabel.trim()) {
      setFormError('Digite a pergunta ou rótulo antes de inserir o campo.');
      return;
    }
    setFormError(null);
    const field: SurveyField = {
      id: `fld_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      label: newLabel.trim(),
      type: newType,
      required: newRequired,
      options:
        newType === 'multiple_choice'
          ? newOptions
              .split(',')
              .map((o) => o.trim())
              .filter(Boolean)
          : undefined,
      photoCategory:
        newType === 'photo'
          ? newPhotoCategory.trim() || newLabel.trim()
          : undefined,
    };
    setFields((prev) => [...prev, field]);
    setNewLabel('');
  };

  const togglePdv = (pdvId: string) => {
    setLinkedPdvIds((prev) =>
      prev.includes(pdvId) ? prev.filter((id) => id !== pdvId) : [...prev, pdvId]
    );
  };

  const applyCompetitorPreset = () => {
    setSurveyCategory('competitor');
    if (!title.trim()) {
      setTitle('Pesquisa de Concorrência no PDV');
    }
    if (!description.trim()) {
      setDescription(
        'Ler código de barras do produto, informar preço, ponto extra e tirar foto da execução em loja.'
      );
    }
    setFormError(null);
  };

  const startEditSurvey = (s: SurveyTemplate) => {
    setEditingSurvey(s);
    setTitle(s.title);
    setDescription(s.description);
    setSupplierId(s.supplierId || '');
    setSurveyCategory(s.surveyCategory || 'standard');
    setLinkedPdvIds(s.linkedPdvIds || []);
    setFields(s.fields || []);
    setFormError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const resetSurveyForm = () => {
    setEditingSurvey(null);
    setTitle('');
    setDescription('');
    setSurveyCategory('standard');
    setLinkedPdvIds([]);
    setFields([]);
    setFormError(null);
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !title.trim() ||
      (surveyCategory !== 'competitor' && fields.length === 0)
    ) {
      setFormError(
        'Informe um título e adicione ao menos 1 campo ao modelo de pesquisa (ou selecione Pesquisa de Concorrência).'
      );
      return;
    }
    setFormError(null);
    const selectedSup = suppliers.find((s) => s.id === supplierId);
    await onSaveSurvey({
      id: editingSurvey?.id || `survey_${Date.now()}`,
      tenantId,
      supplierId: selectedSup?.id,
      supplierName: selectedSup?.name,
      surveyCategory,
      enableBarcodeProductScan: true,
      title: title.trim(),
      description: description.trim(),
      linkedPdvIds,
      fields,
      createdAt: editingSurvey?.createdAt || new Date().toISOString(),
    });
    resetSurveyForm();
  };

  const handleImportCsv = async (
    rows: Record<string, string>[]
  ): Promise<CsvImportResult> => {
    let importedCount = 0;
    const errors: string[] = [];
    const grouped = new Map<
      string,
      {
        title: string;
        description: string;
        supplier?: Supplier;
        category: 'standard' | 'competitor';
        fields: SurveyField[];
      }
    >();

    const validTypes: SurveyFieldType[] = [
      'number',
      'expiry_date',
      'boolean',
      'multiple_choice',
      'text',
      'photo',
    ];

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const surveyTitle = (r['titulo_pesquisa'] || '').trim();
      const label = (r['pergunta_rotulo'] || '').trim();
      const rawType = (r['tipo_campo'] || 'text').trim() as SurveyFieldType;

      if (!surveyTitle || !label) {
        errors.push(
          `Linha ${i + 2}: titulo_pesquisa e pergunta_rotulo são obrigatórios.`
        );
        continue;
      }

      const fieldType: SurveyFieldType = validTypes.includes(rawType)
        ? rawType
        : 'text';
      const supRef = (r['fornecedor_cnpj_ou_nome'] || '').trim();
      const matchedSup = suppliers.find(
        (s) =>
          (onlyDigits(supRef) && onlyDigits(s.cnpj) === onlyDigits(supRef)) ||
          s.name.toLowerCase() === supRef.toLowerCase()
      );

      const reqStr = (r['obrigatorio'] || 'SIM').toUpperCase();
      const required = reqStr === 'SIM' || reqStr === 'TRUE' || reqStr === '1';
      const extra = (r['opcoes_ou_categoria'] || '').trim();

      const rawCategory = (r['tipo_categoria'] || '').trim().toLowerCase();
      const importedCategory: 'standard' | 'competitor' =
        rawCategory === 'concorrencia' || rawCategory === 'competitor'
          ? 'competitor'
          : 'standard';

      const key = surveyTitle.toLowerCase();
      const group = grouped.get(key) || {
        title: surveyTitle,
        description: (r['descricao'] || '').trim(),
        supplier: matchedSup,
        category: importedCategory,
        fields: [] as SurveyField[],
      };

      group.fields.push({
        id: `fld_csv_${Date.now()}_${i}`,
        label,
        type: fieldType,
        required,
        options:
          fieldType === 'multiple_choice'
            ? extra
                .split('|')
                .map((o) => o.trim())
                .filter(Boolean)
            : undefined,
        photoCategory:
          fieldType === 'photo' ? extra || label : undefined,
      });

      grouped.set(key, group);
    }

    for (const grp of grouped.values()) {
      await onSaveSurvey({
        id: `survey_csv_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        tenantId,
        supplierId: grp.supplier?.id,
        supplierName: grp.supplier?.name,
        surveyCategory: grp.category || 'standard',
        enableBarcodeProductScan: true,
        title: grp.title,
        description: grp.description,
        linkedPdvIds: pdvs.map((p) => p.id),
        fields: grp.fields,
        createdAt: new Date().toISOString(),
      });
      importedCount++;
    }

    return { importedCount, errors };
  };

  const displayedSurveys = filterSupplierId
    ? surveys.filter((s) => s.supplierId === filterSupplierId)
    : surveys;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#0F172A] tracking-tight">
          Construtor de Pesquisas
        </h1>
        <p className="text-sm text-slate-500">
          Crie formulários dinâmicos personalizados por fornecedor com estoque,
          validade, perguntas e fotos obrigatórias
        </p>
      </div>

      <CsvImportExportBar
        entityLabel="Pesquisas"
        templateFileName="ACTION_Modelo_Pesquisas.csv"
        headers={[
          'titulo_pesquisa',
          'fornecedor_cnpj_ou_nome',
          'descricao',
          'pergunta_rotulo',
          'tipo_campo',
          'obrigatorio',
          'opcoes_ou_categoria',
          'tipo_categoria',
        ]}
        exampleRows={[
          [
            'Auditoria Laticínios Campo Belo',
            suppliers[0]?.name || 'Bebidas Serra Sul',
            'Checklist refrigerados e ponto extra',
            'Estoque na geladeira (unidades)',
            'number',
            'SIM',
            '',
            'standard',
          ],
          [
            'Auditoria Laticínios Campo Belo',
            suppliers[0]?.name || 'Bebidas Serra Sul',
            'Checklist refrigerados e ponto extra',
            'Foto da Geladeira Organizada',
            'photo',
            'SIM',
            'Gôndola Depois',
            'standard',
          ],
        ]}
        onImportRows={handleImportCsv}
      />

      <form
        onSubmit={handleSaveTemplate}
        className="bg-white rounded-2xl border border-slate-200 p-5 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-bold text-base text-[#0F172A]">
            {editingSurvey
              ? 'Editar Modelo de Pesquisa'
              : 'Novo Modelo de Pesquisa Personalizada'}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            {editingSurvey && (
              <button
                type="button"
                onClick={resetSurveyForm}
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                Cancelar Edição
              </button>
            )}
            <button
              type="button"
              onClick={applyCompetitorPreset}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
            >
              <Tags className="w-3.5 h-3.5 text-[#F97316]" />
              <span>Carregar Modelo: Pesquisa de Concorrência</span>
            </button>
          </div>
        </div>

        {formError && (
          <div className="flex items-center gap-2 text-xs font-bold text-[#EF4444] bg-red-50 border border-red-200 p-3 rounded-xl">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              Modo / Tipo de Pesquisa
            </label>
            <select
              value={surveyCategory}
              onChange={(e) =>
                setSurveyCategory(e.target.value as 'standard' | 'competitor')
              }
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white min-h-[44px]"
            >
              <option value="standard">Padrão (Loja, Estoque e Código de Barras)</option>
              <option value="competitor">Pesquisa de Concorrência (EAN + Preço + Ponto Extra + Foto)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              Fornecedor Personalizado
            </label>
            <select
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white min-h-[44px]"
            >
              <option value="">Pesquisa Geral (Sem fornecedor específico)</option>
              {suppliers.map((sup) => (
                <option key={sup.id} value={sup.id}>
                  {sup.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              Título da Pesquisa *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: Auditoria Linha Bebidas"
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm min-h-[44px]"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              Descrição / Orientação ao Promotor
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex: Verificar ponto extra e validade"
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm min-h-[44px]"
            />
          </div>
        </div>

        {/* Vincular a PDVs */}
        <div>
          <span className="block text-xs font-bold text-slate-600 mb-2">
            Vincular a PDVs específicos (opcional):
          </span>
          <div className="flex flex-wrap gap-2">
            {pdvs.map((pdv) => {
              const selected = linkedPdvIds.includes(pdv.id);
              return (
                <button
                  key={pdv.id}
                  type="button"
                  onClick={() => togglePdv(pdv.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                    selected
                      ? 'bg-[#0F172A] text-white border-[#0F172A]'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {pdv.fantasyName}
                </button>
              );
            })}
          </div>
        </div>

        {/* Adicionar Campo */}
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
          <div className="text-xs font-bold text-slate-700">
            Adicionar Campo ao Formulário
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              type="text"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="Pergunta / Rótulo do campo"
              className="px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
            />
            <select
              value={newType}
              onChange={(e) => setNewType(e.target.value as SurveyFieldType)}
              className="px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
            >
              {Object.entries(FIELD_TYPE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newRequired}
                  onChange={(e) => setNewRequired(e.target.checked)}
                  className="w-4 h-4 accent-[#F97316]"
                />
                Obrigatório
              </label>
              <button
                type="button"
                onClick={addField}
                className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-[#0F172A] text-white text-xs font-bold whitespace-nowrap min-h-[40px]"
              >
                <Plus className="w-4 h-4" /> Inserir
              </button>
            </div>
          </div>

          {newType === 'multiple_choice' && (
            <input
              type="text"
              value={newOptions}
              onChange={(e) => setNewOptions(e.target.value)}
              placeholder="Opções separadas por vírgula (ex: Ótimo, Bom, Regular)"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
            />
          )}

          {newType === 'photo' && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-600">
                Categoria da Foto:
              </span>
              {[
                'Fachada do PDV',
                'Gôndola Antes',
                'Gôndola Depois',
                'Ponto Extra',
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setNewPhotoCategory(preset)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    newPhotoCategory === preset
                      ? 'bg-[#F97316] text-white border-[#F97316]'
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  {preset}
                </button>
              ))}
              <input
                type="text"
                value={newPhotoCategory}
                onChange={(e) => setNewPhotoCategory(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
              />
            </div>
          )}
        </div>

        {/* Prévia dos Campos */}
        {fields.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-bold text-slate-500 tabular-nums">
              Campos Configurados ({fields.length})
            </div>
            {fields.map((f, idx) => (
              <div
                key={f.id}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm"
              >
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="text-xs font-mono font-bold text-slate-400">
                    #{idx + 1}
                  </span>
                  <span className="font-bold text-[#0F172A]">{f.label}</span>
                  <span className="text-xs text-slate-500">
                    · {FIELD_TYPE_LABELS[f.type]} ·{' '}
                    <strong
                      className={
                        f.required ? 'text-[#F97316]' : 'text-slate-500'
                      }
                    >
                      {f.required ? 'Obrigatório' : 'Opcional'}
                    </strong>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setFields((prev) => prev.filter((item) => item.id !== f.id))
                  }
                  className="text-[#EF4444] p-1.5 hover:bg-red-50 rounded-lg shrink-0"
                  aria-label="Remover campo"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="flex justify-end gap-2">
          {editingSurvey && (
            <button
              type="button"
              onClick={resetSurveyForm}
              className="px-5 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-bold text-sm min-h-[44px]"
            >
              Cancelar
            </button>
          )}
          <button
            type="submit"
            className="px-6 py-2.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white font-bold text-sm min-h-[44px]"
          >
            {editingSurvey
              ? 'Atualizar Modelo de Pesquisa'
              : 'Salvar Modelo de Pesquisa'}
          </button>
        </div>
      </form>

      {/* Filtro por Fornecedor + Modelos Salvos */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-bold text-base text-[#0F172A] tabular-nums">
          Pesquisas Cadastradas ({displayedSurveys.length})
        </h2>
        <select
          value={filterSupplierId}
          onChange={(e) => setFilterSupplierId(e.target.value)}
          className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold"
        >
          <option value="">Todos os Fornecedores</option>
          {suppliers.map((sup) => (
            <option key={sup.id} value={sup.id}>
              {sup.name}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {displayedSurveys.map((s) => (
          <div
            key={s.id}
            className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <ClipboardList className="w-5 h-5 text-[#F97316] shrink-0 mt-0.5" />
                <div>
                  <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                    {s.surveyCategory === 'competitor' && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded bg-orange-50 text-[#F97316] border border-orange-200">
                        <Tags className="w-3 h-3" />
                        <span>Concorrência</span>
                      </span>
                    )}
                    {s.supplierName && (
                      <div className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0F172A]">
                        <Building2 className="w-3 h-3 text-[#F97316]" />
                        <span>Fornecedor: {s.supplierName}</span>
                      </div>
                    )}
                  </div>
                  <h3 className="font-bold text-base text-[#0F172A]">
                    {s.title}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {s.description}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => startEditSurvey(s)}
                  className="p-1.5 rounded-lg text-[#0F172A] hover:bg-slate-100"
                  aria-label="Editar modelo de pesquisa"
                >
                  <Edit2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteConfirm(s)}
                  className="p-1.5 rounded-lg text-[#EF4444] hover:bg-red-50"
                  aria-label="Excluir modelo de pesquisa"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="divide-y divide-slate-100 border-t border-slate-100 pt-2">
              {s.surveyCategory === 'competitor' && (
                <div className="py-1.5 text-xs font-semibold text-[#0F172A]">
                  Fluxo Concorrência: Código de Barras + Preço + Ponto Extra + Foto de Execução
                </div>
              )}
              {s.fields.map((f) => (
                <div
                  key={f.id}
                  className="py-1.5 flex items-center justify-between gap-2 text-xs text-slate-700"
                >
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    {f.type === 'photo' && (
                      <Camera className="w-3.5 h-3.5 text-[#F97316] shrink-0" />
                    )}
                    <span>{f.label}</span>
                  </span>
                  <span
                    className={`font-semibold shrink-0 ${
                      f.required ? 'text-[#F97316]' : 'text-slate-400'
                    }`}
                  >
                    {f.required ? 'Obrigatório' : 'Opcional'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {deleteConfirm && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex items-center gap-2.5 text-[#EF4444]">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <h3 className="font-extrabold text-base text-[#0F172A]">
                Excluir Pesquisa?
              </h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Deseja excluir o modelo{' '}
              <strong className="text-[#0F172A]">{deleteConfirm.title}</strong>?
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
                  await onDeleteSurvey(target.id);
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
