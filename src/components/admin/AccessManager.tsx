import React, { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Edit2,
  KeyRound,
  Shield,
  Briefcase,
  UserCog,
  Users,
  CheckCircle2,
  UserX,
  Trash2,
  AlertCircle,
  X,
} from 'lucide-react';
import {
  formatCPF,
  formatPhone,
  isValidCPF,
  normalizeLoginKey,
  onlyDigits,
} from '@/src/lib/validators';
import { MASTER_ADMIN_LOGIN } from '@/src/config/constants';
import type { UserProfile, UserRole } from '@/src/types/action';

interface AccessManagerProps {
  tenantId: string;
  currentUserId: string;
  users: UserProfile[];
  onSaveUser: (user: UserProfile) => Promise<void>;
  onResetPassword: (targetUserId: string, tempPassword: string) => Promise<void>;
  onDeleteUser: (id: string) => Promise<void>;
}

const ROLE_META: Record<
  UserRole,
  {
    label: string;
    badgeClass: string;
    summary: string;
    icon: typeof Shield;
  }
> = {
  admin: {
    label: 'Administrador',
    badgeClass: 'bg-slate-900 text-white border border-slate-900',
    summary: 'Acesso total, gestão de acessos e relatórios',
    icon: Shield,
  },
  commercial: {
    label: 'Comercial',
    badgeClass: 'bg-orange-50 text-[#F97316] border border-orange-200',
    summary: 'Cadastros, roteiros, pesquisas e relatórios comerciais',
    icon: Briefcase,
  },
  hr: {
    label: 'RH',
    badgeClass: 'bg-blue-50 text-blue-700 border border-blue-200',
    summary: 'Relatórios de escala 5x2, horas trabalhadas e ponto',
    icon: UserCog,
  },
  promoter: {
    label: 'Promotor',
    badgeClass: 'bg-emerald-50 text-[#10B981] border border-emerald-200',
    summary: 'Aplicativo de campo / roteiros e pesquisas em PDV',
    icon: Users,
  },
};

