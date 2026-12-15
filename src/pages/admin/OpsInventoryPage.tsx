import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, RefreshCw, Search } from 'lucide-react';
import {
  adminApi,
  getAdminToken,
  type OpsPurchaseOrder,
  type OpsSupplier,
} from '@/services/api/admin.api';
import { formatCurrencyGbp } from '@/utils/format';
import { formatDateDdMmYyyy } from '@/utils/date';
import { PageHead } from '@/components/common/PageHead';
import { DateInput } from '@/components/ui/DateInput';
import { useActiveVilla } from '@/hooks/useActiveVilla';
import { Badge } from '@/components/ui/Badge';

type StockRow = Awaited<ReturnType<typeof adminApi.getOpsInventory>>['stock'][number];
type OpsProperty = Awaited<ReturnType<typeof adminApi.getOpsProperties>>['properties'][number];
type OpsRoom = Awaited<ReturnType<typeof adminApi.getOpsProperties>>['rooms'][number];
type OpsAsset = Awaited<ReturnType<typeof adminApi.getOpsAssets>>['assets'][number];

const ASSET_STATUSES = ['WORKING', 'NOT WORKING', 'UNDER MAINTENANCE', 'REPLACEMENT REQUIRED'];
const PO_STATUSES = ['Requested', 'Approved', 'Ordered', 'Delayed', 'Delivered'];

const fieldLabelClass = 'text-[11px] font-medium uppercase tracking-wider text-[#5B4632]';
const fieldInputClass =
  'mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm normal-case tracking-normal text-[#241B13]';
const fieldSelectClass =
  'mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm text-[#241B13]';

type PanelKind = 'transfer' | 'movement' | 'requirement' | null;

