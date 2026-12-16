import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronRight, Plus, Search, ShieldAlert, Trash2 } from 'lucide-react';
import { ROUTES } from '@/constants/routes';
import {
  adminApi,
  getAdminToken,
  setAdminToken,
  type AdminUser,
  type SuperReservation,
  type SuperRole,
  type SuperUser,
} from '@/services/api/admin.api';
import { loadCaretakerProfiles, type CaretakerProfile } from '@/data/caretakerData';
import { formatCurrencyGbp } from '@/utils/format';
import { formatDateDdMmYyyy, formatDateTimeDdMmYyyy } from '@/utils/date';
import { PageHead } from '@/components/common/PageHead';
import { Badge } from '@/components/ui/Badge';

type SuperTab = 'properties' | 'users' | 'bookings' | 'staff' | 'alerts' | 'audit';

const SUPER_TABS: SuperTab[] = ['properties', 'users', 'bookings', 'staff', 'alerts', 'audit'];

const BOOKING_STATUSES = ['Pending', 'Confirmed', 'Checked-In', 'Checked-Out', 'Cancelled'] as const;

const BOOKING_STATUS_CLASSES: Record<string, string> = {
  Confirmed: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  Pending: 'border-amber-200 bg-amber-50 text-amber-800',
  'Checked-In': 'border-[#C6A46A]/60 bg-[#F7F5EF] text-[#5B4632]',
  'Checked-Out': 'border-[#EAE0D0] bg-[#FAF6EE] text-[#5B4632]',
  Cancelled: 'border-red-200 bg-red-50 text-red-700',
};

const fieldLabelClass = 'text-[11px] font-medium uppercase tracking-wider text-[#5B4632]';
const fieldInputClass =
  'mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm normal-case tracking-normal text-[#241B13]';
const fieldSelectClass =
  'mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm text-[#241B13]';

function userCategoryOf(u: SuperUser): 'super' | 'operations' | 'guest' {
  return u.role_scopes.includes('super') ? 'super' : u.role_names.length > 0 ? 'operations' : 'guest';
}

