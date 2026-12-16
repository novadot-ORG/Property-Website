import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, RefreshCw, Search } from 'lucide-react';
import { adminApi, getAdminToken, hasAdminPermission, type AdminUser } from '@/services/api/admin.api';
import { PageHead } from '@/components/common/PageHead';
import { TimeInput } from '@/components/ui/TimeInput';
import { useActiveVilla } from '@/hooks/useActiveVilla';
import { formatDateTimeDdMmYyyy } from '@/utils/date';

type LaundryRecord = Awaited<ReturnType<typeof adminApi.getOpsLaundry>>['records'][number];
type OpsProperty = Awaited<ReturnType<typeof adminApi.getOpsProperties>>['properties'][number];
type StockRow = Awaited<ReturnType<typeof adminApi.getOpsInventory>>['stock'][number];
type LaundrySummary = Awaited<ReturnType<typeof adminApi.getOpsLaundrySummary>>;

const LAUNDRY_STAGES = ['Dirty', 'Washing', 'Drying', 'Ironing', 'Ready', 'Damaged', 'Missing'];

const fieldLabelClass = 'text-[11px] font-medium uppercase tracking-wider text-[#5B4632]';
const fieldInputClass =
  'mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm normal-case tracking-normal text-[#241B13]';
const fieldSelectClass =
  'mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm text-[#241B13]';

