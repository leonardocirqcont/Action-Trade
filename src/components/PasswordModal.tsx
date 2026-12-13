import React, { useState } from 'react';
import {
  KeyRound,
  Lock,
  AlertCircle,
  CheckCircle2,
  X,
  Eye,
  EyeOff,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import type { UserProfile } from '@/src/types/action';

interface PasswordModalProps {
  open: boolean;
  user: UserProfile;
  mandatory?: boolean;
  onClose?: () => void;
  onLogout?: () => void;
  onSubmitPassword: (
    currentPassword: string,
    newPassword: string,
    skipCurrentCheck: boolean
  ) => Promise<void>;
}

export function PasswordModal({
  open,
  user,
  mandatory = false,
  onClose,
  onLogout,
  onSubmitPassword,
}: PasswordModalProps) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  if (!open) return null;

  const isFirstAccessOrReset = mandatory || Boolean(user.mustChangePassword);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!isFirstAccessOrReset && !currentPassword) {
      setError('Informe sua senha atual.');
      return;
    }
    const cleanNew = newPassword.trim();
    if (cleanNew.length < 5) {
      setError('A nova senha deve ter pelo menos 5 caracteres.');
      return;
    }
    if (cleanNew !== confirmPassword.trim()) {
      setError('A confirmação de senha não confere.');
      return;
    }
    if (!isFirstAccessOrReset && cleanNew === currentPassword) {
      setError('A nova senha deve ser diferente da senha atual.');
      return;
    }

    setSaving(true);
    try {
      await onSubmitPassword(
        currentPassword,
        cleanNew,
        isFirstAccessOrReset
      );
      setSuccess(true);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      if (!isFirstAccessOrReset && onClose) {
        setTimeout(() => {
          setSuccess(false);
          onClose();
        }, 900);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Não foi possível alterar a senha.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/75 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full overflow-hidden shadow-2xl border border-slate-200">
        <div className="bg-[#0F172A] text-white px-5 py-4 flex items-center justify-between border-b-2 border-[#F97316]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#F97316] flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4 text-white" />
            </div>
            <div>
              <h2 className="font-extrabold text-base leading-tight">
                {isFirstAccessOrReset
                  ? 'Crie sua Senha Pessoal'
                  : 'Alterar Senha de Acesso'}
              </h2>
              <p className="text-xs text-slate-300 mt-0.5 truncate">
                {user.name} ({user.login || user.cpf})
              </p>
            </div>
          </div>

          {!isFirstAccessOrReset && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300"
              aria-label="Fechar"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {isFirstAccessOrReset && (
            <div className="flex items-start gap-2.5 bg-amber-50 border border-amber-200 text-amber-900 p-3 rounded-xl text-xs font-medium leading-relaxed">
              <ShieldCheck className="w-4 h-4 text-[#F97316] shrink-0 mt-0.5" />
              <span>
                {user.role === 'promoter'
                  ? 'Primeiro acesso ou redefinição detectada. Por segurança, defina sua senha pessoal antes de iniciar os atendimentos.'
                  : 'Sua senha foi redefinida pelo Administrador. Defina uma nova senha pessoal para continuar.'}
              </span>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 text-xs font-bold text-[#EF4444] bg-red-50 border border-red-200 p-3 rounded-xl">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="flex items-center gap-2 text-xs font-bold text-[#10B981] bg-emerald-50 border border-emerald-200 p-3 rounded-xl">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Senha atualizada com sucesso!</span>
            </div>
          )}

          {!isFirstAccessOrReset && (
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Senha Atual *
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type={showPasswords ? 'text' : 'password'}
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Digite sua senha atual"
                  className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#F97316]"
                  required
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              Nova Senha (mínimo 5 caracteres) *
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type={showPasswords ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Crie sua nova senha"
                className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#F97316]"
                required
                minLength={5}
              />
              <button
                type="button"
                onClick={() => setShowPasswords((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
                aria-label="Mostrar ou ocultar senha"
              >
                {showPasswords ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              Confirmar Nova Senha *
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type={showPasswords ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repita a nova senha"
                className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#F97316]"
                required
                minLength={5}
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row justify-end gap-2 pt-2">
            {isFirstAccessOrReset && onLogout && (
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 min-h-[42px]"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sair</span>
              </button>
            )}
            {!isFirstAccessOrReset && onClose && (
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-bold text-slate-600 hover:bg-slate-50 min-h-[42px]"
              >
                Cancelar
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-60 text-white text-sm font-bold min-h-[42px]"
            >
              {saving ? 'Salvando...' : 'Salvar Nova Senha'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
