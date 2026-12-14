import { Fragment, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CheckSquare,
  PackageCheck,
  Plus,
  ShoppingCart,
  Sparkles,
  Trash2,
  Square,
} from 'lucide-react';
import { adminApi, getAdminToken, setAdminToken, type AdminUser } from '@/services/api/admin.api';
import {
  loadCaretakerProfiles,
  saveCaretakerProfiles,
  type CaretakerProfile,
  type CaretakerStockItem,
  type CaretakerVillaData,
} from '@/data/caretakerData';
import { PageHead } from '@/components/common/PageHead';
import { Badge } from '@/components/ui/Badge';

type OpsTab = 'my-villa' | 'alerts';

const OPS_TABS: OpsTab[] = ['my-villa', 'alerts'];

interface BuyRequest {
  id: string;
  villaId: string;
  stockId: string;
  name: string;
  unit: string;
  quantity: number;
  status: 'Requested' | 'Received' | 'Cancelled';
  requestedAt: string;
}

const BUY_REQUESTS_KEY = 'aureva_ops_buy_requests_v1';

function loadBuyRequests(): BuyRequest[] {
  try {
    const raw = localStorage.getItem(BUY_REQUESTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as BuyRequest[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveBuyRequests(requests: BuyRequest[]) {
  try {
    localStorage.setItem(BUY_REQUESTS_KEY, JSON.stringify(requests));
  } catch {
    // ignore storage quota errors
  }
}

function parseWholeNumber(value: string): number {
  const trimmed = value.trim();
  return /^\d+$/.test(trimmed) ? Number(trimmed) : NaN;
}

export function OperationsAdminPage() {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [email, setEmail] = useState('ops@aureva.co.uk');
  const [password, setPassword] = useState('Operations123!');
  const [authError, setAuthError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [searchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const tab: OpsTab = OPS_TABS.includes(tabParam as OpsTab) ? (tabParam as OpsTab) : 'my-villa';
  const [villaProfile, setVillaProfile] = useState<CaretakerProfile>(() => loadCaretakerProfiles()[0]!);
  const [selectedVillaId, setSelectedVillaId] = useState<string>(
    () => loadCaretakerProfiles()[0]!.assignedVillas[0]!.id
  );
  const [buyRequests, setBuyRequests] = useState<BuyRequest[]>(() => loadBuyRequests());
  const [buyingStockId, setBuyingStockId] = useState<string | null>(null);
  const [buyQty, setBuyQty] = useState('');
  const [buyError, setBuyError] = useState<string | null>(null);
  const [cleanerIssued, setCleanerIssued] = useState<string[]>([]);
  const [editingStockId, setEditingStockId] = useState<string | null>(null);
  const [stockError, setStockError] = useState<string | null>(null);
  const [stockDraft, setStockDraft] = useState<{
    name: string;
    category: CaretakerStockItem['category'];
    unit: string;
    available: string;
    required: string;
    backup: string;
  }>({ name: '', category: 'Clothes & Linen', unit: '', available: '', required: '', backup: '' });
  const [editingLaundryId, setEditingLaundryId] = useState<string | null>(null);
  const [laundryDraft, setLaundryDraft] = useState({ inLaundry: 0, sent: '', eta: '' });
  const [showAddChecklist, setShowAddChecklist] = useState(false);
  const [newChecklistTask, setNewChecklistTask] = useState('');
  const [checklistError, setChecklistError] = useState<string | null>(null);
  const [showAddStock, setShowAddStock] = useState(false);
  const [newStockDraft, setNewStockDraft] = useState<{
    name: string;
    category: CaretakerStockItem['category'];
    unit: string;
    available: string;
    required: string;
    backup: string;
  }>({ name: '', category: 'Clothes & Linen', unit: '', available: '0', required: '0', backup: '0' });
  const [addStockError, setAddStockError] = useState<string | null>(null);
  const [showAddLaundry, setShowAddLaundry] = useState(false);
  const [newLaundryDraft, setNewLaundryDraft] = useState({ stockId: '', inLaundry: '', sent: '', eta: '' });
  const [addLaundryError, setAddLaundryError] = useState<string | null>(null);
  const [confirmingDeleteChecklistId, setConfirmingDeleteChecklistId] = useState<string | null>(null);
  const [confirmingDeleteStockId, setConfirmingDeleteStockId] = useState<string | null>(null);
  const [confirmingDeleteLaundryId, setConfirmingDeleteLaundryId] = useState<string | null>(null);
  const [alerts, setAlerts] = useState<Awaited<ReturnType<typeof adminApi.getOpsAlerts>>['alerts']>([]);
  const [actionBanner, setActionBanner] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const al = await adminApi.getOpsAlerts();
    setAlerts(al.alerts);
  }, []);

  const persistBuyRequests = (next: BuyRequest[]) => {
    setBuyRequests(next);
    saveBuyRequests(next);
  };

  const updateStockItem = (
    villaId: string,
    stockId: string,
    updater: (item: CaretakerStockItem) => CaretakerStockItem
  ) => {
    setVillaProfile((prev) => {
      const updated: CaretakerProfile = {
        ...prev,
        assignedVillas: prev.assignedVillas.map((v) =>
          v.id !== villaId
            ? v
            : { ...v, stock: v.stock.map((item) => (item.id === stockId ? updater(item) : item)) }
        ),
      };
      const all = loadCaretakerProfiles().map((p) => (p.id === updated.id ? updated : p));
      saveCaretakerProfiles(all);
      return updated;
    });
  };

  const startEditStock = (item: CaretakerStockItem) => {
    setEditingStockId(item.id);
    setStockError(null);
    setBuyingStockId(null);
    setBuyError(null);
    setConfirmingDeleteStockId(null);
    setStockDraft({
      name: item.name,
      category: item.category,
      unit: item.unit,
      available: String(item.available),
      required: String(item.required),
      backup: String(item.backup),
    });
  };

  const handleSaveStock = (villaId: string, stockId: string) => {
    const name = stockDraft.name.trim();
    const unit = stockDraft.unit.trim();
    const available = parseWholeNumber(stockDraft.available);
    const required = parseWholeNumber(stockDraft.required);
    const backup = parseWholeNumber(stockDraft.backup);
    if (!name || !unit) {
      setStockError('Product name and unit are required.');
      return;
    }
    if ([available, required, backup].some((v) => !Number.isInteger(v) || v < 0)) {
      setStockError('Available, Required and Backup must be whole numbers of 0 or above.');
      return;
    }
    updateStockItem(villaId, stockId, (item) => ({
      ...item,
      name,
      category: stockDraft.category,
      unit,
      available,
      required,
      backup,
    }));
    setEditingStockId(null);
    setStockError(null);
    setActionBanner(
      `Stock updated for ${name}: ${available} ${unit} available, ${required} required, ${backup} backup.`
    );
  };

  const startBuyStock = (item: CaretakerStockItem, shortage: number) => {
    setBuyingStockId(item.id);
    setBuyQty(String(shortage));
    setBuyError(null);
    setEditingStockId(null);
    setStockError(null);
    setConfirmingDeleteStockId(null);
  };

  const handleCreateBuyRequest = (villaId: string, villaName: string, item: CaretakerStockItem) => {
    const quantity = parseWholeNumber(buyQty);
    if (!Number.isInteger(quantity) || quantity <= 0) {
      setBuyError('Enter a buy quantity of 1 or more.');
      return;
    }
    const request: BuyRequest = {
      id: `BUY-${Date.now().toString(36).toUpperCase()}`,
      villaId,
      stockId: item.id,
      name: item.name,
      unit: item.unit,
      quantity,
      status: 'Requested',
      requestedAt: new Date().toLocaleString(),
    };
    persistBuyRequests([...buyRequests, request]);
    setBuyingStockId(null);
    setBuyError(null);
    setActionBanner(`Buy requested: ${quantity} ${item.unit} of ${item.name} for ${villaName}.`);
  };

  const handleReceiveBuyRequest = (request: BuyRequest) => {
    updateStockItem(request.villaId, request.stockId, (item) => ({
      ...item,
      available: item.available + request.quantity,
    }));
    persistBuyRequests(
      buyRequests.map((r) => (r.id === request.id ? { ...r, status: 'Received' as const } : r))
    );
    setActionBanner(
      `Received ${request.quantity} ${request.unit} of ${request.name} — available stock updated.`
    );
  };

  const handleCancelBuyRequest = (request: BuyRequest) => {
    persistBuyRequests(
      buyRequests.map((r) => (r.id === request.id ? { ...r, status: 'Cancelled' as const } : r))
    );
    setActionBanner(`Buy request cancelled for ${request.name}.`);
  };

  const updateVilla = (villaId: string, updater: (villa: CaretakerVillaData) => CaretakerVillaData) => {
    setVillaProfile((prev) => {
      const updated: CaretakerProfile = {
        ...prev,
        assignedVillas: prev.assignedVillas.map((v) => (v.id === villaId ? updater(v) : v)),
      };
      const all = loadCaretakerProfiles().map((p) => (p.id === updated.id ? updated : p));
      saveCaretakerProfiles(all);
      return updated;
    });
  };

  const handleAddChecklistItem = (villaId: string) => {
    const task = newChecklistTask.trim();
    if (!task) {
      setChecklistError('Enter a task description.');
      return;
    }
    updateVilla(villaId, (villa) => ({
      ...villa,
      checklist: [...villa.checklist, { id: `chk-${Date.now().toString(36)}`, task, done: false, time: 'Pending' }],
    }));
    setNewChecklistTask('');
    setChecklistError(null);
    setShowAddChecklist(false);
    setActionBanner(`Checklist task added: ${task}`);
  };

  const handleAddStockItem = (villaId: string, villaName: string, existingNames: string[]) => {
    const name = newStockDraft.name.trim();
    const unit = newStockDraft.unit.trim();
    const available = parseWholeNumber(newStockDraft.available);
    const required = parseWholeNumber(newStockDraft.required);
    const backup = parseWholeNumber(newStockDraft.backup);
    if (!name || !unit) {
      setAddStockError('Product name and unit are required.');
      return;
    }
    if (existingNames.some((n) => n.trim().toLowerCase() === name.toLowerCase())) {
      setAddStockError(`"${name}" already exists at this villa — edit that product instead.`);
      return;
    }
    if ([available, required, backup].some((v) => !Number.isInteger(v) || v < 0)) {
      setAddStockError('Available, Required and Backup must be whole numbers of 0 or above.');
      return;
    }
    const newItem: CaretakerStockItem = {
      id: `${villaId.toLowerCase()}-st-${Date.now().toString(36)}`,
      name,
      category: newStockDraft.category,
      unit,
      available,
      required,
      backup,
    };
    updateVilla(villaId, (villa) => ({ ...villa, stock: [...villa.stock, newItem] }));
    setNewStockDraft({ name: '', category: 'Clothes & Linen', unit: '', available: '0', required: '0', backup: '0' });
    setAddStockError(null);
    setShowAddStock(false);
    setActionBanner(
      `Product added at ${villaName}: ${name} — ${available} ${unit} available, ${required} required, ${backup} backup.`
    );
  };

  const handleAddLaundryItem = (villaId: string, villaStock: CaretakerStockItem[]) => {
    const item = villaStock.find(
      (s) => s.id === newLaundryDraft.stockId && s.category === 'Clothes & Linen'
    );
    const quantity = parseWholeNumber(newLaundryDraft.inLaundry);
    const sent = newLaundryDraft.sent.trim();
    const eta = newLaundryDraft.eta.trim();
    if (!item) {
      setAddLaundryError('Select a clothes & linen product to dispatch.');
      return;
    }
    if (!Number.isInteger(quantity) || quantity <= 0) {
      setAddLaundryError('Enter a quantity in laundry of 1 or more.');
      return;
    }
    if (!sent || !eta) {
      setAddLaundryError('Enter the sent time and expected return.');
      return;
    }
    updateStockItem(villaId, item.id, (stockItem) => ({
      ...stockItem,
      inLaundry: quantity,
      laundrySentTime: sent,
      laundryReturnEta: eta,
    }));
    setNewLaundryDraft({ stockId: '', inLaundry: '', sent: '', eta: '' });
    setAddLaundryError(null);
    setShowAddLaundry(false);
    setEditingLaundryId(null);
    setActionBanner(
      `Laundry dispatch added: ${quantity} ${item.unit} of ${item.name} sent ${sent}, expected return ${eta}.`
    );
  };

  const handleDeleteChecklistItem = (villaId: string, taskId: string, task: string) => {
    updateVilla(villaId, (villa) => ({
      ...villa,
      checklist: villa.checklist.filter((c) => c.id !== taskId),
    }));
    setConfirmingDeleteChecklistId(null);
    setActionBanner(`Checklist task deleted: ${task}`);
  };

  const handleDeleteStockItem = (villaId: string, item: CaretakerStockItem) => {
    updateVilla(villaId, (villa) => ({
      ...villa,
      stock: villa.stock.filter((s) => s.id !== item.id),
    }));
    persistBuyRequests(
      buyRequests.map((r) =>
        r.stockId === item.id && r.status === 'Requested' ? { ...r, status: 'Cancelled' as const } : r
      )
    );
    setCleanerIssued((prev) => prev.filter((id) => id !== item.id));
    if (editingStockId === item.id) setEditingStockId(null);
    if (buyingStockId === item.id) setBuyingStockId(null);
    if (editingLaundryId === item.id) setEditingLaundryId(null);
    setConfirmingDeleteStockId(null);
    setConfirmingDeleteLaundryId(null);
    setActionBanner(`Product deleted: ${item.name}`);
  };

  const handleDeleteLaundryItem = (villaId: string, item: CaretakerStockItem) => {
    updateStockItem(villaId, item.id, (stockItem) => ({
      ...stockItem,
      inLaundry: 0,
      laundrySentTime: undefined,
      laundryReturnEta: undefined,
    }));
    setConfirmingDeleteLaundryId(null);
    setEditingLaundryId(null);
    setActionBanner(`Laundry dispatch removed: ${item.name} is no longer in laundry.`);
  };

  useEffect(() => {
    if (!getAdminToken()) return;
    adminApi
      .me()
      .then((res) => {
        const allowed = res.user.roles.some((r) => r.scope === 'operations' || r.scope === 'super');
        if (!allowed) {
          setAdminToken(null);
          return;
        }
        setUser(res.user);
        return loadAll();
      })
      .catch(() => setAdminToken(null));
  }, [loadAll]);

  // The workspace follows the signed-in person: caretaker profiles whose email
  // matches the login become the active workspace (their assigned villas).
  useEffect(() => {
    if (!user) return;
    const match = loadCaretakerProfiles().find((p) => p.email === user.email);
    if (match && match.id !== villaProfile.id) {
      setVillaProfile(match);
      setSelectedVillaId(match.assignedVillas[0]!.id);
    }
  }, [user, villaProfile.id]);

  useEffect(() => {
    const onFocus = () => {
      if (getAdminToken()) loadAll().catch(() => {});
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [loadAll]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setLoading(true);
    try {
      const res = await adminApi.login(email, password);
      const allowed = res.user.roles.some((r) => r.scope === 'operations' || r.scope === 'super');
      if (!allowed) {
        setAuthError('This account does not have Operations access. Please sign in with an operations account.');
        return;
      }
      setAdminToken(res.token);
      setUser(res.user);
      await loadAll();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (searchParams.get('action') === 'new-task') setShowAddChecklist(true);
  }, [searchParams]);

  if (!user) {
    return (
      <div className="flex min-h-[75vh] items-center justify-center bg-[#FAF6EE] px-4 py-12">
        <PageHead title="Operations Admin Sign In" description="AUREVA Villa Operations Console" />
        <form
          onSubmit={handleLogin}
          className="w-full max-w-md rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-8 shadow-[0_18px_45px_-12px_rgba(36,27,19,0.18)]"
        >
          <p className="text-xs font-medium tracking-[0.18em] uppercase text-[#9A5A17]">
            AUREVA Operations Portal
          </p>
          <h1 className="mt-2 font-editorial text-3xl text-[#241B13]">Operations Admin</h1>
          <p className="mt-2 text-xs text-[#5B4632]">
            Sign in with Operations Manager, Inventory, Housekeeping, or Maintenance credentials.
          </p>
          {authError && (
            <p className="mt-4 rounded-lg bg-red-50 p-3 text-xs text-red-800">{authError}</p>
          )}
          <div className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-medium uppercase tracking-wider text-[#5B4632]">
                Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] px-3 py-2.5 text-sm text-[#241B13]"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium uppercase tracking-wider text-[#5B4632]">
                Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] px-3 py-2.5 text-sm text-[#241B13]"
                required
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-[#241B13] py-3 text-xs font-medium tracking-[0.14em] uppercase text-[#F4D9A0] hover:bg-[#5B4632]"
            >
              {loading ? 'Signing In...' : 'Enter Operations Console'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="bg-[#FAF6EE] py-10">
      <PageHead title="Operations Admin" description="AUREVA Physical Villa Operations" />
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {actionBanner && (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900">
            {actionBanner}
          </div>
        )}

        {tab === 'my-villa' && (() => {
          const activeVilla =
            villaProfile.assignedVillas.find((v) => v.id === selectedVillaId) ??
            villaProfile.assignedVillas[0]!;
          const needToBuy = activeVilla.stock.filter((s) => s.available < s.required);
          const categoryOrder: Record<CaretakerStockItem['category'], number> = {
            'Clothes & Linen': 0,
            'Guest Amenities': 1,
            'Cleaning Supplies': 2,
          };
          const sortedStock = [...activeVilla.stock].sort(
            (a, b) => categoryOrder[a.category] - categoryOrder[b.category] || a.name.localeCompare(b.name)
          );
          return (
            <div className="mt-6 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-5">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-[#9A5A17]">
                    Assigned Villa Workspace
                  </p>
                  <h2 className="font-editorial text-2xl text-[#241B13]">{activeVilla.name}</h2>
                  <p className="text-xs text-[#5B4632]">{activeVilla.location}</p>
                </div>
                {villaProfile.assignedVillas.length > 1 && (
                  <select
                    value={selectedVillaId}
                    onChange={(e) => {
                      setSelectedVillaId(e.target.value);
                      setEditingStockId(null);
                      setStockError(null);
                      setBuyingStockId(null);
                      setBuyError(null);
                      setShowAddChecklist(false);
                      setChecklistError(null);
                      setShowAddStock(false);
                      setAddStockError(null);
                      setShowAddLaundry(false);
                      setAddLaundryError(null);
                      setEditingLaundryId(null);
                      setConfirmingDeleteChecklistId(null);
                      setConfirmingDeleteStockId(null);
                      setConfirmingDeleteLaundryId(null);
                    }}
                    className="rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] px-3 py-2 text-xs font-medium text-[#241B13]"
                  >
                    {villaProfile.assignedVillas.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} ({v.id})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-5">
                  <div className="flex items-center justify-between text-[#9A5A17]">
                    <span className="text-xs uppercase tracking-wider">Checklist Progress</span>
                    <Sparkles className="h-4 w-4" />
                  </div>
                  <p className="mt-2 font-editorial text-3xl text-[#241B13]">
                    {activeVilla.checklist.filter((c) => c.done).length} / {activeVilla.checklist.length}
                  </p>
                  <p className="mt-1 text-xs text-[#5B4632]">Daily tasks completed</p>
                </div>
                <div className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-5">
                  <div className="flex items-center justify-between text-[#9A5A17]">
                    <span className="text-xs uppercase tracking-wider">Products To Buy</span>
                    <ShoppingCart className="h-4 w-4" />
                  </div>
                  <p className="mt-2 font-editorial text-3xl text-[#241B13]">{needToBuy.length}</p>
                  <p className="mt-1 text-xs text-[#5B4632]">Below required level</p>
                </div>
              </div>

              <div className="grid gap-6 lg:grid-cols-12">
                <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6 lg:col-span-4">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="font-editorial text-2xl text-[#241B13]">Daily &amp; Turnover Checklist</h3>
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddChecklist((v) => !v);
                        setChecklistError(null);
                      }}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#241B13] px-3 py-1.5 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0] hover:bg-[#5B4632]"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Task
                    </button>
                  </div>
                  {showAddChecklist && (
                    <div className="mt-4 rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] p-4">
                      <label className="block text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                        New Task
                        <input
                          type="text"
                          autoFocus
                          value={newChecklistTask}
                          onChange={(e) => setNewChecklistTask(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleAddChecklistItem(activeVilla.id);
                          }}
                          placeholder="e.g. Restock pool towels in ensuite"
                          aria-label="New checklist task"
                          className="mt-1 w-full rounded border border-[#5B4632] bg-white px-2 py-1.5 text-xs normal-case tracking-normal text-[#241B13]"
                        />
                      </label>
                      {checklistError && (
                        <p className="mt-2 text-[11px] font-medium text-red-700">{checklistError}</p>
                      )}
                      <div className="mt-3 flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleAddChecklistItem(activeVilla.id)}
                          className="rounded-lg bg-[#241B13] px-3 py-1.5 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0]"
                        >
                          Add Task
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowAddChecklist(false);
                            setNewChecklistTask('');
                            setChecklistError(null);
                          }}
                          className="rounded-lg border border-[#EAE0D0] bg-white px-3 py-1.5 text-[11px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                  <div className="mt-4 space-y-3">
                    {activeVilla.checklist.map((item) => (
                      <div
                        key={item.id}
                        className="flex w-full items-start justify-between gap-3 rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] p-3.5"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            updateVilla(activeVilla.id, (villa) => ({
                              ...villa,
                              checklist: villa.checklist.map((c) =>
                                c.id === item.id
                                  ? {
                                      ...c,
                                      done: !c.done,
                                      time: !c.done
                                        ? new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                                        : 'Pending',
                                    }
                                  : c
                              ),
                            }))
                          }
                          aria-label={`Toggle task: ${item.task}`}
                          className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
                        >
                          {item.done ? (
                            <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                          ) : (
                            <Square className="mt-0.5 h-4 w-4 shrink-0 text-[#5B4632]" />
                          )}
                          <span className={`text-sm ${item.done ? 'text-emerald-900 font-medium' : 'text-[#241B13]'}`}>
                            {item.task}
                          </span>
                        </button>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="text-[11px] text-[#5B4632]">{item.time}</span>
                          {confirmingDeleteChecklistId === item.id ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleDeleteChecklistItem(activeVilla.id, item.id, item.task)}
                                className="rounded bg-red-700 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-white hover:bg-red-800"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmingDeleteChecklistId(null)}
                                className="rounded border border-[#EAE0D0] bg-white px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-[#5B4632]"
                              >
                                Keep
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmingDeleteChecklistId(item.id)}
                              aria-label={`Delete task: ${item.task}`}
                              title="Delete task"
                              className="rounded p-1 text-red-700 hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6 lg:col-span-8">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="font-editorial text-2xl text-[#241B13]">
                      Clothes, Amenities &amp; Cleaning Stock
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddStock((v) => !v);
                        setAddStockError(null);
                      }}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#241B13] px-3 py-1.5 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0] hover:bg-[#5B4632]"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Product
                    </button>
                  </div>
                  {showAddStock && (
                    <div className="mt-4 rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] p-4">
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                          Product Name
                          <input
                            type="text"
                            autoFocus
                            value={newStockDraft.name}
                            onChange={(e) => setNewStockDraft((d) => ({ ...d, name: e.target.value }))}
                            placeholder="e.g. Pool Towels"
                            aria-label="New product name"
                            className="mt-1 w-full rounded border border-[#5B4632] bg-white px-2 py-1.5 text-xs normal-case tracking-normal text-[#241B13]"
                          />
                        </label>
                        <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                          Category
                          <select
                            value={newStockDraft.category}
                            onChange={(e) =>
                              setNewStockDraft((d) => ({
                                ...d,
                                category: e.target.value as CaretakerStockItem['category'],
                              }))
                            }
                            aria-label="New product category"
                            className="mt-1 w-full rounded border border-[#5B4632] bg-white px-2 py-1.5 text-xs text-[#241B13]"
                          >
                            <option value="Clothes & Linen">Clothes &amp; Linen</option>
                            <option value="Guest Amenities">Guest Amenities</option>
                            <option value="Cleaning Supplies">Cleaning Supplies</option>
                          </select>
                        </label>
                        <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                          Unit
                          <input
                            type="text"
                            value={newStockDraft.unit}
                            onChange={(e) => setNewStockDraft((d) => ({ ...d, unit: e.target.value }))}
                            placeholder="pcs / sets / bottles"
                            aria-label="New product unit"
                            className="mt-1 w-full rounded border border-[#5B4632] bg-white px-2 py-1.5 text-xs normal-case tracking-normal text-[#241B13]"
                          />
                        </label>
                        <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                          Available
                          <input
                            type="text"
                            inputMode="numeric"
                            value={newStockDraft.available}
                            onChange={(e) => setNewStockDraft((d) => ({ ...d, available: e.target.value }))}
                            aria-label="New product available quantity"
                            className="mt-1 w-full rounded border border-[#5B4632] bg-white px-2 py-1.5 text-xs text-[#241B13]"
                          />
                        </label>
                        <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                          Required
                          <input
                            type="text"
                            inputMode="numeric"
                            value={newStockDraft.required}
                            onChange={(e) => setNewStockDraft((d) => ({ ...d, required: e.target.value }))}
                            aria-label="New product required quantity"
                            className="mt-1 w-full rounded border border-[#5B4632] bg-white px-2 py-1.5 text-xs text-[#241B13]"
                          />
                        </label>
                        <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                          Backup
                          <input
                            type="text"
                            inputMode="numeric"
                            value={newStockDraft.backup}
                            onChange={(e) => setNewStockDraft((d) => ({ ...d, backup: e.target.value }))}
                            aria-label="New product backup quantity"
                            className="mt-1 w-full rounded border border-[#5B4632] bg-white px-2 py-1.5 text-xs text-[#241B13]"
                          />
                        </label>
                      </div>
                      {addStockError && (
                        <p className="mt-2 text-[11px] font-medium text-red-700">{addStockError}</p>
                      )}
                      <div className="mt-3 flex gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            handleAddStockItem(
                              activeVilla.id,
                              activeVilla.name,
                              activeVilla.stock.map((item) => item.name)
                            )
                          }
                          className="rounded-lg bg-[#241B13] px-3 py-1.5 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0]"
                        >
                          Add Product
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowAddStock(false);
                            setAddStockError(null);
                          }}
                          className="rounded-lg border border-[#EAE0D0] bg-white px-3 py-1.5 text-[11px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                  <div className="mt-4 overflow-x-auto">
                    <table className="min-w-[780px] w-full text-left text-sm [&_td]:align-middle">
                      <thead>
                        <tr className="border-b border-[#EAE0D0] text-[11px] uppercase tracking-wider text-[#5B4632]">
                          <th className="py-3 pr-3">Product</th>
                          <th className="py-3 pr-3">Available</th>
                          <th className="py-3 pr-3">Required</th>
                          <th className="py-3 pr-3">Backup</th>
                          <th className="py-3 pr-3">Status</th>
                          <th className="py-3 pr-3">To Buy</th>
                          <th className="py-3">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EAE0D0]/60">
                        {activeVilla.stock.length === 0 && (
                          <tr>
                            <td colSpan={7} className="py-4 text-xs text-[#5B4632]">
                              No products yet at this villa. Use &ldquo;+ Add Product&rdquo; to add the first one.
                            </td>
                          </tr>
                        )}
                        {sortedStock.map((s) => {
                          const shortage = Math.max(0, s.required - s.available);
                          const isEditing = editingStockId === s.id;
                          const isBuying = buyingStockId === s.id;
                          const isConfirmingDelete = confirmingDeleteStockId === s.id;
                          const activeBuyRequest = buyRequests.find(
                            (r) => r.villaId === activeVilla.id && r.stockId === s.id && r.status === 'Requested'
                          );
                          const draftShortage = Math.max(
                            0,
                            (parseWholeNumber(stockDraft.required) || 0) -
                              (parseWholeNumber(stockDraft.available) || 0)
                          );
                          const displayShortage = isEditing ? draftShortage : shortage;
                          const issued = cleanerIssued.includes(s.id);
                          const isFirstOfCategory =
                            sortedStock.findIndex((item) => item.category === s.category) === sortedStock.indexOf(s);
                          return (
                            <Fragment key={s.id}>
                              {isFirstOfCategory && (
                                <tr className="bg-[#FAF6EE]">
                                  <td
                                    colSpan={7}
                                    className="px-3 py-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-[#9A5A17]"
                                  >
                                    {s.category}
                                  </td>
                                </tr>
                              )}
                              <tr className="hover:bg-[#FAF6EE]/70">
                              <td className="min-w-[210px] max-w-[270px] py-3 pr-3">
                                {isEditing ? (
                                  <div className="space-y-1.5">
                                    <input
                                      type="text"
                                      value={stockDraft.name}
                                      onChange={(e) => setStockDraft((d) => ({ ...d, name: e.target.value }))}
                                      aria-label={`Product name for ${s.name}`}
                                      className="w-full min-w-36 rounded border border-[#5B4632] px-2 py-1 text-xs text-[#241B13]"
                                    />
                                    <div className="flex items-center gap-1.5">
                                      <select
                                        value={stockDraft.category}
                                        onChange={(e) =>
                                          setStockDraft((d) => ({
                                            ...d,
                                            category: e.target.value as CaretakerStockItem['category'],
                                          }))
                                        }
                                        aria-label={`Category for ${s.name}`}
                                        className="rounded border border-[#5B4632] px-1.5 py-1 text-[11px] text-[#241B13]"
                                      >
                                        <option value="Clothes & Linen">Clothes &amp; Linen</option>
                                        <option value="Guest Amenities">Guest Amenities</option>
                                        <option value="Cleaning Supplies">Cleaning Supplies</option>
                                      </select>
                                      <input
                                        type="text"
                                        value={stockDraft.unit}
                                        onChange={(e) => setStockDraft((d) => ({ ...d, unit: e.target.value }))}
                                        aria-label={`Unit for ${s.name}`}
                                        placeholder="unit"
                                        className="w-16 rounded border border-[#5B4632] px-2 py-1 text-[11px] text-[#241B13]"
                                      />
                                    </div>
                                  </div>
                                ) : (
                                  <p className="font-medium text-[#241B13]">{s.name}</p>
                                )}
                              </td>
                              <td className="py-3 pr-3">
                                {isEditing ? (
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    value={stockDraft.available}
                                    onChange={(e) => setStockDraft((d) => ({ ...d, available: e.target.value }))}
                                    aria-label={`Available quantity for ${s.name}`}
                                    className="w-16 rounded border border-[#5B4632] px-2 py-1 text-xs"
                                  />
                                ) : (
                                  <span className={`whitespace-nowrap font-semibold ${shortage > 0 ? 'text-red-700' : 'text-emerald-800'}`}>
                                    {s.available}{' '}
                                    <span className="text-[11px] font-normal text-[#5B4632]">{s.unit}</span>
                                  </span>
                                )}
                              </td>
                              <td className="whitespace-nowrap py-3 pr-3 text-[#5B4632]">
                                {isEditing ? (
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    value={stockDraft.required}
                                    onChange={(e) => setStockDraft((d) => ({ ...d, required: e.target.value }))}
                                    aria-label={`Required quantity for ${s.name}`}
                                    className="w-16 rounded border border-[#5B4632] px-2 py-1 text-xs"
                                  />
                                ) : (
                                  s.required
                                )}
                              </td>
                              <td className="whitespace-nowrap py-3 pr-3 text-[#5B4632]">
                                {isEditing ? (
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    value={stockDraft.backup}
                                    onChange={(e) => setStockDraft((d) => ({ ...d, backup: e.target.value }))}
                                    aria-label={`Backup quantity for ${s.name}`}
                                    className="w-16 rounded border border-[#5B4632] px-2 py-1 text-xs"
                                  />
                                ) : (
                                  s.backup
                                )}
                              </td>
                              <td className="py-3 pr-3">
                                {activeBuyRequest ? (
                                  <span className="inline-block whitespace-nowrap rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-amber-800">
                                    Requested ×{activeBuyRequest.quantity}
                                  </span>
                                ) : displayShortage > 0 ? (
                                  <span className="inline-block whitespace-nowrap rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-red-700">
                                    Low · Buy {displayShortage}
                                  </span>
                                ) : (
                                  <span className="inline-block whitespace-nowrap rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-emerald-800">
                                    Healthy
                                  </span>
                                )}
                              </td>
                              <td className="py-3 pr-3">
                                {isBuying ? (
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    autoFocus
                                    value={buyQty}
                                    onChange={(e) => setBuyQty(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') handleCreateBuyRequest(activeVilla.id, activeVilla.name, s);
                                    }}
                                    aria-label={`Buy quantity for ${s.name}`}
                                    className="w-16 rounded border border-[#5B4632] px-2 py-1 text-xs text-[#241B13]"
                                  />
                                ) : activeBuyRequest ? (
                                  <span className="inline-block whitespace-nowrap rounded-lg bg-[#241B13] px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-[#F4D9A0]">
                                    Requested ×{activeBuyRequest.quantity}
                                  </span>
                                ) : displayShortage > 0 ? (
                                  isEditing ? (
                                    <span className="font-semibold text-red-700">{displayShortage}</span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => startBuyStock(s, shortage)}
                                      className="whitespace-nowrap rounded-lg bg-[#241B13] px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-[#F4D9A0] hover:bg-[#5B4632]"
                                    >
                                      Buy {shortage}
                                    </button>
                                  )
                                ) : (
                                  <span className="text-xs text-[#5B4632]">—</span>
                                )}
                              </td>
                              <td className="py-3">
                                <div className="flex items-center gap-1.5">
                                  {isConfirmingDelete ? (
                                    <>
                                      <span className="text-[10px] font-medium uppercase tracking-wider text-red-700">
                                        Delete product?
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteStockItem(activeVilla.id, s)}
                                        className="rounded-lg bg-red-700 px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-white hover:bg-red-800"
                                      >
                                        Yes, Delete
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmingDeleteStockId(null)}
                                        className="rounded-lg border border-[#EAE0D0] bg-[#FAF6EE] px-2 py-1 text-[10px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
                                      >
                                        Keep
                                      </button>
                                    </>
                                  ) : isEditing ? (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => handleSaveStock(activeVilla.id, s.id)}
                                        className="rounded-lg bg-[#241B13] px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-[#F4D9A0]"
                                      >
                                        Save
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingStockId(null);
                                          setStockError(null);
                                        }}
                                        className="rounded-lg border border-[#EAE0D0] bg-[#FAF6EE] px-2 py-1 text-[10px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
                                      >
                                        Cancel
                                      </button>
                                    </>
                                  ) : isBuying ? (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => handleCreateBuyRequest(activeVilla.id, activeVilla.name, s)}
                                        className="rounded-lg bg-[#241B13] px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-[#F4D9A0]"
                                      >
                                        Confirm Buy
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setBuyingStockId(null);
                                          setBuyError(null);
                                        }}
                                        className="rounded-lg border border-[#EAE0D0] bg-[#FAF6EE] px-2 py-1 text-[10px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
                                      >
                                        Cancel
                                      </button>
                                    </>
                                  ) : (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => startEditStock(s)}
                                        className="rounded-lg border border-[#EAE0D0] bg-[#FAF6EE] px-2 py-1 text-[10px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
                                      >
                                        Edit
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmingDeleteStockId(s.id)}
                                        aria-label={`Delete product: ${s.name}`}
                                        title="Delete product"
                                        className="rounded-lg border border-red-300 bg-[#FAF6EE] p-1.5 text-red-700 hover:bg-red-50"
                                      >
                                        <Trash2 className="h-3 w-3" />
                                      </button>
                                    </>
                                  )}
                                  {!isEditing && !isBuying && !isConfirmingDelete && activeBuyRequest && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => handleReceiveBuyRequest(activeBuyRequest)}
                                        className="rounded-lg bg-emerald-800 px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-white hover:bg-emerald-900"
                                      >
                                        Receive
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleCancelBuyRequest(activeBuyRequest)}
                                        className="rounded-lg border border-red-300 bg-[#FAF6EE] px-2 py-1 text-[10px] font-medium uppercase tracking-wider text-red-700 hover:bg-red-50"
                                      >
                                        Cancel Buy
                                      </button>
                                    </>
                                  )}
                                  {!isEditing && !isBuying && !isConfirmingDelete && s.backup > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        updateStockItem(activeVilla.id, s.id, (item) =>
                                          item.backup > 0
                                            ? { ...item, backup: item.backup - 1, available: item.available + 1 }
                                            : item
                                        );
                                        setActionBanner(`Used 1 backup ${s.unit} of ${s.name} — available stock increased by 1.`);
                                      }}
                                      className="whitespace-nowrap rounded-lg border border-[#C8792C] bg-[#FAF6EE] px-2 py-1 text-[10px] font-medium uppercase tracking-wider text-[#9A5A17] hover:bg-[#A85E1A] hover:text-[#FAF6EE]"
                                    >
                                      Use Backup (-1)
                                    </button>
                                  )}
                                  {!isEditing && !isBuying && !isConfirmingDelete && s.category === 'Cleaning Supplies' && (
                                    <button
                                      type="button"
                                      onClick={() => setCleanerIssued((prev) => [...prev, s.id])}
                                      disabled={issued}
                                      className="inline-flex whitespace-nowrap items-center gap-1 rounded-lg border border-[#5B4632] px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-[#5B4632] disabled:opacity-50"
                                    >
                                      <PackageCheck className="h-3 w-3 shrink-0" />
                                      {issued ? 'Issued' : 'Issue Cleaner'}
                                    </button>
                                  )}
                                  {isEditing && stockError && (
                                    <p className="w-full text-[11px] font-medium text-red-700">{stockError}</p>
                                  )}
                                  {isBuying && buyError && (
                                    <p className="w-full text-[11px] font-medium text-red-700">{buyError}</p>
                                  )}
                                </div>
                              </td>
                              </tr>
                            </Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>

              {/* Laundry Dispatch & Return Schedule (Clothes & Linen only) */}
              <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="font-editorial text-2xl text-[#241B13]">
                    Laundry Dispatch &amp; Return Schedule
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      const firstLinen = activeVilla.stock.find((s) => s.category === 'Clothes & Linen');
                      setNewLaundryDraft({
                        stockId: firstLinen?.id ?? '',
                        inLaundry: '',
                        sent: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                        eta: '',
                      });
                      setAddLaundryError(null);
                      setShowAddLaundry((v) => !v);
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#241B13] px-3 py-1.5 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0] hover:bg-[#5B4632]"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Laundry
                  </button>
                </div>
                {showAddLaundry && (
                  <div className="mt-4 rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] p-4">
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                        Product (Clothes &amp; Linen)
                        <select
                          value={newLaundryDraft.stockId}
                          onChange={(e) => setNewLaundryDraft((d) => ({ ...d, stockId: e.target.value }))}
                          aria-label="Laundry product"
                          className="mt-1 w-full rounded border border-[#5B4632] bg-white px-2 py-1.5 text-xs text-[#241B13]"
                        >
                          {activeVilla.stock
                            .filter((s) => s.category === 'Clothes & Linen')
                            .map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name} ({s.available} {s.unit} available)
                              </option>
                            ))}
                        </select>
                      </label>
                      <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                        Qty in Laundry
                        <input
                          type="text"
                          inputMode="numeric"
                          autoFocus
                          value={newLaundryDraft.inLaundry}
                          onChange={(e) => setNewLaundryDraft((d) => ({ ...d, inLaundry: e.target.value }))}
                          placeholder="e.g. 6"
                          aria-label="Quantity in laundry"
                          className="mt-1 w-full rounded border border-[#5B4632] bg-white px-2 py-1.5 text-xs text-[#241B13]"
                        />
                      </label>
                      <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                        Sent Time
                        <input
                          type="text"
                          value={newLaundryDraft.sent}
                          onChange={(e) => setNewLaundryDraft((d) => ({ ...d, sent: e.target.value }))}
                          placeholder="09:30 AM"
                          aria-label="Laundry sent time"
                          className="mt-1 w-full rounded border border-[#5B4632] bg-white px-2 py-1.5 text-xs text-[#241B13]"
                        />
                      </label>
                      <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                        Expected Return
                        <input
                          type="text"
                          value={newLaundryDraft.eta}
                          onChange={(e) => setNewLaundryDraft((d) => ({ ...d, eta: e.target.value }))}
                          placeholder="e.g. 01:30 PM (4 hrs)"
                          aria-label="Laundry expected return"
                          className="mt-1 w-full rounded border border-[#5B4632] bg-white px-2 py-1.5 text-xs text-[#241B13]"
                        />
                      </label>
                    </div>
                    {addLaundryError && (
                      <p className="mt-2 text-[11px] font-medium text-red-700">{addLaundryError}</p>
                    )}
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleAddLaundryItem(activeVilla.id, activeVilla.stock)}
                        className="rounded-lg bg-[#241B13] px-3 py-1.5 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0]"
                      >
                        Add Laundry
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowAddLaundry(false);
                          setAddLaundryError(null);
                        }}
                        className="rounded-lg border border-[#EAE0D0] bg-white px-3 py-1.5 text-[11px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
                {activeVilla.stock.filter((s) => s.category === 'Clothes & Linen' && (s.inLaundry ?? 0) > 0)
                  .length === 0 &&
                  !showAddLaundry && (
                    <p className="mt-4 text-xs text-[#5B4632]">
                      No items are currently in laundry. Use &ldquo;+ Add Laundry&rdquo; to dispatch clothes &amp;
                      linen.
                    </p>
                  )}
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {activeVilla.stock
                    .filter((s) => s.category === 'Clothes & Linen' && (s.inLaundry ?? 0) > 0)
                    .map((s) => (
                      <div
                        key={`lnd-${s.id}`}
                        className="rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] p-4"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-medium text-[#241B13]">
                            {s.name} — <span className="text-[#9A5A17]">{s.inLaundry} {s.unit}</span>
                          </p>
                          <div className="flex shrink-0 items-center gap-1.5">
                          {editingLaundryId === s.id ? (
                            <button
                              type="button"
                              onClick={() => {
                                setVillaProfile((prev) => {
                                  const updated: CaretakerProfile = {
                                    ...prev,
                                    assignedVillas: prev.assignedVillas.map((v) =>
                                      v.id !== activeVilla.id
                                        ? v
                                        : {
                                            ...v,
                                            stock: v.stock.map((item) =>
                                              item.id === s.id
                                                ? {
                                                    ...item,
                                                    inLaundry: laundryDraft.inLaundry,
                                                    laundrySentTime: laundryDraft.sent,
                                                    laundryReturnEta: laundryDraft.eta,
                                                  }
                                                : item
                                            ),
                                          }
                                    ),
                                  };
                                  const all = loadCaretakerProfiles().map((p) => (p.id === updated.id ? updated : p));
                                  saveCaretakerProfiles(all);
                                  return updated;
                                });
                                setEditingLaundryId(null);
                              }}
                              className="rounded bg-[#241B13] px-2 py-0.5 text-[10px] uppercase text-[#F4D9A0]"
                            >
                              Save
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingLaundryId(s.id);
                                setConfirmingDeleteLaundryId(null);
                                setLaundryDraft({
                                  inLaundry: s.inLaundry ?? 0,
                                  sent: s.laundrySentTime ?? '09:00 AM',
                                  eta: s.laundryReturnEta ?? '1 day',
                                });
                              }}
                              className="rounded border border-[#EAE0D0] bg-[#FFFFFF] px-2 py-0.5 text-[10px] uppercase text-[#5B4632]"
                            >
                              Edit
                            </button>
                          )}
                          {editingLaundryId !== s.id &&
                            (confirmingDeleteLaundryId === s.id ? (
                              <>
                                <span className="text-[10px] font-medium uppercase tracking-wider text-red-700">
                                  Remove dispatch?
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteLaundryItem(activeVilla.id, s)}
                                  className="rounded bg-red-700 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-white hover:bg-red-800"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmingDeleteLaundryId(null)}
                                  className="rounded border border-[#EAE0D0] bg-[#FFFFFF] px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-[#5B4632]"
                                >
                                  Keep
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmingDeleteLaundryId(s.id)}
                                aria-label={`Remove laundry dispatch for ${s.name}`}
                                title="Remove laundry dispatch"
                                className="rounded border border-red-300 bg-[#FFFFFF] p-1 text-red-700 hover:bg-red-50"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            ))}
                          </div>
                        </div>
                        {editingLaundryId === s.id ? (
                          <div className="mt-2 space-y-1.5 text-xs">
                            <input
                              type="number"
                              min={0}
                              value={laundryDraft.inLaundry}
                              onChange={(e) => setLaundryDraft((d) => ({ ...d, inLaundry: Number(e.target.value) }))}
                              className="w-full rounded border border-[#EAE0D0] bg-[#FFFFFF] px-2 py-1"
                              placeholder="Qty in laundry"
                            />
                            <input
                              type="text"
                              value={laundryDraft.sent}
                              onChange={(e) => setLaundryDraft((d) => ({ ...d, sent: e.target.value }))}
                              className="w-full rounded border border-[#EAE0D0] bg-[#FFFFFF] px-2 py-1"
                              placeholder="Sent time"
                            />
                            <input
                              type="text"
                              value={laundryDraft.eta}
                              onChange={(e) => setLaundryDraft((d) => ({ ...d, eta: e.target.value }))}
                              className="w-full rounded border border-[#EAE0D0] bg-[#FFFFFF] px-2 py-1"
                              placeholder="Expected return"
                            />
                          </div>
                        ) : (
                          <>
                            <p className="mt-1 text-xs text-[#5B4632]">
                              Sent to Laundry: <strong>{s.laundrySentTime ?? '09:00 AM'}</strong>
                            </p>
                            <p className="mt-0.5 text-xs text-emerald-800">
                              Expected Return: <strong>{s.laundryReturnEta ?? '1 day'}</strong>
                            </p>
                          </>
                        )}
                      </div>
                    ))}
                </div>
              </section>
            </div>
          );
        })()}

        {tab === 'alerts' && (
          <div className="mt-6 space-y-3">
            {alerts.map((a) => (
              <div
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-5"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <Badge tone={a.priority === 'CRITICAL' || a.priority === 'URGENT' ? 'gold' : 'charcoal'}>
                      {a.priority}
                    </Badge>
                    <span className="text-xs font-medium text-[#5B4632]">
                      {a.property_name} {a.room_name ? `· ${a.room_name}` : ''}
                    </span>
                  </div>
                  <p className="mt-1.5 font-medium text-[#241B13]">{a.description}</p>
                </div>
                <select
                  value={a.status}
                  onChange={async (e) => {
                    const nextStatus = e.target.value;
                    await adminApi.updateAlertStatus(a.id, nextStatus);
                    setActionBanner(`Alert status updated to ${nextStatus === 'Open' ? 'Action Required' : nextStatus}.`);
                    await loadAll();
                  }}
                  aria-label={`Status for alert ${a.description}`}
                  className={`rounded-xl border px-3 py-2 text-xs font-medium uppercase tracking-wider focus:outline-none ${
                    a.status === 'Resolved'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                      : a.status === 'Acknowledged' || a.status === 'In Progress'
                        ? 'border-amber-200 bg-amber-50 text-amber-900'
                        : 'border-red-200 bg-red-50 text-red-900'
                  }`}
                >
                  <option value="Open">Action Required</option>
                  <option value="Acknowledged">Acknowledged</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Resolved">Resolved</option>
                </select>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