export function OpsLaundryPage() {
  const navigate = useNavigate();
  const { villaName } = useActiveVilla();
  const [searchParams] = useSearchParams();
  const [records, setRecords] = useState<LaundryRecord[]>([]);
  const [summary, setSummary] = useState<LaundrySummary | null>(null);
  const [properties, setProperties] = useState<OpsProperty[]>([]);
  const [items, setItems] = useState<Array<{ item_id: string; item_name: string; unit: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState('All');
  const [showAddRecord, setShowAddRecord] = useState(false);
  const [draft, setDraft] = useState({
    property_id: '',
    item_id: '',
    clothes_type: 'Bath Towels',
    quantity: '1',
    given_time: '',
    expected_time: '',
    stage: 'Dirty',
  });
  const [addError, setAddError] = useState<string | null>(null);
  const [actingRecordId, setActingRecordId] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<AdminUser | null>(null);
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
  const [recordDraft, setRecordDraft] = useState({ property_id: '', item_id: '', quantity: '1', stage: 'Dirty' });
  const [recordEditError, setRecordEditError] = useState<string | null>(null);
  const [confirmingDeleteRecordId, setConfirmingDeleteRecordId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<{ id: string; message: string } | null>(null);

  const canCreateLaundry = hasAdminPermission(currentUser, 'laundry', 'create');
  const canEditLaundry = hasAdminPermission(currentUser, 'laundry', 'edit');
  const canDeleteLaundry = hasAdminPermission(currentUser, 'laundry', 'delete');

  const loadData = useCallback(async () => {
    const [laundryRes, summaryRes, propsRes, stockRes] = await Promise.all([
      adminApi.getOpsLaundry(),
      adminApi.getOpsLaundrySummary(),
      adminApi.getOpsProperties(),
      adminApi.getOpsInventory(),
    ]);
    setRecords(laundryRes.records);
    setSummary(summaryRes);
    setProperties(propsRes.properties);
    const distinct = new Map<string, { item_id: string; item_name: string; unit: string }>();
    for (const row of stockRes.stock as StockRow[]) {
      if (!distinct.has(row.item_id)) {
        distinct.set(row.item_id, { item_id: row.item_id, item_name: row.item_name, unit: row.unit });
      }
    }
    setItems([...distinct.values()].sort((a, b) => a.item_name.localeCompare(b.item_name)));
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
        if (!cancelled) setCurrentUser(res.user);
        try {
          await loadData();
        } catch (err) {
          if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load laundry records.');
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

  useEffect(() => {
    if (searchParams.get('action') === 'new-record') setShowAddRecord(true);
  }, [searchParams]);

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter(
      (r) =>
        r.property_name.toLowerCase() === villaName.toLowerCase() &&
        (stageFilter === 'All' || r.stage === stageFilter) &&
        (!q || r.item_name.toLowerCase().includes(q) || r.property_name.toLowerCase().includes(q) || r.id.toLowerCase().includes(q))
    );
  }, [records, search, stageFilter, villaName]);

  const handleStageChange = async (record: LaundryRecord, stage: string) => {
    setActingRecordId(record.id);
    try {
      await adminApi.updateLaundry(record.id, stage);
      setBanner(`Laundry updated: ${record.item_name} x${record.quantity} at ${record.property_name} → ${stage}.`);
      setError(null);
      await loadData();
    } catch (err) {
      setBanner(null);
      setError(err instanceof Error ? err.message : 'Failed to update laundry stage.');
    } finally {
      setActingRecordId(null);
    }
  };

  const startEditRecord = (record: LaundryRecord) => {
    setEditingRecordId(record.id);
    setConfirmingDeleteRecordId(null);
    setRecordEditError(null);
    setRecordDraft({
      property_id: record.property_id,
      item_id: record.item_id,
      quantity: String(record.quantity),
      stage: record.stage,
    });
  };

  const handleSaveRecordEdit = async () => {
    if (!editingRecordId) return;
    if (!recordDraft.property_id) {
      setRecordEditError('Select a property.');
      return;
    }
    if (!recordDraft.item_id) {
      setRecordEditError('Select an item.');
      return;
    }
    const quantity = Number(recordDraft.quantity);
    if (!Number.isInteger(quantity) || quantity <= 0) {
      setRecordEditError('Quantity must be 1 or more.');
      return;
    }
    try {
      await adminApi.updateLaundry(editingRecordId, {
        property_id: recordDraft.property_id,
        item_id: recordDraft.item_id,
        quantity,
        stage: recordDraft.stage,
      });
      setBanner(`Laundry record updated: ${quantity} unit(s) at stage ${recordDraft.stage}.`);
      setError(null);
      setEditingRecordId(null);
      setRecordEditError(null);
      await loadData();
    } catch (err) {
      setRecordEditError(err instanceof Error ? err.message : 'Failed to update laundry record.');
    }
  };

  const handleDeleteRecord = async (record: LaundryRecord) => {
    setActingRecordId(record.id);
    try {
      await adminApi.deleteLaundry(record.id);
      setConfirmingDeleteRecordId(null);
      setDeleteError(null);
      if (editingRecordId === record.id) setEditingRecordId(null);
      setBanner(`Laundry record deleted: ${record.item_name} x${record.quantity} (${record.id}).`);
      setError(null);
      await loadData();
    } catch (err) {
      setDeleteError({ id: record.id, message: err instanceof Error ? err.message : 'Failed to delete laundry record.' });
    } finally {
      setActingRecordId(null);
    }
  };

  const handleCreateRecord = async () => {
    if (!draft.property_id) {
      setAddError('Select a property.');
      return;
    }
    if (!draft.item_id) {
      setAddError('Select an item.');
      return;
    }
    const quantity = Number(draft.quantity);
    if (!Number.isInteger(quantity) || quantity <= 0) {
      setAddError('Quantity must be 1 or more.');
      return;
    }
    try {
      await adminApi.createOpsLaundry({
        property_id: draft.property_id,
        item_id: draft.item_id,
        quantity,
        stage: draft.stage,
      });
      setDraft({
        property_id: '',
        item_id: '',
        clothes_type: '',
        quantity: '1',
        given_time: '',
        expected_time: '',
        stage: 'Dirty',
      });
      setAddError(null);
      setShowAddRecord(false);
      await loadData();
      setBanner(`Laundry record created: ${quantity} unit(s) marked ${draft.stage}.`);
      setError(null);
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'Failed to create laundry record.');
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-16 text-center text-sm text-[#5B4632] sm:px-6 lg:px-8">
        <PageHead title="Laundry — Operations" description="Laundry dispatch and return tracking" />
        Loading laundry records…
      </div>
    );
  }

  const summaryCards = summary
    ? [
      { label: 'Clean Usable', value: summary.cleanUsable, sub: 'In service', alert: false },
      { label: 'Dirty', value: summary.dirty, sub: 'Awaiting wash', alert: false },
      { label: 'Processing', value: summary.processing, sub: 'Washing · Drying · Ironing', alert: false },
      { label: 'Ready', value: summary.ready, sub: 'Ready to return', alert: false },
      { label: 'Damaged', value: summary.damaged, sub: 'Out of service', alert: summary.damaged > 0 },
      { label: 'Missing', value: summary.missing, sub: 'Unaccounted', alert: summary.missing > 0 },
    ]
    : [];

  return (
    <div className="bg-[#FAF6EE] py-10">
      <PageHead title="Laundry — Operations" description="Laundry dispatch and return tracking" />
      <div className="mx-auto max-w-7xl space-y-6 px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[#5B4632]">Marking Damaged or Missing raises an alert.</p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => loadData().catch(() => { })}
              className="inline-flex items-center gap-2 rounded-xl border border-[#EAE0D0] bg-[#FFFFFF] px-3 py-2 text-xs font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
            {canCreateLaundry && (
              <button
                type="button"
                onClick={() => {
                  setShowAddRecord((v) => !v);
                  setAddError(null);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-[#241B13] px-3 py-2 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0] hover:bg-[#5B4632]"
              >
                <Plus className="h-3.5 w-3.5" /> New Laundry Record
              </button>
            )}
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

        {summary && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
            {summaryCards.map((card) => (
              <div
                key={card.label}
                className={`rounded-2xl border bg-[#FFFFFF] p-5 ${card.alert ? 'border-red-200' : 'border-[#EAE0D0]'
                  }`}
              >
                <p className={`text-xs uppercase tracking-wider ${card.alert ? 'text-red-700' : 'text-[#9A5A17]'}`}>
                  {card.label}
                </p>
                <p className={`mt-2 font-sans text-3xl font-semibold tabular-nums ${card.alert ? 'text-red-700' : 'text-[#241B13]'}`}>
                  {card.value}
                </p>
                <p className="mt-1 text-xs text-[#5B4632]">{card.sub}</p>
              </div>
            ))}
          </div>
        )}

        {editingRecordId && (
          <div className="rounded-xl border border-[#C8792C]/50 bg-[#FAF6EE] p-4">
            <p className="text-xs font-medium uppercase tracking-wider text-[#9A5A17]">Editing Record {editingRecordId}</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className={fieldLabelClass}>
                Property
                <select value={recordDraft.property_id} onChange={(e) => setRecordDraft((d) => ({ ...d, property_id: e.target.value }))} className={fieldSelectClass}>
                  <option value="">Select property</option>
                  {properties.map((p) => (<option key={p.id} value={p.id}>{p.name}</option>))}
                </select>
              </label>
              <label className={fieldLabelClass}>
                Item
                <select value={recordDraft.item_id} onChange={(e) => setRecordDraft((d) => ({ ...d, item_id: e.target.value }))} className={fieldSelectClass}>
                  <option value="">Select item</option>
                  {items.map((item) => (<option key={item.item_id} value={item.item_id}>{item.item_name} ({item.unit})</option>))}
                </select>
              </label>
              <label className={fieldLabelClass}>
                Quantity
                <input type="number" min={1} value={recordDraft.quantity} onChange={(e) => setRecordDraft((d) => ({ ...d, quantity: e.target.value }))} className={fieldInputClass} />
              </label>
              <label className={fieldLabelClass}>
                Stage
                <select value={recordDraft.stage} onChange={(e) => setRecordDraft((d) => ({ ...d, stage: e.target.value }))} className={fieldSelectClass}>
                  {LAUNDRY_STAGES.map((s) => (<option key={s} value={s}>{s}</option>))}
                </select>
              </label>
            </div>
            {recordEditError && (
              <p role="alert" className="mt-2 text-[11px] font-medium text-red-700">{recordEditError}</p>
            )}
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={handleSaveRecordEdit} className="rounded-lg bg-[#241B13] px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0]">Save Record</button>
              <button type="button" onClick={() => { setEditingRecordId(null); setRecordEditError(null); }} className="rounded-lg border border-[#EAE0D0] bg-white px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]">Cancel</button>
            </div>
          </div>
        )}

        {showAddRecord && canCreateLaundry && (
          <div className="rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] p-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className={fieldLabelClass}>
                Property
                <select
                  value={draft.property_id}
                  onChange={(e) => setDraft((d) => ({ ...d, property_id: e.target.value }))}
                  className={fieldSelectClass}
                >
                  <option value="">Select property</option>
                  {properties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className={fieldLabelClass}>
                Item
                <select
                  value={draft.item_id}
                  onChange={(e) => setDraft((d) => ({ ...d, item_id: e.target.value }))}
                  className={fieldSelectClass}
                >
                  <option value="">Select item</option>
                  {items.map((item) => (
                    <option key={item.item_id} value={item.item_id}>
                      {item.item_name} ({item.unit})
                    </option>
                  ))}
                </select>
              </label>
              <label className={fieldLabelClass}>
                Quantity
                <input
                  type="number"
                  min={1}
                  autoFocus
                  value={draft.quantity}
                  onChange={(e) => setDraft((d) => ({ ...d, quantity: e.target.value }))}
                  className={fieldInputClass}
                />
              </label>
              <label className={fieldLabelClass}>
                Stage
                <select
                  value={draft.stage}
                  onChange={(e) => setDraft((d) => ({ ...d, stage: e.target.value }))}
                  className={fieldSelectClass}
                >
                  {LAUNDRY_STAGES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
              <label className={fieldLabelClass}>
                Type of Clothes
                <select
                  value={draft.clothes_type}
                  onChange={(e) => setDraft((d) => ({ ...d, clothes_type: e.target.value }))}
                  className={fieldInputClass}
                >
                  <option value="Bath Towels">Bath Towels</option>
                  <option value="King Bedsheets">King Bedsheets</option>
                  <option value="Pillowcases">Pillowcases</option>
                  <option value="Duvet Covers">Duvet Covers</option>
                  <option value="Hand Towels">Hand Towels</option>
                  <option value="Bathrobes">Bathrobes</option>
                  <option value="Pool Towels">Pool Towels</option>
                  <option value="Table Linen">Table Linen</option>
                </select>
              </label>
              <label className={fieldLabelClass}>
                Given Time
                <TimeInput
                  value={draft.given_time}
                  onChange={(val) => setDraft((d) => ({ ...d, given_time: val }))}
                  className={fieldInputClass}
                />
              </label>
              <label className={fieldLabelClass}>
                Expected Return Time
                <TimeInput
                  value={draft.expected_time}
                  onChange={(val) => setDraft((d) => ({ ...d, expected_time: val }))}
                  className={fieldInputClass}
                />
              </label>
            </div>
            {addError && (
              <p role="alert" className="mt-2 text-[11px] font-medium text-red-700">
                {addError}
              </p>
            )}
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={handleCreateRecord}
                className="rounded-lg bg-[#241B13] px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0]"
              >
                Create Record
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowAddRecord(false);
                  setAddError(null);
                }}
                className="rounded-lg border border-[#EAE0D0] bg-white px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#5B4632]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search item, villa, record ID..."
              className="w-full rounded-xl border border-[#EAE0D0] bg-[#FFFFFF] py-2 pr-3 pl-9 text-xs text-[#241B13]"
            />
          </div>
          <select
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value)}
            aria-label="Filter by stage"
            className="rounded-xl border border-[#EAE0D0] bg-[#FFFFFF] px-3 py-2 text-xs text-[#241B13]"
          >
            <option value="All">All Stages</option>
            {LAUNDRY_STAGES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6">
          {filteredRecords.length === 0 ? (
            <p className="text-xs text-[#5B4632]">
              {records.length === 0
                ? 'No laundry records yet. Use “+ New Laundry Record” to dispatch linen.'
                : 'No records match your filters.'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EAE0D0] text-[11px] uppercase tracking-wider text-[#5B4632]">
                    <th className="py-3 pr-4">Record</th>
                    <th className="py-3 pr-4">Item</th>
                    <th className="py-3 pr-4">Villa</th>
                    <th className="py-3 pr-4">Clothes</th>
                    <th className="py-3 pr-4">Arrived Time</th>
                    <th className="py-3 pr-4">Expected Time</th>
                    <th className="py-3 pr-4">Stage</th>
                    <th className="py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE0D0]/60">
                  {filteredRecords.map((record) => (
                    <tr key={record.id} className="hover:bg-[#FAF6EE]/60">
                      <td className="py-3 pr-4 font-mono text-xs text-[#5B4632]">{record.id}</td>
                      <td className="py-3 pr-4 font-medium text-[#241B13]">{record.item_name}</td>
                      <td className="py-3 pr-4 text-[#5B4632]">{record.property_name}</td>
                      <td className="py-3 pr-4 font-medium text-[#5B4632]">{record.quantity} pcs</td>
                      <td className="py-3 pr-4 whitespace-nowrap text-xs text-[#5B4632]">
                        {formatDateTimeDdMmYyyy(record.created_at || record.updated_at)}
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap text-xs text-[#5B4632]">
                        {record.stage === 'Ready'
                          ? 'Ready now'
                          : record.stage === 'Damaged' || record.stage === 'Missing'
                            ? '—'
                            : formatDateTimeDdMmYyyy(
                              new Date(
                                new Date(record.created_at || record.updated_at || Date.now()).getTime() + 4 * 60 * 60 * 1000
                              ).toISOString()
                            )}
                      </td>
                      <td className="whitespace-nowrap py-3 pr-4">
                        <select
                          value={record.stage}
                          disabled={actingRecordId === record.id || !canEditLaundry}
                          onChange={(e) => handleStageChange(record, e.target.value)}
                          aria-label={`Stage for ${record.item_name} record ${record.id}`}
                          className={`rounded-lg border px-2 py-1.5 text-xs ${record.stage === 'Damaged' || record.stage === 'Missing'
                            ? 'border-red-300 bg-red-50 text-red-800'
                            : 'border-[#EAE0D0] bg-[#FAF6EE] text-[#241B13]'
                            }`}
                        >
                          {LAUNDRY_STAGES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3">
                        <div className="flex items-center gap-1.5 whitespace-nowrap">
                          {canEditLaundry && confirmingDeleteRecordId !== record.id && (
                            <button type="button" onClick={() => startEditRecord(record)} className="rounded-lg border border-[#EAE0D0] bg-white px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]">
                              Edit
                            </button>
                          )}
                          {canDeleteLaundry &&
                            (confirmingDeleteRecordId === record.id ? (
                              <>
                                <button type="button" disabled={actingRecordId === record.id} onClick={() => handleDeleteRecord(record)} className="rounded-lg bg-red-700 whitespace-nowrap px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-white disabled:opacity-50">
                                  Yes, Delete
                                </button>
                                <button type="button" onClick={() => {
                                        setConfirmingDeleteRecordId(null);
                                        setDeleteError(null);
                                      }} className="rounded-lg border border-[#EAE0D0] bg-white px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]">
                                  Keep
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setDeleteError(null);
                                  setConfirmingDeleteRecordId(record.id);
                                  setEditingRecordId((cur) => (cur === record.id ? null : cur));
                                }}
                                aria-label={`Delete laundry record ${record.id}`}
                                title="Delete record"
                                className="rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-red-700 hover:border-red-700"
                              >
                                Delete
                              </button>
                            ))}
                        </div>
                      {deleteError?.id === record.id && (
                        <p role="alert" className="mt-1 max-w-[240px] text-[10px] font-medium text-red-700">
                          {deleteError.message}
                        </p>
                      )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
