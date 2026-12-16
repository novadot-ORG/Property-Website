import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { adminApi, getAdminToken, type SuperPermissionsData } from '@/services/api/admin.api';
import { PageHead } from '@/components/common/PageHead';
import { Badge } from '@/components/ui/Badge';

export function SuperRolesPage() {
  const navigate = useNavigate();
  const [data, setData] = useState<SuperPermissionsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const res = await adminApi.getSuperPermissions();
    setData(res);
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
          await loadData();
        } catch (err) {
          if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load permissions.');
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
  }, [loadData, navigate]);

  const grantedByRole = useMemo(() => {
    const map = new Map<string, Set<string>>();
    if (!data) return map;
    for (const assignment of data.rolePermissions) {
      const set = map.get(assignment.role_id) ?? new Set<string>();
      set.add(assignment.permission_id);
      map.set(assignment.role_id, set);
    }
    return map;
  }, [data]);

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-16 text-center text-sm text-[#5B4632] sm:px-6 lg:px-8">
        <PageHead title="Roles & Permissions — Super Admin" description="Role permission matrix and system status" />
        Loading roles and permissions…
      </div>
    );
  }

  if (!data) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <PageHead title="Roles & Permissions — Super Admin" description="Role permission matrix and system status" />
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error ?? 'Unable to load permissions.'}
        </div>
      </div>
    );
  }

  const modules = [...new Set(data.permissions.map((p) => p.module))];

  return (
    <div className="bg-[#FAF6EE] py-10">
      <PageHead title="Roles & Permissions — Super Admin" description="Role permission matrix and system status" />
      <div className="mx-auto max-w-7xl space-y-6 px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[#5B4632]">
            Super roles hold every permission; Operations roles hold daily-operations modules. Server-side scope
            checks remain the enforcement layer.
          </p>
          <button
            type="button"
            onClick={() => loadData().catch(() => {})}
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
          {[
            { label: 'API Status', value: 'Connected', sub: 'Permissions loaded just now' },
            { label: 'Roles', value: String(data.roles.length), sub: 'In the permission model' },
            { label: 'Permissions', value: String(data.permissions.length), sub: 'Module × action grants' },
            { label: 'Assignments', value: String(data.rolePermissions.length), sub: 'Role → permission grants' },
          ].map((card) => (
            <div key={card.label} className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-5">
              <p className="text-xs uppercase tracking-wider text-[#9A5A17]">{card.label}</p>
              <p className="mt-2 font-sans text-3xl font-semibold tabular-nums text-[#241B13]">{card.value}</p>
              <p className="mt-1 text-xs text-[#5B4632]">{card.sub}</p>
            </div>
          ))}
        </div>

        <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6">
          <h2 className="font-editorial text-2xl text-[#241B13]">Permission Matrix</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#EAE0D0] text-[11px] uppercase tracking-wider text-[#5B4632]">
                  <th className="py-3 pr-4">Module · Action</th>
                  {data.roles.map((role) => (
                    <th key={role.id} className="px-2 py-3 text-center" title={`${role.name} (${role.scope})`}>
                      <span className="block max-w-20 truncate">{role.name}</span>
                      <span className="block text-[9px] font-normal">{role.scope}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE0D0]/60">
                {modules.map((module) => (
                  <Fragment key={module}>
                    <tr className="bg-[#FAF6EE]">
                      <td colSpan={data.roles.length + 1} className="px-3 py-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-[#9A5A17]">
                        {module}
                      </td>
                    </tr>
                    {data.permissions
                      .filter((p) => p.module === module)
                      .map((perm) => (
                        <tr key={perm.id} className="hover:bg-[#FAF6EE]/60">
                          <td className="py-2.5 pr-4 pl-6 text-[#241B13]">{perm.action}</td>
                          {data.roles.map((role) => {
                            const granted = grantedByRole.get(role.id)?.has(perm.id) ?? false;
                            return (
                              <td key={role.id} className="px-2 py-2.5 text-center">
                                <span
                                  className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold ${
                                    granted ? 'bg-emerald-100 text-emerald-800' : 'bg-[#EAE0D0]/60 text-[#5B4632]/40'
                                  }`}
                                  title={granted ? 'Granted' : 'Not granted'}
                                >
                                  {granted ? '✓' : '·'}
                                </span>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6">
          <h2 className="font-editorial text-2xl text-[#241B13]">Roles ({data.roles.length})</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.roles.map((role) => (
              <div key={role.id} className="rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium text-[#241B13]">{role.name}</p>
                  <Badge tone={role.scope === 'super' ? 'gold' : 'charcoal'}>{role.scope}</Badge>
                </div>
                {role.description && <p className="mt-1 text-xs text-[#5B4632]">{role.description}</p>}
                <p className="mt-2 text-[11px] text-[#5B4632]">
                  {grantedByRole.get(role.id)?.size ?? 0} permission(s) granted
                </p>
              </div>
            ))}
          </div>
          <p className="mt-4 text-[11px] text-[#5B4632]">
            Manage who holds each role from{' '}
            <Link to="/admin/super?tab=users" className="font-medium text-[#171916] underline">
              Users &amp; Permissions
            </Link>
            . System activity is recorded in{' '}
            <Link to="/admin/super?tab=audit" className="font-medium text-[#171916] underline">
              Audit Logs
            </Link>
            .
          </p>
        </section>
      </div>
    </div>
  );
}
