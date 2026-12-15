import React, { useState } from 'react';
import {
  Plus,
  Search,
  Edit2,
  Trash2,
  Building2,
  CheckCircle2,
  XCircle,
  AlertCircle,
} from 'lucide-react';
import { formatCNPJ, formatPhone, onlyDigits } from '@/src/lib/validators';
import {
  CsvImportExportBar,
  type CsvImportResult,
} from '@/src/components/admin/CsvImportExportBar';
import type { Supplier } from '@/src/types/action';

interface SupplierManagerProps {
  tenantId: string;
  suppliers: Supplier[];
  onSaveSupplier: (supplier: Supplier) => Promise<void>;
  onDeleteSupplier: (id: string) => Promise<void>;
}

export function SupplierManager({
  tenantId,
  suppliers,
  onSaveSupplier,
  onDeleteSupplier,
}: SupplierManagerProps) {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<Supplier | null>(null);

  const [form, setForm] = useState({
    name: '',
    legalName: '',
    cnpj: '',
    contactName: '',
    phone: '',
    email: '',
    category: '',
    active: true,
  });

  const openNew = () => {
    setEditing(null);
    setForm({
      name: '',
      legalName: '',
      cnpj: '',
      contactName: '',
      phone: '',
      email: '',
      category: '',
      active: true,
    });
    setModalOpen(true);
  };

  const openEdit = (s: Supplier) => {
    setEditing(s);
    setForm({
      name: s.name,
      legalName: s.legalName,
      cnpj: s.cnpj,
      contactName: s.contactName,
      phone: s.phone,
      email: s.email,
      category: s.category,
      active: s.active,
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveSupplier({
      id: editing?.id || `sup_${Date.now()}`,
      tenantId,
      name: form.name.trim(),
      legalName: form.legalName.trim() || form.name.trim(),
      cnpj: form.cnpj,
      contactName: form.contactName.trim(),
      phone: form.phone,
      email: form.email.trim(),
      category: form.category.trim() || 'Geral',
      active: form.active,
      createdAt: editing?.createdAt || new Date().toISOString(),
    });
    setModalOpen(false);
  };

  const handleImportCsv = async (
    rows: Record<string, string>[]
  ): Promise<CsvImportResult> => {
    let importedCount = 0;
    const errors: string[] = [];

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const name = r['nome_fantasia'] || r['nome'] || '';
      const cnpjRaw = r['cnpj'] || '';
      if (!name) {
        errors.push(`Linha ${i + 2}: nome_fantasia obrigatório.`);
        continue;
      }

      const cnpjFormatted = cnpjRaw ? formatCNPJ(cnpjRaw) : '';
      const existing = suppliers.find(
        (s) =>
          (onlyDigits(s.cnpj) &&
            onlyDigits(s.cnpj) === onlyDigits(cnpjRaw)) ||
          s.name.toLowerCase() === name.toLowerCase()
      );

      const ativoStr = (r['ativo'] || 'SIM').toUpperCase();
      const active =
        ativoStr === 'SIM' || ativoStr === 'TRUE' || ativoStr === '1';

      await onSaveSupplier({
        id: existing?.id || `sup_${Date.now()}_${i}`,
        tenantId,
        name: name.trim(),
        legalName: (r['razao_social'] || name).trim(),
        cnpj: cnpjFormatted,
        contactName: (r['contato'] || '').trim(),
        phone: r['telefone'] ? formatPhone(r['telefone']) : '',
        email: (r['email'] || '').trim(),
        category: (r['categoria'] || 'Geral').trim(),
        active,
        createdAt: existing?.createdAt || new Date().toISOString(),
      });
      importedCount++;
    }

    return { importedCount, errors };
  };

  const filtered = suppliers.filter(
    (s) =>
      s.name.toLowerCase().includes(search.toLowerCase()) ||
      s.category.toLowerCase().includes(search.toLowerCase()) ||
      onlyDigits(s.cnpj).includes(onlyDigits(search))
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#0F172A] tracking-tight">
            Cadastro de Fornecedores
          </h1>
          <p className="text-sm text-slate-500">
            Cadastre indústrias e fornecedores para personalizar pesquisas e pedidos
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white font-bold text-sm whitespace-nowrap min-h-[44px]"
        >
          <Plus className="w-4 h-4" />
          <span>Novo Fornecedor</span>
        </button>
      </div>

      <CsvImportExportBar
        entityLabel="Fornecedores"
        templateFileName="ACTION_Modelo_Fornecedores.csv"
        headers={[
          'nome_fantasia',
          'razao_social',
          'cnpj',
          'contato',
          'telefone',
          'email',
          'categoria',
          'ativo',
        ]}
        exampleRows={[
          [
            'Laticínios Campo Belo',
            'Campo Belo Laticínios Ltda',
            '33.444.555/0001-66',
            'Fernanda Lima',
            '(11) 98111-2233',
            'trade@campobelo.com.br',
            'Laticínios',
            'SIM',
          ],
        ]}
        onImportRows={handleImportCsv}
      />

      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar por fornecedor, CNPJ ou categoria..."
          className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#F97316] min-h-[44px]"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
          Nenhum fornecedor cadastrado.
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-500">
                <th className="py-3.5 px-4">Fornecedor</th>
                <th className="py-3.5 px-4">CNPJ</th>
                <th className="py-3.5 px-4">Categoria</th>
                <th className="py-3.5 px-4">Contato / WhatsApp</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50 transition-colors">
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-[#F97316] shrink-0" />
                      <div>
                        <div className="font-bold text-[#0F172A]">{s.name}</div>
                        <div className="text-xs text-slate-500">
                          {s.legalName}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs">{s.cnpj || '-'}</td>
                  <td className="py-3 px-4 text-slate-700">{s.category}</td>
                  <td className="py-3 px-4 text-xs text-slate-600">
                    <div className="font-semibold">{s.contactName || '-'}</div>
                    <div className="font-mono">{s.phone || s.email || '-'}</div>
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-md ${
                        s.active
                          ? 'bg-emerald-50 text-[#10B981] border border-emerald-200'
                          : 'bg-red-50 text-[#EF4444] border border-red-200'
                      }`}
                    >
                      {s.active ? (
                        <CheckCircle2 className="w-3 h-3" />
                      ) : (
                        <XCircle className="w-3 h-3" />
                      )}
                      {s.active ? 'Ativo' : 'Inativo'}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => openEdit(s)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold hover:bg-slate-100 mr-1.5"
                    >
                      <Edit2 className="w-3.5 h-3.5" /> Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteConfirm(s)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-[#EF4444] text-xs font-bold hover:bg-red-50"
                      aria-label="Excluir fornecedor"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-2xl border border-slate-200"
          >
            <h2 className="text-lg font-extrabold text-[#0F172A]">
              {editing ? 'Editar Fornecedor' : 'Cadastrar Fornecedor'}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Nome Fantasia *
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Razão Social
                </label>
                <input
                  type="text"
                  value={form.legalName}
                  onChange={(e) =>
                    setForm({ ...form, legalName: e.target.value })
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  CNPJ *
                </label>
                <input
                  type="text"
                  required
                  maxLength={18}
                  value={form.cnpj}
                  onChange={(e) =>
                    setForm({ ...form, cnpj: formatCNPJ(e.target.value) })
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Categoria / Segmento
                </label>
                <input
                  type="text"
                  value={form.category}
                  onChange={(e) =>
                    setForm({ ...form, category: e.target.value })
                  }
                  placeholder="Ex: Bebidas, Limpeza"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Contato / Responsável
                </label>
                <input
                  type="text"
                  value={form.contactName}
                  onChange={(e) =>
                    setForm({ ...form, contactName: e.target.value })
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Telefone / WhatsApp
                </label>
                <input
                  type="text"
                  value={form.phone}
                  onChange={(e) =>
                    setForm({ ...form, phone: formatPhone(e.target.value) })
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                E-mail Comercial
              </label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={form.active}
                onChange={(e) =>
                  setForm({ ...form, active: e.target.checked })
                }
                className="w-4 h-4 accent-[#10B981]"
              />
              Fornecedor ativo
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-bold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-sm font-bold"
              >
                Salvar Fornecedor
              </button>
            </div>
          </form>
        </div>
      )}

      {deleteConfirm && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex items-center gap-2.5 text-[#EF4444]">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <h3 className="font-extrabold text-base text-[#0F172A]">
                Excluir Fornecedor?
              </h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Deseja excluir o fornecedor{' '}
              <strong className="text-[#0F172A]">{deleteConfirm.name}</strong>?
              Produtos e pesquisas vinculados ficarão sem fornecedor associado.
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
                  await onDeleteSupplier(target.id);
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
