import React, { useState } from 'react';
import {
  LayoutDashboard,
  Users,
  Store,
  Route,
  ClipboardList,
  FileBarChart2,
  Building2,
  Package,
  LogOut,
  Menu,
  X,
  Wifi,
  WifiOff,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Server,
  ShieldCheck,
  UserCog,
  KeyRound,
} from 'lucide-react';
import type { UserProfile } from '@/src/types/action';
import { getConfiguredServerUrl, isNativeAndroidApp } from '@/src/lib/db';
import { formatCPF, formatTimeBR, onlyDigits } from '@/src/lib/validators';
import { PWAInstallButton } from '@/src/components/PWAInstallButton';
import { ServerConfigModal } from '@/src/components/ServerConfigModal';
import { BrandLogo } from '@/src/components/BrandLogo';

export type AdminTab =
  | 'dashboard'
  | 'accesses'
  | 'promoters'
  | 'pdvs'
  | 'suppliers'
  | 'products'
  | 'routes'
  | 'surveys'
  | 'reports'
  | 'hr_reports';

export type PromoterTab = 'today_route' | 'history';

interface AppShellProps {
  user: UserProfile;
  activeTab: string;
  onChangeTab: (tab: string) => void;
  onOpenChangePassword: () => void;
  onLogout: () => void;
  isOnline: boolean;
  pendingSyncCount: number;
  syncRequired?: boolean;
  lastSyncedAt?: string;
  onSyncNow: () => Promise<void>;
  children: React.ReactNode;
}

