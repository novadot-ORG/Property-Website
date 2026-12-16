import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Download, RefreshCw } from 'lucide-react';
import {
  adminApi,
  downloadOpsReport,
  getAdminToken,
  hasAdminPermission,
  type AdminUser,
  type OpsFinanceData,
  type OpsReportKind,
  type SuperAnalyticsData,
} from '@/services/api/admin.api';

function monthLabel(monthKey: string): string {
  const [year, month] = monthKey.split('-');
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const index = Number(month) - 1;
  return `${names[index] ?? month} ${year?.slice(2) ?? ''}`;
}
import { formatCurrencyGbp } from '@/utils/format';
import { formatDateDdMmYyyy } from '@/utils/date';
import { PageHead } from '@/components/common/PageHead';

const BOOKING_STATUS_CLASSES: Record<string, string> = {
  Confirmed: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  Pending: 'border-amber-200 bg-amber-50 text-amber-800',
  'Checked-In': 'border-[#C6A46A]/60 bg-[#F7F5EF] text-[#5B4632]',
  'Checked-Out': 'border-[#EAE0D0] bg-[#FAF6EE] text-[#5B4632]',
  Cancelled: 'border-red-200 bg-red-50 text-red-700',
};

const REPORTS: Array<{ kind: OpsReportKind; label: string; description: string }> = [
  { kind: 'bookings', label: 'Bookings CSV', description: 'All reservations with totals and payments' },
  { kind: 'maintenance', label: 'Maintenance CSV', description: 'Requests, priorities and assignees' },
  { kind: 'housekeeping', label: 'Housekeeping CSV', description: 'Tasks, rooms and readiness' },
  { kind: 'laundry', label: 'Laundry CSV', description: 'Linen records by stage' },
  { kind: 'inventory', label: 'Inventory CSV', description: 'Stock by item and location' },
];

