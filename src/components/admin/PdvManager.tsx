import React, { useState } from 'react';
import {
  Plus,
  MapPin,
  Crosshair,
  Search,
  Edit2,
  Trash2,
  AlertCircle,
} from 'lucide-react';
import { formatCNPJ, onlyDigits } from '@/src/lib/validators';
import { captureCurrentPosition } from '@/src/lib/geolocation';
import {
  CsvImportExportBar,
  type CsvImportResult,
} from '@/src/components/admin/CsvImportExportBar';
import type { PDV } from '@/src/types/action';

interface PdvManagerProps {
  tenantId: string;
  pdvs: PDV[];
  onSavePdv: (pdv: PDV) => Promise<void>;
  onDeletePdv: (id: string) => Promise<void>;
}

export function PdvManager({
  tenantId,
  pdvs,
  onSavePdv,
  onDeletePdv,
}: PdvManagerProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PDV | null>(null);
  const [search, setSearch] = useState('');
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoFeedback, setGeoFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<PDV | null>(null);

  const [form, setForm] = useState({
    fantasyName: '',
    legalName: '',
    cnpj: '',
    chain: '',
    address: '',
    neighborhood: '',
    city: '',
    state: 'SP',
    latitude: '-23.561414',
    longitude: '-46.655881',
    toleranceMeters: '250',
  });

  const openNew = () => {
    setEditing(null);
    setGeoFeedback(null);
    setFormError(null);
    setForm({
      fantasyName: '',
      legalName: '',
      cnpj: '',
      chain: '',
      address: '',
      neighborhood: '',
      city: '',
      state: 'SP',
      latitude: '-23.561414',
      longitude: '-46.655881',
      toleranceMeters: '250',
    });
    setModalOpen(true);
  };

  const openEdit = (pdv: PDV) => {
    setEditing(pdv);
    setGeoFeedback(null);
    setFormError(null);
    setForm({
      fantasyName: pdv.fantasyName,
      legalName: pdv.legalName,
      cnpj: pdv.cnpj,
      chain: pdv.chain,
      address: pdv.address,
      neighborhood: pdv.neighborhood,
      city: pdv.city,
      state: pdv.state,
      latitude: String(pdv.latitude),
      longitude: String(pdv.longitude),
      toleranceMeters: String(pdv.toleranceMeters),
    });
    setModalOpen(true);
  };

  const captureCurrentGPS = async () => {
    setGeoLoading(true);
    setGeoFeedback(null);
    try {
      const result = await captureCurrentPosition();
      if (result.ok && result.geo) {
        setForm((prev) => ({
          ...prev,
          latitude: result.geo!.latitude.toFixed(6),
          longitude: result.geo!.longitude.toFixed(6),
        }));
        setGeoFeedback('Coordenadas GPS capturadas com sucesso.');
      } else {
        setGeoFeedback(
          result.message ||
            'Não foi possível obter o GPS. Insira as coordenadas manualmente ou busque pelo endereço.'
        );
      }
    } finally {
      setGeoLoading(false);
    }
  };

  const geocodeByAddress = async () => {
    const query = `${form.address}, ${form.city}, ${form.state}, Brasil`;
    if (!form.address.trim() || !form.city.trim()) {
      setGeoFeedback('Preencha Endereço e Cidade antes de buscar coordenadas.');
      return;
    }
    setGeoLoading(true);
    setGeoFeedback(null);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
          query
        )}`
      );
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        setForm((prev) => ({
          ...prev,
          latitude: Number(data[0].lat).toFixed(6),
          longitude: Number(data[0].lon).toFixed(6),
        }));
        setGeoFeedback('Coordenadas localizadas pelo endereço.');
      } else {
        setGeoFeedback(
          'Endereço não localizado automaticamente. Ajuste ou informe manualmente.'
        );
      }
    } catch {
      setGeoFeedback('Sem conexão para buscar coordenadas online.');
    } finally {
      setGeoLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const lat = Number(String(form.latitude).replace(',', '.'));
    const lng = Number(String(form.longitude).replace(',', '.'));
    const tol = Number(form.toleranceMeters);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      setFormError('Latitude inválida. Informe um valor entre -90 e 90.');
      return;
    }
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
      setFormError('Longitude inválida. Informe um valor entre -180 e 180.');
      return;
    }
    if (!Number.isFinite(tol) || tol < 50) {
      setFormError('Raio de tolerância mínimo é de 50 metros.');
      return;
    }
    setFormError(null);
    await onSavePdv({
      id: editing?.id || `pdv_${Date.now()}`,
      tenantId,
      fantasyName: form.fantasyName.trim(),
      legalName: form.legalName.trim(),
      cnpj: form.cnpj,
      chain: form.chain.trim(),
      address: form.address.trim(),
      neighborhood: form.neighborhood.trim(),
      city: form.city.trim(),
      state: form.state.trim().toUpperCase(),
      latitude: lat,
      longitude: lng,
      toleranceMeters: Math.round(tol),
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
      const fantasyName = (r['nome_fantasia'] || '').trim();
      const city = (r['cidade'] || '').trim();
      if (!fantasyName || !city) {
        errors.push(`Linha ${i + 2}: nome_fantasia e cidade são obrigatórios.`);
        continue;
      }

      const rawCnpj = onlyDigits(r['cnpj'] || '');
      const existing = pdvs.find(
        (p) =>
          (rawCnpj && onlyDigits(p.cnpj) === rawCnpj) ||
          p.fantasyName.toLowerCase() === fantasyName.toLowerCase()
      );

      await onSavePdv({
        id: existing?.id || `pdv_${Date.now()}_${i}`,
        tenantId,
        fantasyName,
        legalName: (r['razao_social'] || fantasyName).trim(),
        cnpj: r['cnpj'] ? formatCNPJ(r['cnpj']) : '',
        chain: (r['bandeira'] || 'Independente').trim(),
        address: (r['endereco'] || '').trim(),
        neighborhood: (r['bairro'] || '').trim(),
        city,
        state: (r['uf'] || 'SP').trim().toUpperCase(),
        latitude:
          Number((r['latitude'] || '-23.561414').replace(',', '.')) || 0,
        longitude:
          Number((r['longitude'] || '-46.655881').replace(',', '.')) || 0,
        toleranceMeters: Number(r['raio_metros'] || 250) || 250,
        createdAt: existing?.createdAt || new Date().toISOString(),
      });
      importedCount++;
    }

    return { importedCount, errors };
  };

  const filtered = pdvs.filter(
    (p) =>
      p.fantasyName.toLowerCase().includes(search.toLowerCase()) ||
      p.chain.toLowerCase().includes(search.toLowerCase()) ||
      p.city.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#0F172A] tracking-tight">
            Cadastro de PDVs (Lojas)
          </h1>
          <p className="text-sm text-slate-500">
            Pontos de venda, coordenadas GPS e raio de tolerância de check-in
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white font-bold text-sm whitespace-nowrap min-h-[44px]"
        >
          <Plus className="w-4 h-4" />
          <span>Novo PDV</span>
        </button>
      </div>

      <CsvImportExportBar
        entityLabel="PDVs"
        templateFileName="ACTION_Modelo_PDVs.csv"
        headers={[
          'nome_fantasia',
          'razao_social',
          'cnpj',
          'bandeira',
          'endereco',
          'bairro',
          'cidade',
          'uf',
          'latitude',
          'longitude',
          'raio_metros',
        ]}
        exampleRows={[
          [
            'Supermercado Central - Filial 03',
            'Central Comércio Varejista Ltda',
            '45.678.901/0001-22',
            'Rede Central',
            'Rua Augusta, 900',
            'Consolação',
            'São Paulo',
            'SP',
            '-23.553420',
            '-46.654210',
            250,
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
          placeholder="Buscar loja, rede/bandeira ou cidade..."
          className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#F97316] min-h-[44px]"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
          Nenhum PDV cadastrado para este filtro.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((pdv) => (
            <div
              key={pdv.id}
              className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="text-xs text-slate-500 font-medium">
                  <span>{pdv.chain}</span>
                  <span aria-hidden="true"> · </span>
                  <span className="font-mono">{pdv.cnpj}</span>
                </div>
                <h3 className="font-bold text-lg text-[#0F172A] leading-snug">
                  {pdv.fantasyName}
                </h3>
                <p className="text-xs text-slate-500">{pdv.legalName}</p>
                <div className="pt-1 text-sm text-slate-600 space-y-1">
                  <p>
                    {pdv.address} - {pdv.neighborhood}, {pdv.city}/{pdv.state}
                  </p>
                  <p className="text-xs text-slate-500 flex items-center gap-1.5 font-mono">
                    <MapPin className="w-3.5 h-3.5 text-[#F97316] shrink-0" />
                    <span>
                      {pdv.latitude.toFixed(5)}, {pdv.longitude.toFixed(5)} · Raio{' '}
                      {pdv.toleranceMeters}m
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => openEdit(pdv)}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-200 text-xs font-bold hover:bg-slate-100 min-h-[36px]"
                >
                  <Edit2 className="w-3.5 h-3.5" /> Editar
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteConfirm(pdv)}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-red-200 text-[#EF4444] text-xs font-bold hover:bg-red-50 min-h-[36px]"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Excluir
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-2xl border border-slate-200"
          >
            <h2 className="text-lg font-extrabold text-[#0F172A]">
              {editing ? 'Editar PDV' : 'Cadastrar Novo PDV'}
            </h2>

            {formError && (
              <div className="flex items-center gap-2 text-xs font-bold text-[#EF4444] bg-red-50 border border-red-200 p-3 rounded-xl">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Nome Fantasia *
                </label>
                <input
                  type="text"
                  required
                  value={form.fantasyName}
                  onChange={(e) =>
                    setForm({ ...form, fantasyName: e.target.value })
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Razão Social *
                </label>
                <input
                  type="text"
                  required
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
                  value={form.cnpj}
                  onChange={(e) =>
                    setForm({ ...form, cnpj: formatCNPJ(e.target.value) })
                  }
                  maxLength={18}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Bandeira / Rede *
                </label>
                <input
                  type="text"
                  required
                  value={form.chain}
                  onChange={(e) => setForm({ ...form, chain: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Endereço Completo *
                </label>
                <input
                  type="text"
                  required
                  value={form.address}
                  onChange={(e) =>
                    setForm({ ...form, address: e.target.value })
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Bairro
                </label>
                <input
                  type="text"
                  value={form.neighborhood}
                  onChange={(e) =>
                    setForm({ ...form, neighborhood: e.target.value })
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Cidade *
                </label>
                <input
                  type="text"
                  required
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  UF *
                </label>
                <input
                  type="text"
                  required
                  maxLength={2}
                  value={form.state}
                  onChange={(e) => setForm({ ...form, state: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm uppercase"
                />
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700">
                  Geolocalização e Raio de Tolerância
                </span>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={captureCurrentGPS}
                    disabled={geoLoading}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0F172A] text-white text-xs font-bold whitespace-nowrap"
                  >
                    <Crosshair className="w-3.5 h-3.5" /> GPS Atual
                  </button>
                  <button
                    type="button"
                    onClick={geocodeByAddress}
                    disabled={geoLoading}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#F97316] text-white text-xs font-bold whitespace-nowrap"
                  >
                    <Search className="w-3.5 h-3.5" /> Buscar Endereço
                  </button>
                </div>
              </div>

              {geoFeedback && (
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-white px-3 py-2 rounded-lg border border-slate-200">
                  <AlertCircle className="w-3.5 h-3.5 text-[#F97316] shrink-0" />
                  <span>{geoFeedback}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Latitude
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={form.latitude}
                    onChange={(e) =>
                      setForm({ ...form, latitude: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Longitude
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={form.longitude}
                    onChange={(e) =>
                      setForm({ ...form, longitude: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Raio (metros)
                  </label>
                  <input
                    type="number"
                    min={50}
                    value={form.toleranceMeters}
                    onChange={(e) =>
                      setForm({ ...form, toleranceMeters: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono bg-white"
                  />
                </div>
              </div>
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
                Salvar PDV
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
                Excluir PDV?
              </h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Deseja excluir o PDV{' '}
              <strong className="text-[#0F172A]">
                {deleteConfirm.fantasyName}
              </strong>
              ? Roteiros que utilizam esta loja precisarão ser revisados.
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
                  await onDeletePdv(target.id);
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
