import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import {
  adminApi,
  getAdminToken,
  hasAdminPermission,
  type AdminUser,
  type SuperUser,
} from '@/services/api/admin.api';
import { PageHead } from '@/components/common/PageHead';
import { DateInput } from '@/components/ui/DateInput';
import { useActiveVilla } from '@/hooks/useActiveVilla';
import { formatDateTimeDdMmYyyy } from '@/utils/date';
import { Badge } from '@/components/ui/Badge';

type OpsHousekeepingTask = Awaited<ReturnType<typeof adminApi.getOpsHousekeeping>>['tasks'][number];
type OpsPropertiesData = Awaited<ReturnType<typeof adminApi.getOpsProperties>>;
type OpsRoom = OpsPropertiesData['rooms'][number];
type OpsProperty = OpsPropertiesData['properties'][number];

const fieldLabelClass = 'text-[11px] font-medium uppercase tracking-wider text-[#5B4632]';
const fieldInputClass =
  'mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm normal-case tracking-normal text-[#241B13]';
const fieldSelectClass =
  'mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm text-[#241B13]';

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
  const { villaName } = useActiveVilla();
  const [searchParams] = useSearchParams();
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
  const [currentUser, setCurrentUser] = useState<AdminUser | null>(null);
  const [properties, setProperties] = useState<OpsProperty[]>([]);
  const [rooms, setRooms] = useState<OpsRoom[]>([]);
  const [staff, setStaff] = useState<SuperUser[]>([]);
  const [showAddTask, setShowAddTask] = useState(false);
  const [taskDraft, setTaskDraft] = useState({ property_id: '', room_id: '', task_type: 'Checkout Turnover', assigned_to: '', due_date: '' });
  const [addTaskError, setAddTaskError] = useState<string | null>(null);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [taskEditDraft, setTaskEditDraft] = useState({ task_type: '', room_id: '', assigned_to: '', due_date: '' });
  const [taskEditError, setTaskEditError] = useState<string | null>(null);
  const [confirmingDeleteTaskId, setConfirmingDeleteTaskId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<{ id: string; message: string } | null>(null);

  const canCreateTasks = hasAdminPermission(currentUser, 'housekeeping', 'create');
  const canEditTasks = hasAdminPermission(currentUser, 'housekeeping', 'edit');
  const canDeleteTasks = hasAdminPermission(currentUser, 'housekeeping', 'delete');

  const loadTasks = useCallback(async () => {
    const [tasksRes, propsRes, staffRes] = await Promise.all([
      adminApi.getOpsHousekeeping(),
      adminApi.getOpsProperties(),
      adminApi.getOpsStaff(),
    ]);
    setTasks(tasksRes.tasks);
    setProperties(propsRes.properties);
    setRooms(propsRes.rooms);
    setStaff(staffRes.staff);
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

  useEffect(() => {
    if (searchParams.get('action') === 'new-task') setShowAddTask(true);
  }, [searchParams]);

  const dueDateOnly = (value: string | null | undefined) => (value ? value.slice(0, 10) : '');

  const roomsForDraftProperty = rooms.filter((room) => room.property_id === taskDraft.property_id);

  const handleCreateTask = async () => {
    if (!taskDraft.property_id) {
      setAddTaskError('Select a property.');
      return;
    }
    if (!taskDraft.room_id) {
      setAddTaskError('Select a room.');
      return;
    }
    if (!taskDraft.task_type.trim()) {
      setAddTaskError('Task type is required.');
      return;
    }
    try {
      await adminApi.createOpsHousekeeping({
        property_id: taskDraft.property_id,
        room_id: taskDraft.room_id,
        task_type: taskDraft.task_type.trim(),
        assigned_to: taskDraft.assigned_to || null,
        due_date: taskDraft.due_date || null,
      });
      setTaskDraft({ property_id: '', room_id: '', task_type: 'Checkout Turnover', assigned_to: '', due_date: '' });
      setAddTaskError(null);
      setShowAddTask(false);
      await loadTasks();
      setBanner(`Housekeeping task created: ${taskDraft.task_type.trim()}.`);
      setError(null);
    } catch (err) {
      setAddTaskError(err instanceof Error ? err.message : 'Failed to create housekeeping task.');
    }
  };

  const startEditTask = (task: OpsHousekeepingTask) => {
    setEditingTaskId(task.id);
    setConfirmingDeleteTaskId(null);
    setTaskEditError(null);
    setTaskEditDraft({
      task_type: task.task_type,
      room_id: task.room_id,
      assigned_to: task.assigned_to ?? '',
      due_date: dueDateOnly(task.due_date),
    });
  };

  const handleSaveTaskEdit = async () => {
    if (!editingTaskId) return;
    if (!taskEditDraft.task_type.trim()) {
      setTaskEditError('Task type is required.');
      return;
    }
    if (!taskEditDraft.room_id) {
      setTaskEditError('Select a room.');
      return;
    }
    try {
      await adminApi.updateHousekeeping(editingTaskId, {
        task_type: taskEditDraft.task_type.trim(),
        room_id: taskEditDraft.room_id,
        assigned_to: taskEditDraft.assigned_to || null,
        due_date: taskEditDraft.due_date || null,
      });
      setBanner(`Housekeeping task updated: ${taskEditDraft.task_type.trim()}.`);
      setError(null);
      setEditingTaskId(null);
      setTaskEditError(null);
      await loadTasks();
    } catch (err) {
      setTaskEditError(err instanceof Error ? err.message : 'Failed to update housekeeping task.');
    }
  };

  const handleDeleteTask = async (task: OpsHousekeepingTask) => {
    setActingTaskId(task.id);
    try {
      await adminApi.deleteOpsHousekeeping(task.id);
      setConfirmingDeleteTaskId(null);
      setDeleteError(null);
      if (editingTaskId === task.id) setEditingTaskId(null);
      setBanner(`Housekeeping task deleted: ${task.task_type} (${task.id}).`);
      setError(null);
      await loadTasks();
    } catch (err) {
      setDeleteError({ id: task.id, message: err instanceof Error ? err.message : 'Failed to delete housekeeping task.' });
    } finally {
      setActingTaskId(null);
    }
  };

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = tasks.filter(
      (t) =>
        t.property_name.toLowerCase() === villaName.toLowerCase() &&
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
  }, [tasks, search, statusFilter, villaName]);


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

        {canCreateTasks && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setShowAddTask((v) => !v);
                setAddTaskError(null);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-[#241B13] px-3 py-2 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0] hover:bg-[#5B4632]"
            >
              <Plus className="h-3.5 w-3.5" /> New Task
            </button>
          </div>
        )}

        {showAddTask && canCreateTasks && (
          <div className="rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] p-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <label className={fieldLabelClass}>
                Property
                <select value={taskDraft.property_id} onChange={(e) => setTaskDraft((d) => ({ ...d, property_id: e.target.value, room_id: '' }))} className={fieldSelectClass}>
                  <option value="">Select property</option>
                  {properties.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </label>
              <label className={fieldLabelClass}>
                Room
                <select value={taskDraft.room_id} onChange={(e) => setTaskDraft((d) => ({ ...d, room_id: e.target.value }))} disabled={!taskDraft.property_id} className={fieldSelectClass + ' disabled:opacity-60'}>
                  <option value="">Select room</option>
                  {roomsForDraftProperty.map((room) => (
                    <option key={room.id} value={room.id}>{room.name}</option>
                  ))}
                </select>
              </label>
              <label className={fieldLabelClass}>
                Task Type
                <input type="text" autoFocus value={taskDraft.task_type} onChange={(e) => setTaskDraft((d) => ({ ...d, task_type: e.target.value }))} className={fieldInputClass} />
              </label>
              <label className={fieldLabelClass}>
                Assigned To
                <select value={taskDraft.assigned_to} onChange={(e) => setTaskDraft((d) => ({ ...d, assigned_to: e.target.value }))} className={fieldSelectClass}>
                  <option value="">Unassigned</option>
                  {staff.filter((s) => s.is_active === 1).map((s) => (
                    <option key={s.id} value={s.id}>{s.full_name} ({s.department || 'Staff'})</option>
                  ))}
                </select>
              </label>
              <label className={fieldLabelClass}>
                Due Date
                <DateInput id="hk-due-date" value={taskDraft.due_date} onChange={(iso) => setTaskDraft((d) => ({ ...d, due_date: iso }))} className={fieldInputClass} />
              </label>
            </div>
            {addTaskError && (
              <p role="alert" className="mt-2 text-[11px] font-medium text-red-700">{addTaskError}</p>
            )}
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={handleCreateTask} className="rounded-lg bg-[#241B13] px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0]">Create Task</button>
              <button type="button" onClick={() => { setShowAddTask(false); setAddTaskError(null); }} className="rounded-lg border border-[#EAE0D0] bg-white px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]">Cancel</button>
            </div>
          </div>
        )}

        {editingTaskId && (
          <div className="rounded-xl border border-[#C8792C]/50 bg-[#FAF6EE] p-4">
            <p className="text-xs font-medium uppercase tracking-wider text-[#9A5A17]">Editing Task {editingTaskId}</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className={fieldLabelClass}>
                Task Type
                <input type="text" value={taskEditDraft.task_type} onChange={(e) => setTaskEditDraft((d) => ({ ...d, task_type: e.target.value }))} className={fieldInputClass} />
              </label>
              <label className={fieldLabelClass}>
                Room
                <select value={taskEditDraft.room_id} onChange={(e) => setTaskEditDraft((d) => ({ ...d, room_id: e.target.value }))} className={fieldSelectClass}>
                  <option value="">Select room</option>
                  {rooms.filter((r) => r.property_id === tasks.find((t) => t.id === editingTaskId)?.property_id).map((room) => (
                    <option key={room.id} value={room.id}>{room.name}</option>
                  ))}
                </select>
              </label>
              <label className={fieldLabelClass}>
                Assigned To
                <select value={taskEditDraft.assigned_to} onChange={(e) => setTaskEditDraft((d) => ({ ...d, assigned_to: e.target.value }))} className={fieldSelectClass}>
                  <option value="">Unassigned</option>
                  {staff.filter((s) => s.is_active === 1).map((s) => (
                    <option key={s.id} value={s.id}>{s.full_name} ({s.department || 'Staff'})</option>
                  ))}
                </select>
              </label>
              <label className={fieldLabelClass}>
                Due Date
                <DateInput id="hk-edit-due-date" value={taskEditDraft.due_date} onChange={(iso) => setTaskEditDraft((d) => ({ ...d, due_date: iso }))} className={fieldInputClass} />
              </label>
            </div>
            {taskEditError && (
              <p role="alert" className="mt-2 text-[11px] font-medium text-red-700">{taskEditError}</p>
            )}
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={handleSaveTaskEdit} className="rounded-lg bg-[#241B13] px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0]">Save Task</button>
              <button type="button" onClick={() => { setEditingTaskId(null); setTaskEditError(null); }} className="rounded-lg border border-[#EAE0D0] bg-white px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]">Cancel</button>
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
                          disabled={actingTaskId === task.id || !canEditTasks}
                          onChange={(e) => handlePatch(task, { checklist_completed: e.target.checked })}
                          aria-label={`Checklist completed for ${task.task_type} at ${task.property_name}`}
                          className="h-4 w-4 accent-[#5B4632]"
                        />
                      </td>
                      <td className="py-3">
                        <div className="flex items-center gap-2">
                          <select
                            value={task.status}
                            disabled={actingTaskId === task.id || !canEditTasks}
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
                        {(canEditTasks || canDeleteTasks) && (
                          <div className="mt-2 flex items-center gap-1.5 whitespace-nowrap">
                            {canEditTasks && confirmingDeleteTaskId !== task.id && (
                              <button
                                type="button"
                                onClick={() => startEditTask(task)}
                                className="rounded-lg border border-[#EAE0D0] bg-white px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
                              >
                                Edit
                              </button>
                            )}
                            {canDeleteTasks &&
                              (confirmingDeleteTaskId === task.id ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={actingTaskId === task.id}
                                    onClick={() => handleDeleteTask(task)}
                                    className="rounded-lg bg-red-700 whitespace-nowrap px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-white disabled:opacity-50"
                                  >
                                    Yes, Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                        setConfirmingDeleteTaskId(null);
                                        setDeleteError(null);
                                      }}
                                    className="rounded-lg border border-[#EAE0D0] bg-white px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
                                  >
                                    Keep
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDeleteError(null);
                                    setConfirmingDeleteTaskId(task.id);
                                    setEditingTaskId((cur) => (cur === task.id ? null : cur));
                                  }}
                                  aria-label={`Delete housekeeping task ${task.id}`}
                                  title="Delete task"
                                  className="rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-red-700 hover:border-red-700"
                                >
                                  Delete
                                </button>
                              ))}
                          </div>
                        )}
                        {deleteError?.id === task.id && (
                          <p role="alert" className="mt-1 max-w-[240px] text-[10px] font-medium text-red-700">
                            {deleteError.message}
                          </p>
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
