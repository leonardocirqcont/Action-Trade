/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ShieldAlert, WifiOff, CheckCircle2, LogOut } from 'lucide-react';
import { AppShell } from '@/src/components/AppShell';
import { BrandLogo } from '@/src/components/BrandLogo';
import { LoginScreen } from '@/src/components/LoginScreen';
import { PasswordModal } from '@/src/components/PasswordModal';
import { AccessManager } from '@/src/components/admin/AccessManager';
import { AdminDashboard } from '@/src/components/admin/AdminDashboard';
import { PromoterManager } from '@/src/components/admin/PromoterManager';
import { PdvManager } from '@/src/components/admin/PdvManager';
import { SupplierManager } from '@/src/components/admin/SupplierManager';
import { ProductManager } from '@/src/components/admin/ProductManager';
import { RouteManager } from '@/src/components/admin/RouteManager';
import { SurveyBuilder } from '@/src/components/admin/SurveyBuilder';
import { ReportsCenter } from '@/src/components/admin/ReportsCenter';
import { HrReportsCenter } from '@/src/components/admin/HrReportsCenter';
import { PromoterHome } from '@/src/components/promoter/PromoterHome';
import { VisitExecution } from '@/src/components/promoter/VisitExecution';
import {
  dbService,
  ensureSeedData,
  subscribeSyncUpdates,
} from '@/src/lib/db';
import { formatDateTimeBR } from '@/src/lib/validators';
import type {
  PDV,
  Product,
  RoutePlan,
  Supplier,
  SurveyTemplate,
  SyncStatusSummary,
  UserProfile,
  VisitExecution as VisitExecutionType,
} from '@/src/types/action';

