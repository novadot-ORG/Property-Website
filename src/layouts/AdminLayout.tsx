import { useEffect, useRef, useState } from 'react';
import { Outlet, Link, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { AurevaLogo } from '@/components/common/AurevaLogo';
import { ROUTES } from '@/constants/routes';
import { adminApi, getAdminToken } from '@/services/api/admin.api';
import { AdminSidebar, type AdminScope } from '@/components/navigation/AdminSidebar';

const COLLAPSED_KEY = 'aureva_admin_sidebar_collapsed';

function useAdminScope(): { scope: AdminScope | null; userEmail: string | null; userName: string | null } {
  const [scope, setScope] = useState<AdminScope | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [userName, setUserName] = useState<string | null>(null);
  const resolvedForTokenRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      const token = getAdminToken();
      if (!token) {
        resolvedForTokenRef.current = null;
        if (!cancelled) {
          setScope(null);
          setUserEmail(null);
          setUserName(null);
        }
        return;
      }
      if (resolvedForTokenRef.current === token) return;
      try {
        const res = await adminApi.me();
        if (cancelled) return;
        resolvedForTokenRef.current = token;
        setScope(res.user.roles.some((r) => r.scope === 'super') ? 'super' : 'operations');
        setUserEmail(res.user.email);
        setUserName(res.user.full_name);
      } catch {
        if (!cancelled) {
          setScope(null);
          setUserEmail(null);
          setUserName(null);
        }
      }
    };
    check();
    const interval = window.setInterval(check, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, []);

  return { scope, userEmail, userName };
}

export function AdminLayout() {
  const { pathname, search } = useLocation();
  const { scope: userScope, userEmail, userName } = useAdminScope();
  // The panel being viewed decides the menu/label: Operations pages always show the
  // Operations sidebar, Super pages always show the Super sidebar — regardless of
  // which account is signed in (a Super account working in Operations sees Operations).
  const panelScope: AdminScope = pathname.startsWith('/admin/operations') ? 'operations' : 'super';
  const scope = userScope ? panelScope : null;
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(COLLAPSED_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname, search]);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(COLLAPSED_KEY, next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const portalLabel =
    scope === 'super'
      ? 'Super Admin'
      : scope === 'operations'
        ? 'Operations Admin'
        : pathname.includes('/admin/operations')
          ? 'Operations Admin'
          : pathname.includes('/admin/super') || pathname.includes('/admin/properties')
            ? 'Super Admin'
            : 'Admin Console';

  return (
    <div className="flex min-h-screen flex-col bg-[#FAF6EE] text-[#241B13]">
      <header className="sticky top-0 z-40 border-b border-[#D5B77A]/35 bg-[#18271D] text-[#F5F0E7] shadow-[0_12px_32px_-18px_rgba(24,39,29,0.65)]">
        <div className="mx-auto flex h-16 max-w-none items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            {scope && (
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation menu"
                className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-[#F5F0E7]/10 lg:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>
            )}
            <Link to={ROUTES.home} aria-label="AUREVA Home" className="inline-flex items-center">
              <AurevaLogo />
            </Link>
          </div>
          <span className="rounded-full border border-[#D5B77A]/40 bg-[#F5F0E7]/10 px-3.5 py-1 text-[10px] font-medium tracking-[0.18em] uppercase text-[#EAD9AE]">
            {portalLabel}
          </span>
        </div>
      </header>

      <div className="flex flex-1">
        {scope && (
          <aside
            className={`sticky top-16 hidden h-[calc(100vh-4rem)] shrink-0 border-r border-[#EAE0D0] bg-[#FFFFFF]/60 transition-[width] duration-200 lg:block ${
              collapsed ? 'w-[72px]' : 'w-64'
            }`}
          >
            <AdminSidebar
              scope={scope}
              collapsed={collapsed}
              onToggleCollapse={toggleCollapsed}
              userEmail={userEmail}
              userName={userName}
            />
          </aside>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          <main className="flex-1">
            <Outlet />
          </main>
        </div>
      </div>

      {scope && mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-label="Admin navigation">
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setMobileOpen(false)}
            className="absolute inset-0 bg-black/40"
          />
          <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-[#FAF6EE] shadow-xl">
            <div className="flex items-center justify-between border-b border-[#EAE0D0] px-4 py-3">
              <span className="text-xs font-medium uppercase tracking-[0.16em] text-[#5B4632]">
                {scope === 'super' ? 'Super Admin' : 'Operations Admin'}
              </span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-lg p-1.5 text-[#5B4632] hover:bg-[#EFE7D8]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <AdminSidebar
              scope={scope}
              onNavigate={() => setMobileOpen(false)}
              userEmail={userEmail}
              userName={userName}
            />
          </div>
        </div>
      )}
    </div>
  );
}