export function AppShell({
  user,
  activeTab,
  onChangeTab,
  onOpenChangePassword,
  onLogout,
  isOnline,
  pendingSyncCount,
  syncRequired = false,
  lastSyncedAt,
  onSyncNow,
  children,
}: AppShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [serverModalOpen, setServerModalOpen] = useState(false);
  const [hasServerUrl, setHasServerUrl] = useState(() =>
    Boolean(getConfiguredServerUrl())
  );
  const needsAndroidServerConfig = isNativeAndroidApp() && !hasServerUrl;

  const adminNav = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'accesses', label: 'Gestão de Acessos', icon: ShieldCheck },
    { id: 'promoters', label: 'Promotores', icon: Users },
    { id: 'pdvs', label: 'PDVs', icon: Store },
    { id: 'suppliers', label: 'Fornecedores', icon: Building2 },
    { id: 'products', label: 'Produtos', icon: Package },
    { id: 'routes', label: 'Roteiros', icon: Route },
    { id: 'surveys', label: 'Pesquisas', icon: ClipboardList },
    { id: 'reports', label: 'Relatórios', icon: FileBarChart2 },
    { id: 'hr_reports', label: 'RH & Ponto / Escalas', icon: UserCog },
  ];

  const commercialNav = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'promoters', label: 'Promotores', icon: Users },
    { id: 'pdvs', label: 'PDVs', icon: Store },
    { id: 'suppliers', label: 'Fornecedores', icon: Building2 },
    { id: 'products', label: 'Produtos', icon: Package },
    { id: 'routes', label: 'Roteiros', icon: Route },
    { id: 'surveys', label: 'Pesquisas', icon: ClipboardList },
    { id: 'reports', label: 'Relatórios', icon: FileBarChart2 },
  ];

  const hrNav = [
    { id: 'hr_reports', label: 'Relatórios RH & Ponto', icon: UserCog },
  ];

  const promoterNav = [
    { id: 'today_route', label: 'Roteiro Hoje', icon: MapPin },
    { id: 'history', label: 'Enviadas', icon: ClipboardList },
  ];

  const navItems =
    user.role === 'admin'
      ? adminNav
      : user.role === 'commercial'
      ? commercialNav
      : user.role === 'hr'
      ? hrNav
      : promoterNav;

  const roleSubtitle =
    user.role === 'admin'
      ? 'Painel Master'
      : user.role === 'commercial'
      ? 'Acesso Comercial'
      : user.role === 'hr'
      ? 'Portal RH'
      : 'Promotor Campo';

  const handleSync = async () => {
    setSyncing(true);
    try {
      await onSyncNow();
    } finally {
      setSyncing(false);
    }
  };

  const activeNavLabel =
    navItems.find((item) => item.id === activeTab)?.label || 'ACTION';

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-[#0F172A]">
      {/* Sidebar Desktop (Browser Windows) */}
      <aside
        className={`hidden md:flex flex-col bg-[#0F172A] text-white transition-all duration-200 shrink-0 sticky top-0 h-screen border-r border-slate-800/80 ${
          collapsed ? 'w-20' : 'w-64'
        }`}
      >
        <div
          className={`h-14 flex items-center border-b border-slate-800 shrink-0 ${
            collapsed ? 'px-2 justify-between gap-1' : 'px-4 justify-between gap-2'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandLogo size={collapsed ? 'xs' : 'sm'} />
            {!collapsed && (
              <div className="min-w-0">
                <div className="font-extrabold tracking-tight text-base leading-none">
                  ACTION
                </div>
                <div className="text-[11px] text-slate-400 truncate mt-0.5">
                  {roleSubtitle}
                </div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            className={`${
              collapsed ? 'p-1' : 'p-1.5'
            } rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition-colors shrink-0`}
            title={collapsed ? 'Expandir menu' : 'Recolher menu'}
            aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'}
          >
            {collapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>
        </div>

        <nav
          className={`flex-1 overflow-y-auto overflow-x-hidden sidebar-scroll ${
            collapsed ? 'px-2 py-2.5 space-y-1' : 'p-3 space-y-1'
          }`}
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeTab(item.id)}
                title={collapsed ? item.label : undefined}
                aria-label={item.label}
                className={`w-full flex items-center rounded-xl font-semibold text-sm transition-colors whitespace-nowrap ${
                  collapsed
                    ? 'justify-center px-0 h-10'
                    : 'gap-3 px-3.5 py-2 min-h-[40px]'
                } ${
                  active
                    ? 'bg-[#F97316] text-white shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="w-[18px] h-[18px] shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div
          className={`border-t border-slate-800 shrink-0 space-y-2 ${
            collapsed ? 'p-2' : 'p-3'
          }`}
        >
          {!collapsed && (
            <div className="px-3 py-2 rounded-xl bg-slate-800/70">
              <div className="text-xs font-bold truncate">{user.name}</div>
              <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                {onlyDigits(user.cpf).length === 11
                  ? formatCPF(user.cpf)
                  : user.login || user.cpf}
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={onOpenChangePassword}
            title="Alterar minha senha"
            aria-label="Alterar minha senha"
            className={`w-full flex items-center justify-center rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-200 font-semibold text-xs transition-colors whitespace-nowrap ${
              collapsed ? 'h-10 px-0' : 'gap-2 px-3 py-2 min-h-[38px]'
            }`}
          >
            <KeyRound className="w-4 h-4 text-[#F97316] shrink-0" />
            {!collapsed && <span>Alterar Senha</span>}
          </button>
          <button
            type="button"
            onClick={onLogout}
            title="Sair"
            aria-label="Sair"
            className={`w-full flex items-center justify-center rounded-xl bg-slate-800 hover:bg-[#EF4444] text-slate-200 hover:text-white font-semibold text-sm transition-colors whitespace-nowrap ${
              collapsed ? 'h-10 px-0' : 'gap-2 px-3 py-2 min-h-[40px]'
            }`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && <span>Sair</span>}
          </button>
        </div>
      </aside>

      {/* Área Principal */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Topbar Compacta (<= 56px) */}
        <header className="h-14 bg-white border-b border-slate-200 px-4 md:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="md:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg bg-slate-100 text-[#0F172A]"
              aria-label="Abrir menu lateral"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="md:hidden flex items-center gap-2">
              <BrandLogo size="xs" />
              <span className="font-extrabold text-base text-[#0F172A] whitespace-nowrap">
                ACTION
              </span>
            </div>
            <div className="hidden md:flex items-center gap-2 text-sm text-slate-500 min-w-0">
              <span className="font-semibold text-[#0F172A] whitespace-nowrap">
                {activeNavLabel}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-xs truncate">
                Base Master
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />

            <button
              type="button"
              onClick={onOpenChangePassword}
              title="Alterar minha senha de acesso"
              className="md:hidden inline-flex items-center justify-center p-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[#0F172A] min-h-[36px] min-w-[36px]"
              aria-label="Alterar Senha"
            >
              <KeyRound className="w-4 h-4 text-[#F97316]" />
            </button>

            <button
              type="button"
              onClick={() => setServerModalOpen(true)}
              title="Configurar ou visualizar servidor local"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap min-h-[36px] ${
                needsAndroidServerConfig
                  ? 'border-amber-400 bg-amber-50 text-amber-900'
                  : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-[#0F172A]'
              }`}
            >
              <Server className="w-3.5 h-3.5 text-[#F97316]" />
              <span className="hidden lg:inline">Servidor</span>
            </button>

            <div
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                isOnline
                  ? 'bg-emerald-50 text-[#10B981] border border-emerald-200'
                  : 'bg-red-50 text-[#EF4444] border border-red-200'
              }`}
            >
              {isOnline ? (
                <Wifi className="w-3.5 h-3.5" />
              ) : (
                <WifiOff className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">
                {isOnline ? 'Online' : 'Offline'}
              </span>
            </div>

            <button
              type="button"
              onClick={handleSync}
              disabled={!isOnline || syncing}
              title={
                lastSyncedAt
                  ? `Sincronização manual · Última às ${formatTimeBR(
                      lastSyncedAt
                    )}`
                  : 'Clique para sincronizar manualmente'
              }
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white disabled:opacity-50 transition-colors whitespace-nowrap min-h-[36px] ${
                syncRequired
                  ? 'bg-[#F97316] hover:bg-[#EA580C]'
                  : 'bg-[#0F172A] hover:bg-slate-800'
              }`}
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`}
              />
              <span className="tabular-nums">
                {syncing
                  ? 'Sincronizando...'
                  : syncRequired
                  ? 'Sincronizar Agora'
                  : pendingSyncCount > 0
                  ? `Sincronizar (${pendingSyncCount})`
                  : 'Sincronizar'}
              </span>
            </button>
          </div>
        </header>

        {/* Conteúdo */}
        <main className="flex-1 p-4 md:p-6 pb-20 md:pb-8 max-w-[1400px] w-full mx-auto">
          {needsAndroidServerConfig && (
            <button
              type="button"
              onClick={() => setServerModalOpen(true)}
              className="mb-4 w-full text-left flex items-center justify-between gap-3 bg-amber-50 border border-amber-300 text-amber-900 px-4 py-3 rounded-xl text-xs font-semibold hover:bg-amber-100/80 transition"
            >
              <span className="flex items-center gap-2">
                <Server className="w-4 h-4 text-[#F97316] shrink-0" />
                <span>
                  APK Android ainda não vinculado ao servidor do PC. Toque aqui
                  para informar o IP local e integrar seus dados com o browser.
                </span>
              </span>
              <span className="shrink-0 font-extrabold text-[#F97316]">
                Configurar
              </span>
            </button>
          )}
          {children}
        </main>
      </div>

      {/* Bottom Navigation Mobile (Android APK - altura compacta 56px) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white border-t border-slate-200 flex items-center justify-around px-1">
        {navItems.slice(0, 4).map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChangeTab(item.id)}
              className={`flex flex-col items-center justify-center px-2 py-1 rounded-lg min-w-[60px] min-h-[44px] transition-colors ${
                active
                  ? 'text-[#F97316] font-bold'
                  : 'text-slate-500 font-medium'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] leading-tight mt-0.5 truncate max-w-[68px]">
                {item.label}
              </span>
            </button>
          );
        })}
        {navItems.length > 4 && (
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="flex flex-col items-center justify-center px-2 py-1 rounded-lg min-w-[60px] min-h-[44px] text-slate-500 font-medium"
          >
            <Menu className="w-5 h-5" />
            <span className="text-[10px] leading-tight mt-0.5">Mais</span>
          </button>
        )}
      </nav>

      {/* Drawer Lateral Mobile */}
      {drawerOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-900/60"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] bg-[#0F172A] text-white h-full flex flex-col p-4 z-10 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <div className="flex items-center gap-2.5 min-w-0">
                <BrandLogo size="sm" />
                <div className="min-w-0">
                  <div className="font-extrabold">ACTION</div>
                  <div className="text-xs text-slate-400 truncate">
                    {user.name}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-slate-800"
                aria-label="Fechar menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 py-4 space-y-1.5 overflow-y-auto sidebar-scroll">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onChangeTab(item.id);
                      setDrawerOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-semibold min-h-[44px] ${
                      active
                        ? 'bg-[#F97316] text-white'
                        : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-5 h-5 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="space-y-2 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onOpenChangePassword();
                }}
                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs min-h-[42px]"
              >
                <KeyRound className="w-4 h-4 text-[#F97316]" />
                <span>Alterar Minha Senha</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  setServerModalOpen(true);
                }}
                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs min-h-[42px]"
              >
                <Server className="w-4 h-4 text-[#F97316]" />
                <span>Servidor Local (Windows / APK)</span>
              </button>

              <button
                type="button"
                disabled={!isOnline || syncing}
                onClick={async () => {
                  await handleSync();
                  setDrawerOpen(false);
                }}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-50 text-white font-bold text-sm min-h-[44px]"
              >
                <RefreshCw
                  className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`}
                />
                <span>
                  {syncing ? 'Sincronizando...' : 'Sincronizar Manualmente'}
                </span>
              </button>

              <button
                type="button"
                onClick={onLogout}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-[#EF4444] text-white font-bold text-sm min-h-[44px]"
              >
                <LogOut className="w-4 h-4" />
                <span>Sair da Conta</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <ServerConfigModal
        open={serverModalOpen}
        onClose={() => setServerModalOpen(false)}
        onServerSaved={(url) => {
          setHasServerUrl(Boolean(url));
          void handleSync();
        }}
      />
    </div>
  );
}