export default function App() {
  const [ready, setReady] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [activeTab, setActiveTab] = useState('dashboard');

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [pdvs, setPdvs] = useState<PDV[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [surveys, setSurveys] = useState<SurveyTemplate[]>([]);
  const [routes, setRoutes] = useState<RoutePlan[]>([]);
  const [visits, setVisits] = useState<VisitExecutionType[]>([]);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);

  const [syncStatus, setSyncStatus] = useState<SyncStatusSummary | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [activeVisit, setActiveVisit] = useState<VisitExecutionType | null>(
    null
  );
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);

  const getDefaultTabForRole = (role: UserProfile['role']): string => {
    if (role === 'hr') return 'hr_reports';
    if (role === 'promoter') return 'today_route';
    return 'dashboard';
  };

  const isTabAllowedForRole = useCallback(
    (role: UserProfile['role'], tab: string): boolean => {
      if (role === 'admin') {
        return [
          'dashboard',
          'accesses',
          'promoters',
          'pdvs',
          'suppliers',
          'products',
          'routes',
          'surveys',
          'reports',
          'hr_reports',
        ].includes(tab);
      }
      if (role === 'commercial') {
        return [
          'dashboard',
          'promoters',
          'pdvs',
          'suppliers',
          'products',
          'routes',
          'surveys',
          'reports',
        ].includes(tab);
      }
      if (role === 'hr') return tab === 'hr_reports';
      return tab === 'today_route' || tab === 'history';
    },
    []
  );

  const loadTenantData = useCallback(async (tenantId: string) => {
    const snap = await dbService.getTenantSnapshot(tenantId);
    setUsers(snap.users);
    setPdvs(snap.pdvs);
    setSuppliers(snap.suppliers);
    setProducts(snap.products);
    setSurveys(snap.surveys);
    setRoutes(snap.routes);
    setVisits(snap.visits);
    setPendingSyncCount(snap.syncQueue.length);
  }, []);

  const refreshSyncStatus = useCallback(
    async (user: UserProfile) => {
      const status = await dbService.checkSyncStatus(user.tenantId, user);
      if (status.adminPulledFromServer || status.visitsUpdatedFromServer) {
        await loadTenantData(user.tenantId);
        setSyncFeedback(
          status.visitsUpdatedFromServer && !status.adminPulledFromServer
            ? 'Novos dados de campo sincronizados do servidor local.'
            : `Painel atualizado a partir do servidor local (v${status.latestAdminVersion}).`
        );
        setTimeout(() => setSyncFeedback(null), 4000);
      }
      setSyncStatus(status);
      return status;
    },
    [loadTenantData]
  );

  const handleManualSync = useCallback(async () => {
    if (!currentUser) return;
    setSyncing(true);
    setSyncError(null);
    try {
      const nextStatus = await dbService.performManualSync(
        currentUser.tenantId,
        currentUser
      );
      await loadTenantData(currentUser.tenantId);
      setSyncStatus(nextStatus);
      setSyncFeedback(
        `Sincronização concluída com sucesso (v${nextStatus.syncedAdminVersion}).`
      );
      setTimeout(() => setSyncFeedback(null), 4000);
    } catch (err) {
      setSyncError(
        err instanceof Error
          ? err.message
          : 'Não foi possível concluir a sincronização.'
      );
    } finally {
      setSyncing(false);
    }
  }, [currentUser, loadTenantData]);

  useEffect(() => {
    const goOnline = () => {
      setIsOnline(true);
      if (currentUser) {
        void refreshSyncStatus(currentUser);
      }
    };
    const goOffline = () => setIsOnline(false);

    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);

    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, [currentUser, refreshSyncStatus]);

  useEffect(() => {
    ensureSeedData()
      .then(async () => {
        const savedUser =
          localStorage.getItem('action_session_user') ||
          sessionStorage.getItem('action_session_user');
        if (savedUser) {
          const parsed: UserProfile = JSON.parse(savedUser);
          localStorage.setItem('action_session_user', savedUser);
          setCurrentUser(parsed);
          setActiveTab(getDefaultTabForRole(parsed.role));
          await loadTenantData(parsed.tenantId);
          await refreshSyncStatus(parsed);
        }
      })
      .finally(() => setReady(true));
  }, [loadTenantData, refreshSyncStatus]);

  useEffect(() => {
    if (!currentUser) return;

    const checkNow = () => {
      void refreshSyncStatus(currentUser);
    };

    const unsubscribe = subscribeSyncUpdates(currentUser.tenantId, checkNow);
    window.addEventListener('focus', checkNow);
    const handleVis = () => {
      if (document.visibilityState === 'visible') checkNow();
    };
    document.addEventListener('visibilitychange', handleVis);

    const intervalId = setInterval(() => {
      if (navigator.onLine) {
        checkNow();
      }
    }, 10000);

    return () => {
      unsubscribe();
      window.removeEventListener('focus', checkNow);
      document.removeEventListener('visibilitychange', handleVis);
      clearInterval(intervalId);
    };
  }, [currentUser, refreshSyncStatus]);

  const handleLogin = async (cpf: string, password: string) => {
    const user = await dbService.authenticate(cpf, password);
    if (!user) {
      throw new Error('Usuário/CPF não encontrado ou senha incorreta.');
    }
    localStorage.setItem('action_session_user', JSON.stringify(user));
    sessionStorage.setItem('action_session_user', JSON.stringify(user));
    setCurrentUser(user);
    setActiveTab(getDefaultTabForRole(user.role));
    setSyncError(null);
    await loadTenantData(user.tenantId);
    await refreshSyncStatus(user);
  };

  const handleLogout = useCallback(() => {
    localStorage.removeItem('action_session_user');
    sessionStorage.removeItem('action_session_user');
    setCurrentUser(null);
    setActiveVisit(null);
    setSyncStatus(null);
    setSyncError(null);
    setPasswordModalOpen(false);
  }, []);

  // Reconcilia sessão ativa quando a lista de usuários é atualizada pelo servidor/admin
  useEffect(() => {
    if (!currentUser || users.length === 0) return;
    const matched = users.find(
      (u) => u.id === currentUser.id && u.tenantId === currentUser.tenantId
    );
    if (!matched || !matched.active) {
      handleLogout();
      return;
    }
    const changed =
      matched.role !== currentUser.role ||
      matched.name !== currentUser.name ||
      matched.mustChangePassword !== currentUser.mustChangePassword ||
      matched.password !== currentUser.password ||
      matched.login !== currentUser.login ||
      matched.active !== currentUser.active;

    if (changed) {
      localStorage.setItem('action_session_user', JSON.stringify(matched));
      sessionStorage.setItem('action_session_user', JSON.stringify(matched));
      setCurrentUser(matched);
    }
    if (!isTabAllowedForRole(matched.role, activeTab)) {
      setActiveVisit(null);
      setActiveTab(getDefaultTabForRole(matched.role));
    }
  }, [currentUser, users, activeTab, handleLogout, isTabAllowedForRole]);

  const handleSubmitOwnPassword = async (
    currentPassword: string,
    newPassword: string,
    skipCurrentCheck: boolean
  ) => {
    if (!currentUser) return;
    const updatedUser = await dbService.changeOwnPassword(
      currentUser.id,
      currentUser.tenantId,
      currentPassword,
      newPassword,
      skipCurrentCheck
    );
    localStorage.setItem('action_session_user', JSON.stringify(updatedUser));
    sessionStorage.setItem('action_session_user', JSON.stringify(updatedUser));
    setCurrentUser(updatedUser);
    await loadTenantData(updatedUser.tenantId);
    await refreshSyncStatus(updatedUser);
    setSyncFeedback('Sua senha de acesso foi atualizada com sucesso.');
    setTimeout(() => setSyncFeedback(null), 4000);
  };

  if (!ready) {
    return (
      <div className="min-h-screen bg-[#0F172A] flex flex-col items-center justify-center gap-4 text-white font-bold text-sm">
        <BrandLogo size="xl" />
        <span>Inicializando ACTION...</span>
      </div>
    );
  }

  if (!currentUser) {
    return <LoginScreen isOnline={isOnline} onLogin={handleLogin} />;
  }

  const promoters = users.filter((u) => u.role === 'promoter');
  const canManageCatalogs =
    currentUser.role === 'admin' || currentUser.role === 'commercial';
  const canAccessHr =
    currentUser.role === 'admin' || currentUser.role === 'hr';
  const mandatorySyncLock =
    currentUser.role === 'promoter' && Boolean(syncStatus?.syncRequired);
  const mandatoryPasswordChange = Boolean(currentUser.mustChangePassword);

  return (
    <AppShell
      user={currentUser}
      activeTab={activeTab}
      onChangeTab={(tab) => {
        setActiveVisit(null);
        setActiveTab(tab);
      }}
      onOpenChangePassword={() => setPasswordModalOpen(true)}
      onLogout={handleLogout}
      isOnline={isOnline}
      pendingSyncCount={pendingSyncCount}
      syncRequired={mandatorySyncLock}
      lastSyncedAt={syncStatus?.lastSyncedAt}
      onSyncNow={handleManualSync}
    >
      {syncFeedback && (
        <div className="mb-4 flex items-center gap-2 text-xs font-bold text-[#10B981] bg-emerald-50 border border-emerald-200 px-4 py-2.5 rounded-xl">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{syncFeedback}</span>
        </div>
      )}

      {syncError && !mandatorySyncLock && (
        <div className="mb-4 flex items-center gap-2 text-xs font-bold text-[#EF4444] bg-red-50 border border-red-200 px-4 py-2.5 rounded-xl">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{syncError}</span>
        </div>
      )}

      {currentUser.role === 'admin' && activeTab === 'accesses' && (
        <AccessManager
          tenantId={currentUser.tenantId}
          currentUserId={currentUser.id}
          users={users}
          onSaveUser={async (u) => {
            await dbService.saveUser(u);
            await loadTenantData(currentUser.tenantId);
            await refreshSyncStatus(currentUser);
          }}
          onResetPassword={async (targetId, tempPass) => {
            await dbService.resetUserPassword(
              targetId,
              currentUser.tenantId,
              tempPass
            );
            await loadTenantData(currentUser.tenantId);
            await refreshSyncStatus(currentUser);
          }}
          onDeleteUser={async (id) => {
            await dbService.deleteUser(id, currentUser.tenantId);
            await loadTenantData(currentUser.tenantId);
            await refreshSyncStatus(currentUser);
          }}
        />
      )}

      {canAccessHr && activeTab === 'hr_reports' && (
        <HrReportsCenter
          visits={visits}
          promoters={promoters}
          pdvs={pdvs}
          routes={routes}
        />
      )}

      {canManageCatalogs ? (
        <>
          {activeTab === 'dashboard' && (
            <AdminDashboard
              routes={routes}
              visits={visits}
              pdvs={pdvs}
              promoters={promoters}
            />
          )}
          {activeTab === 'promoters' && (
            <PromoterManager
              tenantId={currentUser.tenantId}
              promoters={promoters}
              onSavePromoter={async (u) => {
                await dbService.saveUser(u);
                await loadTenantData(currentUser.tenantId);
                await refreshSyncStatus(currentUser);
              }}
            />
          )}
          {activeTab === 'pdvs' && (
            <PdvManager
              tenantId={currentUser.tenantId}
              pdvs={pdvs}
              onSavePdv={async (pdv) => {
                await dbService.savePdv(pdv);
                await loadTenantData(currentUser.tenantId);
                await refreshSyncStatus(currentUser);
              }}
              onDeletePdv={async (id) => {
                await dbService.deletePdv(id, currentUser.tenantId);
                await loadTenantData(currentUser.tenantId);
                await refreshSyncStatus(currentUser);
              }}
            />
          )}
          {activeTab === 'suppliers' && (
            <SupplierManager
              tenantId={currentUser.tenantId}
              suppliers={suppliers}
              onSaveSupplier={async (sup) => {
                await dbService.saveSupplier(sup);
                await loadTenantData(currentUser.tenantId);
                await refreshSyncStatus(currentUser);
              }}
              onDeleteSupplier={async (id) => {
                await dbService.deleteSupplier(id, currentUser.tenantId);
                await loadTenantData(currentUser.tenantId);
                await refreshSyncStatus(currentUser);
              }}
            />
          )}
          {activeTab === 'products' && (
            <ProductManager
              tenantId={currentUser.tenantId}
              products={products}
              suppliers={suppliers}
              pdvs={pdvs}
              onSaveProduct={async (prod) => {
                await dbService.saveProduct(prod);
                await loadTenantData(currentUser.tenantId);
                await refreshSyncStatus(currentUser);
              }}
              onDeleteProduct={async (id) => {
                await dbService.deleteProduct(id, currentUser.tenantId);
                await loadTenantData(currentUser.tenantId);
                await refreshSyncStatus(currentUser);
              }}
            />
          )}
          {activeTab === 'routes' && (
            <RouteManager
              tenantId={currentUser.tenantId}
              routes={routes}
              promoters={promoters}
              pdvs={pdvs}
              surveys={surveys}
              onSaveRoute={async (r) => {
                await dbService.saveRoute(r);
                await loadTenantData(currentUser.tenantId);
                await refreshSyncStatus(currentUser);
              }}
              onDeleteRoute={async (id) => {
                await dbService.deleteRoute(id, currentUser.tenantId);
                await loadTenantData(currentUser.tenantId);
                await refreshSyncStatus(currentUser);
              }}
            />
          )}
          {activeTab === 'surveys' && (
            <SurveyBuilder
              tenantId={currentUser.tenantId}
              surveys={surveys}
              pdvs={pdvs}
              suppliers={suppliers}
              onSaveSurvey={async (s) => {
                await dbService.saveSurvey(s);
                await loadTenantData(currentUser.tenantId);
                await refreshSyncStatus(currentUser);
              }}
              onDeleteSurvey={async (id) => {
                await dbService.deleteSurvey(id, currentUser.tenantId);
                await loadTenantData(currentUser.tenantId);
                await refreshSyncStatus(currentUser);
              }}
            />
          )}
          {activeTab === 'reports' && (
            <ReportsCenter
              visits={visits}
              promoters={promoters}
              pdvs={pdvs}
              hideWorkdayTab={currentUser.role === 'commercial'}
            />
          )}
        </>
      ) : currentUser.role === 'promoter' && activeVisit ? (
        <VisitExecution
          visit={activeVisit}
          survey={
            surveys.find((s) => s.id === activeVisit.surveyTemplateId) ||
            surveys[0] || {
              id: activeVisit.surveyTemplateId,
              tenantId: activeVisit.tenantId,
              title: activeVisit.surveyTitle,
              description: '',
              surveyCategory: activeVisit.surveyCategory,
              fields: [],
              linkedPdvIds: [],
              createdAt: activeVisit.date,
            }
          }
          products={products}
          suppliers={suppliers}
          onSaveDraft={async (updated) => {
            await dbService.saveVisit(updated);
            setActiveVisit(updated);
            await loadTenantData(currentUser.tenantId);
          }}
          onFinalizeAndLock={async (finalized) => {
            await dbService.saveVisit(finalized);
            setActiveVisit(finalized);
            await loadTenantData(currentUser.tenantId);
          }}
          onBack={() => setActiveVisit(null)}
        />
      ) : currentUser.role === 'promoter' ? (
        <PromoterHome
          mode={activeTab === 'history' ? 'history' : 'today_route'}
          user={currentUser}
          routes={routes}
          pdvs={pdvs}
          surveys={surveys}
          visits={visits}
          syncStatus={syncStatus}
          isOnline={isOnline}
          syncing={syncing}
          onManualSync={handleManualSync}
          onStartOrOpenVisit={async (v) => {
            const alreadySaved = visits.some((existing) => existing.id === v.id);
            if (!v.locked && !alreadySaved) {
              await dbService.saveVisit(v);
              await loadTenantData(currentUser.tenantId);
            }
            setActiveVisit(v);
          }}
        />
      ) : null}

      {/* Modal de Alteração de Senha (Obrigatório no 1º acesso/reset ou Sob Demanda) */}
      <PasswordModal
        open={mandatoryPasswordChange || passwordModalOpen}
        user={currentUser}
        mandatory={mandatoryPasswordChange}
        onClose={() => setPasswordModalOpen(false)}
        onLogout={handleLogout}
        onSubmitPassword={handleSubmitOwnPassword}
      />

      {/* Bloqueio Obrigatório de Sincronização no APK / Promotor quando há atualização do Admin */}
      {!mandatoryPasswordChange && mandatorySyncLock && syncStatus && (
        <div className="fixed inset-0 z-50 bg-slate-900/80 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full overflow-hidden shadow-2xl border border-slate-200">
            <div className="bg-[#0F172A] text-white px-6 py-5 flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#F97316] flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5 text-white" />
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#F97316]">
                  Sincronização Obrigatória
                </div>
                <h2 className="text-lg font-extrabold leading-snug mt-0.5">
                  Atualização do Administrador Detectada
                </h2>
              </div>
            </div>

            <div className="p-6 space-y-4">
              <p className="text-sm text-slate-700 leading-relaxed">
                O Administrador atualizou os cadastros ou roteiros do sistema.
                Para continuar operando no APK com os dados atualizados,
                realize a sincronização manual agora.
              </p>

              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Versão disponível:</span>
                  <span className="font-mono font-bold text-[#0F172A]">
                    v{syncStatus.latestAdminVersion} (Aparelho: v
                    {syncStatus.syncedAdminVersion})
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Última alteração:</span>
                  <span className="font-semibold text-[#0F172A] text-right">
                    {syncStatus.lastUpdatedSummary}
                  </span>
                </div>
                {syncStatus.lastUpdatedAt && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">Data/Hora:</span>
                    <span className="font-mono text-slate-600">
                      {formatDateTimeBR(syncStatus.lastUpdatedAt)}
                    </span>
                  </div>
                )}
              </div>

              {!isOnline && (
                <div className="flex items-center gap-2 text-xs font-bold text-[#EF4444] bg-red-50 border border-red-200 p-3 rounded-xl">
                  <WifiOff className="w-4 h-4 shrink-0" />
                  <span>
                    Aparelho offline. Conecte-se ao Wi-Fi ou 4G/5G para liberar
                    a sincronização.
                  </span>
                </div>
              )}

              {syncError && (
                <div className="text-xs font-bold text-[#EF4444] bg-red-50 border border-red-200 p-3 rounded-xl">
                  {syncError}
                </div>
              )}

              <button
                type="button"
                disabled={!isOnline || syncing}
                onClick={() => void handleManualSync()}
                className="w-full min-h-[52px] py-3.5 px-4 rounded-xl bg-[#F97316] hover:bg-[#EA580C] disabled:bg-slate-200 disabled:text-slate-500 text-white font-extrabold text-sm flex items-center justify-center gap-2 transition"
              >
                <RefreshCw
                  className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`}
                />
                <span>
                  {syncing
                    ? 'Sincronizando Dados...'
                    : 'Sincronizar Dados Agora'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleLogout}
                className="w-full min-h-[42px] py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sair da Conta</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
