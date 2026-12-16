import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  ClipboardCheck,
  LogOut,
  PackageSearch,
  RefreshCw,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import { adminApi, getAdminToken, type SuperReservation } from '@/services/api/admin.api';
import { PageHead } from '@/components/common/PageHead';
import { useActiveVilla } from '@/hooks/useActiveVilla';
import { Badge } from '@/components/ui/Badge';
import { formatDateDdMmYyyy, formatDateTimeDdMmYyyy, todayDdMmYyyy } from '@/utils/date';

type OpsDashboardData = Awaited<ReturnType<typeof adminApi.getOpsDashboard>>;
type OpsHousekeepingTask = Awaited<ReturnType<typeof adminApi.getOpsHousekeeping>>['tasks'][number];
type OpsMaintenanceRequest = Awaited<ReturnType<typeof adminApi.getOpsMaintenance>>['requests'][number];
type OpsAlert = Awaited<ReturnType<typeof adminApi.getOpsAlerts>>['alerts'][number];

const ACTIVE_BOOKING_STATUSES = ['Pending', 'Confirmed', 'Checked-In'];

function isActiveBooking(b: SuperReservation): boolean {
  return ACTIVE_BOOKING_STATUSES.includes(b.status);
}

export function OpsDashboardPage() {
  const [searchParams] = useSearchParams();
  const activeVilla = searchParams.get('villa') || '';
  const navigate = useNavigate();
  const { villaName } = useActiveVilla();
  const [dashboard, setDashboard] = useState<OpsDashboardData | null>(null);
  const [bookings, setBookings] = useState<SuperReservation[]>([]);
  const [alerts, setAlerts] = useState<OpsAlert[]>([]);
  const [housekeeping, setHousekeeping] = useState<OpsHousekeepingTask[]>([]);
  const [maintenance, setMaintenance] = useState<OpsMaintenanceRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [actingBookingId, setActingBookingId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const results = await Promise.allSettled([
      adminApi.getOpsDashboard(),
      adminApi.getOpsReservations(),
      adminApi.getOpsAlerts(),
      adminApi.getOpsHousekeeping(),
      adminApi.getOpsMaintenance(),
    ]);
    const [dashRes, bookingsRes, alertsRes, hkRes, maintRes] = results;
    if (dashRes.status === 'fulfilled') {
      setDashboard(dashRes.value);
      setError(null);
    } else {
      setError(
        dashRes.reason instanceof Error ? dashRes.reason.message : 'Unable to load the operations dashboard.'
      );
    }
    if (bookingsRes.status === 'fulfilled') setBookings(bookingsRes.value.reservations);
    if (alertsRes.status === 'fulfilled') setAlerts(alertsRes.value.alerts);
    if (hkRes.status === 'fulfilled') setHousekeeping(hkRes.value.tasks);
    if (maintRes.status === 'fulfilled') setMaintenance(maintRes.value.requests);
    setLoading(false);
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
        if (!cancelled) await loadAll();
      })
      .catch(() => {
        if (!cancelled) navigate('/admin/operations', { replace: true });
      });
    return () => {
      cancelled = true;
    };
  }, [loadAll, navigate, activeVilla]);

  const todayIso = new Date().toISOString().slice(0, 10);
  const isActiveVilla = (name?: string | null) => (name ?? '').toLowerCase() === villaName.toLowerCase();
  const villaBookings = bookings.filter((b) => isActiveVilla(b.property_name));
  const arrivalsToday = villaBookings.filter((b) => b.check_in === todayIso && isActiveBooking(b));
  const departuresToday = villaBookings.filter((b) => b.check_out === todayIso && isActiveBooking(b));
  const pendingHousekeeping = housekeeping.filter((t) => isActiveVilla(t.property_name) && t.status !== 'Room Ready');
  const openAlerts = alerts.filter((a) => isActiveVilla(a.property_name) && a.status !== 'Resolved');
  const openMaintenance = maintenance.filter((m) => isActiveVilla(m.property_name) && m.status !== 'Verified');
  // The same fault must never repeat — collapse identical open requests to one entry.
  const uniqueOpenMaintenance = Array.from(
    new Map(
      openMaintenance.map((m) => [
        `${m.title}|${m.property_name}|${m.room_name ?? ''}|${m.assignee_name ?? ''}|${m.status}`,
        m,
      ])
    ).values()
  );

  const handleBookingStatus = async (booking: SuperReservation, nextStatus: string) => {
    setActingBookingId(booking.id);
    try {
      await adminApi.updateOpsReservationStatus(booking.id, nextStatus);
      setBanner(
        nextStatus === 'Checked-Out'
          ? `Booking ${booking.id} checked out — villa work pack auto-assigned to start 1 hour after checkout (linen strip & clothes wash, essential-kit change, cleaning, final inspection). Track it live in Housekeeping.`
          : `Booking ${booking.id} marked ${nextStatus}.`
      );
      setError(null);
      await loadAll();
    } catch (err) {
      setBanner(null);
      setError(err instanceof Error ? err.message : 'Failed to update booking status.');
    } finally {
      setActingBookingId(null);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-16 text-center text-sm text-[#5B4632] sm:px-6 lg:px-8">
        <PageHead title="Operations Dashboard — AUREVA" description="Today's villa operations at a glance" />
        Loading operations dashboard…
      </div>
    );
  }

  const kpis = dashboard?.kpis ?? {};

  const kpiCards = [
    {
      label: 'Arrivals Today',
      value: String(arrivalsToday.length),
      sub: 'Check-ins due today',
      icon: CalendarDays,
      href: '/admin/operations/bookings',
    },
    {
      label: 'Departures Today',
      value: String(departuresToday.length),
      sub: 'Check-outs due today',
      icon: LogOut,
      href: '/admin/operations/bookings',
    },
    {
      label: 'Rooms Ready',
      value: `${kpis.roomsReady ?? 0} / ${kpis.totalRooms ?? 0}`,
      sub: `${kpis.roomsCleaning ?? 0} being cleaned`,
      icon: ClipboardCheck,
      href: undefined,
    },
    {
      label: 'Open Alerts',
      value: String(kpis.unresolvedAlerts ?? openAlerts.length),
      sub: 'Need attention',
      icon: AlertTriangle,
      href: '/admin/operations?tab=alerts',
    },
    {
      label: 'Housekeeping Pending',
      value: String(kpis.pendingHousekeeping ?? pendingHousekeeping.length),
      sub: 'Tasks not yet Room Ready',
      icon: ClipboardCheck,
      href: undefined,
    },
    {
      label: 'Maintenance Pending',
      value: String(uniqueOpenMaintenance.length),
      sub: `${kpis.brokenAppliances ?? 0} broken appliances`,
      icon: Wrench,
      href: undefined,
    },
    {
      label: 'Critical Shortages',
      value: String(kpis.criticalShortages ?? dashboard?.shortages.length ?? 0),
      sub: 'Rooms below required stock',
      icon: PackageSearch,
      href: undefined,
    },
  ];

  const bookingActionRow = (b: SuperReservation, action: 'in' | 'out') => (
    <div key={b.id} className="flex items-center justify-between gap-3 rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] px-4 py-3">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-[#241B13]">{b.guest_name}</p>
        <p className="truncate text-xs text-[#5B4632]">
          {b.property_name} · {formatDateDdMmYyyy(b.check_in)} {b.check_in_time || '15:00'} → {formatDateDdMmYyyy(b.check_out)} {b.check_out_time || '11:00'} · {b.guests_count} guest(s)
        </p>
      </div>
      <button
        type="button"
        disabled={actingBookingId === b.id}
        onClick={() => handleBookingStatus(b, action === 'in' ? 'Checked-In' : 'Checked-Out')}
        className="shrink-0 rounded-lg bg-[#241B13] px-3 py-1.5 text-[10px] font-medium uppercase tracking-wider text-[#F4D9A0] disabled:opacity-50"
      >
        {actingBookingId === b.id ? 'Saving…' : action === 'in' ? 'Check In' : 'Check Out'}
      </button>
    </div>
  );

  return (
    <div className="bg-[#FAF6EE] py-10">
      <PageHead title="Operations Dashboard — AUREVA" description="Today's villa operations at a glance" />
      <div className="mx-auto max-w-7xl space-y-6 px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-[#9A5A17]">{todayDdMmYyyy()}</p>
          <button
            type="button"
            onClick={() => loadAll()}
            className="inline-flex items-center gap-2 rounded-xl border border-[#EAE0D0] bg-[#FFFFFF] px-4 py-2 text-xs font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>

        {banner && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900">
            {banner}{' '}
            {banner.includes('checked out') && (
              <Link to="/admin/operations/housekeeping" className="font-semibold underline underline-offset-2 hover:text-emerald-950">
                Track in Housekeeping
              </Link>
            )}
          </div>
        )}
        {error && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
            {error}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {kpiCards.map((card) => {
            const Icon = card.icon;
            const content = (
              <>
                <div className="flex items-center justify-between">
                  <p className="text-xs uppercase tracking-wider text-[#9A5A17]">{card.label}</p>
                  <Icon className="h-4 w-4 text-[#9A5A17]" aria-hidden="true" />
                </div>
                <p className="mt-2 font-sans text-3xl font-semibold tabular-nums text-[#241B13]">{card.value}</p>
                <p className="mt-1 text-xs text-[#5B4632]">{card.sub}</p>
              </>
            );
            return card.href ? (
              <Link
                key={card.label}
                to={card.href}
                className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-5 transition-colors hover:border-[#C8792C]/60"
              >
                {content}
              </Link>
            ) : (
              <div key={card.label} className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-5">
                {content}
              </div>
            );
          })}
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-editorial text-2xl text-[#241B13]">Arrivals Today ({arrivalsToday.length})</h2>
              <Link to="/admin/operations/bookings" className="inline-flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-[#9A5A17] hover:text-[#241B13]">
                All bookings <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="mt-4 space-y-2.5">
              {arrivalsToday.length === 0 ? (
                <p className="text-xs text-[#5B4632]">No arrivals scheduled for today.</p>
              ) : (
                arrivalsToday.map((b) => bookingActionRow(b, 'in'))
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-editorial text-2xl text-[#241B13]">Departures Today ({departuresToday.length})</h2>
              <Link to="/admin/operations/bookings" className="inline-flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-[#9A5A17] hover:text-[#241B13]">
                All bookings <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="mt-4 space-y-2.5">
              {departuresToday.length === 0 ? (
                <p className="text-xs text-[#5B4632]">No departures scheduled for today.</p>
              ) : (
                departuresToday.map((b) => bookingActionRow(b, 'out'))
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6">
            <h2 className="font-editorial text-2xl text-[#241B13]">Housekeeping Pending ({pendingHousekeeping.length})</h2>
            <div className="mt-4 space-y-2.5">
              {pendingHousekeeping.length === 0 ? (
                <p className="text-xs text-emerald-800">All housekeeping tasks are Room Ready.</p>
              ) : (
                pendingHousekeeping.slice(0, 6).map((task) => (
                  <div key={task.id} className="flex items-center justify-between gap-3 rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] px-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[#241B13]">{task.task_type}</p>
                      <p className="truncate text-xs text-[#5B4632]">
                        {task.property_name} · {task.room_name}
                        {task.assignee_name ? ` · ${task.assignee_name}` : ''}
                        {task.due_date ? ` · Due ${formatDateTimeDdMmYyyy(task.due_date)}` : ''}
                      </p>
                    </div>
                    <Badge tone="charcoal">{task.status}</Badge>
                  </div>
                ))
              )}
              {pendingHousekeeping.length > 6 && (
                <p className="text-[11px] text-[#5B4632]">+{pendingHousekeeping.length - 6} more pending tasks</p>
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-editorial text-2xl text-[#241B13]">Open Alerts ({openAlerts.length})</h2>
              <Link to="/admin/operations?tab=alerts" className="inline-flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-[#9A5A17] hover:text-[#241B13]">
                View all <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="mt-4 space-y-2.5">
              {openAlerts.length === 0 ? (
                <p className="text-xs text-emerald-800">No open alerts.</p>
              ) : (
                openAlerts.slice(0, 5).map((a) => (
                  <div key={a.id} className="flex items-start gap-2.5 rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] px-4 py-3">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#9A5A17]" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#241B13]">
                        {a.description}
                        {a.shortage_or_fault ? ` (${a.shortage_or_fault})` : ''}
                      </p>
                      <p className="text-xs text-[#5B4632]">
                        {a.property_name}
                        {a.room_name ? ` · ${a.room_name}` : ''} · {a.priority}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6">
            <h2 className="font-editorial text-2xl text-[#241B13]">Inventory Shortages ({dashboard?.shortages.length ?? 0})</h2>
            <div className="mt-4 space-y-2.5">
              {!dashboard || dashboard.shortages.length === 0 ? (
                <p className="text-xs text-emerald-800">No room inventory shortages.</p>
              ) : (
                dashboard.shortages.slice(0, 6).map((s, index) => (
                  <div key={`${s.room_id}-${s.item_id}-${index}`} className="flex items-center justify-between gap-3 rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] px-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[#241B13]">{s.item_name}</p>
                      <p className="truncate text-xs text-[#5B4632]">
                        {s.property_name} · {s.room_name}
                      </p>
                    </div>
                    <span className="shrink-0 text-xs font-semibold text-red-700">
                      Short {s.shortage} (have {s.available_clean} / need {s.required_quantity})
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6">
            <h2 className="font-editorial text-2xl text-[#241B13]">Maintenance ({uniqueOpenMaintenance.length} open)</h2>
            <div className="mt-4 space-y-2.5">
              {uniqueOpenMaintenance.length === 0 ? (
                <p className="text-xs text-emerald-800">No open maintenance requests.</p>
              ) : (
                uniqueOpenMaintenance.slice(0, 5).map((m) => (
                  <div key={m.id} className="flex items-center justify-between gap-3 rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] px-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[#241B13]">{m.title}</p>
                      <p className="truncate text-xs text-[#5B4632]">
                        {m.property_name}
                        {m.room_name ? ` · ${m.room_name}` : ''}
                        {m.assignee_name ? ` · ${m.assignee_name}` : ''}
                      </p>
                    </div>
                    <Badge tone="charcoal">{m.status}</Badge>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