export function OpsInventoryPage() {
  const navigate = useNavigate();
  const { villaName } = useActiveVilla();
  const [stock, setStock] = useState<StockRow[]>([]);
  const [properties, setProperties] = useState<OpsProperty[]>([]);
  const [rooms, setRooms] = useState<OpsRoom[]>([]);
  const [assets, setAssets] = useState<OpsAsset[]>([]);
  const [suppliers, setSuppliers] = useState<OpsSupplier[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<OpsPurchaseOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [panel, setPanel] = useState<PanelKind>(null);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [transferDraft, setTransferDraft] = useState({ itemId: '', fromLocationId: '', toLocationId: '', quantity: '1' });
  const [movementDraft, setMovementDraft] = useState({
    itemId: '',
    locationId: '',
    movementType: 'restock' as 'damage' | 'consume' | 'restock',
    quantity: '1',
    notes: '',
  });
  const [requirementDraft, setRequirementDraft] = useState({ roomId: '', itemId: '', requiredQuantity: '1' });
  const [showAddAsset, setShowAddAsset] = useState(false);
  const [assetDraft, setAssetDraft] = useState({
    property_id: '',
    room_id: '',
    name: '',
    brand: '',
    model: '',
    serial_number: '',
    status: 'WORKING',
  });
  const [assetError, setAssetError] = useState<string | null>(null);
  const [actingAssetId, setActingAssetId] = useState<string | null>(null);
  const [showAddSupplier, setShowAddSupplier] = useState(false);
  const [supplierDraft, setSupplierDraft] = useState({ name: '', contact_email: '', category: '', lead_time_days: '3' });
  const [supplierError, setSupplierError] = useState<string | null>(null);
  const [showAddPo, setShowAddPo] = useState(false);
  const [poDraft, setPoDraft] = useState({ supplier_id: '', item_id: '', quantity: '1', total_cost_gbp: '', expected_date: '' });
  const [poError, setPoError] = useState<string | null>(null);
  const [actingPoId, setActingPoId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const [stockRes, propsRes, assetsRes, suppliersRes, posRes] = await Promise.all([
      adminApi.getOpsInventory(),
      adminApi.getOpsProperties(),
      adminApi.getOpsAssets(),
      adminApi.getOpsSuppliers(),
      adminApi.getOpsPurchaseOrders(),
    ]);
    setStock(stockRes.stock);
    setProperties(propsRes.properties);
    setRooms(propsRes.rooms);
    setAssets(assetsRes.assets);
    setSuppliers(suppliersRes.suppliers);
    setPurchaseOrders(posRes.purchaseOrders);
  }, []);

  useEffect(() => {
    if (!getAdminToken()) {
      navigate('/admin/operations', { replace: true });
      return;
    }
    let cancelled = false;
    adminApi
      .me()
      .then(async (res) => {
        const allowed = res.user.roles.some((r) => r.scope === 'operations' || r.scope === 'super');
        if (!allowed) {
          navigate('/admin/operations', { replace: true });
          return;
        }
        try {
          await loadData();
        } catch (err) {
          if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load inventory.');
        }
      })
      .catch(() => {
        if (!cancelled) navigate('/admin/operations', { replace: true });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadData, navigate]);

  const items = useMemo(() => {
    const map = new Map<string, { item_id: string; item_name: string; unit: string; sku: string }>();
    for (const row of stock) {
      if (!map.has(row.item_id)) {
        map.set(row.item_id, { item_id: row.item_id, item_name: row.item_name, unit: row.unit, sku: row.sku });
      }
    }
    return [...map.values()].sort((a, b) => a.item_name.localeCompare(b.item_name));
  }, [stock]);

  const locations = useMemo(() => {
    const map = new Map<string, { location_id: string; location_name: string; location_type: string }>();
    for (const row of stock) {
      if (!map.has(row.location_id)) {
        map.set(row.location_id, {
          location_id: row.location_id,
          location_name: row.location_name,
          location_type: row.location_type,
        });
      }
    }
    return [...map.values()].sort((a, b) => a.location_name.localeCompare(b.location_name));
  }, [stock]);

  const filteredStock = useMemo(() => {
    const q = search.trim().toLowerCase();
    return stock.filter(
      (row) =>
        row.location_name.toLowerCase().includes(villaName.toLowerCase()) &&
        (!q ||
          row.item_name.toLowerCase().includes(q) ||
          row.sku.toLowerCase().includes(q) ||
          row.location_name.toLowerCase().includes(q) ||
          row.category_name.toLowerCase().includes(q))
    );
  }, [stock, search, villaName]);

  const totalAvailable = stock.reduce((sum, r) => sum + Number(r.quantity_available || 0), 0);
  const totalDamaged = stock.reduce((sum, r) => sum + Number(r.quantity_damaged || 0), 0);
  const propertyNameById = useCallback(
    (id: string | null | undefined) => properties.find((p) => p.id === id)?.name ?? id ?? '—',
    [properties]
  );
  const roomsForAssetProperty = rooms.filter((room) => room.property_id === assetDraft.property_id);

  const succeed = async (message: string) => {
    setBanner(message);
    setError(null);
    setPanelError(null);
    await loadData();
  };

  const handleTransfer = async () => {
    if (!transferDraft.itemId || !transferDraft.fromLocationId || !transferDraft.toLocationId) {
      setPanelError('Select an item and both locations.');
      return;
    }
    if (transferDraft.fromLocationId === transferDraft.toLocationId) {
      setPanelError('Source and destination must be different locations.');
      return;
    }
    const quantity = Number(transferDraft.quantity);
    if (!Number.isInteger(quantity) || quantity <= 0) {
      setPanelError('Quantity must be 1 or more.');
      return;
    }
    setBusy(true);
    try {
      await adminApi.transferStock({
        itemId: transferDraft.itemId,
        fromLocationId: transferDraft.fromLocationId,
        toLocationId: transferDraft.toLocationId,
        quantity,
      });
      setPanel(null);
      await succeed(`Transferred ${quantity} unit(s) between locations.`);
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : 'Transfer failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleMovement = async () => {
    if (!movementDraft.itemId || !movementDraft.locationId) {
      setPanelError('Select an item and a location.');
      return;
    }
    const quantity = Number(movementDraft.quantity);
    if (!Number.isInteger(quantity) || quantity <= 0) {
      setPanelError('Quantity must be 1 or more.');
      return;
    }
    setBusy(true);
    try {
      await adminApi.moveStock({
        itemId: movementDraft.itemId,
        locationId: movementDraft.locationId,
        movementType: movementDraft.movementType,
        quantity,
        notes: movementDraft.notes.trim() || undefined,
      });
      setPanel(null);
      await succeed(`Stock movement recorded: ${movementDraft.movementType} x${quantity}.`);
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : 'Movement failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRequirement = async () => {
    if (!requirementDraft.roomId || !requirementDraft.itemId) {
      setPanelError('Select a room and an item.');
      return;
    }
    const requiredQuantity = Number(requirementDraft.requiredQuantity);
    if (!Number.isInteger(requiredQuantity) || requiredQuantity < 0) {
      setPanelError('Required quantity must be 0 or more.');
      return;
    }
    setBusy(true);
    try {
      await adminApi.setInventoryRequirement({
        roomId: requirementDraft.roomId,
        itemId: requirementDraft.itemId,
        requiredQuantity,
      });
      setPanel(null);
      await succeed(`Room requirement set: ${requiredQuantity} unit(s) required.`);
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : 'Failed to set requirement.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAsset = async () => {
    if (!assetDraft.property_id) {
      setAssetError('Select a property.');
      return;
    }
    if (!assetDraft.name.trim()) {
      setAssetError('Asset name is required.');
      return;
    }
    try {
      await adminApi.createOpsAsset({
        property_id: assetDraft.property_id,
        room_id: assetDraft.room_id || null,
        name: assetDraft.name.trim(),
        brand: assetDraft.brand.trim() || undefined,
        model: assetDraft.model.trim() || undefined,
        serial_number: assetDraft.serial_number.trim() || undefined,
        status: assetDraft.status,
      });
      setAssetDraft({ property_id: '', room_id: '', name: '', brand: '', model: '', serial_number: '', status: 'WORKING' });
      setAssetError(null);
      setShowAddAsset(false);
      await succeed(`Asset added: ${assetDraft.name.trim()}.`);
    } catch (err) {
      setAssetError(err instanceof Error ? err.message : 'Failed to add asset.');
    }
  };

  const handleAssetStatus = async (asset: OpsAsset, status: string) => {
    setActingAssetId(asset.id);
    try {
      await adminApi.updateAssetStatus(asset.id, status);
      await succeed(`Asset ${asset.name} marked ${status}.`);
    } catch (err) {
      setBanner(null);
      setError(err instanceof Error ? err.message : 'Failed to update asset.');
      setActingAssetId(null);
    }
  };

  const handleCreateSupplier = async () => {
    if (!supplierDraft.name.trim()) {
      setSupplierError('Supplier name is required.');
      return;
    }
    const lead = Number(supplierDraft.lead_time_days);
    if (!Number.isInteger(lead) || lead < 0) {
      setSupplierError('Lead time must be 0 or more days.');
      return;
    }
    try {
      await adminApi.createOpsSupplier({
        name: supplierDraft.name.trim(),
        contact_email: supplierDraft.contact_email.trim() || undefined,
        category: supplierDraft.category.trim() || undefined,
        lead_time_days: lead,
      });
      setSupplierDraft({ name: '', contact_email: '', category: '', lead_time_days: '3' });
      setSupplierError(null);
      setShowAddSupplier(false);
      await succeed(`Supplier added: ${supplierDraft.name.trim()}.`);
    } catch (err) {
      setSupplierError(err instanceof Error ? err.message : 'Failed to add supplier.');
    }
  };

  const handleCreatePo = async () => {
    if (!poDraft.supplier_id || !poDraft.item_id) {
      setPoError('Select a supplier and an item.');
      return;
    }
    const quantity = Number(poDraft.quantity);
    if (!Number.isInteger(quantity) || quantity <= 0) {
      setPoError('Quantity must be 1 or more.');
      return;
    }
    const total = poDraft.total_cost_gbp.trim() === '' ? 0 : Number(poDraft.total_cost_gbp);
    if (!Number.isFinite(total) || total < 0) {
      setPoError('Enter a valid total cost (£).');
      return;
    }
    try {
      await adminApi.createOpsPurchaseOrder({
        supplier_id: poDraft.supplier_id,
        item_id: poDraft.item_id,
        quantity,
        total_cost_gbp: total,
        expected_date: poDraft.expected_date || null,
      });
      setPoDraft({ supplier_id: '', item_id: '', quantity: '1', total_cost_gbp: '', expected_date: '' });
      setPoError(null);
      setShowAddPo(false);
      await succeed(`Purchase order created for ${quantity} unit(s).`);
    } catch (err) {
      setPoError(err instanceof Error ? err.message : 'Failed to create purchase order.');
    }
  };

  const handlePoStatus = async (po: OpsPurchaseOrder, status: string) => {
    setActingPoId(po.id);
    try {
      await adminApi.updateOpsPurchaseOrder(po.id, status);
      await succeed(
        status === 'Delivered'
          ? `Purchase order ${po.id} delivered — stock added to the central warehouse.`
          : `Purchase order ${po.id} marked ${status}.`
      );
    } catch (err) {
      setBanner(null);
      setError(err instanceof Error ? err.message : 'Failed to update purchase order.');
      setActingPoId(null);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-16 text-center text-sm text-[#5B4632] sm:px-6 lg:px-8">
        <PageHead title="Inventory — Operations" description="Stock, assets, suppliers and purchase orders" />
        Loading inventory…
      </div>
    );
  }

  const panelButtonClass = (kind: PanelKind) =>
    `rounded-lg px-3 py-1.5 text-[11px] font-medium uppercase tracking-wider ${
      panel === kind
        ? 'bg-[#241B13] text-[#F4D9A0]'
        : 'border border-[#EAE0D0] bg-white text-[#5B4632] hover:border-[#5B4632]'
    }`;

  return (
    <div className="bg-[#FAF6EE] py-10">
      <PageHead title="Inventory — Operations" description="Stock, transfers, assets, suppliers and purchase orders" />
      <div className="mx-auto max-w-7xl space-y-6 px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[#5B4632]">
            {items.length} item(s) · {totalAvailable} unit(s) available · {totalDamaged} damaged
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <a href="#assets" className="rounded-lg border border-[#EAE0D0] bg-white px-3 py-2 text-[11px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]">
              Assets
            </a>
            <a href="#suppliers" className="rounded-lg border border-[#EAE0D0] bg-white px-3 py-2 text-[11px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]">
              Suppliers &amp; Orders
            </a>
            <button
              type="button"
              onClick={() => loadData().catch(() => {})}
              className="inline-flex items-center gap-2 rounded-xl border border-[#EAE0D0] bg-[#FFFFFF] px-3 py-2 text-xs font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
          </div>
        </div>

        {banner && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900">
            {banner}
          </div>
        )}
        {error && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
            {error}
          </div>
        )}

        {/* Stock actions */}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => { setPanel(panel === 'transfer' ? null : 'transfer'); setPanelError(null); }} className={panelButtonClass('transfer')}>
            Transfer Stock
          </button>
          <button type="button" onClick={() => { setPanel(panel === 'movement' ? null : 'movement'); setPanelError(null); }} className={panelButtonClass('movement')}>
            Record Movement
          </button>
          <button type="button" onClick={() => { setPanel(panel === 'requirement' ? null : 'requirement'); setPanelError(null); }} className={panelButtonClass('requirement')}>
            Set Room Requirement
          </button>
        </div>

        {panel === 'transfer' && (
          <div className="rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] p-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className={fieldLabelClass}>
                Item
                <select value={transferDraft.itemId} onChange={(e) => setTransferDraft((d) => ({ ...d, itemId: e.target.value }))} className={fieldSelectClass}>
                  <option value="">Select item</option>
                  {items.map((i) => (<option key={i.item_id} value={i.item_id}>{i.item_name} ({i.unit})</option>))}
                </select>
              </label>
              <label className={fieldLabelClass}>
                From Location
                <select value={transferDraft.fromLocationId} onChange={(e) => setTransferDraft((d) => ({ ...d, fromLocationId: e.target.value }))} className={fieldSelectClass}>
                  <option value="">Select source</option>
                  {locations.map((l) => (<option key={l.location_id} value={l.location_id}>{l.location_name} ({l.location_type})</option>))}
                </select>
              </label>
              <label className={fieldLabelClass}>
                To Location
                <select value={transferDraft.toLocationId} onChange={(e) => setTransferDraft((d) => ({ ...d, toLocationId: e.target.value }))} className={fieldSelectClass}>
                  <option value="">Select destination</option>
                  {locations.map((l) => (<option key={l.location_id} value={l.location_id}>{l.location_name} ({l.location_type})</option>))}
                </select>
              </label>
              <label className={fieldLabelClass}>
                Quantity
                <input type="number" min={1} value={transferDraft.quantity} onChange={(e) => setTransferDraft((d) => ({ ...d, quantity: e.target.value }))} className={fieldInputClass} />
              </label>
            </div>
            {panelError && <p role="alert" className="mt-2 text-[11px] font-medium text-red-700">{panelError}</p>}
            <div className="mt-3 flex gap-2">
              <button type="button" disabled={busy} onClick={handleTransfer} className="rounded-lg bg-[#241B13] px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0] disabled:opacity-50">
                {busy ? 'Transferring…' : 'Transfer'}
              </button>
              <button type="button" onClick={() => { setPanel(null); setPanelError(null); }} className="rounded-lg border border-[#EAE0D0] bg-white px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]">Cancel</button>
            </div>
          </div>
        )}

        {panel === 'movement' && (
          <div className="rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] p-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <label className={fieldLabelClass}>
                Item
                <select value={movementDraft.itemId} onChange={(e) => setMovementDraft((d) => ({ ...d, itemId: e.target.value }))} className={fieldSelectClass}>
                  <option value="">Select item</option>
                  {items.map((i) => (<option key={i.item_id} value={i.item_id}>{i.item_name} ({i.unit})</option>))}
                </select>
              </label>
              <label className={fieldLabelClass}>
                Location
                <select value={movementDraft.locationId} onChange={(e) => setMovementDraft((d) => ({ ...d, locationId: e.target.value }))} className={fieldSelectClass}>
                  <option value="">Select location</option>
                  {locations.map((l) => (<option key={l.location_id} value={l.location_id}>{l.location_name} ({l.location_type})</option>))}
                </select>
              </label>
              <label className={fieldLabelClass}>
                Movement Type
                <select value={movementDraft.movementType} onChange={(e) => setMovementDraft((d) => ({ ...d, movementType: e.target.value as typeof d.movementType }))} className={fieldSelectClass}>
                  <option value="restock">Restock (+)</option>
                  <option value="consume">Consume (−)</option>
                  <option value="damage">Damage (−, damaged +)</option>
                </select>
              </label>
              <label className={fieldLabelClass}>
                Quantity
                <input type="number" min={1} value={movementDraft.quantity} onChange={(e) => setMovementDraft((d) => ({ ...d, quantity: e.target.value }))} className={fieldInputClass} />
              </label>
              <label className={fieldLabelClass}>
                Notes (optional)
                <input type="text" value={movementDraft.notes} onChange={(e) => setMovementDraft((d) => ({ ...d, notes: e.target.value }))} placeholder="Reason" className={fieldInputClass} />
              </label>
            </div>
            {panelError && <p role="alert" className="mt-2 text-[11px] font-medium text-red-700">{panelError}</p>}
            <div className="mt-3 flex gap-2">
              <button type="button" disabled={busy} onClick={handleMovement} className="rounded-lg bg-[#241B13] px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0] disabled:opacity-50">
                {busy ? 'Saving…' : 'Record Movement'}
              </button>
              <button type="button" onClick={() => { setPanel(null); setPanelError(null); }} className="rounded-lg border border-[#EAE0D0] bg-white px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]">Cancel</button>
            </div>
          </div>
        )}

        {panel === 'requirement' && (
          <div className="rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] p-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className={fieldLabelClass}>
                Room
                <select value={requirementDraft.roomId} onChange={(e) => setRequirementDraft((d) => ({ ...d, roomId: e.target.value }))} className={fieldSelectClass}>
                  <option value="">Select room</option>
                  {rooms.map((room) => (
                    <option key={room.id} value={room.id}>
                      {propertyNameById(room.property_id)} · {room.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className={fieldLabelClass}>
                Item
                <select value={requirementDraft.itemId} onChange={(e) => setRequirementDraft((d) => ({ ...d, itemId: e.target.value }))} className={fieldSelectClass}>
                  <option value="">Select item</option>
                  {items.map((i) => (<option key={i.item_id} value={i.item_id}>{i.item_name} ({i.unit})</option>))}
                </select>
              </label>
              <label className={fieldLabelClass}>
                Required Quantity
                <input type="number" min={0} value={requirementDraft.requiredQuantity} onChange={(e) => setRequirementDraft((d) => ({ ...d, requiredQuantity: e.target.value }))} className={fieldInputClass} />
              </label>
            </div>
            <p className="mt-2 text-[11px] text-[#5B4632]">
              Rooms below their requirement appear as shortages on the Dashboard.
            </p>
            {panelError && <p role="alert" className="mt-2 text-[11px] font-medium text-red-700">{panelError}</p>}
            <div className="mt-3 flex gap-2">
              <button type="button" disabled={busy} onClick={handleRequirement} className="rounded-lg bg-[#241B13] px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0] disabled:opacity-50">
                {busy ? 'Saving…' : 'Set Requirement'}
              </button>
              <button type="button" onClick={() => { setPanel(null); setPanelError(null); }} className="rounded-lg border border-[#EAE0D0] bg-white px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]">Cancel</button>
            </div>
          </div>
        )}

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#5B4632]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search item, SKU, location..."
            className="w-full rounded-xl border border-[#EAE0D0] bg-[#FFFFFF] py-2 pr-3 pl-9 text-xs text-[#241B13]"
          />
        </div>

        <section id="stock" className="scroll-mt-28 rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6">
          <h2 className="font-editorial text-2xl text-[#241B13]">Current Stock ({filteredStock.length})</h2>
          {filteredStock.length === 0 ? (
            <p className="mt-4 text-xs text-[#5B4632]">No stock rows match. Record a restock movement to create stock.</p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EAE0D0] text-[11px] uppercase tracking-wider text-[#5B4632]">
                    <th className="py-3 pr-4">Item</th>
                    <th className="py-3 pr-4">Category</th>
                    <th className="py-3 pr-4">Location</th>
                    <th className="py-3 pr-4">Available</th>
                    <th className="py-3 pr-4">Dirty</th>
                    <th className="py-3">Damaged</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE0D0]/60">
                  {filteredStock.map((row) => (
                    <tr key={row.id} className="hover:bg-[#FAF6EE]/60">
                      <td className="py-3 pr-4">
                        <p className="font-medium text-[#241B13]">{row.item_name}</p>
                        <p className="text-xs text-[#5B4632]">{row.sku} · {row.unit}</p>
                      </td>
                      <td className="py-3 pr-4 text-[#5B4632]">{row.category_name}</td>
                      <td className="py-3 pr-4 text-[#5B4632]">
                        {row.location_name}
                        <span className="block text-[11px]">{row.location_type}</span>
                      </td>
                      <td className={`py-3 pr-4 font-semibold ${row.quantity_available <= 0 ? 'text-red-700' : 'text-emerald-800'}`}>
                        {row.quantity_available}
                      </td>
                      <td className="py-3 pr-4 text-[#5B4632]">{row.quantity_dirty}</td>
                      <td className={`py-3 ${row.quantity_damaged > 0 ? 'font-semibold text-red-700' : 'text-[#5B4632]'}`}>
                        {row.quantity_damaged}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Assets */}
        <section id="assets" className="scroll-mt-28 rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-editorial text-2xl text-[#241B13]">Assets ({assets.length})</h2>
            <button
              type="button"
              onClick={() => { setShowAddAsset((v) => !v); setAssetError(null); }}
              className="inline-flex items-center gap-1 rounded-lg bg-[#241B13] px-3 py-1.5 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0] hover:bg-[#5B4632]"
            >
              <Plus className="h-3.5 w-3.5" /> Add Asset
            </button>
          </div>
          {showAddAsset && (
            <div className="mt-4 rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] p-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className={fieldLabelClass}>
                  Property
                  <select value={assetDraft.property_id} onChange={(e) => setAssetDraft((d) => ({ ...d, property_id: e.target.value, room_id: '' }))} className={fieldSelectClass}>
                    <option value="">Select property</option>
                    {properties.map((p) => (<option key={p.id} value={p.id}>{p.name}</option>))}
                  </select>
                </label>
                <label className={fieldLabelClass}>
                  Room (optional)
                  <select value={assetDraft.room_id} onChange={(e) => setAssetDraft((d) => ({ ...d, room_id: e.target.value }))} disabled={!assetDraft.property_id} className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm text-[#241B13] disabled:opacity-60">
                    <option value="">Whole villa</option>
                    {roomsForAssetProperty.map((room) => (
                      <option key={room.id} value={room.id}>{room.name}</option>
                    ))}
                  </select>
                </label>
                <label className={fieldLabelClass}>
                  Asset Name
                  <input type="text" autoFocus value={assetDraft.name} onChange={(e) => setAssetDraft((d) => ({ ...d, name: e.target.value }))} placeholder="e.g. Sauna Heater" className={fieldInputClass} />
                </label>
                <label className={fieldLabelClass}>
                  Status
                  <select value={assetDraft.status} onChange={(e) => setAssetDraft((d) => ({ ...d, status: e.target.value }))} className={fieldSelectClass}>
                    {ASSET_STATUSES.map((s) => (<option key={s} value={s}>{s}</option>))}
                  </select>
                </label>
                <label className={fieldLabelClass}>
                  Brand
                  <input type="text" value={assetDraft.brand} onChange={(e) => setAssetDraft((d) => ({ ...d, brand: e.target.value }))} className={fieldInputClass} />
                </label>
                <label className={fieldLabelClass}>
                  Model
                  <input type="text" value={assetDraft.model} onChange={(e) => setAssetDraft((d) => ({ ...d, model: e.target.value }))} className={fieldInputClass} />
                </label>
                <label className={fieldLabelClass}>
                  Serial Number
                  <input type="text" value={assetDraft.serial_number} onChange={(e) => setAssetDraft((d) => ({ ...d, serial_number: e.target.value }))} className={fieldInputClass} />
                </label>
              </div>
              {assetError && <p role="alert" className="mt-2 text-[11px] font-medium text-red-700">{assetError}</p>}
              <div className="mt-3 flex gap-2">
                <button type="button" onClick={handleCreateAsset} className="rounded-lg bg-[#241B13] px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0]">Add Asset</button>
                <button type="button" onClick={() => { setShowAddAsset(false); setAssetError(null); }} className="rounded-lg border border-[#EAE0D0] bg-white px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]">Cancel</button>
              </div>
            </div>
          )}
          {assets.length === 0 ? (
            <p className="mt-4 text-xs text-[#5B4632]">No assets recorded yet.</p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EAE0D0] text-[11px] uppercase tracking-wider text-[#5B4632]">
                    <th className="py-3 pr-4">Asset</th>
                    <th className="py-3 pr-4">Villa · Room</th>
                    <th className="py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE0D0]/60">
                  {assets.map((asset) => (
                    <tr key={asset.id} className="hover:bg-[#FAF6EE]/60">
                      <td className="py-3 pr-4">
                        <p className="font-medium text-[#241B13]">{asset.name}</p>
                        <p className="text-xs text-[#5B4632]">
                          {[asset.brand, asset.model].filter(Boolean).join(' · ') || '—'}
                        </p>
                      </td>
                      <td className="py-3 pr-4 text-[#5B4632]">
                        {asset.property_name}
                        {asset.room_name ? ` · ${asset.room_name}` : ''}
                      </td>
                      <td className="py-3">
                        <div className="flex items-center gap-2">
                          <select
                            value={asset.status}
                            disabled={actingAssetId === asset.id}
                            onChange={(e) => handleAssetStatus(asset, e.target.value)}
                            aria-label={`Status for ${asset.name}`}
                            className="rounded-lg border border-[#EAE0D0] bg-[#FAF6EE] px-2 py-1.5 text-xs text-[#241B13]"
                          >
                            {ASSET_STATUSES.map((s) => (<option key={s} value={s}>{s}</option>))}
                          </select>
                          {asset.status !== 'WORKING' && <Badge tone="gold">Attention</Badge>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Suppliers & Purchase Orders */}
        <section id="suppliers" className="scroll-mt-28 space-y-6 rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-editorial text-2xl text-[#241B13]">Suppliers ({suppliers.length})</h2>
            <button
              type="button"
              onClick={() => { setShowAddSupplier((v) => !v); setSupplierError(null); }}
              className="inline-flex items-center gap-1 rounded-lg bg-[#241B13] px-3 py-1.5 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0] hover:bg-[#5B4632]"
            >
              <Plus className="h-3.5 w-3.5" /> Add Supplier
            </button>
          </div>
          {showAddSupplier && (
            <div className="rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] p-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className={fieldLabelClass}>
                  Name
                  <input type="text" autoFocus value={supplierDraft.name} onChange={(e) => setSupplierDraft((d) => ({ ...d, name: e.target.value }))} placeholder="e.g. Cotswold Linen Co" className={fieldInputClass} />
                </label>
                <label className={fieldLabelClass}>
                  Contact Email
                  <input type="email" value={supplierDraft.contact_email} onChange={(e) => setSupplierDraft((d) => ({ ...d, contact_email: e.target.value }))} className={fieldInputClass} />
                </label>
                <label className={fieldLabelClass}>
                  Category
                  <input type="text" value={supplierDraft.category} onChange={(e) => setSupplierDraft((d) => ({ ...d, category: e.target.value }))} placeholder="Linen / Cleaning / General" className={fieldInputClass} />
                </label>
                <label className={fieldLabelClass}>
                  Lead Time (days)
                  <input type="number" min={0} value={supplierDraft.lead_time_days} onChange={(e) => setSupplierDraft((d) => ({ ...d, lead_time_days: e.target.value }))} className={fieldInputClass} />
                </label>
              </div>
              {supplierError && <p role="alert" className="mt-2 text-[11px] font-medium text-red-700">{supplierError}</p>}
              <div className="mt-3 flex gap-2">
                <button type="button" onClick={handleCreateSupplier} className="rounded-lg bg-[#241B13] px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0]">Add Supplier</button>
                <button type="button" onClick={() => { setShowAddSupplier(false); setSupplierError(null); }} className="rounded-lg border border-[#EAE0D0] bg-white px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]">Cancel</button>
              </div>
            </div>
          )}
          {suppliers.length === 0 ? (
            <p className="text-xs text-[#5B4632]">No suppliers yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EAE0D0] text-[11px] uppercase tracking-wider text-[#5B4632]">
                    <th className="py-3 pr-4">Supplier</th>
                    <th className="py-3 pr-4">Category</th>
                    <th className="py-3">Lead Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE0D0]/60">
                  {suppliers.map((supplier) => (
                    <tr key={supplier.id} className="hover:bg-[#FAF6EE]/60">
                      <td className="py-3 pr-4">
                        <p className="font-medium text-[#241B13]">{supplier.name}</p>
                        <p className="text-xs text-[#5B4632]">{supplier.contact_email || '—'}</p>
                      </td>
                      <td className="py-3 pr-4 text-[#5B4632]">{supplier.category}</td>
                      <td className="py-3 text-[#5B4632]">{supplier.lead_time_days} day(s)</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="border-t border-[#EAE0D0] pt-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-editorial text-xl text-[#241B13]">Purchase Orders ({purchaseOrders.length})</h3>
              <button
                type="button"
                onClick={() => { setShowAddPo((v) => !v); setPoError(null); }}
                className="inline-flex items-center gap-1 rounded-lg bg-[#241B13] px-3 py-1.5 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0] hover:bg-[#5B4632]"
              >
                <Plus className="h-3.5 w-3.5" /> New Purchase Order
              </button>
            </div>
            <p className="mt-1 text-[11px] text-[#5B4632]">
              Marking an order Delivered adds its quantity to central warehouse stock; Delayed raises an alert.
            </p>
            {showAddPo && (
              <div className="mt-4 rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] p-4">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  <label className={fieldLabelClass}>
                    Supplier
                    <select value={poDraft.supplier_id} onChange={(e) => setPoDraft((d) => ({ ...d, supplier_id: e.target.value }))} className={fieldSelectClass}>
                      <option value="">Select supplier</option>
                      {suppliers.map((s) => (<option key={s.id} value={s.id}>{s.name}</option>))}
                    </select>
                  </label>
                  <label className={fieldLabelClass}>
                    Item
                    <select value={poDraft.item_id} onChange={(e) => setPoDraft((d) => ({ ...d, item_id: e.target.value }))} className={fieldSelectClass}>
                      <option value="">Select item</option>
                      {items.map((i) => (<option key={i.item_id} value={i.item_id}>{i.item_name} ({i.unit})</option>))}
                    </select>
                  </label>
                  <label className={fieldLabelClass}>
                    Quantity
                    <input type="number" min={1} value={poDraft.quantity} onChange={(e) => setPoDraft((d) => ({ ...d, quantity: e.target.value }))} className={fieldInputClass} />
                  </label>
                  <label className={fieldLabelClass}>
                    Total Cost (£)
                    <input type="number" min={0} step="any" value={poDraft.total_cost_gbp} onChange={(e) => setPoDraft((d) => ({ ...d, total_cost_gbp: e.target.value }))} placeholder="0" className={fieldInputClass} />
                  </label>
                  <label className={fieldLabelClass}>
                    Expected Date
                    <DateInput
                      id="po-expected-date"
                      value={poDraft.expected_date}
                      onChange={(iso) => setPoDraft((d) => ({ ...d, expected_date: iso }))}
                      className={fieldInputClass}
                    />
                  </label>
                </div>
                {poError && <p role="alert" className="mt-2 text-[11px] font-medium text-red-700">{poError}</p>}
                <div className="mt-3 flex gap-2">
                  <button type="button" onClick={handleCreatePo} className="rounded-lg bg-[#241B13] px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0]">Create Order</button>
                  <button type="button" onClick={() => { setShowAddPo(false); setPoError(null); }} className="rounded-lg border border-[#EAE0D0] bg-white px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]">Cancel</button>
                </div>
              </div>
            )}
            {purchaseOrders.length === 0 ? (
              <p className="mt-4 text-xs text-[#5B4632]">No purchase orders yet.</p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#EAE0D0] text-[11px] uppercase tracking-wider text-[#5B4632]">
                      <th className="py-3 pr-4">Order</th>
                      <th className="py-3 pr-4">Supplier · Item</th>
                      <th className="py-3 pr-4">Qty</th>
                      <th className="py-3 pr-4">Total</th>
                      <th className="py-3 pr-4">Expected</th>
                      <th className="py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAE0D0]/60">
                    {purchaseOrders.map((po) => (
                      <tr key={po.id} className="hover:bg-[#FAF6EE]/60">
                        <td className="py-3 pr-4 font-mono text-xs text-[#5B4632]">{po.id}</td>
                        <td className="py-3 pr-4">
                          <p className="font-medium text-[#241B13]">{po.supplier_name}</p>
                          <p className="text-xs text-[#5B4632]">{po.item_name}</p>
                        </td>
                        <td className="py-3 pr-4 text-[#5B4632]">{po.quantity}</td>
                        <td className="whitespace-nowrap py-3 pr-4 font-medium text-[#241B13]">{formatCurrencyGbp(po.total_cost_gbp)}</td>
                        <td className="py-3 pr-4 text-[#5B4632]">{formatDateDdMmYyyy(po.expected_date)}</td>
                        <td className="py-3">
                          <select
                            value={po.status}
                            disabled={actingPoId === po.id}
                            onChange={(e) => handlePoStatus(po, e.target.value)}
                            aria-label={`Status for purchase order ${po.id}`}
                            className="rounded-lg border border-[#EAE0D0] bg-[#FAF6EE] px-2 py-1.5 text-xs text-[#241B13]"
                          >
                            {PO_STATUSES.map((s) => (<option key={s} value={s}>{s}</option>))}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
