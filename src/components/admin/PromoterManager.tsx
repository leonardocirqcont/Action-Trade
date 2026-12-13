import React, { useState } from 'react';
import { Plus, Search, Edit2, UserCheck, UserX } from 'lucide-react';
import {
  formatCPF,
  formatPhone,
  isValidCPF,
  onlyDigits,
} from '@/src/lib/validators';
import {
  CsvImportExportBar,
  type CsvImportResult,
} from '@/src/components/admin/CsvImportExportBar';
import type { UserProfile } from '@/src/types/action';

interface PromoterManagerProps {
  tenantId: string;
  promoters: UserProfile[];
  onSavePromoter: (user: UserProfile) => Promise<void>;
}

export function PromoterManager({
  tenantId,
  promoters,
  onSavePromoter,
}: PromoterManagerProps) {
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<UserProfile | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [name, setName] = useState('');
  const [cpf, setCpf] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [region, setRegion] = useState('');
  const [active, setActive] = useState(true);
  const [mustChangePassword, setMustChangePassword] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const openNew = () => {
    setEditing(null);
    setName('');
    setCpf('');
    setPassword('123456');
    setPhone('');
    setRegion('');
    setActive(true);
    setMustChangePassword(true);
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (p: UserProfile) => {
    setEditing(p);
    setName(p.name);
    setCpf(formatCPF(p.cpf));
    setPassword(p.password);
    setPhone(p.phone);
    setRegion(p.region);
    setActive(p.active);
    setMustChangePassword(Boolean(p.mustChangePassword));
    setError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawCpf = onlyDigits(cpf);
    if (!name.trim()) return setError('Informe o nome completo.');
    if (!isValidCPF(rawCpf)) return setError('CPF inválido matematicamente.');
    if (!password.trim()) return setError('Informe uma senha inicial.');

    const duplicate = promoters.find(
      (p) => p.cpf === rawCpf && p.id !== editing?.id
    );
    if (duplicate) return setError('Já existe um promotor com este CPF.');

    await onSavePromoter({
      id: editing?.id || `prom_${Date.now()}`,
      tenantId,
      role: 'promoter',
      name: name.trim(),
      cpf: rawCpf,
      login: rawCpf,
      password,
      mustChangePassword,
      passwordChangedAt: editing?.passwordChangedAt,
      phone,
      region: region.trim() || 'Geral',
      active,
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
      const nome = (r['nome'] || r['nome_completo'] || '').trim();
      const rawCpf = onlyDigits(r['cpf'] || '');
      const senha = (r['senha'] || '123456').trim();

      if (!nome) {
        errors.push(`Linha ${i + 2}: coluna "nome" obrigatória.`);
        continue;
      }
      if (!isValidCPF(rawCpf)) {
        errors.push(`Linha ${i + 2}: CPF "${r['cpf'] || ''}" inválido.`);
        continue;
      }

      const existing = promoters.find((p) => p.cpf === rawCpf);
      const ativoStr = (r['ativo'] || 'SIM').toUpperCase();
      const isActive =
        ativoStr === 'SIM' || ativoStr === 'TRUE' || ativoStr === '1';

      await onSavePromoter({
        id: existing?.id || `prom_${Date.now()}_${i}`,
        tenantId,
        role: 'promoter',
        name: nome,
        cpf: rawCpf,
        login: rawCpf,
        password: senha,
        mustChangePassword: existing ? Boolean(existing.mustChangePassword) : true,
        passwordChangedAt: existing?.passwordChangedAt,
        phone: r['telefone'] ? formatPhone(r['telefone']) : '',
        region: (r['regiao'] || 'Geral').trim(),
        active: isActive,
        createdAt: existing?.createdAt || new Date().toISOString(),
      });
      importedCount++;
    }

    return { importedCount, errors };
  };

  const filtered = promoters.filter(
    (p) =>
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.cpf.includes(onlyDigits(search)) ||
      p.region.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#0F172A] tracking-tight">
            Gestão de Promotores
          </h1>
          <p className="text-sm text-slate-500">
            Cadastre e controle o acesso da equipe de merchandising em campo
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white font-bold text-sm whitespace-nowrap min-h-[44px]"
        >
          <Plus className="w-4 h-4" />
          <span>Novo Promotor</span>
        </button>
      </div>

      <CsvImportExportBar
        entityLabel="Promotores"
        templateFileName="ACTION_Modelo_Promotores.csv"
        headers={['nome', 'cpf', 'senha', 'telefone', 'regiao', 'ativo']}
        exampleRows={[
          [
            'Mariana Souza',
            '123.456.789-09',
            '123456',
            '(11) 98765-4321',
            'Zona Oeste SP',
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
          placeholder="Buscar por nome, CPF ou região..."
          className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#F97316] min-h-[44px]"
        />
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-500">
              <th className="py-3.5 px-4">Nome Completo</th>
              <th className="py-3.5 px-4">CPF (Login)</th>
              <th className="py-3.5 px-4">WhatsApp</th>
              <th className="py-3.5 px-4">Região / Equipe</th>
              <th className="py-3.5 px-4">Status</th>
              <th className="py-3.5 px-4 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-10 text-center text-slate-500">
                  Nenhum promotor encontrado. Clique em &quot;Novo Promotor&quot;
                  para cadastrar.
                </td>
              </tr>
            ) : (
              filtered.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50 transition-colors">
                  <td className="py-3 px-4 font-bold text-[#0F172A]">
                    {p.name}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs">
                    {formatCPF(p.cpf)}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-600">
                    {p.phone || '-'}
                  </td>
                  <td className="py-3 px-4 text-slate-600">{p.region}</td>
                  <td className="py-3 px-4">
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-md ${
                        p.active
                          ? 'bg-emerald-50 text-[#10B981] border border-emerald-200'
                          : 'bg-red-50 text-[#EF4444] border border-red-200'
                      }`}
                    >
                      {p.active ? (
                        <UserCheck className="w-3 h-3" />
                      ) : (
                        <UserX className="w-3 h-3" />
                      )}
                      {p.active ? 'Ativo' : 'Inativo'}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => openEdit(p)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold hover:bg-slate-100 whitespace-nowrap"
                    >
                      <Edit2 className="w-3.5 h-3.5" /> Editar
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200"
          >
            <h2 className="text-lg font-extrabold text-[#0F172A]">
              {editing ? 'Editar Promotor' : 'Cadastrar Promotor'}
            </h2>
            {error && (
              <div className="text-xs font-bold text-[#EF4444] bg-red-50 border border-red-200 p-2.5 rounded-lg">
                {error}
              </div>
            )}
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Nome Completo *
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  CPF (Login) *
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={cpf}
                  onChange={(e) => setCpf(formatCPF(e.target.value))}
                  maxLength={14}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-mono"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Senha Inicial *
                </label>
                <input
                  type="text"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                  required
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Telefone / WhatsApp
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(formatPhone(e.target.value))}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Região / Equipe
                </label>
                <input
                  type="text"
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
            </div>
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#10B981]"
                />
                Promotor ativo para acesso em campo
              </label>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={mustChangePassword}
                  onChange={(e) => setMustChangePassword(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#F97316]"
                />
                Exigir criação de senha pessoal no 1º acesso
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-bold min-h-[40px]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-sm font-bold min-h-[40px]"
              >
                Salvar Promotor
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
