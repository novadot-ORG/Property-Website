import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowRight, RefreshCw } from 'lucide-react';
import { adminApi, getAdminToken, type SuperAnalyticsData, type SuperReservation } from '@/services/api/admin.api';
import { formatCurrencyGbp } from '@/utils/format';
import { formatDateDdMmYyyy, formatDateTimeDdMmYyyy, todayDdMmYyyy } from '@/utils/date';
import { PageHead } from '@/components/common/PageHead';
import { Badge } from '@/components/ui/Badge';

type SuperDashboardData = Awaited<ReturnType<typeof adminApi.getSuperDashboard>>;

const BOOKING_STATUS_CLASSES: Record<string, string> = {
  Confirmed: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  Pending: 'border-amber-200 bg-amber-50 text-amber-800',
  'Checked-In': 'border-[#C6A46A]/60 bg-[#F7F5EF] text-[#5B4632]',
  'Checked-Out': 'border-[#EAE0D0] bg-[#FAF6EF] text-[#5B4632]',
  Cancelled: 'border-red-200 bg-red-50 text-red-700',
};

export function SuperDashboardPage() {
  const navigate = useNavigate();
  const [dashboard, setDashboard] = useState<SuperDashboardData | null>(null);
  const [analytics, setAnalytics] = useState<SuperAnalyticsData | null>(null);
  const [bookings, setBookings] = useState<SuperReservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const results = await Promise.allSettled([
      adminApi.getSuperDashboard(),
      adminApi.getSuperReservations(),
      adminApi.getSuperAnalytics(),
    ]);
    const [dashRes, bookingsRes, analyticsRes] = results;
    if (dashRes.status === 'fulfilled') {
      setDashboard(dashRes.value);
      setError(null);
    } else {
      setError(dashRes.reason instanceof Error ? dashRes.reason.message : 'Unable to load the executive dashboard.');
    }
    if (bookingsRes.status === 'fulfilled') setBookings(bookingsRes.value.reservations);
    if (analyticsRes.status === 'fulfilled') setAnalytics(analyticsRes.value);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!getAdminToken()) {
      navigate('/admin/super', { replace: true });
      return;
    }
    let cancelled = false;
    adminApi
      .me()
      .then(async (res) => {
        const isSuper = res.user.roles.some((r) => r.scope === 'super');
        if (!isSuper) {
          navigate('/admin/super', { replace: true });
          return;
        }
        if (!cancelled) await loadAll();
      })
      .catch(() => {
        if (!cancelled) navigate('/admin/super', { replace: true });
      });
    return () => {
      cancelled = true;
    };
  }, [loadAll, navigate]);

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-16 text-center text-sm text-[#5B4632] sm:px-6 lg:px-8">
        <PageHead title="Executive Dashboard — Super Admin" description="Business overview at a glance" />
        Loading executive dashboard…
      </div>
    );
  }

  if (!dashboard) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <PageHead title="Executive Dashboard — Super Admin" description="Business overview at a glance" />
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error ?? 'Unable to load the executive dashboard.'}
        </div>
      </div>
    );
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  const isActive = (b: SuperReservation) => b.status !== 'Cancelled' && b.status !== 'Checked-Out';
  const arrivalsToday = bookings.filter((b) => b.check_in === todayIso && isActive(b));
  const departuresToday = bookings.filter((b) => b.check_out === todayIso && isActive(b));
  const recentBookings = [...bookings]
    .sort((a, b) => b.check_in.localeCompare(a.check_in))
    .slice(0, 5);
  const openAlerts = dashboard.alerts.filter((a) => a.status !== 'Resolved');
  const { kpis } = dashboard;

  const kpiCards = [
    { label: 'Total Residences', value: String(kpis.totalProperties), sub: 'In the collection' },
    { label: 'Unresolved Ops Alerts', value: String(kpis.unresolvedAlerts), sub: 'Across all villas' },
    { label: 'Authorised Staff', value: String(kpis.staffCount), sub: 'With staff roles' },
    { label: 'Total Bookings', value: String(kpis.totalBookings), sub: `${kpis.upcomingBookings} upcoming stays` },
  ];

  const insightCards = [
    {
      label: 'Total Revenue',
      value: analytics ? formatCurrencyGbp(analytics.totals.totalRevenueGbp) : '—',
      sub: 'Excluding cancelled',
    },
    {
      label: 'Avg Booking Value',
      value: analytics ? formatCurrencyGbp(analytics.totals.averageBookingValueGbp) : '—',
      sub: 'Per active booking',
    },
    {
      label: 'Cancellation Rate',
      value: analytics ? `${analytics.totals.cancellationRatePct}%` : '—',
      sub: analytics ? `${analytics.totals.cancelledBookings} cancelled` : '',
    },
    { label: 'Arrivals Today', value: String(arrivalsToday.length), sub: 'Check-ins due today' },
    { label: 'Departures Today', value: String(departuresToday.length), sub: 'Check-outs due today' },
  ];

  const bookingRow = (b: SuperReservation) => (
    <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] px-4 py-3">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-[#241B13]">
          {b.guest_name} <span className="font-normal text-[#5B4632]">· {b.property_name}</span>
        </p>
        <p className="text-xs text-[#5B4632]">
          {formatDateDdMmYyyy(b.check_in)} {b.check_in_time || '15:00'} → {formatDateDdMmYyyy(b.check_out)} {b.check_out_time || '11:00'} · {b.guests_count} guest(s) · {formatCurrencyGbp(b.total_gbp)}
        </p>
      </div>
      <span
        className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider ${
          BOOKING_STATUS_CLASSES[b.status] ?? 'border-[#EAE0D0] bg-white text-[#5B4632]'
        }`}
      >
        {b.status}
      </span>
    </div>
  );

  return (
    <div className="bg-[#FAF6EE] py-10">
      <PageHead title="Executive Dashboard — Super Admin" description="Business overview at a glance" />
      <div className="mx-auto max-w-7xl space-y-6 px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium tracking-[0.18em] uppercase text-[#9A5A17]">Super Admin</p>
            <h1 className="mt-1 font-editorial text-3xl text-[#241B13]">Executive Dashboard</h1>
            <p className="mt-1 text-xs text-[#5B4632]">
              {todayDdMmYyyy()}
            </p>
          </div>
          <button
            type="button"
            onClick={() => loadAll()}
            className="inline-flex items-center gap-2 rounded-xl border border-[#EAE0D0] bg-[#FFFFFF] px-4 py-2 text-xs font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>

        {error && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
            {error}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {kpiCards.map((card) => (
            <div key={card.label} className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-5">
              <p className="text-xs uppercase tracking-wider text-[#9A5A17]">{card.label}</p>
              <p className="mt-2 font-editorial text-3xl text-[#241B13]">{card.value}</p>
              <p className="mt-1 text-xs text-[#5B4632]">{card.sub}</p>
            </div>
          ))}
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {insightCards.map((card) => (
            <div key={card.label} className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-5">
              <p className="text-xs uppercase tracking-wider text-[#9A5A17]">{card.label}</p>
              <p className="mt-2 font-editorial text-2xl text-[#241B13]">{card.value}</p>
              <p className="mt-1 text-xs text-[#5B4632]">{card.sub}</p>
            </div>
          ))}
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-editorial text-2xl text-[#241B13]">Arrivals Today ({arrivalsToday.length})</h2>
              <Link to="/admin/super?tab=bookings" className="inline-flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-[#9A5A17] hover:text-[#241B13]">
                Bookings <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="mt-4 space-y-2.5">
              {arrivalsToday.length === 0 ? (
                <p className="text-xs text-[#5B4632]">No arrivals scheduled for today.</p>
              ) : (
                arrivalsToday.map(bookingRow)
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-editorial text-2xl text-[#241B13]">Departures Today ({departuresToday.length})</h2>
              <Link to="/admin/super?tab=bookings" className="inline-flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-[#9A5A17] hover:text-[#241B13]">
                Bookings <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="mt-4 space-y-2.5">
              {departuresToday.length === 0 ? (
                <p className="text-xs text-[#5B4632]">No departures scheduled for today.</p>
              ) : (
                departuresToday.map(bookingRow)
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-editorial text-2xl text-[#241B13]">Recent Bookings</h2>
              <Link to="/admin/super?tab=bookings" className="inline-flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-[#9A5A17] hover:text-[#241B13]">
                View all <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="mt-4 space-y-2.5">
              {recentBookings.length === 0 ? (
                <p className="text-xs text-[#5B4632]">No bookings recorded yet.</p>
              ) : (
                recentBookings.map(bookingRow)
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-editorial text-2xl text-[#241B13]">
                <AlertTriangle className="h-5 w-5 text-[#9A5A17]" aria-hidden="true" />
                Open Alerts ({openAlerts.length})
              </h2>
              <Link to="/admin/super?tab=alerts" className="inline-flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-[#9A5A17] hover:text-[#241B13]">
                View all <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="mt-4 space-y-2.5">
              {openAlerts.length === 0 ? (
                <p className="text-xs text-emerald-800">No open alerts.</p>
              ) : (
                openAlerts.slice(0, 5).map((a) => (
                  <div key={a.id} className="rounded-xl border border-[#EAE0D0] bg-[#FAF6EF] px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={a.priority === 'CRITICAL' || a.priority === 'URGENT' ? 'gold' : 'charcoal'}>
                        {a.priority}
                      </Badge>
                      <span className="text-xs font-semibold text-[#241B13]">{a.property_name}</span>
                    </div>
                    <p className="mt-1 text-sm text-[#241B13]">
                      {a.description}
                      {a.shortage_or_fault ? ` (${a.shortage_or_fault})` : ''}
                    </p>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-editorial text-2xl text-[#241B13]">
                Villa Work In Progress ({kpis.pendingHousekeeping})
              </h2>
              <Link to="/admin/operations/housekeeping" className="inline-flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-[#9A5A17] hover:text-[#241B13]">
                Housekeeping <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <p className="mt-1 text-xs text-[#5B4632]">
              Post-checkout jobs (linen strip &amp; clothes wash, essential-kit change, cleaning, final inspection)
              start automatically 1 hour after checkout.
            </p>
            <div className="mt-4 space-y-2.5">
              {dashboard.housekeepingTasks.length === 0 ? (
                <p className="text-xs text-emerald-800">No villa work currently in progress.</p>
              ) : (
                dashboard.housekeepingTasks.map((task) => (
                  <div key={task.id} className="rounded-xl border border-[#EAE0D0] bg-[#FAF6EF] px-4 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-medium text-[#241B13]">{task.task_type}</p>
                      <span
                        className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider ${
                          task.status === 'Room Ready'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : task.status === 'Pending'
                              ? 'border-amber-200 bg-amber-50 text-amber-800'
                              : 'border-[#C6A46A]/60 bg-[#F7F5EF] text-[#5B4632]'
                        }`}
                      >
                        {task.status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#5B4632]">
                      {task.property_name}
                      {task.room_name ? ` · ${task.room_name}` : ''}
                      {task.assigned_name ? ` · ${task.assigned_name}` : ''}
                      {task.due_date ? ` · Due ${formatDateTimeDdMmYyyy(task.due_date)}` : ''}
                    </p>
                    {task.inspection_status && (
                      <p className="mt-1 text-[11px] font-medium text-[#5B4632]">
                        Inspection: {task.inspection_status}
                        {task.inspection_notes ? ` — ${task.inspection_notes}` : ''}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-editorial text-2xl text-[#241B13]">
                Laundry In Progress ({kpis.laundryActive})
              </h2>
              <Link to="/admin/operations/laundry" className="inline-flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-[#9A5A17] hover:text-[#241B13]">
                Laundry <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="mt-4 space-y-2.5">
              {dashboard.laundryRecords.length === 0 ? (
                <p className="text-xs text-emerald-800">No laundry currently in progress.</p>
              ) : (
                dashboard.laundryRecords.map((record) => (
                  <div key={record.id} className="flex items-center justify-between gap-3 rounded-xl border border-[#EAE0D0] bg-[#FAF6EF] px-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[#241B13]">
                        {record.item_name} × {record.quantity}
                      </p>
                      <p className="truncate text-xs text-[#5B4632]">{record.property_name}</p>
                    </div>
                    <Badge tone={record.stage === 'Damaged' || record.stage === 'Missing' ? 'gold' : 'charcoal'}>
                      {record.stage}
                    </Badge>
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
