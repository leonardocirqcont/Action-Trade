import React, { useEffect, useState } from 'react';
import {
  Plus,
  Search,
  Edit2,
  Trash2,
  Package,
  Store,
  X,
  AlertCircle,
} from 'lucide-react';
import { onlyDigits } from '@/src/lib/validators';
import {
  CsvImportExportBar,
  type CsvImportResult,
} from '@/src/components/admin/CsvImportExportBar';
import type {
  PDV,
  Product,
  ProductClientStock,
  Supplier,
} from '@/src/types/action';

interface ProductManagerProps {
  tenantId: string;
  products: Product[];
  suppliers: Supplier[];
  pdvs: PDV[];
  onSaveProduct: (product: Product) => Promise<void>;
  onDeleteProduct: (id: string) => Promise<void>;
}

export function ProductManager({
  tenantId,
  products,
  suppliers,
  pdvs,
  onSaveProduct,
  onDeleteProduct,
}: ProductManagerProps) {
  const [search, setSearch] = useState('');
  const [supplierFilter, setSupplierFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<Product | null>(null);

  const [form, setForm] = useState({
    supplierId: suppliers[0]?.id || '',
    sku: '',
    erpCode: '',
    ean: '',
    name: '',
    category: '',
    unit: 'UN',
    minStock: '10',
    idealStock: '30',
    unitPrice: '0',
    active: true,
  });

  const [clientTargets, setClientTargets] = useState<ProductClientStock[]>([]);
  const [linkPdvId, setLinkPdvId] = useState('');
  const [linkMinStock, setLinkMinStock] = useState('');
  const [linkIdealStock, setLinkIdealStock] = useState('');

  useEffect(() => {
    if (!form.supplierId && suppliers.length > 0) {
      setForm((prev) => ({ ...prev, supplierId: suppliers[0].id }));
    }
  }, [suppliers, form.supplierId]);

  const openNew = () => {
    setEditing(null);
    setForm({
      supplierId: suppliers[0]?.id || '',
      sku: '',
      erpCode: '',
      ean: '',
      name: '',
      category: '',
      unit: 'UN',
      minStock: '10',
      idealStock: '30',
      unitPrice: '0',
      active: true,
    });
    setClientTargets([]);
    setLinkPdvId(pdvs[0]?.id || '');
    setLinkMinStock('');
    setLinkIdealStock('');
    setModalOpen(true);
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    setForm({
      supplierId: p.supplierId,
      sku: p.sku,
      erpCode: p.erpCode || '',
      ean: p.ean,
      name: p.name,
      category: p.category,
      unit: p.unit,
      minStock: String(p.minStock),
      idealStock: String(p.idealStock),
      unitPrice: String(p.unitPrice),
      active: p.active,
    });
    const existingTargets = p.clientStockTargets || [];
    setClientTargets(existingTargets);
    const firstUnlinked = pdvs.find(
      (pdv) => !existingTargets.some((t) => t.pdvId === pdv.id)
    );
    setLinkPdvId(firstUnlinked?.id || pdvs[0]?.id || '');
    setLinkMinStock('');
    setLinkIdealStock('');
    setModalOpen(true);
  };

  const handleAddClientTarget = () => {
    if (!linkPdvId) return;
    const ideal = Math.max(0, Number(linkIdealStock));
    if (Number.isNaN(ideal) || linkIdealStock.trim() === '') return;

    const min =
      linkMinStock.trim() !== ''
        ? Math.max(0, Number(linkMinStock) || 0)
        : undefined;

    setClientTargets((prev) => {
      const nextItem: ProductClientStock = {
        pdvId: linkPdvId,
        idealStock: ideal,
        ...(min !== undefined ? { minStock: min } : {}),
      };
      const exists = prev.some((t) => t.pdvId === linkPdvId);
      if (exists) {
        return prev.map((t) => (t.pdvId === linkPdvId ? nextItem : t));
      }
      return [...prev, nextItem];
    });

    setLinkMinStock('');
    setLinkIdealStock('');
  };

  const handleRemoveClientTarget = (pdvId: string) => {
    setClientTargets((prev) => prev.filter((t) => t.pdvId !== pdvId));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveProduct({
      id: editing?.id || `prod_${Date.now()}`,
      tenantId,
      supplierId: form.supplierId,
      sku: form.sku.trim(),
      erpCode: form.erpCode.trim(),
      ean: form.ean.trim(),
      name: form.name.trim(),
      category: form.category.trim() || 'Geral',
      unit: form.unit.trim().toUpperCase() || 'UN',
      minStock: Math.max(0, Number(form.minStock) || 0),
      idealStock: Math.max(0, Number(form.idealStock) || 0),
      clientStockTargets: clientTargets,
      unitPrice: Math.max(0, Number(form.unitPrice) || 0),
      active: form.active,
      createdAt: editing?.createdAt || new Date().toISOString(),
    });
    setModalOpen(false);
  };

  const parseClientTargetsFromCsv = (
    raw: string,
    rowIndex: number,
    errors: string[]
  ): ProductClientStock[] => {
    if (!raw.trim()) return [];
    const results: ProductClientStock[] = [];
    const entries = raw
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean);

    for (const entry of entries) {
      const parts = entry.split(':').map((p) => p.trim());
      if (parts.length < 2) {
        errors.push(
          `Linha ${rowIndex + 2}: formato inválido em estoque_ideal_por_cliente ("${entry}"). Use Cliente:QtdIdeal.`
        );
        continue;
      }
      const pdvRef = parts[0];
      const idealQty = Number(parts[1]);
      const minQty =
        parts[2] !== undefined && parts[2] !== '' ? Number(parts[2]) : undefined;

      const matchedPdv = pdvs.find(
        (pdv) =>
          (onlyDigits(pdvRef) &&
            onlyDigits(pdv.cnpj) === onlyDigits(pdvRef)) ||
          pdv.fantasyName.toLowerCase() === pdvRef.toLowerCase()
      );

      if (!matchedPdv) {
        errors.push(
          `Linha ${rowIndex + 2}: cliente/PDV "${pdvRef}" não encontrado para vínculo de estoque ideal.`
        );
        continue;
      }
      if (Number.isNaN(idealQty) || idealQty < 0) {
        errors.push(
          `Linha ${rowIndex + 2}: estoque ideal inválido para "${pdvRef}".`
        );
        continue;
      }

      const target: ProductClientStock = {
        pdvId: matchedPdv.id,
        idealStock: idealQty,
        ...(minQty !== undefined && !Number.isNaN(minQty) && minQty >= 0
          ? { minStock: minQty }
          : {}),
      };
      results.push(target);
    }

    return results;
  };

  const handleImportCsv = async (
    rows: Record<string, string>[]
  ): Promise<CsvImportResult> => {
    let importedCount = 0;
    const errors: string[] = [];

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const name = r['nome_produto'] || r['nome'] || '';
      const sku = r['sku'] || '';
      if (!name || !sku) {
        errors.push(`Linha ${i + 2}: sku e nome_produto são obrigatórios.`);
        continue;
      }

      const supRef = (r['fornecedor_cnpj_ou_nome'] || r['fornecedor'] || '').trim();
      const matchedSupplier = suppliers.find(
        (s) =>
          (onlyDigits(supRef) &&
            onlyDigits(s.cnpj) === onlyDigits(supRef)) ||
          s.name.toLowerCase() === supRef.toLowerCase()
      );

      if (!matchedSupplier && suppliers.length > 0 && supRef) {
        errors.push(
          `Linha ${i + 2}: fornecedor "${supRef}" não encontrado (produto não importado).`
        );
        continue;
      }

      const existing = products.find(
        (p) => p.sku.toLowerCase() === sku.toLowerCase()
      );

      const erpCode = (r['codigo_erp'] || r['erp'] || existing?.erpCode || '').trim();
      const minStock = Number(r['estoque_minimo'] || 10) || 0;
      const idealStock = Number(r['estoque_ideal'] || 30) || 0;
      const priceRaw = (r['preco_unitario'] || '0').replace(',', '.');
      const unitPrice = Number(priceRaw) || 0;
      const ativoStr = (r['ativo'] || 'SIM').toUpperCase();
      const active =
        ativoStr === 'SIM' || ativoStr === 'TRUE' || ativoStr === '1';

      const clientTargetsRaw = r['estoque_ideal_por_cliente'] || '';
      const parsedTargets = clientTargetsRaw.trim()
        ? parseClientTargetsFromCsv(clientTargetsRaw, i, errors)
        : existing?.clientStockTargets || [];

      await onSaveProduct({
        id: existing?.id || `prod_${Date.now()}_${i}`,
        tenantId,
        supplierId: matchedSupplier?.id || suppliers[0]?.id || '',
        sku: sku.trim(),
        erpCode,
        ean: (r['ean'] || '').trim(),
        name: name.trim(),
        category: (r['categoria'] || 'Geral').trim(),
        unit: (r['unidade'] || 'UN').trim().toUpperCase(),
        minStock,
        idealStock,
        clientStockTargets: parsedTargets,
        unitPrice,
        active,
        createdAt: existing?.createdAt || new Date().toISOString(),
      });
      importedCount++;
    }

    return { importedCount, errors };
  };

  const filtered = products.filter((p) => {
    if (supplierFilter && p.supplierId !== supplierFilter) return false;
    const q = search.toLowerCase();
    return (
      p.name.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q) ||
      (p.erpCode || '').toLowerCase().includes(q) ||
      p.ean.includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#0F172A] tracking-tight">
            Cadastro de Produtos
          </h1>
          <p className="text-sm text-slate-500">
            Código ERP interno, mix de produtos e estoque ideal padrão ou por
            cliente (PDV)
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white font-bold text-sm whitespace-nowrap min-h-[44px]"
        >
          <Plus className="w-4 h-4" />
          <span>Novo Produto</span>
        </button>
      </div>

      <CsvImportExportBar
        entityLabel="Produtos"
        templateFileName="ACTION_Modelo_Produtos.csv"
        headers={[
          'sku',
          'codigo_erp',
          'ean',
          'nome_produto',
          'fornecedor_cnpj_ou_nome',
          'categoria',
          'unidade',
          'estoque_minimo',
          'estoque_ideal',
          'preco_unitario',
          'estoque_ideal_por_cliente',
          'ativo',
        ]}
        exampleRows={[
          [
            'SS-REF-2L',
            'ERP-10099',
            '7891000100999',
            'Refrigerante Guaraná Serra Sul 2L (Fardo 6un)',
            suppliers[0]?.name || 'Bebidas Serra Sul',
            'Refrigerantes',
            'FD',
            12,
            36,
            34.9,
            `${pdvs[0]?.fantasyName || 'Supermercado Horizonte - Centro'}:48:15|${
              pdvs[1]?.fantasyName || 'Atacadão Paulista - Marginal'
            }:72:24`,
            'SIM',
          ],
        ]}
        onImportRows={handleImportCsv}
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="md:col-span-2 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome, SKU, Código ERP ou EAN..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#F97316] min-h-[44px]"
          />
        </div>
        <select
          value={supplierFilter}
          onChange={(e) => setSupplierFilter(e.target.value)}
          className="px-3 py-2.5 rounded-xl bg-white border border-slate-200 text-sm min-h-[44px]"
        >
          <option value="">Todos os Fornecedores</option>
          {suppliers.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
          Nenhum produto cadastrado para o filtro atual.
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-500">
                <th className="py-3.5 px-4">SKU / Cód. ERP / EAN</th>
                <th className="py-3.5 px-4">Produto</th>
                <th className="py-3.5 px-4">Fornecedor</th>
                <th className="py-3.5 px-4">Unid.</th>
                <th className="py-3.5 px-4 text-right">Est. Mín / Ideal</th>
                <th className="py-3.5 px-4 text-right">Preço Ref.</th>
                <th className="py-3.5 px-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((p) => {
                const sup = suppliers.find((s) => s.id === p.supplierId);
                const clientCount = p.clientStockTargets?.length || 0;
                return (
                  <tr key={p.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3 px-4 font-mono text-xs">
                      <div className="font-bold text-[#0F172A]">{p.sku}</div>
                      {p.erpCode ? (
                        <div className="text-[#F97316] font-bold">
                          ERP: {p.erpCode}
                        </div>
                      ) : (
                        <div className="text-slate-400">ERP: -</div>
                      )}
                      <div className="text-slate-400">{p.ean || '-'}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <Package className="w-4 h-4 text-[#F97316] shrink-0" />
                        <div>
                          <div className="font-bold text-[#0F172A]">
                            {p.name}
                          </div>
                          <div className="text-xs text-slate-500">
                            {p.category}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-700">
                      {sup?.name || 'Sem fornecedor'}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs font-bold">
                      {p.unit}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                      <div>
                        Padrão: {p.minStock} / <strong>{p.idealStock}</strong>
                      </div>
                      {clientCount > 0 && (
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          className="text-[11px] font-sans font-bold text-[#10B981] hover:underline mt-0.5 inline-flex items-center gap-1"
                        >
                          <Store className="w-3 h-3" />
                          <span>{clientCount} cliente(s) vinculado(s)</span>
                        </button>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                      R$ {p.unitPrice.toFixed(2).replace('.', ',')}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEdit(p)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold hover:bg-slate-100 mr-1.5"
                      >
                        <Edit2 className="w-3.5 h-3.5" /> Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteConfirm(p)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-[#EF4444] text-xs font-bold hover:bg-red-50"
                        aria-label="Excluir produto"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-2xl border border-slate-200"
          >
            <h2 className="text-lg font-extrabold text-[#0F172A]">
              {editing ? 'Editar Produto' : 'Cadastrar Produto'}
            </h2>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Fornecedor Vinculado *
              </label>
              <select
                required
                value={form.supplierId}
                onChange={(e) =>
                  setForm({ ...form, supplierId: e.target.value })
                }
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="">Selecione o fornecedor...</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Código SKU *
                </label>
                <input
                  type="text"
                  required
                  value={form.sku}
                  onChange={(e) => setForm({ ...form, sku: e.target.value })}
                  placeholder="Ex: SS-AGU-500"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Código ERP Interno
                </label>
                <input
                  type="text"
                  value={form.erpCode}
                  onChange={(e) =>
                    setForm({ ...form, erpCode: e.target.value })
                  }
                  placeholder="Ex: ERP-10045"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  EAN / Código Barras
                </label>
                <input
                  type="text"
                  value={form.ean}
                  onChange={(e) => setForm({ ...form, ean: e.target.value })}
                  placeholder="789..."
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Nome do Produto *
              </label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Categoria
                </label>
                <input
                  type="text"
                  value={form.category}
                  onChange={(e) =>
                    setForm({ ...form, category: e.target.value })
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Unidade (UN/CX/FD) *
                </label>
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={form.unit}
                  onChange={(e) => setForm({ ...form, unit: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm uppercase font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Est. Mínimo Padrão *
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={form.minStock}
                  onChange={(e) =>
                    setForm({ ...form, minStock: e.target.value })
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Est. Ideal Padrão *
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={form.idealStock}
                  onChange={(e) =>
                    setForm({ ...form, idealStock: e.target.value })
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Preço Ref. (R$)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={form.unitPrice}
                  onChange={(e) =>
                    setForm({ ...form, unitPrice: e.target.value })
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-mono"
                />
              </div>
            </div>

            {/* Vínculo de Estoque Ideal por Cliente (PDV) */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <div>
                <div className="text-xs font-bold text-[#0F172A] flex items-center gap-1.5">
                  <Store className="w-4 h-4 text-[#F97316]" />
                  <span>Vínculo de Estoque Ideal por Cliente (PDV)</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Configure metas específicas de reposição para cada cliente.
                  Quando o promotor gerar sugestão de pedido no PDV, este valor
                  substitui o estoque ideal padrão.
                </p>
              </div>

              {pdvs.length === 0 ? (
                <div className="text-xs text-slate-500">
                  Cadastre clientes (PDVs) primeiro para criar vínculos de
                  estoque ideal.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                  <div className="sm:col-span-6">
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Cliente / PDV
                    </label>
                    <select
                      value={linkPdvId}
                      onChange={(e) => setLinkPdvId(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white min-h-[38px]"
                    >
                      <option value="">Selecione o cliente...</option>
                      {pdvs.map((pdv) => (
                        <option key={pdv.id} value={pdv.id}>
                          {pdv.fantasyName} ({pdv.chain})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Est. Mín.
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={linkMinStock}
                      onChange={(e) => setLinkMinStock(e.target.value)}
                      placeholder={form.minStock}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-mono bg-white min-h-[38px]"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Est. Ideal *
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={linkIdealStock}
                      onChange={(e) => setLinkIdealStock(e.target.value)}
                      placeholder="Ex: 48"
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-mono bg-white min-h-[38px]"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <button
                      type="button"
                      onClick={handleAddClientTarget}
                      disabled={!linkPdvId || linkIdealStock.trim() === ''}
                      className="w-full py-2 px-3 rounded-lg bg-[#0F172A] hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-bold min-h-[38px] whitespace-nowrap"
                    >
                      Vincular
                    </button>
                  </div>
                </div>
              )}

              {clientTargets.length > 0 && (
                <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
                  {clientTargets.map((target) => {
                    const pdv = pdvs.find((x) => x.id === target.pdvId);
                    return (
                      <div
                        key={target.pdvId}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-[#0F172A] truncate">
                            {pdv?.fantasyName || 'Cliente removido'}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {pdv ? `${pdv.chain} · ${pdv.city}/${pdv.state}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums">
                          <span className="text-slate-500">
                            Mín:{' '}
                            {target.minStock !== undefined
                              ? target.minStock
                              : form.minStock}
                          </span>
                          <span className="font-bold text-[#0F172A]">
                            Ideal: {target.idealStock}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleRemoveClientTarget(target.pdvId)
                            }
                            className="p-1 rounded hover:bg-red-50 text-[#EF4444]"
                            aria-label="Remover vínculo do cliente"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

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
                Salvar Produto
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
                Excluir Produto?
              </h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Deseja remover o produto{' '}
              <strong className="text-[#0F172A]">{deleteConfirm.name}</strong> (SKU:{' '}
              {deleteConfirm.sku})?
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
                  await onDeleteProduct(target.id);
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