export function AccessManager({
  tenantId,
  currentUserId,
  users,
  onSaveUser,
  onResetPassword,
  onDeleteUser,
}: AccessManagerProps) {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [feedback, setFeedback] = useState<string | null>(null);

  // Modal de criação/edição de acesso
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<UserProfile | null>(null);
  const [role, setRole] = useState<UserRole>('commercial');
  const [name, setName] = useState('');
  const [loginOrCpf, setLoginOrCpf] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [region, setRegion] = useState('');
  const [active, setActive] = useState(true);
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Modal de reset de senha
  const [resetTarget, setResetTarget] = useState<UserProfile | null>(null);
  const [tempPassword, setTempPassword] = useState('123456');
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);

  // Confirmação de exclusão
  const [confirmDeleteUser, setConfirmDeleteUser] =
    useState<UserProfile | null>(null);

  const isMasterAdmin = (u: UserProfile) =>
    u.id === `user_admin_${tenantId}` ||
    normalizeLoginKey(u.login || u.cpf) ===
      normalizeLoginKey(MASTER_ADMIN_LOGIN);

  const counts = useMemo(() => {
    return {
      total: users.length,
      admin: users.filter((u) => u.role === 'admin').length,
      commercial: users.filter((u) => u.role === 'commercial').length,
      hr: users.filter((u) => u.role === 'hr').length,
      promoter: users.filter((u) => u.role === 'promoter').length,
    };
  }, [users]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const qDigits = onlyDigits(search);
    return users
      .filter((u) => {
        if (roleFilter !== 'all' && u.role !== roleFilter) return false;
        if (!q) return true;
        return (
          u.name.toLowerCase().includes(q) ||
          (u.login || u.cpf).toLowerCase().includes(q) ||
          (qDigits.length > 0 && u.cpf.includes(qDigits)) ||
          u.region.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const order: Record<UserRole, number> = {
          admin: 0,
          commercial: 1,
          hr: 2,
          promoter: 3,
        };
        const cmp = order[a.role] - order[b.role];
        return cmp !== 0 ? cmp : a.name.localeCompare(b.name);
      });
  }, [users, roleFilter, search]);

  const openNew = () => {
    setEditing(null);
    setRole('commercial');
    setName('');
    setLoginOrCpf('');
    setPassword('');
    setPhone('');
    setRegion('Comercial / Cadastros');
    setActive(true);
    setMustChangePassword(true);
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (u: UserProfile) => {
    setEditing(u);
    setRole(u.role);
    setName(u.name);
    setLoginOrCpf(
      u.role === 'promoter' ? formatCPF(u.cpf) : u.login || u.cpf
    );
    setPassword(u.password);
    setPhone(u.phone);
    setRegion(u.region);
    setActive(u.active);
    setMustChangePassword(Boolean(u.mustChangePassword));
    setFormError(null);
    setModalOpen(true);
  };

  const handleRoleChange = (nextRole: UserRole) => {
    setRole(nextRole);
    setFormError(null);
    if (!editing) {
      if (nextRole === 'promoter') {
        setLoginOrCpf(formatCPF(loginOrCpf));
        setRegion('Campo');
        setMustChangePassword(true);
      } else if (nextRole === 'commercial') {
        setRegion('Comercial / Cadastros');
      } else if (nextRole === 'hr') {
        setRegion('Recursos Humanos / Jornada');
      } else {
        setRegion('Matriz / Gestão');
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!name.trim()) {
      setFormError('Informe o nome completo ou identificação do acesso.');
      return;
    }

    let finalCpfOrLogin = loginOrCpf.trim();
    if (role === 'promoter') {
      const digits = onlyDigits(loginOrCpf);
      if (!isValidCPF(digits)) {
        setFormError('Promotores em campo devem utilizar um CPF válido.');
        return;
      }
      finalCpfOrLogin = digits;
    } else {
      if (finalCpfOrLogin.length < 2) {
        setFormError('Informe um login de acesso com pelo menos 2 caracteres.');
        return;
      }
    }

    if (!password.trim() || password.trim().length < 4) {
      setFormError('Informe uma senha inicial com ao menos 4 caracteres.');
      return;
    }

    const duplicate = users.find((u) => {
      if (editing && u.id === editing.id) return false;
      if (role === 'promoter') {
        return u.cpf === finalCpfOrLogin;
      }
      return (
        normalizeLoginKey(u.login || u.cpf) ===
        normalizeLoginKey(finalCpfOrLogin)
      );
    });

    if (duplicate) {
      setFormError(
        `Já existe um acesso cadastrado com o identificador "${finalCpfOrLogin}".`
      );
      return;
    }

    setSaving(true);
    try {
      await onSaveUser({
        id:
          editing?.id ||
          `user_${role}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        tenantId,
        role,
        name: name.trim(),
        cpf: finalCpfOrLogin,
        login: finalCpfOrLogin,
        password: password.trim(),
        mustChangePassword,
        passwordChangedAt: editing?.passwordChangedAt,
        phone: phone.trim(),
        region: region.trim() || ROLE_META[role].label,
        active,
        createdAt: editing?.createdAt || new Date().toISOString(),
      });
      setModalOpen(false);
      setFeedback(
        editing
          ? `Acesso "${name.trim()}" atualizado com sucesso.`
          : `Novo acesso "${name.trim()}" criado com sucesso.`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResetError(null);
    if (tempPassword.trim().length < 4) {
      setResetError('A senha temporária deve ter pelo menos 4 caracteres.');
      return;
    }
    setResetting(true);
    try {
      await onResetPassword(resetTarget.id, tempPassword.trim());
      setFeedback(
        `Senha de "${resetTarget.name}" resetada para "${tempPassword.trim()}". No próximo login, será solicitada a criação de nova senha pessoal.`
      );
      setResetTarget(null);
    } catch (err) {
      setResetError(
        err instanceof Error ? err.message : 'Falha ao resetar senha.'
      );
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#0F172A] tracking-tight">
            Gestão de Acessos e Permissões
          </h1>
          <p className="text-sm text-slate-500">
            Crie, edite, ative ou redefina senhas de Administradores, Comercial,
            RH e Promotores
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white font-bold text-sm whitespace-nowrap min-h-[44px]"
        >
          <Plus className="w-4 h-4" />
          <span>Novo Acesso</span>
        </button>
      </div>

      {/* Cards Resumo de Perfis */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setRoleFilter('all')}
          className={`text-left p-4 rounded-2xl border transition ${
            roleFilter === 'all'
              ? 'bg-[#0F172A] text-white border-[#0F172A]'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div
            className={`text-xs font-bold ${
              roleFilter === 'all' ? 'text-slate-300' : 'text-slate-500'
            }`}
          >
            Total de Acessos
          </div>
          <div className="text-2xl font-extrabold font-mono mt-1 tabular-nums">
            {counts.total}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setRoleFilter('commercial')}
          className={`text-left p-4 rounded-2xl border transition ${
            roleFilter === 'commercial'
              ? 'bg-[#0F172A] text-white border-[#0F172A]'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div
            className={`text-xs font-bold ${
              roleFilter === 'commercial' ? 'text-orange-300' : 'text-[#F97316]'
            }`}
          >
            Comercial
          </div>
          <div className="text-2xl font-extrabold font-mono mt-1 tabular-nums">
            {counts.commercial}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setRoleFilter('hr')}
          className={`text-left p-4 rounded-2xl border transition ${
            roleFilter === 'hr'
              ? 'bg-[#0F172A] text-white border-[#0F172A]'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div
            className={`text-xs font-bold ${
              roleFilter === 'hr' ? 'text-blue-300' : 'text-blue-700'
            }`}
          >
            Recursos Humanos (RH)
          </div>
          <div className="text-2xl font-extrabold font-mono mt-1 tabular-nums">
            {counts.hr}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setRoleFilter('promoter')}
          className={`text-left p-4 rounded-2xl border transition ${
            roleFilter === 'promoter'
              ? 'bg-[#0F172A] text-white border-[#0F172A]'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div
            className={`text-xs font-bold ${
              roleFilter === 'promoter' ? 'text-emerald-300' : 'text-[#10B981]'
            }`}
          >
            Promotores (Campo)
          </div>
          <div className="text-2xl font-extrabold font-mono mt-1 tabular-nums">
            {counts.promoter}
          </div>
        </button>
      </div>

      {feedback && (
        <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#10B981] bg-emerald-50 border border-emerald-200 px-4 py-3 rounded-xl">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedback}</span>
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-emerald-700 hover:text-emerald-900"
            aria-label="Fechar aviso"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filtros */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome, login, CPF ou setor..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#F97316] min-h-[44px]"
          />
        </div>
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value as 'all' | UserRole)}
          className="px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-sm font-semibold min-h-[44px]"
        >
          <option value="all">Todos os Perfis</option>
          <option value="admin">Administrador</option>
          <option value="commercial">Comercial</option>
          <option value="hr">RH</option>
          <option value="promoter">Promotor</option>
        </select>
      </div>

      {/* Tabela de Acessos */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-500">
              <th className="py-3.5 px-4">Usuário</th>
              <th className="py-3.5 px-4">Perfil</th>
              <th className="py-3.5 px-4">Login / CPF</th>
              <th className="py-3.5 px-4">Senha / Troca</th>
              <th className="py-3.5 px-4">Status</th>
              <th className="py-3.5 px-4 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-10 text-center text-slate-400">
                  Nenhum acesso encontrado para os filtros aplicados.
                </td>
              </tr>
            ) : (
              filtered.map((u) => {
                const meta = ROLE_META[u.role];
                const RoleIcon = meta.icon;
                const master = isMasterAdmin(u);
                const isSelf = u.id === currentUserId;
                return (
                  <tr key={u.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-bold text-[#0F172A] flex items-center gap-1.5">
                        <span>{u.name}</span>
                        {isSelf && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                            Você
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500">{u.region}</div>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-md ${meta.badgeClass}`}
                      >
                        <RoleIcon className="w-3 h-3" />
                        <span>{meta.label}</span>
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs font-bold text-[#0F172A]">
                      {u.role === 'promoter'
                        ? formatCPF(u.cpf)
                        : u.login || u.cpf}
                    </td>
                    <td className="py-3 px-4">
                      {u.mustChangePassword ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                          Troca obrigatória no login
                        </span>
                      ) : (
                        <span className="text-xs text-slate-500 font-medium">
                          {u.passwordChangedAt
                            ? 'Senha personalizada'
                            : 'Senha ativa'}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-md ${
                          u.active
                            ? 'bg-emerald-50 text-[#10B981] border border-emerald-200'
                            : 'bg-red-50 text-[#EF4444] border border-red-200'
                        }`}
                      >
                        {u.active ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : (
                          <UserX className="w-3 h-3" />
                        )}
                        {u.active ? 'Ativo' : 'Inativo'}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setResetTarget(u);
                            setTempPassword('123456');
                            setResetError(null);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-bold whitespace-nowrap"
                          title="Resetar senha para recuperação de acesso"
                        >
                          <KeyRound className="w-3.5 h-3.5 text-[#F97316]" />
                          <span>Resetar Senha</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(u)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-bold hover:bg-slate-100 whitespace-nowrap"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                          <span>Editar</span>
                        </button>
                        {!master && !isSelf && (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteUser(u)}
                            className="p-1.5 rounded-lg border border-red-200 text-[#EF4444] hover:bg-red-50"
                            title="Remover acesso"
                            aria-label={`Remover ${u.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Modal Criar / Editar Acesso */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-slate-200 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-[#0F172A]">
                {editing ? 'Editar Acesso' : 'Criar Novo Acesso'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-400"
                aria-label="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="flex items-start gap-2 text-xs font-bold text-[#EF4444] bg-red-50 border border-red-200 p-2.5 rounded-lg">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5">
                Perfil de Permissão *
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(['commercial', 'hr', 'promoter', 'admin'] as UserRole[]).map(
                  (r) => {
                    const meta = ROLE_META[r];
                    const Icon = meta.icon;
                    const disabledRole =
                      Boolean(editing && isMasterAdmin(editing) && r !== 'admin');
                    const selected = role === r;
                    return (
                      <button
                        key={r}
                        type="button"
                        disabled={disabledRole}
                        onClick={() => handleRoleChange(r)}
                        className={`p-2.5 rounded-xl border text-left transition disabled:opacity-50 ${
                          selected
                            ? 'border-[#F97316] bg-orange-50/60 ring-1 ring-[#F97316]'
                            : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 font-bold text-xs text-[#0F172A]">
                          <Icon className="w-3.5 h-3.5 text-[#F97316]" />
                          <span>{meta.label}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                          {meta.summary}
                        </div>
                      </button>
                    );
                  }
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Nome / Identificação *
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: Analista Comercial, Gestor RH..."
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {role === 'promoter' ? 'CPF (Login) *' : 'Usuário de Login *'}
                </label>
                <input
                  type="text"
                  value={loginOrCpf}
                  onChange={(e) =>
                    setLoginOrCpf(
                      role === 'promoter'
                        ? formatCPF(e.target.value)
                        : e.target.value
                    )
                  }
                  maxLength={role === 'promoter' ? 14 : 40}
                  placeholder={
                    role === 'promoter' ? '000.000.000-00' : 'Ex: comercial2'
                  }
                  disabled={Boolean(editing && isMasterAdmin(editing))}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-mono disabled:bg-slate-100"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Senha de Acesso *
                </label>
                <input
                  type="text"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 4 caracteres"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                  Área / Região
                </label>
                <input
                  type="text"
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={active}
                  disabled={Boolean(editing && isMasterAdmin(editing))}
                  onChange={(e) => setActive(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#10B981]"
                />
                <span>Acesso ativo no sistema</span>
              </label>

              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={mustChangePassword}
                  onChange={(e) => setMustChangePassword(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#F97316]"
                />
                <span>
                  Exigir criação de nova senha pessoal no próximo acesso
                </span>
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
                disabled={saving}
                className="px-5 py-2.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-60 text-white text-sm font-bold min-h-[40px]"
              >
                {saving ? 'Salvando...' : 'Salvar Acesso'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Resetar Senha */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmReset}
            className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-[#F97316]" />
                <h2 className="text-lg font-extrabold text-[#0F172A]">
                  Resetar Senha de Acesso
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-400"
                aria-label="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="text-xs bg-slate-50 border border-slate-200 p-3 rounded-xl space-y-1">
              <div>
                <span className="text-slate-500">Usuário:</span>{' '}
                <strong className="text-[#0F172A]">{resetTarget.name}</strong>
              </div>
              <div>
                <span className="text-slate-500">Login / CPF:</span>{' '}
                <strong className="font-mono text-[#0F172A]">
                  {resetTarget.role === 'promoter'
                    ? formatCPF(resetTarget.cpf)
                    : resetTarget.login || resetTarget.cpf}
                </strong>
              </div>
            </div>

            {resetError && (
              <div className="text-xs font-bold text-[#EF4444] bg-red-50 border border-red-200 p-2.5 rounded-lg">
                {resetError}
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Nova Senha Provisória *
              </label>
              <input
                type="text"
                value={tempPassword}
                onChange={(e) => setTempPassword(e.target.value)}
                placeholder="Ex: action2027"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-mono font-bold"
                required
                minLength={4}
              />
              <p className="text-[11px] text-slate-500 mt-1.5 leading-relaxed">
                Após o reset, o usuário entrará com esta senha provisória e
                deverá criar sua senha pessoal obrigatoriamente.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-bold min-h-[40px]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={resetting}
                className="px-5 py-2.5 rounded-xl bg-[#0F172A] hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-bold min-h-[40px]"
              >
                {resetting ? 'Resetando...' : 'Confirmar Reset'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Confirmar Remoção */}
      {confirmDeleteUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-2xl border border-slate-200">
            <h3 className="text-base font-extrabold text-[#0F172A]">
              Remover acesso?
            </h3>
            <p className="text-sm text-slate-600">
              Tem certeza que deseja excluir o acesso de{' '}
              <strong>{confirmDeleteUser.name}</strong>? Essa ação impede o
              login deste usuário imediatamente.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteUser(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-bold"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  const id = confirmDeleteUser.id;
                  setConfirmDeleteUser(null);
                  await onDeleteUser(id);
                  setFeedback('Acesso removido com sucesso.');
                }}
                className="px-4 py-2 rounded-xl bg-[#EF4444] hover:bg-red-600 text-white text-sm font-bold"
              >
                Excluir Acesso
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
