import React, { useEffect, useState } from 'react';
import {
  Server,
  CheckCircle2,
  AlertCircle,
  X,
  Wifi,
  Smartphone,
  Monitor,
  Copy,
  Check,
} from 'lucide-react';
import {
  getConfiguredServerUrl,
  isNativeAndroidApp,
  setConfiguredServerUrl,
  testServerConnection,
  type ServerConnectionTestResult,
} from '@/src/lib/db';

interface ServerConfigModalProps {
  open: boolean;
  onClose: () => void;
  onServerSaved?: (url: string) => void;
}

export function ServerConfigModal({
  open,
  onClose,
  onServerSaved,
}: ServerConfigModalProps) {
  const [urlInput, setUrlInput] = useState('');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] =
    useState<ServerConnectionTestResult | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const isAndroidApk = isNativeAndroidApp();

  useEffect(() => {
    if (!open) return;
    const current = getConfiguredServerUrl();
    setUrlInput(current);
    setTestResult(null);
    if (isAndroidApk && !current) {
      setTesting(false);
      return;
    }
    setTesting(true);
    testServerConnection(current)
      .then((res) => setTestResult(res))
      .finally(() => setTesting(false));
  }, [open, isAndroidApk]);

  if (!open) return null;

  const handleTest = async (candidate?: string) => {
    const target = candidate !== undefined ? candidate : urlInput;
    setTesting(true);
    try {
      const res = await testServerConnection(target);
      setTestResult(res);
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const saved = setConfiguredServerUrl(urlInput);
    setUrlInput(saved);
    await handleTest(saved);
    onServerSaved?.(saved);
  };

  const handleResetDefault = async () => {
    setConfiguredServerUrl('');
    setUrlInput('');
    await handleTest('');
    onServerSaved?.('');
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedUrl(text);
      setTimeout(() => setCopiedUrl(null), 2000);
    } catch {
      // Ignore clipboard permission fallback
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/70 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200">
        <div className="bg-[#0F172A] text-white px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#F97316] flex items-center justify-center shrink-0">
              <Server className="w-4 h-4 text-white" />
            </div>
            <div>
              <h2 className="font-extrabold text-base leading-tight">
                Integração Servidor Local (Windows &amp; APK)
              </h2>
              <p className="text-[11px] text-slate-300">
                Conecte o APK Android e o Browser Windows na mesma base
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg hover:bg-slate-800 text-slate-300"
            aria-label="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div
              className={`rounded-xl border p-3 space-y-1 ${
                !isAndroidApk
                  ? 'border-[#F97316] bg-orange-50/40'
                  : 'border-slate-200 bg-slate-50'
              }`}
            >
              <div className="font-bold text-[#0F172A] flex items-center gap-1.5">
                <Monitor className="w-4 h-4 text-[#F97316]" />
                <span>Browser no PC {!isAndroidApk && '(Atual)'}</span>
              </div>
              <p className="text-slate-600 leading-relaxed">
                Deixe em branco (automático) ao acessar direto pelo servidor
                local (ex: <span className="font-mono">http://localhost:3000</span>
                ).
              </p>
            </div>

            <div
              className={`rounded-xl border p-3 space-y-1 ${
                isAndroidApk
                  ? 'border-[#10B981] bg-emerald-50/50'
                  : 'border-slate-200 bg-slate-50'
              }`}
            >
              <div className="font-bold text-[#0F172A] flex items-center gap-1.5">
                <Smartphone className="w-4 h-4 text-[#10B981]" />
                <span>App / APK Android {isAndroidApk && '(Atual)'}</span>
              </div>
              <p className="text-slate-600 leading-relaxed">
                Informe o IP do servidor do PC na rede Wi-Fi (ex:{' '}
                <span className="font-mono">http://192.168.1.100:3000</span>).
              </p>
            </div>
          </div>

          {isAndroidApk && !urlInput && !testResult && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              Abra o painel no navegador do PC, clique em{' '}
              <strong>Servidor</strong> no topo e copie um dos endereços de rede
              local exibidos para colar abaixo.
            </div>
          )}

          <div>
            <label
              htmlFor="server-url-input"
              className="block text-xs font-bold text-slate-700 mb-1.5"
            >
              {isAndroidApk
                ? 'IP / Endereço do Servidor no PC (obrigatório no APK)'
                : 'Endereço do Servidor Local (opcional no navegador do PC)'}
            </label>
            <input
              id="server-url-input"
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder={
                isAndroidApk
                  ? 'Ex: http://192.168.1.100:3000'
                  : 'Automático (ou ex: http://192.168.1.100:3000)'
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono bg-white focus:outline-none focus:ring-2 focus:ring-[#F97316] min-h-[44px]"
            />
          </div>

          {testResult && (
            <div
              className={`rounded-xl p-3.5 text-xs border space-y-2 ${
                testResult.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-[#EF4444]'
              }`}
            >
              <div className="flex items-start gap-2 font-bold">
                {testResult.ok ? (
                  <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" />
                )}
                <div>
                  <div>
                    {testResult.ok
                      ? 'Servidor conectado e integrado!'
                      : 'Falha ao conectar no servidor'}
                  </div>
                  <div className="font-mono text-[11px] font-normal opacity-80 mt-0.5">
                    Destino: {testResult.targetUrl}
                  </div>
                  {testResult.error && (
                    <div className="font-normal mt-1">{testResult.error}</div>
                  )}
                </div>
              </div>

              {testResult.ok && testResult.lanUrls.length > 0 && (
                <div className="pt-2 border-t border-emerald-200/80 space-y-1.5">
                  <div className="font-bold text-[11px] flex items-center gap-1">
                    <Wifi className="w-3.5 h-3.5" />
                    <span>
                      Endereços na rede local para configurar no APK Android:
                    </span>
                  </div>
                  <div className="space-y-1">
                    {testResult.lanUrls.map((lanUrl) => (
                      <div
                        key={lanUrl}
                        className="flex items-center justify-between gap-2 bg-white border border-emerald-200 rounded-lg px-2.5 py-1.5"
                      >
                        <span className="font-mono text-xs font-bold text-[#0F172A]">
                          {lanUrl}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopy(lanUrl)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-[#0F172A] text-[11px] font-bold"
                        >
                          {copiedUrl === lanUrl ? (
                            <>
                              <Check className="w-3 h-3 text-[#10B981]" />
                              <span>Copiado</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Copiar</span>
                            </>
                          )}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <button
              type="button"
              onClick={handleResetDefault}
              disabled={testing}
              className="px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 min-h-[42px]"
            >
              Usar Automático
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleTest()}
                disabled={testing}
                className="px-4 py-2.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-[#0F172A] min-h-[42px]"
              >
                {testing ? 'Testando...' : 'Testar Conexão'}
              </button>
              <button
                type="submit"
                disabled={testing}
                className="px-5 py-2.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-bold min-h-[42px]"
              >
                Salvar Endereço
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