export function OpsFinancePage() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  // One page, two responsibilities: Super Admin sees full executive reporting;
  // Operations sees only its operational job — recording payments.
  const isSuperView = pathname.startsWith('/admin/super');
  const [finance, setFinance] = useState<OpsFinanceData | null>(null);
  const [analytics, setAnalytics] = useState<SuperAnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [paidDrafts, setPaidDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [downloadingKind, setDownloadingKind] = useState<OpsReportKind | null>(null);
  const [currentUser, setCurrentUser] = useState<AdminUser | null>(null);

  const canRecordPayments = hasAdminPermission(currentUser, 'finance', 'edit');
  const canExportReports = hasAdminPermission(currentUser, 'reports', 'view');

  const loadFinance = useCallback(async () => {
    const res = await adminApi.getOpsFinance();
    setFinance(res);
    setPaidDrafts(Object.fromEntries(res.bookings.map((b) => [b.id, String(b.paid_gbp ?? 0)])));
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
          await loadFinance();
          if (res.user.roles.some((r) => r.scope === 'super')) {
            adminApi.getSuperAnalytics().then((a) => { if (!cancelled) setAnalytics(a); }).catch(() => {});
          }
        } catch (err) {
          if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load finance data.');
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
  }, [loadFinance, navigate]);

  const handleRecordPayment = async (bookingId: string) => {
    const amount = Number(paidDrafts[bookingId]);
    if (!Number.isFinite(amount) || amount < 0) {
      setBanner(null);
      setError('Enter a valid paid amount (£0 or more).');
      return;
    }
    setSavingId(bookingId);
    try {
      await adminApi.recordOpsPayment(bookingId, amount);
      setBanner(`Payment recorded for booking ${bookingId}: ${formatCurrencyGbp(amount)} paid.`);
      setError(null);
      await loadFinance();
    } catch (err) {
      setBanner(null);
      setError(err instanceof Error ? err.message : 'Failed to record payment.');
    } finally {
      setSavingId(null);
    }
  };

  const handleDownload = async (kind: OpsReportKind) => {
    setDownloadingKind(kind);
    try {
      await downloadOpsReport(kind);
      setBanner(`Report downloaded: ${kind} CSV.`);
      setError(null);
    } catch (err) {
      setBanner(null);
      setError(err instanceof Error ? err.message : 'Report download failed.');
    } finally {
      setDownloadingKind(null);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-16 text-center text-sm text-[#5B4632] sm:px-6 lg:px-8">
        <PageHead title="Finance — AUREVA" description="Booking revenue, payments and reports" />
        Loading finance…
      </div>
    );
  }

  if (!finance) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <PageHead title="Finance — AUREVA" description="Booking revenue, payments and reports" />
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error ?? 'Unable to load finance data.'}
        </div>
      </div>
    );
  }

  const { totals, byProperty, bySource, bookings, membershipPayments, membershipTotals } = finance;

  return (
    <div className="bg-[#FAF6EE] py-10">
      <PageHead title="Finance — AUREVA" description="Booking revenue, payments and reports" />
      <div className="mx-auto max-w-7xl space-y-6 px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[#5B4632]">Gross booked excludes cancelled bookings.</p>
          <button
            type="button"
            onClick={() => loadFinance().catch(() => {})}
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

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: 'Gross Booked', value: formatCurrencyGbp(totals.grossBookedGbp), sub: 'Excluding cancelled' },
            { label: 'Collected', value: formatCurrencyGbp(totals.collectedGbp), sub: 'Payments recorded' },
            {
              label: 'Outstanding',
              value: formatCurrencyGbp(totals.outstandingGbp),
              sub: 'Due on active bookings',
            },
            { label: 'Cancelled Bookings', value: String(totals.cancelledBookings), sub: 'Excluded from revenue' },
          ].map((card) => (
            <div key={card.label} className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-5">
              <p className="text-xs uppercase tracking-wider text-[#9A5A17]">{card.label}</p>
              <p className="mt-2 font-sans text-3xl font-semibold tabular-nums text-[#241B13]">{card.value}</p>
              <p className="mt-1 text-xs text-[#5B4632]">{card.sub}</p>
            </div>
          ))}
        </div>

        {isSuperView && (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6">
            <h2 className="font-editorial text-2xl text-[#241B13]">Revenue by Villa</h2>
            {byProperty.length === 0 ? (
              <p className="mt-4 text-xs text-[#5B4632]">No bookings recorded yet.</p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#EAE0D0] text-[11px] uppercase tracking-wider text-[#5B4632]">
                      <th className="py-3 pr-4">Villa</th>
                      <th className="py-3 pr-4">Bookings</th>
                      <th className="py-3 pr-4">Revenue</th>
                      <th className="py-3">Collected</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAE0D0]/60">
                    {byProperty.map((row) => (
                      <tr key={row.property_id} className="hover:bg-[#FAF6EE]/60">
                        <td className="py-3 pr-4 font-medium text-[#241B13]">{row.property_name}</td>
                        <td className="py-3 pr-4 text-[#5B4632]">{row.bookings}</td>
                        <td className="py-3 pr-4 font-medium whitespace-nowrap text-[#241B13]">
                          {formatCurrencyGbp(row.revenueGbp)}
                        </td>
                        <td className="py-3 whitespace-nowrap text-[#5B4632]">
                          {formatCurrencyGbp(row.collectedGbp)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6">
            <h2 className="font-editorial text-2xl text-[#241B13]">Revenue by Source</h2>
            {bySource.length === 0 ? (
              <p className="mt-4 text-xs text-[#5B4632]">No active bookings yet.</p>
            ) : (
              <div className="mt-4 space-y-3">
                {bySource.map((row) => (
                  <div key={row.source} className="flex items-center justify-between rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] px-4 py-3">
                    <div>
                      <p className="text-sm font-medium text-[#241B13]">{row.source}</p>
                      <p className="text-xs text-[#5B4632]">{row.bookings} booking(s)</p>
                    </div>
                    <p className="font-sans text-xl font-semibold tabular-nums text-[#241B13]">{formatCurrencyGbp(row.revenueGbp)}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
        )}

        <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6">
          <h2 className="font-editorial text-2xl text-[#241B13]">Bookings &amp; Payments ({bookings.length})</h2>
          {bookings.length === 0 ? (
            <p className="mt-4 text-xs text-[#5B4632]">No bookings recorded yet.</p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EAE0D0] text-[11px] uppercase tracking-wider text-[#5B4632]">
                    <th className="py-3 pr-4">Booking</th>
                    <th className="py-3 pr-4">Guest · Villa</th>
                    <th className="py-3 pr-4">Dates</th>
                    <th className="py-3 pr-4">Total</th>
                    <th className="py-3 pr-4">Paid (£) · Outstanding</th>
                    <th className="py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE0D0]/60">
                  {bookings.map((b) => {
                    const draftPaid = Number(paidDrafts[b.id] ?? b.paid_gbp ?? 0);
                    const outstanding = Math.max(0, Number(b.total_gbp || 0) - (Number.isFinite(draftPaid) ? draftPaid : 0));
                    return (
                      <tr key={b.id} className={`hover:bg-[#FAF6EE]/60 ${b.status === 'Cancelled' ? 'opacity-60' : ''}`}>
                        <td className="py-3 pr-4 font-mono text-xs text-[#5B4632]">{b.id}</td>
                        <td className="py-3 pr-4">
                          <p className="font-medium text-[#241B13]">{b.guest_name}</p>
                          <p className="text-xs text-[#5B4632]">
                            {b.property_name} · {b.source}
                          </p>
                        </td>
                        <td className="whitespace-nowrap py-3 pr-4 text-[#5B4632]">
                          {formatDateDdMmYyyy(b.check_in)} ({b.check_in_time || '15:00'}) → {formatDateDdMmYyyy(b.check_out)} ({b.check_out_time || '11:00'})
                        </td>
                        <td className="whitespace-nowrap py-3 pr-4 font-medium text-[#241B13]">
                          {formatCurrencyGbp(b.total_gbp)}
                        </td>
                        <td className="py-3 pr-4">
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              min={0}
                              step="any"
                              disabled={!canRecordPayments}
                              value={paidDrafts[b.id] ?? String(b.paid_gbp ?? 0)}
                              onChange={(e) => setPaidDrafts((d) => ({ ...d, [b.id]: e.target.value }))}
                              aria-label={`Paid amount for booking ${b.id}`}
                              className="w-24 rounded-lg border border-[#EAE0D0] bg-[#FAF6EE] px-2 py-1.5 text-xs text-[#241B13] disabled:opacity-60"
                            />
                            {canRecordPayments && (
                              <button
                                type="button"
                                disabled={savingId === b.id}
                                onClick={() => handleRecordPayment(b.id)}
                                className="whitespace-nowrap rounded-lg bg-[#241B13] px-2.5 py-1.5 text-[10px] font-medium uppercase tracking-wider text-[#F4D9A0] disabled:opacity-50"
                              >
                                {savingId === b.id ? 'Saving…' : 'Record'}
                              </button>
                            )}
                          </div>
                          <p className="mt-1 text-[11px] text-[#5B4632]">
                            Outstanding: {formatCurrencyGbp(outstanding)}
                          </p>
                        </td>
                        <td className="py-3">
                          <span
                            className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider ${
                              BOOKING_STATUS_CLASSES[b.status] ?? 'border-[#EAE0D0] bg-[#FAF6EE] text-[#5B4632]'
                            }`}
                          >
                            {b.status}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {isSuperView && canExportReports && (
        <section id="reports" className="scroll-mt-28 rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6">
          <h2 className="font-editorial text-2xl text-[#241B13]">Reports</h2>
          <p className="mt-1 text-xs text-[#5B4632]">Download operational data as CSV spreadsheets.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {REPORTS.map((report) => (
              <button
                key={report.kind}
                type="button"
                disabled={downloadingKind === report.kind}
                onClick={() => handleDownload(report.kind)}
                className="flex items-start gap-2.5 rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] px-4 py-3 text-left transition-colors hover:border-[#C8792C]/60 disabled:opacity-50"
              >
                <Download className="mt-0.5 h-4 w-4 shrink-0 text-[#9A5A17]" aria-hidden="true" />
                <span>
                  <span className="block text-xs font-semibold uppercase tracking-wider text-[#241B13]">
                    {downloadingKind === report.kind ? 'Preparing…' : report.label}
                  </span>
                  <span className="mt-0.5 block text-[11px] text-[#5B4632]">{report.description}</span>
                </span>
              </button>
            ))}
          </div>
        </section>
        )}

        {isSuperView && (
          <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-editorial text-2xl text-[#241B13]">
                Membership Payments ({membershipPayments?.length ?? 0})
              </h2>
              {membershipTotals && (
                <p className="text-xs text-[#5B4632]">
                  Collected {formatCurrencyGbp(membershipTotals.collectedGbp)} · {membershipTotals.activeMembers}{' '}
                  active member(s)
                </p>
              )}
            </div>
            {!membershipPayments || membershipPayments.length === 0 ? (
              <p className="mt-4 text-xs text-[#5B4632]">No membership payments recorded yet.</p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#EAE0D0] text-[11px] uppercase tracking-wider text-[#5B4632]">
                      <th className="py-3 pr-4">Reference</th>
                      <th className="py-3 pr-4">Guest</th>
                      <th className="py-3 pr-4">Tier</th>
                      <th className="py-3 pr-4">Amount</th>
                      <th className="py-3 pr-4">Card</th>
                      <th className="py-3 pr-4">Paid</th>
                      <th className="py-3">Membership</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAE0D0]/60">
                    {membershipPayments.map((p) => (
                      <tr key={p.id} className="hover:bg-[#FAF6EE]/60">
                        <td className="py-3 pr-4 font-mono text-xs text-[#5B4632]">{p.reference}</td>
                        <td className="py-3 pr-4">
                          <p className="font-medium text-[#241B13]">{p.guest_name ?? p.guest_email}</p>
                          <p className="text-xs text-[#5B4632]">{p.guest_email}</p>
                        </td>
                        <td className="py-3 pr-4 text-[#5B4632]">{p.tier_id}</td>
                        <td className="whitespace-nowrap py-3 pr-4 font-medium text-[#241B13]">
                          {formatCurrencyGbp(p.amount_gbp)}
                        </td>
                        <td className="py-3 pr-4 text-[#5B4632]">
                          {p.card_brand ?? 'Card'} ••{p.card_last4 ?? '----'}
                        </td>
                        <td className="whitespace-nowrap py-3 pr-4 text-[#5B4632]">
                          {formatDateDdMmYyyy(p.paid_at)}
                        </td>
                        <td className="py-3">
                          <span className="inline-block whitespace-nowrap rounded-full border border-[#EAE0D0] bg-[#FAF6EE] px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-[#5B4632]">
                            {p.membership_status} · {p.payment_status}
                          </span>
                          {p.period_end && (
                            <p className="mt-1 text-[11px] text-[#5B4632]">
                              Until {formatDateDdMmYyyy(p.period_end)}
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
        )}

        {isSuperView && analytics && (() => {
          const { revenueByMonth, byStatus } = analytics;
          const maxMonthRevenue = Math.max(1, ...revenueByMonth.map((m) => m.revenueGbp));
          return (
            <>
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
                </section>
              </div>

            </>
          );
        })()}
      </div>
    </div>
  );
}