export function SuperAdminPage() {
  const navigate = useNavigate();
  const [user, setUser] = useState<AdminUser | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<Awaited<ReturnType<typeof adminApi.getSuperDashboard>> | null>(null);
  const [caretakers, setCaretakers] = useState<CaretakerProfile[]>(() => loadCaretakerProfiles());
  const [searchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const tab: SuperTab = SUPER_TABS.includes(tabParam as SuperTab) ? (tabParam as SuperTab) : 'properties';
  const [propSearch, setPropSearch] = useState('');
  const [alertVillaFilter, setAlertVillaFilter] = useState('All');
  const [alertCategoryFilter, setAlertCategoryFilter] = useState('All');
  const [users, setUsers] = useState<SuperUser[]>([]);
  const [roles, setRoles] = useState<SuperRole[]>([]);
  const [bookings, setBookings] = useState<SuperReservation[]>([]);
  const [actionBanner, setActionBanner] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [userCategoryFilter, setUserCategoryFilter] = useState<'all' | 'super' | 'operations' | 'guest'>('all');
  const [bookingSearch, setBookingSearch] = useState('');
  const [bookingStatusFilter, setBookingStatusFilter] = useState('All');
  const [showAddUser, setShowAddUser] = useState(false);
  const [newUserDraft, setNewUserDraft] = useState({
    full_name: '',
    email: '',
    password: '',
    department: 'Guest',
    role_id: '',
    villa_id: '',
  });
  const [newUserError, setNewUserError] = useState<string | null>(null);
  const userEditRef = useRef<HTMLDivElement>(null);
  const [expandedVillaKey, setExpandedVillaKey] = useState<string | null>(null);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [userEditDraft, setUserEditDraft] = useState({
    full_name: '',
    email: '',
    department: '',
    role_id: '',
    villa_id: '',
    password: '',
  });
  const [userEditError, setUserEditError] = useState<string | null>(null);
  const [confirmingDeactivateUserId, setConfirmingDeactivateUserId] = useState<string | null>(null);
  const [confirmingDeleteUserId, setConfirmingDeleteUserId] = useState<string | null>(null);
  const [deleteUserError, setDeleteUserError] = useState<{ id: string; message: string } | null>(null);
  const [showAddBooking, setShowAddBooking] = useState(false);
  const [newBookingDraft, setNewBookingDraft] = useState({
    property_id: '',
    guest_name: '',
    guest_email: '',
    check_in: '',
    check_out: '',
    check_in_time: '15:00',
    check_out_time: '11:00',
    guests_count: '2',
    total_gbp: '',
    source: 'Direct',
  });
  const [newBookingError, setNewBookingError] = useState<string | null>(null);
  const [editingBookingId, setEditingBookingId] = useState<string | null>(null);
  const [bookingEditDraft, setBookingEditDraft] = useState({
    property_id: '',
    guest_name: '',
    guest_email: '',
    check_in: '',
    check_out: '',
    check_in_time: '15:00',
    check_out_time: '11:00',
    guests_count: '2',
    total_gbp: '',
    source: 'Direct',
    status: 'Confirmed',
  });
  const [bookingEditError, setBookingEditError] = useState<string | null>(null);
  const [confirmingDeleteBookingId, setConfirmingDeleteBookingId] = useState<string | null>(null);
  const [deleteBookingError, setDeleteBookingError] = useState<{ id: string; message: string } | null>(null);
  const [showAddProperty, setShowAddProperty] = useState(false);
  const [newPropertyDraft, setNewPropertyDraft] = useState({
    name: '',
    address: '',
    region: '',
    property_type: 'Country Estate',
    bedrooms: '4',
    max_guests: '8',
    nightly_rate_gbp: '2000',
    cleaning_fee_gbp: '340',
    minimum_nights: '2',
    manager_id: '',
    description: '',
  });
  const [newPropertyError, setNewPropertyError] = useState<string | null>(null);
  const [confirmingDeleteAlertId, setConfirmingDeleteAlertId] = useState<string | null>(null);
  const [actingAlertId, setActingAlertId] = useState<string | null>(null);

  const filteredProperties = useMemo(() => {
    if (!data) return [];
    const q = propSearch.trim().toLowerCase();
    if (!q) return data.properties;
    return data.properties.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.region.toLowerCase().includes(q) ||
        (p.manager_name?.toLowerCase().includes(q) ?? false)
    );
  }, [data, propSearch]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (userCategoryFilter !== 'all' && userCategoryOf(u) !== userCategoryFilter) return false;
      if (!q) return true;
      return (
        u.full_name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.department ?? '').toLowerCase().includes(q) ||
        u.role_names.join(' ').toLowerCase().includes(q)
      );
    });
  }, [users, userSearch, userCategoryFilter]);

  const userTypeCounts = useMemo(
    () => ({
      total: users.length,
      staff: users.filter((u) => u.role_names.length > 0).length,
      superAdmins: users.filter((u) => u.role_scopes.includes('super')).length,
      operationsStaff: users.filter((u) => u.role_names.length > 0 && !u.role_scopes.includes('super')).length,
      guests: users.filter((u) => u.role_names.length === 0).length,
      active: users.filter((u) => u.is_active === 1).length,
      inactive: users.filter((u) => u.is_active !== 1).length,
    }),
    [users]
  );

  const hasActiveUserFilters = userSearch.trim() !== '' || userCategoryFilter !== 'all';

  const clearUserFilters = () => {
    setUserSearch('');
    setUserCategoryFilter('all');
  };

  // Super Administrators first, then Operations Staff, then Guest Users — alphabetical within each category.
  const sortedUsers = useMemo(() => {
    const categoryRank = (u: SuperUser) => (userCategoryOf(u) === 'super' ? 0 : userCategoryOf(u) === 'operations' ? 1 : 2);
    return [...filteredUsers].sort(
      (a, b) => categoryRank(a) - categoryRank(b) || a.full_name.localeCompare(b.full_name)
    );
  }, [filteredUsers]);

  const filteredBookings = useMemo(() => {
    const q = bookingSearch.trim().toLowerCase();
    return bookings.filter(
      (b) =>
        (bookingStatusFilter === 'All' || b.status === bookingStatusFilter) &&
        (!q ||
          b.id.toLowerCase().includes(q) ||
          b.guest_name.toLowerCase().includes(q) ||
          b.guest_email.toLowerCase().includes(q) ||
          b.property_name.toLowerCase().includes(q))
    );
  }, [bookings, bookingSearch, bookingStatusFilter]);

  const loadSuper = useCallback(async () => {
    setError(null);
    const res = await adminApi.getSuperDashboard();
    setData(res);
  }, []);

  const loadUsers = useCallback(async () => {
    const res = await adminApi.getSuperUsers();
    setUsers(res.users);
  }, []);

  const loadBookings = useCallback(async () => {
    const res = await adminApi.getSuperReservations();
    setBookings(res.reservations);
  }, []);

  const loadRoles = useCallback(async () => {
    const res = await adminApi.getSuperRoles();
    setRoles(res.roles);
  }, []);

  const loadUsersBookings = useCallback(async () => {
    await Promise.allSettled([loadUsers(), loadBookings(), loadRoles()]);
  }, [loadBookings, loadRoles, loadUsers]);

  const showSuccess = (message: string) => {
    setActionBanner(message);
    setActionError(null);
  };

  const showActionError = (err: unknown, fallback: string) => {
    setActionError(err instanceof Error ? err.message : fallback);
    setActionBanner(null);
  };

  const nightsBetween = (from: string, to: string) => {
    if (!from || !to) return 0;
    const n = Math.round((new Date(to).getTime() - new Date(from).getTime()) / 86400000);
    return Number.isFinite(n) ? n : 0;
  };

  const suggestedTotal = (propertyId: string, checkIn: string, checkOut: string) => {
    const property = data?.properties.find((p) => p.id === propertyId);
    const nights = nightsBetween(checkIn, checkOut);
    return property && nights > 0 ? String(nights * property.nightly_rate_gbp) : '';
  };

  const validateBookingDraft = (draft: {
    property_id: string;
    guest_name: string;
    guest_email: string;
    check_in: string;
    check_out: string;
    check_in_time?: string;
    check_out_time?: string;
    guests_count: string;
    total_gbp: string;
  }): string | null => {
    if (draft.check_in_time && !/^\d{2}:\d{2}$/.test(draft.check_in_time)) return 'Enter a valid check-in time.';
    if (draft.check_out_time && !/^\d{2}:\d{2}$/.test(draft.check_out_time)) return 'Enter a valid check-out time.';
    if (!draft.property_id) return 'Select a property.';
    if (!draft.guest_name.trim()) return 'Guest name is required.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.guest_email.trim())) return 'Enter a valid guest email.';
    const nights = nightsBetween(draft.check_in, draft.check_out);
    if (!draft.check_in || !draft.check_out || nights < 1) return 'Check-out must be after check-in.';
    if (nights < 2) return 'Minimum stay is 2 nights.';
    const guests = Number(draft.guests_count);
    if (!Number.isInteger(guests) || guests < 1) return 'Guests must be 1 or more.';
    const total = Number(draft.total_gbp);
    if (draft.total_gbp.trim() === '' || !Number.isFinite(total) || total < 0)
      return 'Enter a valid total amount (£).';
    return null;
  };

  const handleCreateUser = async () => {
    const fullName = newUserDraft.full_name.trim();
    const email = newUserDraft.email.trim();
    if (!fullName || !email) {
      setNewUserError('Full name and email are required.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setNewUserError('Please enter a valid email address.');
      return;
    }
    if (newUserDraft.password.length < 8) {
      setNewUserError('Password must be at least 8 characters.');
      return;
    }
    const selectedRole = roles.find((r) => r.id === newUserDraft.role_id);
    if (selectedRole?.scope === 'operations' && !newUserDraft.villa_id) {
      setNewUserError('Select the assigned villa for this Operations account.');
      return;
    }
    try {
      await adminApi.createSuperUser({
        full_name: fullName,
        email,
        password: newUserDraft.password,
        department: newUserDraft.department.trim() || 'Guest',
        role_id: newUserDraft.role_id || undefined,
        villa_id: newUserDraft.villa_id || null,
      });
      setNewUserDraft({ full_name: '', email: '', password: '', department: 'Guest', role_id: '', villa_id: '' });
      setNewUserError(null);
      setShowAddUser(false);
      await loadUsers();
      await loadSuper();
      showSuccess(`User created: ${fullName} (${email}).`);
    } catch (err) {
      setNewUserError(err instanceof Error ? err.message : 'Failed to create user.');
    }
  };

  const startEditUser = (target: SuperUser) => {
    setEditingUserId(target.id);
    setConfirmingDeactivateUserId(null);
    setConfirmingDeleteUserId(null);
    setUserEditError(null);
    setUserEditDraft({
      full_name: target.full_name,
      email: target.email,
      department: target.department ?? '',
      role_id: target.role_ids[0] ?? '',
      villa_id: target.villa_id ?? '',
      password: '',
    });
    window.requestAnimationFrame(() => {
      userEditRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  const handleSaveUser = async () => {
    if (!editingUserId) return;
    const fullName = userEditDraft.full_name.trim();
    const email = userEditDraft.email.trim();
    if (!fullName || !email) {
      setUserEditError('Full name and email are required.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setUserEditError('Please enter a valid email address.');
      return;
    }
    if (userEditDraft.password.length > 0 && userEditDraft.password.length < 8) {
      setUserEditError('New password must be at least 8 characters (or leave blank to keep it).');
      return;
    }
    const selectedRole = roles.find((r) => r.id === userEditDraft.role_id);
    if (selectedRole?.scope === 'operations' && !userEditDraft.villa_id) {
      setUserEditError('Select the assigned villa for this Operations account.');
      return;
    }
    try {
      await adminApi.updateSuperUser(editingUserId, {
        full_name: fullName,
        email,
        department: userEditDraft.department.trim(),
        role_id: userEditDraft.role_id || null,
        villa_id: userEditDraft.villa_id || null,
        ...(userEditDraft.password ? { password: userEditDraft.password } : {}),
      });
      setEditingUserId(null);
      setUserEditError(null);
      await loadUsers();
      await loadSuper();
      showSuccess(`User updated: ${fullName}.`);
    } catch (err) {
      setUserEditError(err instanceof Error ? err.message : 'Failed to update user.');
    }
  };

  const handleSetUserActive = async (target: SuperUser, active: boolean) => {
    try {
      await adminApi.updateSuperUser(target.id, { is_active: active });
      setConfirmingDeactivateUserId(null);
      await loadUsers();
      await loadSuper();
      showSuccess(
        active
          ? `User activated: ${target.full_name} can sign in again.`
          : `User deactivated: ${target.full_name} can no longer sign in.`
      );
    } catch (err) {
      showActionError(err, 'Failed to update user status.');
    }
  };

  const handleDeleteUser = async (target: SuperUser) => {
    try {
      await adminApi.deleteSuperUser(target.id);
      setConfirmingDeleteUserId(null);
      setConfirmingDeactivateUserId(null);
      setDeleteUserError(null);
      await loadUsers();
      await loadSuper();
      showSuccess(`User deleted: ${target.full_name} (${target.email}) has been permanently removed.`);
    } catch (err) {
      // Surface inline at the row (the page banner is off-screen from here).
      setDeleteUserError({
        id: target.id,
        message: err instanceof Error ? err.message : 'Failed to delete user.',
      });
    }
  };

  const handleCreateBooking = async () => {
    const validation = validateBookingDraft(newBookingDraft);
    if (validation) {
      setNewBookingError(validation);
      return;
    }
    try {
      await adminApi.createSuperReservation({
        property_id: newBookingDraft.property_id,
        guest_name: newBookingDraft.guest_name.trim(),
        guest_email: newBookingDraft.guest_email.trim(),
        check_in: newBookingDraft.check_in,
        check_out: newBookingDraft.check_out,
        check_in_time: newBookingDraft.check_in_time,
        check_out_time: newBookingDraft.check_out_time,
        guests_count: Number(newBookingDraft.guests_count),
        total_gbp: Number(newBookingDraft.total_gbp),
        source: newBookingDraft.source,
      });
      setNewBookingDraft({
        property_id: '',
        guest_name: '',
        guest_email: '',
        check_in: '',
        check_out: '',
        check_in_time: '15:00',
        check_out_time: '11:00',
        guests_count: '2',
        total_gbp: '',
        source: 'Direct',
      });
      setNewBookingError(null);
      setShowAddBooking(false);
      await loadBookings();
      await loadSuper();
      showSuccess(`Booking created for ${newBookingDraft.guest_name.trim()}.`);
    } catch (err) {
      setNewBookingError(err instanceof Error ? err.message : 'Failed to create booking.');
    }
  };

  const startEditBooking = (booking: SuperReservation) => {
    setEditingBookingId(booking.id);
    setConfirmingDeleteBookingId(null);
    setBookingEditError(null);
    setBookingEditDraft({
      property_id: booking.property_id,
      guest_name: booking.guest_name,
      guest_email: booking.guest_email,
      check_in: booking.check_in,
      check_out: booking.check_out,
      check_in_time: booking.check_in_time || '15:00',
      check_out_time: booking.check_out_time || '11:00',
      guests_count: String(booking.guests_count),
      total_gbp: String(booking.total_gbp),
      source: booking.source,
      status: booking.status,
    });
  };

  const handleSaveBooking = async () => {
    if (!editingBookingId) return;
    const validation = validateBookingDraft(bookingEditDraft);
    if (validation) {
      setBookingEditError(validation);
      return;
    }
    try {
      await adminApi.updateSuperReservation(editingBookingId, {
        property_id: bookingEditDraft.property_id,
        guest_name: bookingEditDraft.guest_name.trim(),
        guest_email: bookingEditDraft.guest_email.trim(),
        check_in: bookingEditDraft.check_in,
        check_out: bookingEditDraft.check_out,
        check_in_time: bookingEditDraft.check_in_time,
        check_out_time: bookingEditDraft.check_out_time,
        guests_count: Number(bookingEditDraft.guests_count),
        total_gbp: Number(bookingEditDraft.total_gbp),
        source: bookingEditDraft.source,
        status: bookingEditDraft.status,
      });
      setEditingBookingId(null);
      setBookingEditError(null);
      await loadBookings();
      await loadSuper();
      showSuccess(`Booking updated for ${bookingEditDraft.guest_name.trim()}.`);
    } catch (err) {
      setBookingEditError(err instanceof Error ? err.message : 'Failed to update booking.');
    }
  };

  const handleDeleteBooking = async (booking: SuperReservation) => {
    try {
      await adminApi.deleteSuperReservation(booking.id);
      setConfirmingDeleteBookingId(null);
      setDeleteBookingError(null);
      if (editingBookingId === booking.id) setEditingBookingId(null);
      await loadBookings();
      await loadSuper();
      showSuccess(`Booking deleted: ${booking.id} (${booking.guest_name}).`);
    } catch (err) {
      setDeleteBookingError({
        id: booking.id,
        message: err instanceof Error ? err.message : 'Failed to delete booking.',
      });
    }
  };

  useEffect(() => {
    const sync = () => {
      setCaretakers(loadCaretakerProfiles());
      if (getAdminToken()) {
        loadSuper()
          .then(() => loadUsersBookings())
          .catch(() => {});
      }
    };
    window.addEventListener('storage', sync);
    window.addEventListener('focus', sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('focus', sync);
    };
  }, [loadSuper, loadUsersBookings]);

  useEffect(() => {
    if (!getAdminToken()) return;
    adminApi
      .me()
      .then((res) => {
        const isSuper = res.user.roles.some((r) => r.scope === 'super');
        if (!isSuper) {
          setAdminToken(null);
          setError('This account does not have Super Admin access. Use an operations account in the Operations panel.');
          return;
        }
        setUser(res.user);
        return loadSuper().then(() => loadUsersBookings());
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Access denied');
      });
  }, [loadSuper, loadUsersBookings]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await adminApi.login(email, password);
      const isSuper = res.user.roles.some((r) => r.scope === 'super');
      if (!isSuper) {
        setError('This account does not have Super Admin access. Use an operations account in the Operations panel.');
        return;
      }
      setAdminToken(res.token);
      setUser(res.user);
      await loadSuper();
      await loadUsersBookings();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    }
  };

  useEffect(() => {
    const action = searchParams.get('action');
    if (action === 'new-booking') setShowAddBooking(true);
    if (action === 'new-user') setShowAddUser(true);
    if (action === 'new-property') setShowAddProperty(true);
  }, [searchParams]);

  const handleCreateProperty = async () => {
    const d = newPropertyDraft;
    if (!d.name.trim() || !d.address.trim() || !d.region.trim()) {
      setNewPropertyError('Name, address and region are required.');
      return;
    }
    const rate = Number(d.nightly_rate_gbp);
    const bedrooms = Number(d.bedrooms);
    const maxGuests = Number(d.max_guests);
    const cleaningFee = Number(d.cleaning_fee_gbp);
    const minimumNights = Number(d.minimum_nights);
    if (!Number.isFinite(rate) || rate < 0 || !Number.isInteger(bedrooms) || bedrooms < 0 || !Number.isInteger(maxGuests) || maxGuests < 1) {
      setNewPropertyError('Enter a valid nightly rate (£), bedrooms and max guests.');
      return;
    }
    if (!Number.isFinite(cleaningFee) || cleaningFee < 0 || !Number.isInteger(minimumNights) || minimumNights < 1) {
      setNewPropertyError('Enter a valid cleaning fee (£) and minimum nights.');
      return;
    }
    try {
      const res = await adminApi.createSuperProperty({
        name: d.name.trim(),
        address: d.address.trim(),
        region: d.region.trim(),
        property_type: d.property_type.trim() || 'Country Estate',
        bedrooms,
        max_guests: maxGuests,
        nightly_rate_gbp: rate,
        cleaning_fee_gbp: cleaningFee,
        minimum_nights: minimumNights,
        manager_id: d.manager_id || null,
        description: d.description.trim() || null,
      });
      setNewPropertyDraft({
        name: '', address: '', region: '', property_type: 'Country Estate', bedrooms: '4', max_guests: '8',
        nightly_rate_gbp: '2000', cleaning_fee_gbp: '340', minimum_nights: '2', manager_id: '', description: '',
      });
      setNewPropertyError(null);
      setShowAddProperty(false);
      await loadSuper();
      showSuccess(`Villa created: ${d.name.trim()} (${res.id}). Open it to add rooms and details.`);
    } catch (err) {
      setNewPropertyError(err instanceof Error ? err.message : 'Failed to create villa.');
    }
  };

  const handleAlertStatus = async (alertId: string, status: string) => {
    setActingAlertId(alertId);
    try {
      await adminApi.updateSuperAlert(alertId, { status });
      showSuccess(`Alert updated: status → ${status}.`);
      await loadSuper();
    } catch (err) {
      showActionError(err, 'Failed to update alert.');
    } finally {
      setActingAlertId(null);
    }
  };

  const handleDeleteAlert = async (alertId: string, label: string) => {
    setActingAlertId(alertId);
    try {
      await adminApi.deleteSuperAlert(alertId);
      setConfirmingDeleteAlertId(null);
      showSuccess(`Alert deleted: ${label}.`);
      await loadSuper();
    } catch (err) {
      showActionError(err, 'Failed to delete alert.');
    } finally {
      setActingAlertId(null);
    }
  };

  if (!user || !data) {
    return (
      <div className="flex min-h-[75vh] items-center justify-center bg-[#FAF6EE] px-4 py-12">
        <PageHead title="Super Admin Sign In" description="AUREVA Executive Control" />
        <form
          onSubmit={handleLogin}
          className="w-full max-w-md rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-8 shadow-[0_18px_45px_-12px_rgba(36,27,19,0.18)]"
        >
          <p className="text-xs font-medium tracking-[0.18em] uppercase text-[#9A5A17]">
            AUREVA Executive Portal
          </p>
          <h1 className="mt-2 font-editorial text-3xl text-[#241B13]">Super Admin</h1>
          {error && (
            <div className="mt-4 flex items-center gap-2 rounded-lg bg-red-50 p-3 text-xs text-red-800">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          <div className="mt-6 space-y-4">
            <div>
              <label htmlFor="super-email" className="block text-sm font-medium text-[#5B4632]">
                Email address
              </label>
              <input
                id="super-email"
                name="email"
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] px-3 py-2.5 text-sm text-[#241B13]"
                required
              />
            </div>
            <div>
              <label htmlFor="super-password" className="block text-sm font-medium text-[#5B4632]">
                Password
              </label>
              <input
                id="super-password"
                name="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] px-3 py-2.5 text-sm text-[#241B13]"
                required
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-xl bg-[#241B13] py-3 text-xs font-medium tracking-[0.14em] uppercase text-[#F4D9A0]"
            >
              Enter Super Admin Console
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="bg-[#FAF6EE] py-10">
      <PageHead title="Super Admin" description="AUREVA Business & Operations Control" />
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-8">
        {actionBanner && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900">
            {actionBanner}
          </div>
        )}

        {actionError && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
            {actionError}
          </div>
        )}

        {tab === 'properties' && (
          <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6 shadow-[0_8px_24px_-8px_rgba(36,27,19,0.08)]">
            <div className="flex flex-col justify-between gap-4 border-b border-[#EAE0D0] pb-4 sm:flex-row sm:items-center">
              <div>
                <h2 className="font-editorial text-2xl text-[#241B13]">18 UK Villas — Status</h2>
                <p className="mt-1 text-xs text-[#5B4632]">
                  Click any villa to open its full detail page — rooms, bookings, alerts and housekeeping.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#5B4632]" />
                  <input
                    type="text"
                    value={propSearch}
                    onChange={(e) => setPropSearch(e.target.value)}
                    placeholder="Search villa, region, manager..."
                    className="w-full rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] py-2 pr-3 pl-9 text-xs text-[#241B13]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddProperty((v) => !v);
                    setNewPropertyError(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#241B13] px-3 py-2 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0] hover:bg-[#5B4632]"
                >
                  <Plus className="h-3.5 w-3.5" /> New Villa
                </button>
              </div>
            </div>
            {showAddProperty && (
              <div className="mt-4 rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] p-4">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <label className={fieldLabelClass}>
                    Name
                    <input type="text" autoFocus value={newPropertyDraft.name} onChange={(e) => setNewPropertyDraft((d) => ({ ...d, name: e.target.value }))} placeholder="e.g. Hartwell Manor" className={fieldInputClass} />
                  </label>
                  <label className={fieldLabelClass}>
                    Address
                    <input type="text" value={newPropertyDraft.address} onChange={(e) => setNewPropertyDraft((d) => ({ ...d, address: e.target.value }))} className={fieldInputClass} />
                  </label>
                  <label className={fieldLabelClass}>
                    Region
                    <input type="text" value={newPropertyDraft.region} onChange={(e) => setNewPropertyDraft((d) => ({ ...d, region: e.target.value }))} placeholder="e.g. Cotswolds" className={fieldInputClass} />
                  </label>
                  <label className={fieldLabelClass}>
                    Property Type
                    <input type="text" value={newPropertyDraft.property_type} onChange={(e) => setNewPropertyDraft((d) => ({ ...d, property_type: e.target.value }))} className={fieldInputClass} />
                  </label>
                  <label className={fieldLabelClass}>
                    Bedrooms
                    <input type="number" min={0} value={newPropertyDraft.bedrooms} onChange={(e) => setNewPropertyDraft((d) => ({ ...d, bedrooms: e.target.value }))} className={fieldInputClass} />
                  </label>
                  <label className={fieldLabelClass}>
                    Max Guests
                    <input type="number" min={1} value={newPropertyDraft.max_guests} onChange={(e) => setNewPropertyDraft((d) => ({ ...d, max_guests: e.target.value }))} className={fieldInputClass} />
                  </label>
                  <label className={fieldLabelClass}>
                    Nightly Rate (£)
                    <input type="number" min={0} step="any" value={newPropertyDraft.nightly_rate_gbp} onChange={(e) => setNewPropertyDraft((d) => ({ ...d, nightly_rate_gbp: e.target.value }))} className={fieldInputClass} />
                  </label>
                  <label className={fieldLabelClass}>
                    Cleaning Fee (£)
                    <input type="number" min={0} step="any" value={newPropertyDraft.cleaning_fee_gbp} onChange={(e) => setNewPropertyDraft((d) => ({ ...d, cleaning_fee_gbp: e.target.value }))} className={fieldInputClass} />
                  </label>
                  <label className={fieldLabelClass}>
                    Minimum Nights
                    <input type="number" min={1} value={newPropertyDraft.minimum_nights} onChange={(e) => setNewPropertyDraft((d) => ({ ...d, minimum_nights: e.target.value }))} className={fieldInputClass} />
                  </label>
                  <label className={fieldLabelClass}>
                    Manager
                    <select value={newPropertyDraft.manager_id} onChange={(e) => setNewPropertyDraft((d) => ({ ...d, manager_id: e.target.value }))} className={fieldSelectClass}>
                      <option value="">Default manager</option>
                      {users.filter((u) => u.is_active === 1).map((u) => (
                        <option key={u.id} value={u.id}>{u.full_name} ({u.email})</option>
                      ))}
                    </select>
                  </label>
                  <label className={fieldLabelClass + ' sm:col-span-2'}>
                    Description
                    <input type="text" value={newPropertyDraft.description} onChange={(e) => setNewPropertyDraft((d) => ({ ...d, description: e.target.value }))} className={fieldInputClass} />
                  </label>
                </div>
                {newPropertyError && (
                  <p role="alert" className="mt-2 text-[11px] font-medium text-red-700">{newPropertyError}</p>
                )}
                <div className="mt-3 flex gap-2">
                  <button type="button" onClick={handleCreateProperty} className="rounded-lg bg-[#241B13] px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0]">Create Villa</button>
                  <button type="button" onClick={() => { setShowAddProperty(false); setNewPropertyError(null); }} className="rounded-lg border border-[#EAE0D0] bg-white px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]">Cancel</button>
                </div>
              </div>
            )}
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EAE0D0] text-[11px] uppercase tracking-wider text-[#5B4632]">
                    <th className="py-3 pr-4">Property</th>
                    <th className="py-3 pr-4">Region</th>
                    <th className="py-3 pr-4">Assigned Caretaker</th>
                    <th className="py-3 pr-4">Caretaker Commission</th>
                    <th className="py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE0D0]/60">
                  {filteredProperties.map((p) => (
                    <tr
                      key={p.id}
                      className="cursor-pointer hover:bg-[#FAF6EE]/80"
                      title={`Open ${p.name} details`}
                      onClick={() => navigate(ROUTES.admin.propertyDetail(p.id))}
                    >
                      <td className="py-3 pr-4 font-medium text-[#241B13]">
                        <Link
                          to={ROUTES.admin.propertyDetail(p.id)}
                          className="inline-flex items-center gap-1 hover:text-[#9A5A17] hover:underline"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {p.name}
                          <ChevronRight className="h-4 w-4 shrink-0 text-[#9A5A17]" aria-hidden="true" />
                        </Link>
                      </td>
                      <td className="py-3 pr-4 text-[#5B4632]">{p.region}</td>
                      <td className="py-3 pr-4">
                        <p className="font-medium text-[#241B13]">{p.manager_name || 'Unassigned'}</p>
                        <p className="text-xs text-[#5B4632]">{p.manager_email || ''}</p>
                      </td>
                      <td className="py-3 pr-4 text-xs text-[#5B4632]">
                        <span className="font-semibold text-[#9A5A17]">
                          {formatCurrencyGbp(Math.round(p.nightly_rate_gbp * 0.045))}
                        </span>{' '}
                        (4.5%)
                      </td>
                      <td className="py-3">
                        <Badge tone={p.status === 'Available' ? 'gold' : 'charcoal'}>{p.status}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {tab === 'users' && (
          <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6 shadow-[0_8px_24px_-8px_rgba(36,27,19,0.08)]">
            <div className="flex flex-col justify-between gap-4 border-b border-[#EAE0D0] pb-4 sm:flex-row sm:items-center">
              <h2 className="font-editorial text-2xl text-[#241B13]">
                Users &amp; Guest Accounts ({filteredUsers.length})
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#5B4632]" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Search name, email, department, role..."
                    className="w-full rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] py-2 pr-3 pl-9 text-xs text-[#241B13]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddUser((v) => !v);
                    setNewUserError(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#241B13] px-3 py-2 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0] hover:bg-[#5B4632]"
                >
                  <Plus className="h-3.5 w-3.5" /> Add User
                </button>
              </div>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {[
                { label: 'Total Users', value: userTypeCounts.total, sub: 'All accounts' },
                { label: 'Super Admins', value: userTypeCounts.superAdmins, sub: 'Super scope access' },
                { label: 'Operations Staff', value: userTypeCounts.operationsStaff, sub: 'Daily operations roles' },
                { label: 'Guest Users', value: userTypeCounts.guests, sub: 'No staff role' },
                { label: 'Active', value: userTypeCounts.active, sub: `${userTypeCounts.inactive} inactive` },
              ].map((card) => (
                <div key={card.label} className="rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] p-4">
                  <p className="text-[11px] uppercase tracking-wider text-[#9A5A17]">{card.label}</p>
                  <p className="mt-1 font-sans text-2xl font-semibold tabular-nums text-[#241B13]">{card.value}</p>
                  <p className="text-[11px] text-[#5B4632]">{card.sub}</p>
                </div>
              ))}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              {[
                { id: 'all' as const, label: `All Users (${userTypeCounts.total})` },
                { id: 'super' as const, label: `Super Admins (${userTypeCounts.superAdmins})` },
                { id: 'operations' as const, label: `Operations Staff (${userTypeCounts.operationsStaff})` },
                { id: 'guest' as const, label: `Guests (${userTypeCounts.guests})` },
              ].map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setUserCategoryFilter(pill.id)}
                  aria-pressed={userCategoryFilter === pill.id}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-medium uppercase tracking-wider transition-colors ${
                    userCategoryFilter === pill.id
                      ? 'bg-[#5B4632] text-[#FAF6EE]'
                      : 'border border-[#EAE0D0] bg-white text-[#5B4632] hover:bg-[#EFE7D8]'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
              {hasActiveUserFilters && (
                <button
                  type="button"
                  onClick={clearUserFilters}
                  className="rounded-full border border-red-300 bg-white px-3.5 py-1.5 text-xs font-medium uppercase tracking-wider text-red-700 hover:bg-red-50"
                >
                  Clear Filters
                </button>
              )}
              <span className="text-xs text-[#5B4632]">
                Showing {filteredUsers.length} of {users.length} users
              </span>
            </div>

            {showAddUser && (
              <div className="mt-4 rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] p-4">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                    Full Name
                    <input
                      type="text"
                      autoFocus
                      value={newUserDraft.full_name}
                      onChange={(e) => setNewUserDraft((d) => ({ ...d, full_name: e.target.value }))}
                      placeholder="e.g. Venkat Guru"
                      className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm normal-case tracking-normal text-[#241B13]"
                    />
                  </label>
                  <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                    Email
                    <input
                      type="email"
                      value={newUserDraft.email}
                      onChange={(e) => setNewUserDraft((d) => ({ ...d, email: e.target.value }))}
                      placeholder="name@example.com"
                      className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm normal-case tracking-normal text-[#241B13]"
                    />
                  </label>
                  <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                    Password
                    <input
                      type="password"
                      value={newUserDraft.password}
                      onChange={(e) => setNewUserDraft((d) => ({ ...d, password: e.target.value }))}
                      placeholder="At least 8 characters"
                      className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm text-[#241B13]"
                    />
                  </label>
                  <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                    Department
                    <input
                      type="text"
                      value={newUserDraft.department}
                      onChange={(e) => setNewUserDraft((d) => ({ ...d, department: e.target.value }))}
                      placeholder="Guest / Operations / Inventory..."
                      className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm normal-case tracking-normal text-[#241B13]"
                    />
                  </label>
                  <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                    Staff Role
                    <select
                      value={newUserDraft.role_id}
                      onChange={(e) => setNewUserDraft((d) => ({ ...d, role_id: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm text-[#241B13]"
                    >
                      <option value="">No staff role (Guest account)</option>
                      {roles.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} ({r.scope})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                    Assigned Villa
                    <select
                      value={newUserDraft.villa_id}
                      onChange={(e) => setNewUserDraft((d) => ({ ...d, villa_id: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm text-[#241B13]"
                    >
                      <option value="">No villa (Super / Guest accounts)</option>
                      {(data?.properties ?? []).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <span className="mt-1 block text-[10px] font-normal normal-case tracking-normal text-[#5B4632]">
                      Required for Operations accounts — they only ever see this villa.
                    </span>
                  </label>
                </div>
                {newUserError && (
                  <p role="alert" className="mt-2 text-[11px] font-medium text-red-700">
                    {newUserError}
                  </p>
                )}
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={handleCreateUser}
                    className="rounded-lg bg-[#241B13] px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0]"
                  >
                    Create User
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddUser(false);
                      setNewUserError(null);
                    }}
                    className="rounded-lg border border-[#EAE0D0] bg-white px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {editingUserId && (
              <div ref={userEditRef} className="mt-4 rounded-xl border border-[#C8792C]/50 bg-[#FAF6EE] p-4">
                <p className="text-xs font-medium uppercase tracking-wider text-[#9A5A17]">Editing User</p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                    Full Name
                    <input
                      type="text"
                      value={userEditDraft.full_name}
                      onChange={(e) => setUserEditDraft((d) => ({ ...d, full_name: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm normal-case tracking-normal text-[#241B13]"
                    />
                  </label>
                  <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                    Email
                    <input
                      type="email"
                      value={userEditDraft.email}
                      onChange={(e) => setUserEditDraft((d) => ({ ...d, email: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm normal-case tracking-normal text-[#241B13]"
                    />
                  </label>
                  <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                    Department
                    <input
                      type="text"
                      value={userEditDraft.department}
                      onChange={(e) => setUserEditDraft((d) => ({ ...d, department: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm normal-case tracking-normal text-[#241B13]"
                    />
                  </label>
                  <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                    Staff Role
                    <select
                      value={userEditDraft.role_id}
                      disabled={editingUserId === user.id}
                      onChange={(e) => setUserEditDraft((d) => ({ ...d, role_id: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm text-[#241B13] disabled:opacity-60"
                    >
                      <option value="">No staff role (Guest account)</option>
                      {roles.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} ({r.scope})
                        </option>
                      ))}
                    </select>
                    {editingUserId === user.id && (
                      <span className="mt-1 block text-[10px] font-normal normal-case tracking-normal text-[#5B4632]">
                        Your own role cannot be changed here.
                      </span>
                    )}
                  </label>
                  <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                    Assigned Villa
                    <select
                      value={userEditDraft.villa_id}
                      disabled={editingUserId === user.id}
                      onChange={(e) => setUserEditDraft((d) => ({ ...d, villa_id: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm text-[#241B13] disabled:opacity-60"
                    >
                      <option value="">No villa (Super / Guest accounts)</option>
                      {(data?.properties ?? []).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    {editingUserId === user.id && (
                      <span className="mt-1 block text-[10px] font-normal normal-case tracking-normal text-[#5B4632]">
                        Your own villa assignment cannot be changed here.
                      </span>
                    )}
                  </label>
                  <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                    New Password
                    <input
                      type="password"
                      value={userEditDraft.password}
                      onChange={(e) => setUserEditDraft((d) => ({ ...d, password: e.target.value }))}
                      placeholder="Leave blank to keep current"
                      className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm text-[#241B13]"
                    />
                  </label>
                </div>
                {userEditError && (
                  <p role="alert" className="mt-2 text-[11px] font-medium text-red-700">
                    {userEditError}
                  </p>
                )}
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={handleSaveUser}
                    className="rounded-lg bg-[#241B13] px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0]"
                  >
                    Save User
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingUserId(null);
                      setUserEditError(null);
                    }}
                    className="rounded-lg border border-[#EAE0D0] bg-white px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EAE0D0] text-[11px] uppercase tracking-wider text-[#5B4632]">
                    <th className="py-3 pr-4">User</th>
                    <th className="py-3 pr-4">Department</th>
                    <th className="py-3 pr-4">Role</th>
                    <th className="py-3 pr-4">Assigned Villa</th>
                    <th className="py-3 pr-4">Status</th>
                    <th className="py-3 pr-4">Created</th>
                    <th className="py-3">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE0D0]/60">
                  {filteredUsers.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-4 text-xs text-[#5B4632]">
                        {hasActiveUserFilters
                          ? 'No users match your filters. Clear filters or try a different search.'
                          : 'No users found. Use “+ Add User” to create one.'}
                      </td>
                    </tr>
                  )}
                  {sortedUsers.map((u) => {
                    const category = userCategoryOf(u);
                    const isFirstOfCategory =
                      sortedUsers.findIndex((x) => userCategoryOf(x) === category) ===
                      sortedUsers.indexOf(u);
                    const categoryLabel =
                      category === 'super'
                        ? `Super Administrators (${sortedUsers.filter((x) => userCategoryOf(x) === 'super').length})`
                        : category === 'operations'
                          ? `Operations Staff (${sortedUsers.filter((x) => userCategoryOf(x) === 'operations').length})`
                          : `Guest Users (${sortedUsers.filter((x) => userCategoryOf(x) === 'guest').length})`;
                    return (
                      <Fragment key={u.id}>
                        {isFirstOfCategory && (
                          <tr className="bg-[#FAF6EE]">
                            <td
                              colSpan={7}
                              className="px-3 py-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-[#9A5A17]"
                            >
                              {categoryLabel}
                            </td>
                          </tr>
                        )}
                        <tr className="hover:bg-[#FAF6EE]/60">
                      <td className="py-3 pr-4">
                        <p className="font-medium text-[#241B13]">{u.full_name}</p>
                        <p className="text-xs text-[#5B4632]">{u.email}</p>
                      </td>
                      <td className="py-3 pr-4 text-[#5B4632]">{u.department || '—'}</td>
                      <td className="py-3 pr-4 text-[#5B4632]">
                        {u.role_names.length > 0 ? u.role_names.join(', ') : 'Guest (no staff role)'}
                      </td>
                      <td className="py-3 pr-4 text-[#5B4632]">
                        {u.villa_name || (u.role_scopes.includes('super') ? 'All villas' : '—')}
                      </td>
                      <td className="py-3 pr-4">
                        <span
                          className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider ${
                            u.is_active
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : 'border-red-200 bg-red-50 text-red-700'
                          }`}
                        >
                          {u.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-xs text-[#5B4632]">{formatDateDdMmYyyy(u.created_at)}</td>
                      <td className="py-3">
                        <div className="flex items-center gap-1.5 whitespace-nowrap">
                          {confirmingDeleteUserId !== u.id && confirmingDeactivateUserId !== u.id && (
                            <button
                              type="button"
                              onClick={() => startEditUser(u)}
                              className="rounded-lg border border-[#EAE0D0] bg-[#FAF6EE] px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
                            >
                              Edit
                            </button>
                          )}
                          {u.id === user.id ? (
                            <Badge tone="gold">You</Badge>
                          ) : (
                            <>
                              {confirmingDeleteUserId === u.id ? null : u.is_active ? (
                            confirmingDeactivateUserId === u.id ? (
                              <>
                                <span className="text-[10px] font-medium uppercase tracking-wider text-red-700">
                                  Deactivate?
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleSetUserActive(u, false)}
                                  className="rounded-lg bg-red-700 whitespace-nowrap px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-white hover:bg-red-800"
                                >
                                  Yes, Deactivate
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmingDeactivateUserId(null)}
                                  className="rounded-lg border border-[#EAE0D0] bg-[#FAF6EE] px-2 py-1 text-[10px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
                                >
                                  Keep
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmingDeactivateUserId(u.id);
                                  setConfirmingDeleteUserId(null);
                                }}
                                className="rounded-lg border border-red-300 bg-[#FAF6EE] px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-red-700 hover:bg-red-50"
                              >
                                Deactivate
                              </button>
                            )
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleSetUserActive(u, true)}
                              className="rounded-lg border border-emerald-300 bg-[#FAF6EE] px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-emerald-800 hover:bg-emerald-50"
                            >
                              Activate
                            </button>
                              )}
                              {confirmingDeleteUserId === u.id ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteUser(u)}
                                    className="rounded-lg bg-red-700 whitespace-nowrap px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-white hover:bg-red-800"
                                  >
                                    Yes, Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setConfirmingDeleteUserId(null);
                                      setDeleteUserError(null);
                                    }}
                                    className="rounded-lg border border-[#EAE0D0] bg-[#FAF6EE] px-2 py-1 text-[10px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
                                  >
                                    Keep
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDeleteUserError(null);
                                    setConfirmingDeleteUserId(u.id);
                                    setConfirmingDeactivateUserId(null);
                                  }}
                                  className="rounded-lg border border-red-300 bg-[#FAF6EE] px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-red-700 hover:bg-red-50"
                                >
                                  Delete
                                </button>
                              )}
                            </>
                          )}
                        </div>
                        {deleteUserError?.id === u.id && (
                          <p role="alert" className="mt-1 max-w-[240px] text-[10px] font-medium text-red-700">
                            {deleteUserError.message}
                          </p>
                        )}
                      </td>
                        </tr>
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-4 text-[11px] text-[#5B4632]">
              Deactivated users cannot sign in. Deleting permanently removes an account and unassigns any open
              work (maintenance, housekeeping, alerts stay in the system, unassigned). Guest booking history is
              preserved when the linked account is deleted.
            </p>
          </section>
        )}

        {tab === 'bookings' && (
          <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6 shadow-[0_8px_24px_-8px_rgba(36,27,19,0.08)]">
            <div className="flex flex-col justify-between gap-4 border-b border-[#EAE0D0] pb-4 lg:flex-row lg:items-center">
              <h2 className="font-editorial text-2xl text-[#241B13]">
                Bookings &amp; Reservations ({filteredBookings.length})
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-56">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#5B4632]" />
                  <input
                    type="text"
                    value={bookingSearch}
                    onChange={(e) => setBookingSearch(e.target.value)}
                    placeholder="Search guest, villa, booking ID..."
                    className="w-full rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] py-2 pr-3 pl-9 text-xs text-[#241B13]"
                  />
                </div>
                <select
                  value={bookingStatusFilter}
                  onChange={(e) => setBookingStatusFilter(e.target.value)}
                  aria-label="Filter bookings by status"
                  className="rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] px-3 py-2 text-xs text-[#241B13]"
                >
                  <option value="All">All Statuses</option>
                  {BOOKING_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddBooking((v) => !v);
                    setNewBookingError(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#241B13] px-3 py-2 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0] hover:bg-[#5B4632]"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Booking
                </button>
              </div>
            </div>

            {showAddBooking && (
              <div className="mt-4 rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] p-4">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                    Property
                    <select
                      value={newBookingDraft.property_id}
                      onChange={(e) =>
                        setNewBookingDraft((d) => ({
                          ...d,
                          property_id: e.target.value,
                          total_gbp: suggestedTotal(e.target.value, d.check_in, d.check_out) || d.total_gbp,
                        }))
                      }
                      className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm text-[#241B13]"
                    >
                      <option value="">Select property</option>
                      {data.properties.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({formatCurrencyGbp(p.nightly_rate_gbp)}/night)
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                    Guest Name
                    <input
                      type="text"
                      value={newBookingDraft.guest_name}
                      onChange={(e) => setNewBookingDraft((d) => ({ ...d, guest_name: e.target.value }))}
                      placeholder="e.g. Venkat Guru"
                      className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm normal-case tracking-normal text-[#241B13]"
                    />
                  </label>
                  <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                    Guest Email
                    <input
                      type="email"
                      value={newBookingDraft.guest_email}
                      onChange={(e) => setNewBookingDraft((d) => ({ ...d, guest_email: e.target.value }))}
                      placeholder="guest@example.com"
                      className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm normal-case tracking-normal text-[#241B13]"
                    />
                  </label>
                  <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                    Source
                    <select
                      value={newBookingDraft.source}
                      onChange={(e) => setNewBookingDraft((d) => ({ ...d, source: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm text-[#241B13]"
                    >
                      <option value="Direct">Direct</option>
                      <option value="OTA">OTA</option>
                    </select>
                  </label>
                  <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                    Check-in
                    <input
                      type="date"
                      value={newBookingDraft.check_in}
                      onChange={(e) =>
                        setNewBookingDraft((d) => ({
                          ...d,
                          check_in: e.target.value,
                          total_gbp: suggestedTotal(d.property_id, e.target.value, d.check_out) || d.total_gbp,
                        }))
                      }
                      className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm text-[#241B13]"
                    />
                  </label>
                  <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                    Check-out
                    <input
                      type="date"
                      value={newBookingDraft.check_out}
                      onChange={(e) =>
                        setNewBookingDraft((d) => ({
                          ...d,
                          check_out: e.target.value,
                          total_gbp: suggestedTotal(d.property_id, d.check_in, e.target.value) || d.total_gbp,
                        }))
                      }
                      className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm text-[#241B13]"
                    />
                  </label>
                  <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                    Check-in Time
                    <input
                      type="time"
                      value={newBookingDraft.check_in_time}
                      onChange={(e) => setNewBookingDraft((d) => ({ ...d, check_in_time: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm text-[#241B13]"
                    />
                  </label>
                  <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                    Check-out Time
                    <input
                      type="time"
                      value={newBookingDraft.check_out_time}
                      onChange={(e) => setNewBookingDraft((d) => ({ ...d, check_out_time: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm text-[#241B13]"
                    />
                  </label>
                  <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                    Guests
                    <input
                      type="number"
                      min={1}
                      value={newBookingDraft.guests_count}
                      onChange={(e) => setNewBookingDraft((d) => ({ ...d, guests_count: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm text-[#241B13]"
                    />
                  </label>
                  <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                    Total (£)
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={newBookingDraft.total_gbp}
                      onChange={(e) => setNewBookingDraft((d) => ({ ...d, total_gbp: e.target.value }))}
                      placeholder="Auto-filled from nightly rate"
                      className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm text-[#241B13]"
                    />
                  </label>
                </div>
                {nightsBetween(newBookingDraft.check_in, newBookingDraft.check_out) > 0 && (
                  <p
                    className={`mt-2 text-[11px] font-medium ${
                      nightsBetween(newBookingDraft.check_in, newBookingDraft.check_out) < 2
                        ? 'text-red-700'
                        : 'text-emerald-800'
                    }`}
                  >
                    {nightsBetween(newBookingDraft.check_in, newBookingDraft.check_out)} night(s)
                    {nightsBetween(newBookingDraft.check_in, newBookingDraft.check_out) < 2
                      ? ' — minimum stay is 2 nights'
                      : ''}
                  </p>
                )}
                {newBookingError && (
                  <p role="alert" className="mt-2 text-[11px] font-medium text-red-700">
                    {newBookingError}
                  </p>
                )}
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={handleCreateBooking}
                    className="rounded-lg bg-[#241B13] px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0]"
                  >
                    Create Booking
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddBooking(false);
                      setNewBookingError(null);
                    }}
                    className="rounded-lg border border-[#EAE0D0] bg-white px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {editingBookingId && (
              <div className="mt-4 rounded-xl border border-[#C8792C]/50 bg-[#FAF6EE] p-4">
                <p className="text-xs font-medium uppercase tracking-wider text-[#9A5A17]">
                  Editing Booking {editingBookingId}
                </p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                    Property
                    <select
                      value={bookingEditDraft.property_id}
                      onChange={(e) =>
                        setBookingEditDraft((d) => ({
                          ...d,
                          property_id: e.target.value,
                          total_gbp: suggestedTotal(e.target.value, d.check_in, d.check_out) || d.total_gbp,
                        }))
                      }
                      className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm text-[#241B13]"
                    >
                      <option value="">Select property</option>
                      {data.properties.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({formatCurrencyGbp(p.nightly_rate_gbp)}/night)
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                    Guest Name
                    <input
                      type="text"
                      value={bookingEditDraft.guest_name}
                      onChange={(e) => setBookingEditDraft((d) => ({ ...d, guest_name: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm normal-case tracking-normal text-[#241B13]"
                    />
                  </label>
                  <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                    Guest Email
                    <input
                      type="email"
                      value={bookingEditDraft.guest_email}
                      onChange={(e) => setBookingEditDraft((d) => ({ ...d, guest_email: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm normal-case tracking-normal text-[#241B13]"
                    />
                  </label>
                  <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                    Status
                    <select
                      value={bookingEditDraft.status}
                      onChange={(e) => setBookingEditDraft((d) => ({ ...d, status: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm text-[#241B13]"
                    >
                      {BOOKING_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                    Check-in
                    <input
                      type="date"
                      value={bookingEditDraft.check_in}
                      onChange={(e) =>
                        setBookingEditDraft((d) => ({
                          ...d,
                          check_in: e.target.value,
                          total_gbp: suggestedTotal(d.property_id, e.target.value, d.check_out) || d.total_gbp,
                        }))
                      }
                      className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm text-[#241B13]"
                    />
                  </label>
                  <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                    Check-out
                    <input
                      type="date"
                      value={bookingEditDraft.check_out}
                      onChange={(e) =>
                        setBookingEditDraft((d) => ({
                          ...d,
                          check_out: e.target.value,
                          total_gbp: suggestedTotal(d.property_id, d.check_in, e.target.value) || d.total_gbp,
                        }))
                      }
                      className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm text-[#241B13]"
                    />
                  </label>
                  <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                    Check-in Time
                    <input
                      type="time"
                      value={bookingEditDraft.check_in_time}
                      onChange={(e) => setBookingEditDraft((d) => ({ ...d, check_in_time: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm text-[#241B13]"
                    />
                  </label>
                  <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                    Check-out Time
                    <input
                      type="time"
                      value={bookingEditDraft.check_out_time}
                      onChange={(e) => setBookingEditDraft((d) => ({ ...d, check_out_time: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm text-[#241B13]"
                    />
                  </label>
                  <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                    Guests
                    <input
                      type="number"
                      min={1}
                      value={bookingEditDraft.guests_count}
                      onChange={(e) => setBookingEditDraft((d) => ({ ...d, guests_count: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm text-[#241B13]"
                    />
                  </label>
                  <label className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">
                    Total (£) · Source
                    <div className="mt-1 flex gap-2">
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={bookingEditDraft.total_gbp}
                        onChange={(e) => setBookingEditDraft((d) => ({ ...d, total_gbp: e.target.value }))}
                        className="w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm text-[#241B13]"
                      />
                      <select
                        value={bookingEditDraft.source}
                        onChange={(e) => setBookingEditDraft((d) => ({ ...d, source: e.target.value }))}
                        aria-label="Booking source"
                        className="rounded-xl border border-[#EAE0D0] bg-white px-2 py-2 text-sm text-[#241B13]"
                      >
                        <option value="Direct">Direct</option>
                        <option value="OTA">OTA</option>
                      </select>
                    </div>
                  </label>
                </div>
                {bookingEditError && (
                  <p role="alert" className="mt-2 text-[11px] font-medium text-red-700">
                    {bookingEditError}
                  </p>
                )}
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={handleSaveBooking}
                    className="rounded-lg bg-[#241B13] px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0]"
                  >
                    Save Booking
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingBookingId(null);
                      setBookingEditError(null);
                    }}
                    className="rounded-lg border border-[#EAE0D0] bg-white px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EAE0D0] text-[11px] uppercase tracking-wider text-[#5B4632]">
                    <th className="py-3 pr-4">Booking</th>
                    <th className="py-3 pr-4">Guest</th>
                    <th className="py-3 pr-4">Property</th>
                    <th className="py-3 pr-4">Dates</th>
                    <th className="py-3 pr-4">Guests</th>
                    <th className="py-3 pr-4">Source</th>
                    <th className="py-3 pr-4">Total</th>
                    <th className="py-3 pr-4">Status</th>
                    <th className="py-3">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE0D0]/60">
                  {filteredBookings.length === 0 && (
                    <tr>
                      <td colSpan={9} className="py-4 text-xs text-[#5B4632]">
                        No bookings found. Use &ldquo;+ Add Booking&rdquo; to create one.
                      </td>
                    </tr>
                  )}
                  {filteredBookings.map((b) => (
                    <tr key={b.id} className="hover:bg-[#FAF6EE]/60">
                      <td className="py-3 pr-4 font-mono text-xs text-[#5B4632]">{b.id}</td>
                      <td className="py-3 pr-4">
                        <p className="font-medium text-[#241B13]">{b.guest_name}</p>
                        <p className="text-xs text-[#5B4632]">{b.guest_email}</p>
                      </td>
                      <td className="py-3 pr-4 text-[#5B4632]">{b.property_name}</td>
                      <td className="whitespace-nowrap py-3 pr-4 text-[#5B4632]">
                        {formatDateDdMmYyyy(b.check_in)} ({b.check_in_time || '15:00'}) → {formatDateDdMmYyyy(b.check_out)} ({b.check_out_time || '11:00'})
                        <span className="block text-[11px]">
                          {nightsBetween(b.check_in, b.check_out)} night(s)
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-[#5B4632]">{b.guests_count}</td>
                      <td className="py-3 pr-4 text-[#5B4632]">{b.source}</td>
                      <td className="whitespace-nowrap py-3 pr-4 font-medium text-[#241B13]">
                        {formatCurrencyGbp(b.total_gbp)}
                      </td>
                      <td className="py-3 pr-4">
                        <span
                          className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider ${
                            BOOKING_STATUS_CLASSES[b.status] ??
                            'border-[#EAE0D0] bg-[#FAF6EE] text-[#5B4632]'
                          }`}
                        >
                          {b.status}
                        </span>
                      </td>
                      <td className="py-3">
                        <div className="flex items-center gap-1.5 whitespace-nowrap">
                          {confirmingDeleteBookingId !== b.id && (
                            <button
                              type="button"
                              onClick={() => startEditBooking(b)}
                              className="whitespace-nowrap rounded-lg border border-[#EAE0D0] bg-[#FAF6EE] px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
                            >
                              Edit
                            </button>
                          )}
                          {confirmingDeleteBookingId === b.id ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleDeleteBooking(b)}
                                className="whitespace-nowrap rounded-lg bg-red-700 whitespace-nowrap px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-white hover:bg-red-800"
                              >
                                Yes, Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmingDeleteBookingId(null);
                                  setDeleteBookingError(null);
                                }}
                                className="whitespace-nowrap rounded-lg border border-[#EAE0D0] bg-[#FAF6EE] px-2 py-1 text-[10px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
                              >
                                Keep
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteBookingError(null);
                                setConfirmingDeleteBookingId(b.id);
                              }}
                              aria-label={`Delete booking ${b.id}`}
                              title="Delete booking"
                              className="rounded-lg border border-red-300 bg-[#FAF6EE] p-1.5 text-red-700 hover:bg-red-50"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                        {deleteBookingError?.id === b.id && (
                          <p role="alert" className="mt-1 max-w-[240px] text-[10px] font-medium text-red-700">
                            {deleteBookingError.message}
                          </p>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {tab === 'staff' && (() => {
          const villaRows = caretakers.flatMap((person) =>
            person.assignedVillas.map((villa) => {
              const total = villa.checklist.length;
              const done = villa.checklist.filter((c) => c.done).length;
              const pct = total > 0 ? Math.round((done / total) * 100) : 0;
              return { person, villa, total, done, pct, pending: total - done };
            })
          );
          const totals = {
            caretakers: caretakers.length,
            villas: villaRows.length,
            tasksTotal: villaRows.reduce((sum, r) => sum + r.total, 0),
            tasksDone: villaRows.reduce((sum, r) => sum + r.done, 0),
            tasksPending: villaRows.reduce((sum, r) => sum + r.pending, 0),
          };
          const overallPct =
            totals.tasksTotal > 0 ? Math.round((totals.tasksDone / totals.tasksTotal) * 100) : 0;
          const laundryRows = caretakers.flatMap((person) =>
            person.assignedVillas.flatMap((villa) =>
              villa.stock
                .filter((s) => s.category === 'Clothes & Linen' && (s.inLaundry ?? 0) > 0)
                .map((stock) => ({ person, villa, stock }))
            )
          );
          const progressBar = (pct: number) => (
            <div className="h-2 w-full min-w-24 overflow-hidden rounded-full bg-[#EAE0D0]">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  pct === 100 ? 'bg-emerald-600' : pct >= 50 ? 'bg-[#A85E1A]' : 'bg-red-500'
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
          );
          const workloadStatus = (pct: number) =>
            pct === 100
              ? { label: 'Complete', classes: 'border-emerald-200 bg-emerald-50 text-emerald-800' }
              : pct >= 50
                ? { label: 'On Track', classes: 'border-[#C6A46A]/60 bg-[#F7F5EF] text-[#5B4632]' }
                : { label: 'Needs Attention', classes: 'border-red-200 bg-red-50 text-red-700' };

          return (
          <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6 shadow-[0_8px_24px_-8px_rgba(36,27,19,0.08)]">
            <div className="flex items-center justify-between">
              <h2 className="font-editorial text-2xl text-[#241B13]">Staff Performance &amp; Villa Workload</h2>
              <button
                type="button"
                onClick={() => setCaretakers(loadCaretakerProfiles())}
                className="rounded-lg border border-[#EAE0D0] bg-[#FAF6EE] px-3 py-1.5 text-xs font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
              >
                Refresh Progress
              </button>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {[
                { label: 'Caretakers', value: String(totals.caretakers), sub: 'With assigned villas' },
                { label: 'Assigned Villas', value: String(totals.villas), sub: 'In this workspace' },
                {
                  label: 'Tasks Completed',
                  value: `${totals.tasksDone} / ${totals.tasksTotal}`,
                  sub: `${overallPct}% complete`,
                },
                { label: 'Pending Tasks', value: String(totals.tasksPending), sub: 'Awaiting completion' },
                { label: 'Avg Completion', value: `${overallPct}%`, sub: 'Across all villas' },
              ].map((card) => (
                <div key={card.label} className="rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] p-4">
                  <p className="text-[11px] uppercase tracking-wider text-[#9A5A17]">{card.label}</p>
                  <p className="mt-1 font-sans text-2xl font-semibold tabular-nums text-[#241B13]">{card.value}</p>
                  <p className="text-[11px] text-[#5B4632]">{card.sub}</p>
                </div>
              ))}
            </div>

            <h3 className="mt-8 font-editorial text-xl text-[#241B13]">Villa Workload</h3>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EAE0D0] text-[11px] uppercase tracking-wider text-[#5B4632]">
                    <th className="py-3 pr-4">Villa</th>
                    <th className="py-3 pr-4">Caretaker</th>
                    <th className="py-3 pr-4">Daily Tasks</th>
                    <th className="py-3 pr-4">On-Time</th>
                    <th className="py-3 pr-4">Commission</th>
                    <th className="py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE0D0]/60">
                  {villaRows.map((row) => {
                    const status = workloadStatus(row.pct);
                    const rowKey = `${row.person.id}-${row.villa.id}`;
                    const isExpanded = expandedVillaKey === rowKey;
                    const completedVillaTasks = row.villa.checklist.filter((t) => t.done);
                    const pendingVillaTasks = row.villa.checklist.filter((t) => !t.done);
                    return (
                      <Fragment key={rowKey}>
                        <tr
                          onClick={() => setExpandedVillaKey(isExpanded ? null : rowKey)}
                          className="cursor-pointer transition-colors hover:bg-[#FAF6EE]/80"
                        >
                          <td className="py-3 pr-4 font-medium text-[#241B13]">{row.villa.name}</td>
                          <td className="py-3 pr-4 text-[#5B4632]">
                            {row.person.name} ({row.person.id})
                          </td>
                          <td className="py-3 pr-4">
                            <div className="flex items-center gap-2">
                              <span className="min-w-28 flex-1">{progressBar(row.pct)}</span>
                              <span className="text-xs whitespace-nowrap text-[#5B4632]">
                                {row.done}/{row.total} ({row.pct}%)
                              </span>
                            </div>
                          </td>
                          <td className="py-3 pr-4 text-[#5B4632]">{row.villa.onTimeRatePct}%</td>
                          <td className="py-3 pr-4 font-medium whitespace-nowrap text-[#241B13]">
                            {formatCurrencyGbp(row.villa.earnedCommissionGbp)}
                          </td>
                          <td className="py-3">
                            <span
                              className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider ${status.classes}`}
                            >
                              {status.label}
                            </span>
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr className="bg-[#FAF6EE]/70">
                            <td colSpan={6} className="px-4 py-4">
                              <div className="grid gap-4 md:grid-cols-2">
                                <div className="rounded-xl border border-emerald-200 bg-white p-3">
                                  <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800">
                                    Finished Work ({completedVillaTasks.length})
                                  </p>
                                  {completedVillaTasks.length === 0 ? (
                                    <p className="mt-2 text-xs text-[#5B4632]">No completed tasks yet.</p>
                                  ) : (
                                    <ul className="mt-2 space-y-1.5 text-xs text-[#241B13]">
                                      {completedVillaTasks.map((task) => (
                                        <li key={task.id}>✓ {task.task}</li>
                                      ))}
                                    </ul>
                                  )}
                                </div>
                                <div className="rounded-xl border border-amber-200 bg-white p-3">
                                  <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-900">
                                    Pending Work ({pendingVillaTasks.length})
                                  </p>
                                  {pendingVillaTasks.length === 0 ? (
                                    <p className="mt-2 text-xs text-emerald-800">All tasks completed.</p>
                                  ) : (
                                    <ul className="mt-2 space-y-1.5 text-xs text-[#241B13]">
                                      {pendingVillaTasks.map((task) => (
                                        <li key={task.id}>• {task.task}</li>
                                      ))}
                                    </ul>
                                  )}
                                </div>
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


            <h3 className="mt-8 font-editorial text-xl text-[#241B13]">Laundry Dispatch &amp; Return Schedule</h3>
            <div className="mt-3 overflow-x-auto">
              {laundryRows.length === 0 ? (
                <p className="text-xs text-[#5B4632]">No linen currently in laundry.</p>
              ) : (
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#EAE0D0] text-[11px] uppercase tracking-wider text-[#5B4632]">
                      <th className="py-3 pr-4">Villa · Caretaker</th>
                      <th className="py-3 pr-4">Item</th>
                      <th className="py-3 pr-4">Quantity</th>
                      <th className="py-3 pr-4">Sent to Laundry</th>
                      <th className="py-3">Expected Return</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAE0D0]/60">
                    {laundryRows.map(({ person, villa, stock }) => (
                      <tr key={`${person.id}-${villa.id}-${stock.id}`} className="hover:bg-[#FAF6EE]/60">
                        <td className="py-3 pr-4 text-[#5B4632]">
                          {villa.name} · {person.name} ({person.id})
                        </td>
                        <td className="py-3 pr-4 font-medium text-[#241B13]">{stock.name}</td>
                        <td className="py-3 pr-4 text-[#9A5A17]">
                          {stock.inLaundry} {stock.unit}
                        </td>
                        <td className="py-3 pr-4 text-[#5B4632]">{stock.laundrySentTime ?? '09:00 AM'}</td>
                        <td className="py-3 font-medium text-emerald-800">{stock.laundryReturnEta ?? '1 day'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>
          );
        })()}
        {tab === 'alerts' && (() => {
          const villaNames = Array.from(new Set(data.alerts.map((a) => a.property_name)));
          const categories = Array.from(new Set(data.alerts.map((a) => a.category)));
          const filteredAlerts = data.alerts.filter(
            (a) =>
              (alertVillaFilter === 'All' || a.property_name === alertVillaFilter) &&
              (alertCategoryFilter === 'All' || a.category === alertCategoryFilter)
          );
          return (
          <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6 shadow-[0_8px_24px_-8px_rgba(36,27,19,0.08)]">
            <div className="flex flex-col justify-between gap-4 border-b border-[#EAE0D0] pb-4 sm:flex-row sm:items-center">
              <h2 className="font-editorial text-2xl text-[#241B13]">
                Operational Alerts Across All Villas ({filteredAlerts.length})
              </h2>
              <div className="flex flex-wrap gap-2">
                <select
                  value={alertVillaFilter}
                  onChange={(e) => setAlertVillaFilter(e.target.value)}
                  className="rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] px-3 py-2 text-xs text-[#241B13]"
                >
                  <option value="All">All Villas</option>
                  {villaNames.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
                <select
                  value={alertCategoryFilter}
                  onChange={(e) => setAlertCategoryFilter(e.target.value)}
                  className="rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] px-3 py-2 text-xs text-[#241B13]"
                >
                  <option value="All">All Categories</option>
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="mt-4 space-y-3">
              {filteredAlerts.map((a) => (
                <div
                  key={a.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] p-4"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={a.priority === 'CRITICAL' || a.priority === 'URGENT' ? 'gold' : 'charcoal'}>
                        {a.priority}
                      </Badge>
                      <span className="text-xs font-semibold text-[#241B13]">
                        Villa: {a.property_name}{a.room_name ? ` · ${a.room_name}` : ''}
                      </span>
                      <span className="rounded-md bg-[#FFFFFF] px-2 py-0.5 text-[11px] font-medium text-[#9A5A17] border border-[#EAE0D0]">
                        Product / Area: {a.category}
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm font-medium text-[#241B13]">
                      Problem: {a.description}
                      {a.shortage_or_fault ? ` (${a.shortage_or_fault})` : ''}
                    </p>
                    {a.assigned_name && (
                      <p className="mt-0.5 text-xs text-[#5B4632]">
                        Assigned to: <strong>{a.assigned_name}</strong>
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 whitespace-nowrap">
                    <select
                      value={a.status}
                      disabled={actingAlertId === a.id}
                      onChange={(e) => handleAlertStatus(a.id, e.target.value)}
                      aria-label={`Status for alert ${a.description}`}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-medium uppercase tracking-wider focus:outline-none disabled:opacity-50 ${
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
                    {confirmingDeleteAlertId === a.id ? (
                      <>
                        <button
                          type="button"
                          disabled={actingAlertId === a.id}
                          onClick={() => handleDeleteAlert(a.id, a.description)}
                          className="rounded-lg bg-red-700 px-2.5 py-1.5 text-[10px] font-medium uppercase tracking-wider text-white disabled:opacity-50"
                        >
                          Yes, Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmingDeleteAlertId(null)}
                          className="rounded-lg border border-[#EAE0D0] bg-white px-2.5 py-1.5 text-[10px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
                        >
                          Keep
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmingDeleteAlertId(a.id)}
                        aria-label={`Delete alert ${a.description}`}
                        title="Delete alert"
                        className="rounded-lg border border-red-200 bg-white p-1.5 text-red-700 hover:border-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
          );
        })()}

        {tab === 'audit' && (
        <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6 shadow-[0_8px_24px_-8px_rgba(36,27,19,0.08)]">
          <div className="flex items-center justify-between border-b border-[#EAE0D0] pb-4">
            <div>
              <p className="text-[11px] font-medium tracking-[0.16em] uppercase text-[#9A5A17]">
                Security &amp; Compliance
              </p>
              <h2 className="mt-0.5 font-editorial text-2xl text-[#241B13]">Recent Audit Logs</h2>
            </div>
            <span className="rounded-full bg-[#FAF6EE] px-3 py-1 text-xs font-medium text-[#5B4632]">
              {data.auditLogs.length} events
            </span>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#EAE0D0] text-[10px] font-medium tracking-[0.14em] uppercase text-[#5B4632]">
                  <th className="py-2.5 pr-4">Action</th>
                  <th className="py-2.5 pr-4">Details</th>
                  <th className="py-2.5 pr-4">Villa</th>
                  <th className="py-2.5 pr-4">User</th>
                  <th className="py-2.5 text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE0D0]/60">
                {data.auditLogs.map((l) => {
                  const isDenied = l.action === 'ACCESS_DENIED';
                  const isAuth = l.action === 'LOGIN' || l.action === 'LOGOUT';
                  const pillClass = isDenied
                    ? 'bg-red-50 text-red-800 border-red-200'
                    : isAuth
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-[#FAF6EE] text-[#5B4632] border-[#EAE0D0]';
                  return (
                    <tr key={l.id} className="transition-colors hover:bg-[#FAF6EE]/60">
                      <td className="py-3 pr-4">
                        <span className={`inline-block rounded-md border px-2 py-0.5 text-[10px] font-semibold tracking-wider uppercase ${pillClass}`}>
                          {l.action}
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-sm text-[#241B13]">
                        {l.details}
                        {(l.previous_value || l.new_value) && (
                          <span className="mt-0.5 block text-[11px] text-[#9A5A17]">
                            {l.previous_value || '—'} → {l.new_value || '—'}
                          </span>
                        )}
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap text-[#5B4632]">{l.villa_name || '—'}</td>
                      <td className="py-3 pr-4 font-medium text-[#5B4632]">{l.full_name || 'System'}</td>
                      <td className="py-3 text-right font-mono text-[11px] text-[#5B4632]">{formatDateTimeDdMmYyyy(l.created_at)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
        )}
      </div>
    </div>
  );
}
