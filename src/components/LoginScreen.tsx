import React, { useState } from 'react';
import {
  ShieldCheck,
  Lock,
  UserCheck,
  AlertCircle,
  Wifi,
  WifiOff,
  CheckCircle2,
  Server,
} from 'lucide-react';
import {
  MASTER_ADMIN_CPF,
  MASTER_ADMIN_DEFAULT_PASS,
} from '@/src/config/constants';
import { getConfiguredServerUrl } from '@/src/lib/db';
import { formatCPF, isValidCPF, onlyDigits } from '@/src/lib/validators';
import { PWAInstallButton } from '@/src/components/PWAInstallButton';
import { ServerConfigModal } from '@/src/components/ServerConfigModal';

interface LoginScreenProps {
  isOnline: boolean;
  onLogin: (cpf: string, password: string) => Promise<void>;
}

export function LoginScreen({ isOnline, onLogin }: LoginScreenProps) {
  const [cpf, setCpf] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [serverModalOpen, setServerModalOpen] = useState(false);
  const [serverUrlLabel, setServerUrlLabel] = useState(() =>
    getConfiguredServerUrl()
  );

  const rawCpf = onlyDigits(cpf);
  const cpfValid = rawCpf.length === 11 && isValidCPF(rawCpf);

  const handleCpfChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setCpf(formatCPF(e.target.value));
    if (error) setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cpfValid) {
      setError('Informe um CPF matematicamente válido.');
      return;
    }
    if (!password.trim()) {
      setError('Informe sua senha de acesso.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await onLogin(rawCpf, password);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'CPF ou senha inválidos.'
      );
    } finally {
      setLoading(false);
    }
  };

  const fillDemoAdmin = () => {
    setCpf(formatCPF(MASTER_ADMIN_CPF));
    setPassword(MASTER_ADMIN_DEFAULT_PASS);
    setError(null);
  };

  const fillDemoPromoter = () => {
    setCpf('987.654.321-00');
    setPassword('123456');
    setError(null);
  };

  return (
    <div className="min-h-screen bg-[#0F172A] flex flex-col justify-center items-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl overflow-hidden border border-slate-200">
        {/* Cabeçalho da Marca */}
        <div className="bg-[#0F172A] px-6 py-6 text-white border-b-2 border-[#F97316]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#F97316] flex items-center justify-center font-extrabold text-xl text-white shrink-0">
                A
              </div>
              <div>
                <h1 className="text-xl font-extrabold tracking-tight leading-tight">
                  ACTION
                </h1>
                <p className="text-xs text-slate-300">
                  Trade Marketing &amp; Merchandising
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <PWAInstallButton compact />
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-md ${
                  isOnline
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-amber-500/15 text-amber-300'
                }`}
              >
                {isOnline ? (
                  <Wifi className="w-3.5 h-3.5" />
                ) : (
                  <WifiOff className="w-3.5 h-3.5" />
                )}
                <span>{isOnline ? 'Online' : 'Offline'}</span>
              </span>
            </div>
          </div>
        </div>

        {/* Formulário de Autenticação */}
        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div>
            <h2 className="text-lg font-bold text-[#0F172A]">
              Acesso Operacional
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              Entre com seu CPF cadastrado para acessar o sistema.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 bg-red-50 border border-[#EF4444]/40 text-[#EF4444] p-3 rounded-xl text-sm font-medium"
            >
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="login-cpf"
              className="block text-sm font-semibold text-slate-700 mb-1.5"
            >
              CPF
            </label>
            <div className="relative">
              <UserCheck className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="login-cpf"
                type="text"
                inputMode="numeric"
                value={cpf}
                onChange={handleCpfChange}
                placeholder="000.000.000-00"
                maxLength={14}
                autoComplete="username"
                className="w-full pl-11 pr-4 py-3 rounded-xl border border-slate-300 bg-slate-50 text-[#0F172A] font-mono font-semibold focus:outline-none focus:ring-2 focus:ring-[#F97316] focus:bg-white transition min-h-[44px]"
              />
            </div>
            {rawCpf.length === 11 && (
              <p
                className={`flex items-center gap-1 text-xs mt-1.5 font-semibold ${
                  cpfValid ? 'text-[#10B981]' : 'text-[#EF4444]'
                }`}
              >
                {cpfValid ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>CPF válido</span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>Dígitos verificadores inválidos</span>
                  </>
                )}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-sm font-semibold text-slate-700 mb-1.5"
            >
              Senha
            </label>
            <div className="relative">
              <Lock className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="login-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Digite sua senha"
                autoComplete="current-password"
                className="w-full pl-11 pr-4 py-3 rounded-xl border border-slate-300 bg-slate-50 text-[#0F172A] font-medium focus:outline-none focus:ring-2 focus:ring-[#F97316] focus:bg-white transition min-h-[44px]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.99] text-white font-bold text-base shadow-sm transition disabled:opacity-60 flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <ShieldCheck className="w-5 h-5" />
            <span>{loading ? 'Autenticando...' : 'Entrar no ACTION'}</span>
          </button>

          {/* Acessos de Demonstração */}
          <div className="pt-4 border-t border-slate-200 space-y-2.5">
            <div className="text-xs font-semibold text-slate-500">
              Preenchimento rápido para demonstração
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={fillDemoAdmin}
                className="text-left p-3 rounded-xl border border-slate-200 hover:border-[#0F172A] bg-slate-50 hover:bg-slate-100 transition min-h-[44px]"
              >
                <div className="text-xs font-bold text-[#0F172A]">
                  Admin Master
                </div>
                <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                  {formatCPF(MASTER_ADMIN_CPF)}
                </div>
              </button>
              <button
                type="button"
                onClick={fillDemoPromoter}
                className="text-left p-3 rounded-xl border border-slate-200 hover:border-[#F97316] bg-slate-50 hover:bg-orange-50/50 transition min-h-[44px]"
              >
                <div className="text-xs font-bold text-[#F97316]">
                  Promotor Campo
                </div>
                <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                  987.654.321-00
                </div>
              </button>
            </div>
            <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setServerModalOpen(true)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#0F172A] py-1.5"
              >
                <Server className="w-3.5 h-3.5 text-[#F97316]" />
                <span>
                  Servidor Local:{' '}
                  <strong className="font-mono">
                    {serverUrlLabel || 'Automático'}
                  </strong>
                </span>
              </button>
            </div>
          </div>
        </form>
      </div>

      <ServerConfigModal
        open={serverModalOpen}
        onClose={() => setServerModalOpen(false)}
        onServerSaved={(url) => setServerUrlLabel(url)}
      />
    </div>
  );
}
