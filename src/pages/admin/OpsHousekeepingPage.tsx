import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ClipboardCheck, RefreshCw, Search } from 'lucide-react';
import { adminApi, getAdminToken } from '@/services/api/admin.api';
import { PageHead } from '@/components/common/PageHead';
import { formatDateTimeDdMmYyyy } from '@/utils/date';
import { Badge } from '@/components/ui/Badge';

type OpsHousekeepingTask = Awaited<ReturnType<typeof adminApi.getOpsHousekeeping>>['tasks'][number];

const HOUSEKEEPING_STATUSES = [
  'Pending',
  'Assigned',
  'Cleaning Started',
  'Cleaning Completed',
  'Inspection Pending',
  'Inspection Failed',
  'Approved',
  'Room Ready',
];

const DONE_STATUSES = ['Approved', 'Room Ready'];

const INSPECTION_PARTS = [
  'Living Areas',
  'Bedrooms & Linen',
  'Bathrooms & Essential Kits',
  'Kitchen',
  'Outdoor & Terrace',
  'Appliances & Safety',
];

const INSPECTION_TASK_TYPES = ['Arrival Preparation', 'Final Inspection'];

export function OpsHousekeepingPage() {
  const navigate = useNavigate();
  const [tasks, setTasks] = useState<OpsHousekeepingTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [actingTaskId, setActingTaskId] = useState<string | null>(null);
  const [inspectionOpenId, setInspectionOpenId] = useState<string | null>(null);
  const [inspectionDrafts, setInspectionDrafts] = useState<
    Record<string, { parts: Record<string, string>; notes: string }>
  >({});
  const [savingInspectionId, setSavingInspectionId] = useState<string | null>(null);

  const loadTasks = useCallback(async () => {
    const res = await adminApi.getOpsHousekeeping();
    setTasks(res.tasks);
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
          await loadTasks();
        } catch (err) {
          if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load housekeeping tasks.');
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
  }, [loadTasks, navigate]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = tasks.filter(
      (t) =>
        (statusFilter === 'All' || t.status === statusFilter) &&
        (!q ||
          t.task_type.toLowerCase().includes(q) ||
          t.property_name.toLowerCase().includes(q) ||
          t.room_name.toLowerCase().includes(q) ||
          (t.assignee_name ?? '').toLowerCase().includes(q))
    );
    return [...filtered].sort((a, b) => {
      const aDone = DONE_STATUSES.includes(a.status) ? 1 : 0;
      const bDone = DONE_STATUSES.includes(b.status) ? 1 : 0;
      if (aDone !== bDone) return aDone - bDone;
      return (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999');
    });
  }, [tasks, search, statusFilter]);

  const pendingCount = tasks.filter((t) => !DONE_STATUSES.includes(t.status)).length;
  const readyCount = tasks.filter((t) => t.status === 'Room Ready').length;

  const handlePatch = async (task: OpsHousekeepingTask, payload: { status?: string; checklist_completed?: boolean }) => {
    setActingTaskId(task.id);
    try {
      await adminApi.updateHousekeeping(task.id, payload);
      setBanner(
        `Housekeeping task updated: ${task.task_type} at ${task.property_name} → ${payload.status ?? task.status}.`
      );
      setError(null);
      await loadTasks();
    } catch (err) {
      setBanner(null);
      setError(err instanceof Error ? err.message : 'Failed to update housekeeping task.');
    } finally {
      setActingTaskId(null);
    }
  };

  const getInspectionDraft = (task: OpsHousekeepingTask) =>
    inspectionDrafts[task.id] ?? {
      parts: Object.fromEntries(INSPECTION_PARTS.map((part) => [part, 'Good'])),
      notes: task.inspection_notes ?? '',
    };

  const setInspectionPart = (taskId: string, part: string, value: string) => {
    setInspectionDrafts((prev) => {
      const current = prev[taskId] ?? {
        parts: Object.fromEntries(INSPECTION_PARTS.map((p) => [p, 'Good'])),
        notes: '',
      };
      return { ...prev, [taskId]: { ...current, parts: { ...current.parts, [part]: value } } };
    });
  };

  const overallInspectionStatus = (parts: Record<string, string>): string => {
    const values = Object.values(parts);
    if (values.some((v) => v === 'Not OK')) return 'Not OK';
    if (values.some((v) => v === 'Attention Needed')) return 'Attention Needed';
    if (values.length === INSPECTION_PARTS.length && values.every((v) => v === 'Good')) return 'All Good';
    return '';
  };

  const handleSaveInspection = async (task: OpsHousekeepingTask) => {
    const draft = getInspectionDraft(task);
    const overall = overallInspectionStatus(draft.parts) || 'All Good';
    setSavingInspectionId(task.id);
    try {
      await adminApi.updateHousekeeping(task.id, {
        inspection_status: overall,
        inspection_notes: draft.notes,
        checklist_completed: true,
      });
      setBanner(
        `Inspection saved for ${task.task_type} at ${task.property_name}: ${overall}.`
      );
      setError(null);
      setInspectionOpenId(null);
      await loadTasks();
    } catch (err) {
      setBanner(null);
      setError(err instanceof Error ? err.message : 'Failed to save inspection.');
    } finally {
      setSavingInspectionId(null);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-16 text-center text-sm text-[#5B4632] sm:px-6 lg:px-8">
        <PageHead title="Housekeeping — Operations" description="Housekeeping tasks across all villas" />
        Loading housekeeping tasks…
      </div>
    );
  }

  return (
    <div className="bg-[#FAF6EE] py-10">
      <PageHead title="Housekeeping — Operations" description="Housekeeping tasks across all villas" />
      <div className="mx-auto max-w-7xl space-y-6 px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAE0D0] pb-5">
          <div>
            <p className="flex items-center gap-2 text-xs font-medium tracking-[0.18em] uppercase text-[#9A5A17]">
              <ClipboardCheck className="h-4 w-4" aria-hidden="true" /> Operations Admin
            </p>
            <h1 className="mt-1 font-editorial text-3xl text-[#241B13]">Housekeeping</h1>
            <p className="mt-1 text-xs text-[#5B4632]">
              {pendingCount} task(s) pending · {readyCount} room(s) marked Room Ready. Post-checkout work
              (clothes-wash dispatch, essential-kit change, cleaning, final inspection) is auto-assigned to start
              1 hour after checkout. A completed checklist is required before a room can be marked Room Ready.
            </p>
          </div>
          <button
            type="button"
            onClick={() => loadTasks().catch(() => {})}
            className="inline-flex items-center gap-2 rounded-xl border border-[#EAE0D0] bg-[#FFFFFF] px-3 py-2 text-xs font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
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

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#5B4632]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search villa, room, assignee..."
              className="w-full rounded-xl border border-[#EAE0D0] bg-[#FFFFFF] py-2 pr-3 pl-9 text-xs text-[#241B13]"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="rounded-xl border border-[#EAE0D0] bg-[#FFFFFF] px-3 py-2 text-xs text-[#241B13]"
          >
            <option value="All">All Statuses</option>
            {HOUSEKEEPING_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6">
          {filteredTasks.length === 0 ? (
            <p className="text-xs text-[#5B4632]">
              {tasks.length === 0
                ? 'No housekeeping tasks yet. Tasks are created automatically when guests check out or book.'
                : 'No tasks match your filters.'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EAE0D0] text-[11px] uppercase tracking-wider text-[#5B4632]">
                    <th className="py-3 pr-4">Task</th>
                    <th className="py-3 pr-4">Villa · Room</th>
                    <th className="py-3 pr-4">Assigned To</th>
                    <th className="py-3 pr-4">Due</th>
                    <th className="py-3 pr-4">Checklist Done</th>
                    <th className="py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE0D0]/60">
                  {filteredTasks.map((task) => {
                    const isInspectionTask = INSPECTION_TASK_TYPES.includes(task.task_type);
                    const inspectionDraft = getInspectionDraft(task);
                    const overallStatus = overallInspectionStatus(inspectionDraft.parts);
                    return (
                      <Fragment key={task.id}>
                        <tr className="hover:bg-[#FAF6EE]/60">
                      <td className="py-3 pr-4">
                        <p className="font-medium text-[#241B13]">{task.task_type}</p>
                        <p className="font-mono text-[11px] text-[#5B4632]">{task.id}</p>
                      </td>
                      <td className="py-3 pr-4 text-[#5B4632]">
                        {task.property_name} · {task.room_name}
                      </td>
                      <td className="py-3 pr-4 text-[#5B4632]">{task.assignee_name || 'Unassigned'}</td>
                      <td className="py-3 pr-4 whitespace-nowrap text-[#5B4632]">{formatDateTimeDdMmYyyy(task.due_date)}</td>
                      <td className="py-3 pr-4">
                        <input
                          type="checkbox"
                          checked={task.checklist_completed === 1}
                          disabled={actingTaskId === task.id}
                          onChange={(e) => handlePatch(task, { checklist_completed: e.target.checked })}
                          aria-label={`Checklist completed for ${task.task_type} at ${task.property_name}`}
                          className="h-4 w-4 accent-[#5B4632]"
                        />
                      </td>
                      <td className="py-3">
                        <div className="flex items-center gap-2">
                          <select
                            value={task.status}
                            disabled={actingTaskId === task.id}
                            onChange={(e) =>
                              handlePatch(task, {
                                status: e.target.value,
                                checklist_completed:
                                  e.target.value === 'Room Ready' ? true : task.checklist_completed === 1,
                              })
                            }
                            aria-label={`Status for ${task.task_type} at ${task.property_name}`}
                            className="rounded-lg border border-[#EAE0D0] bg-[#FAF6EE] px-2 py-1.5 text-xs text-[#241B13]"
                          >
                            {HOUSEKEEPING_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                          {task.status === 'Room Ready' && <Badge tone="gold">Ready</Badge>}
                        </div>
                        {isInspectionTask && (
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            {task.inspection_status && (
                              <span
                                className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider ${
                                  task.inspection_status === 'All Good'
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                    : task.inspection_status === 'Attention Needed'
                                      ? 'border-amber-200 bg-amber-50 text-amber-800'
                                      : 'border-red-200 bg-red-50 text-red-700'
                                }`}
                              >
                                {task.inspection_status}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => setInspectionOpenId(inspectionOpenId === task.id ? null : task.id)}
                              aria-expanded={inspectionOpenId === task.id}
                              className="rounded-lg border border-[#C8792C] bg-[#FAF6EE] px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-[#9A5A17] hover:bg-[#C8792C] hover:text-white"
                            >
                              {inspectionOpenId === task.id ? 'Close Inspection' : 'Inspect & Note'}
                            </button>
                          </div>
                        )}
                      </td>
                        </tr>
                        {isInspectionTask && inspectionOpenId === task.id && (
                          <tr>
                            <td colSpan={6} className="bg-[#FAF6EE] px-4 py-4">
                              <p className="text-xs font-medium uppercase tracking-wider text-[#5B4632]">
                                {task.task_type === 'Arrival Preparation'
                                  ? 'Pre-Arrival Inspection — 1 hour before check-in'
                                  : 'Post-Checkout Inspection — 1 hour after check-out'}{' '}
                                · {task.property_name} · {task.room_name}
                              </p>
                              <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                                {INSPECTION_PARTS.map((part) => (
                                  <label
                                    key={part}
                                    className="flex items-center justify-between gap-2 rounded-lg border border-[#EAE0D0] bg-white px-3 py-2 text-xs"
                                  >
                                    <span className="font-medium text-[#241B13]">{part}</span>
                                    <select
                                      value={inspectionDraft.parts[part] ?? 'Good'}
                                      onChange={(e) => setInspectionPart(task.id, part, e.target.value)}
                                      aria-label={`${part} inspection status`}
                                      className="rounded-lg border border-[#EAE0D0] bg-[#FAF6EE] px-2 py-1 text-xs text-[#241B13]"
                                    >
                                      <option value="Good">Good</option>
                                      <option value="Attention Needed">Attention Needed</option>
                                      <option value="Not OK">Not OK</option>
                                    </select>
                                  </label>
                                ))}
                              </div>
                              <textarea
                                value={inspectionDraft.notes}
                                onChange={(e) =>
                                  setInspectionDrafts((prev) => ({
                                    ...prev,
                                    [task.id]: {
                                      parts: getInspectionDraft(task).parts,
                                      notes: e.target.value,
                                    },
                                  }))
                                }
                                rows={2}
                                placeholder="Worker notes — damage, missing items, remarks…"
                                aria-label="Inspection notes"
                                className="mt-3 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm text-[#241B13] placeholder:text-[#5B4632]/55"
                              />
                              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                                <p className="text-xs text-[#5B4632]">
                                  Overall: <strong className="text-[#241B13]">{overallStatus || '—'}</strong>
                                </p>
                                <button
                                  type="button"
                                  disabled={savingInspectionId === task.id}
                                  onClick={() => handleSaveInspection(task)}
                                  className="rounded-lg bg-[#241B13] px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0] disabled:opacity-50"
                                >
                                  {savingInspectionId === task.id ? 'Saving…' : 'Save Inspection'}
                                </button>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
