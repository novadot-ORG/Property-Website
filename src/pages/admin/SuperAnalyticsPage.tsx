import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { adminApi, getAdminToken, type SuperAnalyticsData } from '@/services/api/admin.api';
import { formatCurrencyGbp } from '@/utils/format';
import { PageHead } from '@/components/common/PageHead';

function monthLabel(monthKey: string): string {
  const [year, month] = monthKey.split('-');
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const index = Number(month) - 1;
  return `${names[index] ?? month} ${year?.slice(2) ?? ''}`;
}

export function SuperAnalyticsPage() {
  const navigate = useNavigate();
  const [analytics, setAnalytics] = useState<SuperAnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    const res = await adminApi.getSuperAnalytics();
    setAnalytics(res);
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
        try {
          await loadAnalytics();
        } catch (err) {
          if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load analytics.');
        }
      })
      .catch(() => {
        if (!cancelled) navigate('/admin/super', { replace: true });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadAnalytics, navigate]);

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-16 text-center text-sm text-[#5B4632] sm:px-6 lg:px-8">
        <PageHead title="Analytics — Super Admin" description="Revenue and booking analytics" />
        Loading analytics…
      </div>
    );
  }

  if (!analytics) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <PageHead title="Analytics — Super Admin" description="Revenue and booking analytics" />
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error ?? 'Unable to load analytics.'}
        </div>
      </div>
    );
  }

  const { totals, revenueByMonth, bySource, byProperty, byStatus } = analytics;
  const maxMonthRevenue = Math.max(1, ...revenueByMonth.map((m) => m.revenueGbp));
  const maxSourceRevenue = Math.max(1, ...bySource.map((s) => s.revenueGbp));
  const maxPropertyRevenue = Math.max(1, ...byProperty.map((p) => p.revenueGbp));

  const kpiCards = [
    { label: 'Total Revenue', value: formatCurrencyGbp(totals.totalRevenueGbp), sub: 'Excluding cancelled' },
    { label: 'Total Bookings', value: String(totals.totalBookings), sub: `${totals.activeBookings} active` },
    { label: 'Avg Booking Value', value: formatCurrencyGbp(totals.averageBookingValueGbp), sub: 'Per active booking' },
    { label: 'Cancellation Rate', value: `${totals.cancellationRatePct}%`, sub: `${totals.cancelledBookings} cancelled` },
  ];

  return (
    <div className="bg-[#FAF6EE] py-10">
      <PageHead title="Analytics — Super Admin" description="Revenue and booking analytics" />
      <div className="mx-auto max-w-7xl space-y-6 px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => loadAnalytics().catch(() => {})}
            className="inline-flex items-center gap-2 rounded-xl border border-[#EAE0D0] bg-[#FFFFFF] px-3 py-2 text-xs font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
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
              <p className="mt-2 font-sans text-3xl font-semibold tabular-nums text-[#241B13]">{card.value}</p>
              <p className="mt-1 text-xs text-[#5B4632]">{card.sub}</p>
            </div>
          ))}
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6">
            <h2 className="font-editorial text-2xl text-[#241B13]">Revenue by Month</h2>
            <p className="text-xs text-[#5B4632]">By check-in month, last 6 months (excl. cancelled)</p>
            <div className="mt-6 flex h-48 items-end gap-3">
              {revenueByMonth.map((row) => (
                <div key={row.month} className="flex min-w-0 flex-1 flex-col items-center gap-2">
                  <span className="text-[11px] font-medium whitespace-nowrap text-[#241B13]">
                    {row.revenueGbp > 0 ? formatCurrencyGbp(row.revenueGbp) : '£0'}
                  </span>
                  <div
                    className="w-full max-w-14 rounded-t-lg bg-[#A85E1A] transition-all"
                    style={{ height: `${Math.max(3, (row.revenueGbp / maxMonthRevenue) * 100)}%` }}
                    title={`${row.month}: ${formatCurrencyGbp(row.revenueGbp)}`}
                  />
                  <span className="text-[11px] whitespace-nowrap text-[#5B4632]">{monthLabel(row.month)}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6">
            <h2 className="font-editorial text-2xl text-[#241B13]">Bookings by Status</h2>
            <div className="mt-4 space-y-2.5">
              {byStatus.length === 0 ? (
                <p className="text-xs text-[#5B4632]">No bookings recorded yet.</p>
              ) : (
                byStatus.map((row) => (
                  <div key={row.status} className="flex items-center justify-between rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] px-4 py-3">
                    <span className="text-sm font-medium text-[#241B13]">{row.status}</span>
                    <span className="font-sans text-xl font-semibold tabular-nums text-[#241B13]">{row.count}</span>
                  </div>
                ))
              )}
            </div>
            <h3 className="mt-6 font-editorial text-xl text-[#241B13]">Revenue by Source</h3>
            <div className="mt-3 space-y-3">
              {bySource.length === 0 ? (
                <p className="text-xs text-[#5B4632]">No active bookings yet.</p>
              ) : (
                bySource.map((row) => (
                  <div key={row.source}>
                    <div className="flex items-baseline justify-between text-xs">
                      <span className="font-medium text-[#241B13]">
                        {row.source} <span className="text-[#5B4632]">· {row.bookings} booking(s)</span>
                      </span>
                      <span className="font-semibold text-[#241B13]">{formatCurrencyGbp(row.revenueGbp)}</span>
                    </div>
                    <div className="mt-1 h-2.5 w-full overflow-hidden rounded-full bg-[#EAE0D0]">
                      <div
                        className="h-full rounded-full bg-[#5B4632]"
                        style={{ width: `${Math.max(2, (row.revenueGbp / maxSourceRevenue) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>

        <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6">
          <h2 className="font-editorial text-2xl text-[#241B13]">Revenue by Villa</h2>
          {byProperty.length === 0 ? (
            <p className="mt-4 text-xs text-[#5B4632]">No bookings recorded yet.</p>
          ) : (
            <div className="mt-4 space-y-3">
              {byProperty.map((row) => (
                <div key={row.property_id}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                    <span className="font-medium text-[#241B13]">
                      {row.property_name}{' '}
                      <span className="text-[#5B4632]">
                        · {row.bookings} booking(s) · {row.upcoming} upcoming
                      </span>
                    </span>
                    <span className="font-semibold text-[#241B13]">{formatCurrencyGbp(row.revenueGbp)}</span>
                  </div>
                  <div className="mt-1 h-2.5 w-full overflow-hidden rounded-full bg-[#EAE0D0]">
                    <div
                      className="h-full rounded-full bg-[#A85E1A]"
                      style={{ width: `${Math.max(2, (row.revenueGbp / maxPropertyRevenue) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
