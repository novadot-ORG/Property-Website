import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ACTIVE_VILLA_STORAGE_KEY } from '@/hooks/useActiveVilla';
import {
  AlertTriangle,
  ChevronDown,
  Boxes,
  Building2,
  CalendarDays,
  ClipboardCheck,
  LayoutDashboard,
  LogOut,
  Megaphone,
  PanelLeft,
  Plus,
  PoundSterling,
  Search,
  Settings,
  ShieldCheck,
  Shirt,
  Star,
  UserPlus,
  Users,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { adminApi, getAdminToken, setAdminToken } from '@/services/api/admin.api';

export type AdminScope = 'super' | 'operations';

interface SidebarItemDef {
  id: string;
  label: string;
  to: string;
  icon: LucideIcon;
  badgeKey?: 'alerts' | 'bookings';
}

interface SidebarGroupDef {
  label?: string;
  items: SidebarItemDef[];
}

interface QuickActionDef {
  label: string;
  to: string;
  icon: LucideIcon;
}

const FAVORITES_KEY = 'aureva_admin_favorites';

function buildMenuGroups(scope: AdminScope): SidebarGroupDef[] {
  if (scope === 'super') {
    return [
      {
        items: [
          { id: 'super-dashboard', label: 'Executive Dashboard', to: '/admin/super/dashboard', icon: LayoutDashboard },
          {
            id: 'super-properties',
            label: 'Properties',
            to: '/admin/super?tab=properties',
            icon: Building2,
          },
          {
            id: 'super-bookings',
            label: 'Bookings',
            to: '/admin/super?tab=bookings',
            icon: CalendarDays,
            badgeKey: 'bookings',
          },
          { id: 'super-users', label: 'Users & Permissions', to: '/admin/super?tab=users', icon: Users },
          { id: 'super-finance', label: 'Finance', to: '/admin/super/finance', icon: PoundSterling },
        ],
      },
      {
        label: 'Operations',
        items: [
          {
            id: 'super-alerts',
            label: 'Alerts Overview',
            to: '/admin/super?tab=alerts',
            icon: AlertTriangle,
            badgeKey: 'alerts',
          },
        ],
      },
      {
        label: 'Marketing',
        items: [
          { id: 'super-cms', label: 'CMS Pages', to: '/admin/super/cms', icon: Megaphone },
        ],
      },
      {
        label: 'System',
        items: [
          { id: 'super-audit', label: 'Audit Logs', to: '/admin/super?tab=audit', icon: ShieldCheck },
          { id: 'super-settings', label: 'Settings', to: '/admin/super/settings', icon: Settings },
        ],
      },
    ];
  }
  return [
    {
      label: 'Villa Operations',
      items: [
        { id: 'ops-dashboard', label: 'Dashboard', to: '/admin/operations/dashboard', icon: LayoutDashboard },
        {
          id: 'ops-reservations',
          label: 'Booking',
          to: '/admin/operations/bookings',
          icon: CalendarDays,
          badgeKey: 'bookings',
        },
        {
          id: 'ops-housekeeping',
          label: 'Housekeeping',
          to: '/admin/operations/housekeeping',
          icon: ClipboardCheck,
        },
        {
          id: 'ops-maintenance',
          label: 'Maintenance',
          to: '/admin/operations/maintenance',
          icon: Wrench,
        },
        { id: 'ops-laundry', label: 'Laundry', to: '/admin/operations/laundry', icon: Shirt },
        { id: 'ops-inventory', label: 'Inventory', to: '/admin/operations/inventory', icon: Boxes },
        { id: 'ops-finance', label: 'Payments', to: '/admin/operations/finance', icon: PoundSterling },
        {
          id: 'ops-alerts',
          label: 'Alerts',
          to: '/admin/operations?tab=alerts',
          icon: AlertTriangle,
          badgeKey: 'alerts',
        },
      ],
    },
  ];
}

function buildQuickActions(scope: AdminScope): QuickActionDef[] {
  if (scope === 'super') {
    return [
      { label: 'New Booking', to: '/admin/super?tab=bookings&action=new-booking', icon: CalendarDays },
      { label: 'New User', to: '/admin/super?tab=users&action=new-user', icon: UserPlus },
      { label: 'View Properties', to: '/admin/super?tab=properties', icon: Building2 },
    ];
  }
  return [
    { label: 'New Checklist Task', to: '/admin/operations?tab=my-villa&action=new-task', icon: ClipboardCheck },
    { label: 'New Laundry Record', to: '/admin/operations/laundry?action=new-record', icon: Shirt },
  ];
}

function loadStringArray(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function avatarInitials(name: string | null | undefined, email: string | null | undefined): string {
  const source = (name || email || '').trim();
  if (!source) return 'U';
  const parts = source.split(/[\s._-]+/).filter(Boolean);
  return (
    parts
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'U'
  );
}

interface AdminSidebarProps {
  scope: AdminScope;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onNavigate?: () => void;
  userEmail?: string | null;
  userName?: string | null;
}

export function AdminSidebar({
  scope,
  collapsed = false,
  onToggleCollapse,
  onNavigate,
  userEmail,
  userName,
}: AdminSidebarProps) {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const currentPath = `${pathname}${search}`;
  const [query, setQuery] = useState('');
  const [quickOpen, setQuickOpen] = useState(false);
  const [favorites, setFavorites] = useState<string[]>(() => loadStringArray(FAVORITES_KEY));
  const [badges, setBadges] = useState<{ alerts: number; bookings: number }>({ alerts: 0, bookings: 0 });
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setProfileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!profileOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [profileOpen]);

  const [switcherVillas, setSwitcherVillas] = useState<Array<{ id: string; name: string }>>([]);

  // Villa switcher options come from the signed-in account's database
  // assignment (Operations) or all properties (Super preview).
  useEffect(() => {
    if (scope !== 'operations') return;
    let cancelled = false;
    adminApi
      .me()
      .then(async (res) => {
        if (cancelled) return;
        const assigned = res.user.assignedVillas ?? [];
        if (assigned.length > 1) {
          setSwitcherVillas(assigned.map((v) => ({ id: v.id, name: v.name })));
          return;
        }
        if (res.user.roles.some((r) => r.scope === 'super')) {
          const props = await adminApi.getOpsProperties();
          if (!cancelled) setSwitcherVillas(props.properties.map((p) => ({ id: p.id, name: p.name })));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [scope]);

  const groups = useMemo(() => buildMenuGroups(scope), [scope]);
  const quickActions = useMemo(() => buildQuickActions(scope), [scope]);
  const allItems = useMemo(() => groups.flatMap((g) => g.items), [groups]);

  // Notification badges (refreshed on navigation, window focus, and every minute)
  useEffect(() => {
    if (!getAdminToken()) return;
    let cancelled = false;
    const loadBadges = async () => {
      try {
        if (scope === 'super') {
          const dashboard = await adminApi.getSuperDashboard();
          if (!cancelled) {
            setBadges({
              alerts: dashboard.kpis.unresolvedAlerts,
              bookings: dashboard.kpis.upcomingBookings,
            });
          }
        } else {
          const [alertsRes, bookingsRes] = await Promise.all([
            adminApi.getOpsAlerts(),
            adminApi.getOpsReservations(),
          ]);
          if (!cancelled) {
            const today = new Date().toISOString().slice(0, 10);
            setBadges({
              alerts: alertsRes.alerts.filter((a) => a.status !== 'Resolved').length,
              bookings: bookingsRes.reservations.filter(
                (b) => b.check_in >= today && b.status !== 'Cancelled' && b.status !== 'Checked-Out'
              ).length,
            });
          }
        }
      } catch {
        // keep previous badge values if refresh fails
      }
    };
    loadBadges();
    const onFocus = () => loadBadges();
    window.addEventListener('focus', onFocus);
    const interval = window.setInterval(loadBadges, 60000);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', onFocus);
      window.clearInterval(interval);
    };
  }, [scope, pathname]);

  const handleSignOut = () => {
    void adminApi.logout().catch(() => {});
    setAdminToken(null);
    window.location.href = scope === 'super' ? '/admin/super' : '/admin/operations';
  };

  const toggleFavorite = (id: string) => {
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((f) => f !== id) : [...prev, id];
      try {
        localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const isActive = (item: SidebarItemDef) => {
    if (item.to === currentPath) return true;
    if (item.id === 'super-properties' && pathname.startsWith('/admin/properties/')) return true;
    return false;
  };

  const badgeFor = (item: SidebarItemDef): number =>
    item.badgeKey ? badges[item.badgeKey] : 0;

  const renderItem = (item: SidebarItemDef) => {
    const Icon = item.icon;
    const active = isActive(item);
    const badge = badgeFor(item);
    const isFavorite = favorites.includes(item.id);
    if (collapsed) {
      return (
        <Link
          key={item.id}
          to={item.to}
          title={item.label}
          onClick={() => {
            setQuickOpen(false);
            onNavigate?.();
          }}
          className={`relative flex items-center justify-center rounded-lg px-2 py-2.5 transition-colors ${
            active ? 'bg-[#5B4632] text-[#FAF6EE]' : 'text-[#5B4632] hover:bg-[#EFE7D8]'
          }`}
        >
          <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
          {badge > 0 && (
            <span className="absolute top-0.5 right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-700 px-1 text-[9px] font-semibold text-white">
              {badge > 9 ? '9+' : badge}
            </span>
          )}
        </Link>
      );
    }
    return (
      <div key={item.id} className="group flex items-center gap-1">
        <Link
          to={item.to}
          onClick={() => {
            setQuickOpen(false);
            onNavigate?.();
          }}
          aria-current={active ? 'page' : undefined}
          className={`flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors ${
            active
              ? 'bg-[#5B4632] font-medium text-[#FAF6EE]'
              : 'text-[#5B4632] hover:bg-[#EFE7D8] hover:text-[#241B13]'
          }`}
        >
          <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">{item.label}</span>
          {badge > 0 && (
            <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-red-700 px-1.5 text-[10px] font-semibold text-white">
              {badge > 99 ? '99+' : badge}
            </span>
          )}
        </Link>
        <button
          type="button"
          onClick={() => toggleFavorite(item.id)}
          aria-label={`${isFavorite ? 'Remove' : 'Add'} ${item.label} ${isFavorite ? 'from' : 'to'} favorites`}
          title={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
          className={`shrink-0 rounded p-1 transition-colors ${
            isFavorite ? 'text-[#9A5A17]' : 'text-[#5B4632]/40 opacity-0 group-hover:opacity-100 hover:text-[#9A5A17]'
          }`}
        >
          <Star className={`h-4 w-4 ${isFavorite ? 'fill-current' : ''}`} aria-hidden="true" />
        </button>
      </div>
    );
  };

  const favoriteItems = allItems.filter((item) => favorites.includes(item.id));
  const searchQuery = query.trim().toLowerCase();
  const filteredItems = searchQuery
    ? allItems.filter((item) => item.label.toLowerCase().includes(searchQuery))
    : null;

  const quickActionsMenu = quickOpen && (
    <div
      className={`absolute z-50 w-56 overflow-hidden rounded-xl border border-[#EAE0D0] bg-white shadow-xl ${
        collapsed ? 'top-0 left-full ml-2' : 'top-full right-0 mt-1.5'
      }`}
    >
      <p className="border-b border-[#EAE0D0] px-3 py-2 text-[10px] font-medium uppercase tracking-[0.14em] text-[#9A5A17]">
        Quick Actions
      </p>
      {quickActions.map((action) => {
        const Icon = action.icon;
        return (
          <Link
            key={action.label}
            to={action.to}
            onClick={() => {
              setQuickOpen(false);
              onNavigate?.();
            }}
            className="flex items-center gap-2.5 px-3 py-2.5 text-sm text-[#241B13] hover:bg-[#FAF6EE]"
          >
            <Icon className="h-4 w-4 shrink-0 text-[#9A5A17]" aria-hidden="true" />
            {action.label}
          </Link>
        );
      })}
    </div>
  );

  return (
    <div className="flex h-full flex-col">
      {!collapsed && (
        <div className="px-3 pt-4">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#5B4632]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search navigation…"
              aria-label="Search navigation"
              className="w-full rounded-xl border border-[#EAE0D0] bg-white py-2 pr-3 pl-9 text-xs text-[#241B13]"
            />
          </div>
        </div>
      )}

      <div className={`relative ${collapsed ? 'px-2 pt-4' : 'px-3 pt-3'}`}>
        <button
          type="button"
          onClick={() => setQuickOpen((v) => !v)}
          aria-haspopup="menu"
          aria-expanded={quickOpen}
          title="Quick Actions"
          className={`flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#241B13] px-3 py-2 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0] hover:bg-[#5B4632] ${
            collapsed ? 'px-2' : ''
          }`}
        >
          <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
          {!collapsed && (
            <>
              <span>Quick Actions</span>
              <ChevronDown
                className={`ml-auto h-3.5 w-3.5 transition-transform ${quickOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </>
          )}
        </button>
        {quickActionsMenu}
      </div>

      {scope === 'operations' && switcherVillas.length > 1 && (
        <div className="border-b border-[#EAE0D0] bg-[#FAF6EE]/80 px-3 py-2.5">
          <label
            htmlFor="sidebar-villa-switcher"
            className={`text-[10px] font-semibold uppercase tracking-wider text-[#9A5A17] ${collapsed ? 'sr-only' : 'block'}`}
          >
            Active Villa Workspace
          </label>
          <select
            id="sidebar-villa-switcher"
            title="Active Villa Workspace"
            aria-label="Active Villa Workspace"
            value={
              (() => {
                const param = new URLSearchParams(location.search).get('villa');
                if (param && switcherVillas.some((v) => v.id === param)) return param;
                try {
                  const stored = localStorage.getItem(ACTIVE_VILLA_STORAGE_KEY);
                  if (stored && switcherVillas.some((v) => v.id === stored)) return stored;
                } catch {
                  // ignore storage errors
                }
                return switcherVillas[0]?.id || '';
              })()
            }
            onChange={(e) => {
              try {
                localStorage.setItem(ACTIVE_VILLA_STORAGE_KEY, e.target.value);
              } catch {
                // ignore storage errors
              }
              const params = new URLSearchParams(location.search);
              params.set('villa', e.target.value);
              navigate(`${location.pathname}?${params.toString()}`);
            }}
            className={`mt-1 w-full cursor-pointer rounded-lg border border-[#D5B77A] bg-white shadow-xs focus:border-[#5B4632] focus:outline-none ${
              collapsed ? 'px-1 py-1.5 text-[10px]' : 'px-2.5 py-1.5 text-xs font-semibold text-[#241B13]'
            }`}
          >
            {switcherVillas.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name} ({v.id})
              </option>
            ))}
          </select>
        </div>
      )}

      <nav aria-label={scope === 'super' ? 'Super Admin navigation' : 'Operations navigation'} className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
        {filteredItems ? (
          <div className="space-y-0.5">
            {collapsed ? (
              filteredItems.map((item) => renderItem(item))
            ) : filteredItems.length === 0 ? (
              <p className="px-3 py-2 text-xs text-[#5B4632]">No menu items match “{query}”.</p>
            ) : (
              filteredItems.map((item) => renderItem(item))
            )}
          </div>
        ) : (
          <>
            {!collapsed && favoriteItems.length > 0 && (
              <div className="mb-1">
                <p className="px-3 pt-2 pb-1 text-[10px] font-medium uppercase tracking-[0.16em] text-[#9A5A17]">
                  Favorites
                </p>
                <div className="space-y-0.5">{favoriteItems.map((item) => renderItem(item))}</div>
              </div>
            )}
            {groups.map((group, groupIndex) => (
              <div key={group.label ?? `group-${groupIndex}`} className={collapsed ? 'mt-2 space-y-0.5' : 'mt-1 space-y-0.5'}>
                {group.label && !collapsed && (
                  <p className="px-3 pt-3 pb-1 text-[10px] font-medium uppercase tracking-[0.16em] text-[#9A5A17]">
                    {group.label}
                  </p>
                )}
                {collapsed && groupIndex > 0 && <div className="mx-2 my-2 border-t border-[#EAE0D0]" />}
                {group.items.map((item) => renderItem(item))}
              </div>
            ))}
          </>
        )}
      </nav>

      {userEmail && (
        <div className={`border-t border-[#EAE0D0] px-2 py-2 ${collapsed ? '' : 'px-3'}`}>
          {collapsed ? (
            <div className="relative flex justify-center" ref={profileRef}>
              <button
                type="button"
                onClick={() => setProfileOpen((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={profileOpen}
                aria-label={`Account menu for ${userName ?? userEmail}`}
                title={userEmail}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F4D9A0] text-xs font-semibold text-[#241B13] transition-opacity hover:opacity-85"
              >
                {avatarInitials(userName, userEmail)}
              </button>
              {profileOpen && (
                <div className="absolute bottom-full left-full z-50 mb-2 ml-2 w-60 overflow-hidden rounded-xl border border-[#EAE0D0] bg-white text-[#241B13] shadow-xl">
                  <div className="border-b border-[#EAE0D0] px-4 py-3">
                    <p className="truncate text-sm font-medium">{userName ?? 'Signed in'}</p>
                    <p className="truncate text-xs text-[#5B4632]">{userEmail}</p>
                  </div>
                  <Link
                    to={scope === 'super' ? '/admin/super/settings' : '/admin/operations/settings'}
                    onClick={() => setProfileOpen(false)}
                    className="block px-4 py-2.5 text-sm hover:bg-[#FAF6EE]"
                  >
                    My Settings
                  </Link>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="flex w-full items-center gap-2 border-t border-[#EAE0D0] px-4 py-2.5 text-left text-sm text-red-700 hover:bg-red-50"
                  >
                    <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" /> Sign Out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2 px-1 py-1">
              <Link
                to={scope === 'super' ? '/admin/super/settings' : '/admin/operations/settings'}
                className="min-w-0 flex-1 truncate text-xs text-[#5B4632] transition-colors hover:text-[#9A5A17] hover:underline"
                title={`${userEmail} — Open Settings`}
              >
                {userEmail}
              </Link>
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#EAE0D0] bg-white px-2.5 py-1.5 text-[10px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-red-300 hover:text-red-700"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" /> Sign Out
              </button>
            </div>
          )}
        </div>
      )}

      {onToggleCollapse && (
        <div className="border-t border-[#EAE0D0] px-2 py-2">
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className={`flex w-full items-center rounded-lg px-2 py-1.5 text-xs font-medium uppercase tracking-wider text-[#5B4632] transition-colors hover:bg-[#EFE7D8] ${
              collapsed ? 'justify-center' : 'gap-2'
            }`}
          >
            <PanelLeft className={`h-4 w-4 shrink-0 transition-transform ${collapsed ? 'rotate-180' : ''}`} />
            {!collapsed && 'Collapse'}
          </button>
        </div>
      )}
    </div>
  );
}
