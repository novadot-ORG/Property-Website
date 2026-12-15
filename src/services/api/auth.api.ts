import { apiClient } from './client';
import type { AuthResponse, LoginPayload, RegisterPayload } from '@/types/auth';
import type {
  ApiMembershipRow,
  BookingPricing,
  GuestMembershipRecord,
  MembershipTierId,
} from '@/constants/membership';
import { membershipFromApi } from '@/constants/membership';

/** Shape returned by the AUREVA server login endpoint (`/api/auth/login`). */
export interface GuestSessionUser {
  id: string;
  email: string;
  full_name: string;
  department?: string;
  mobile?: string | null;
}

export interface GuestSession {
  token: string;
  user: GuestSessionUser;
}

const GUEST_TOKEN_KEY = 'aureva_guest_token';
const GUEST_USER_KEY = 'aureva_guest_user';

export function getGuestSession(): GuestSession | null {
  try {
    const token = localStorage.getItem(GUEST_TOKEN_KEY);
    const rawUser = localStorage.getItem(GUEST_USER_KEY);
    if (!token || !rawUser) return null;
    return { token, user: JSON.parse(rawUser) as GuestSessionUser };
  } catch {
    return null;
  }
}

function notifyGuestSessionChanged() {
  try {
    window.dispatchEvent(new Event('aureva-guest-session-changed'));
  } catch {
    // ignore (non-browser environment)
  }
}

export function setGuestSession(session: GuestSession) {
  try {
    localStorage.setItem(GUEST_TOKEN_KEY, session.token);
    localStorage.setItem(GUEST_USER_KEY, JSON.stringify(session.user));
  } catch {
    // ignore storage errors
  }
  notifyGuestSessionChanged();
}

export function clearGuestSession() {
  try {
    localStorage.removeItem(GUEST_TOKEN_KEY);
    localStorage.removeItem(GUEST_USER_KEY);
  } catch {
    // ignore storage errors
  }
  notifyGuestSessionChanged();
}

export function isGuestSignedIn(): boolean {
  return Boolean(getGuestSession()?.token);
}

export interface GuestProfileResponse {
  user: {
    id: string;
    email: string;
    full_name: string;
    department: string | null;
    mobile: string | null;
    is_active: number;
    created_at: string;
    roles: Array<{ id: string; name: string; scope: string }>;
  };
  guest: {
    id: string;
    full_name: string;
    email: string;
    phone: string | null;
    preferences: string | null;
    created_at: string;
  } | null;
  membership?: ApiMembershipRow | null;
  stats: {
    totalBookings: number;
    activeBookings: number;
    upcomingBookings: number;
    totalSpentGbp: number;
  };
}

export interface GuestBooking {
  id: string;
  property_id: string;
  guest_id: string;
  check_in: string;
  check_out: string;
  check_in_time?: string | null;
  check_out_time?: string | null;
  guests_count: number;
  adults_count?: number | null;
  children_count?: number | null;
  special_requests?: string | null;
  discount_pct?: number | null;
  discount_amount_gbp?: number | null;
  total_gbp: number;
  paid_gbp?: number;
  source: string;
  status: string;
  created_at?: string;
  property_name: string;
  property_slug?: string;
  guest_name: string;
  guest_email: string;
}

function guestHeaders(token: string) {
  return { headers: { Authorization: `Bearer ${token}` } };
}

export interface BookedRange {
  check_in: string;
  check_out: string;
}

export async function getPublicAvailability(
  propertyId: string
): Promise<{ property_id: string; booked: BookedRange[] }> {
  const response = await apiClient.get<{ property_id: string; booked: BookedRange[] }>('/public/availability', {
    params: { property_id: propertyId },
  });
  return response.data;
}

export interface VillaReviewRecord {
  id: string;
  property_id: string;
  guest_name: string;
  is_own: boolean;
  rating: number;
  title: string | null;
  body: string;
  created_at: string;
  updated_at?: string | null;
}

export async function getPublicReviews(
  propertyId: string
): Promise<{ property_id: string; average: number; count: number; reviews: VillaReviewRecord[] }> {
  const token = getGuestSession()?.token;
  const response = await apiClient.get<{
    property_id: string;
    average: number;
    count: number;
    reviews: VillaReviewRecord[];
  }>('/public/reviews', {
    params: { property_id: propertyId },
    ...(token ? guestHeaders(token) : {}),
  });
  return response.data;
}

export async function createGuestReview(
  token: string,
  payload: { property_id: string; rating: number; title?: string; body: string }
): Promise<{ ok: true; id: string; updated: boolean }> {
  const response = await apiClient.post<{ ok: true; id: string; updated: boolean }>(
    '/guest/reviews',
    payload,
    guestHeaders(token)
  );
  return response.data;
}

export async function deleteGuestReview(token: string, reviewId: string): Promise<{ ok: true }> {
  const response = await apiClient.delete<{ ok: true }>(`/guest/reviews/${reviewId}`, guestHeaders(token));
  return response.data;
}

export async function getGuestProfile(token: string): Promise<GuestProfileResponse> {
  const response = await apiClient.get<GuestProfileResponse>('/guest/profile', guestHeaders(token));
  return response.data;
}

export interface UpdateGuestProfilePayload {
  full_name: string;
  mobile?: string | null;
  preferences?: string | null;
}

export async function updateGuestProfile(
  token: string,
  payload: UpdateGuestProfilePayload
): Promise<{
  ok: true;
  user: GuestProfileResponse['user'];
  guest: GuestProfileResponse['guest'];
}> {
  const response = await apiClient.patch<{
    ok: true;
    user: GuestProfileResponse['user'];
    guest: GuestProfileResponse['guest'];
  }>('/guest/profile', payload, guestHeaders(token));

  const current = getGuestSession();
  if (current) {
    setGuestSession({
      token: current.token,
      user: {
        ...current.user,
        full_name: response.data.user.full_name,
        mobile: response.data.user.mobile ?? null,
      },
    });
  }

  return response.data;
}

export async function getGuestBookings(token: string): Promise<{ bookings: GuestBooking[] }> {
  const response = await apiClient.get<{ bookings: GuestBooking[] }>('/guest/bookings', guestHeaders(token));
  return response.data;
}

export interface CreateGuestBookingResponse {
  ok: true;
  id: string;
  status: string;
  check_in_time?: string;
  check_out_time?: string;
  pricing?: BookingPricing;
}

export async function createGuestBooking(
  token: string,
  payload: {
    property_id: string;
    check_in: string;
    check_out: string;
    check_in_time?: string;
    check_out_time?: string;
    guests_count: number;
    adults_count?: number;
    children_count?: number;
    special_requests?: string;
  }
): Promise<CreateGuestBookingResponse> {
  const response = await apiClient.post<CreateGuestBookingResponse>('/guest/bookings', payload, guestHeaders(token));
  return response.data;
}

/** Authoritative live quote from the server (optional token for member pricing). */
export async function getBookingQuote(
  token: string | null,
  payload: { property_id: string; check_in: string; check_out: string }
): Promise<BookingPricing> {
  const response = await apiClient.post<{ ok: true; property_id: string; pricing: BookingPricing }>(
    '/public/quote',
    payload,
    token ? guestHeaders(token) : undefined
  );
  return response.data.pricing;
}

export interface GuestMembershipResult {
  membership: GuestMembershipRecord | null;
  payments: Array<{
    id: string;
    amount_gbp: number;
    card_brand: string | null;
    card_last4: string | null;
    status: string;
    paid_at: string;
  }>;
}

export async function getGuestMembership(token: string): Promise<GuestMembershipResult> {
  const response = await apiClient.get<{
    membership: ApiMembershipRow | null;
    payments: GuestMembershipResult['payments'];
  }>('/guest/membership', guestHeaders(token));
  return { membership: membershipFromApi(response.data.membership), payments: response.data.payments ?? [] };
}

export async function checkoutGuestMembership(
  token: string,
  payload: { tierId: MembershipTierId; cardLast4: string; cardBrand: string }
): Promise<GuestMembershipRecord> {
  const response = await apiClient.post<{
    ok: true;
    membership: ApiMembershipRow;
    payment: { id: string; amount_gbp: number; status: string; paid_at: string };
  }>(
    '/guest/membership/checkout',
    { tier_id: payload.tierId, card_last4: payload.cardLast4, card_brand: payload.cardBrand },
    guestHeaders(token)
  );
  return membershipFromApi(response.data.membership)!;
}

export const authApi = {
  login: async (payload: LoginPayload): Promise<GuestSession> => {
    const response = await apiClient.post<GuestSession>('/auth/login', payload);
    return response.data;
  },

  register: async (payload: RegisterPayload): Promise<GuestSession> => {
    const response = await apiClient.post<GuestSession>('/auth/register', payload);
    return response.data;
  },

  logout: async (): Promise<void> => {
    const token = getGuestSession()?.token;
    if (token) await apiClient.post('/auth/logout', {}, guestHeaders(token));
  },

  me: async (): Promise<AuthResponse> => {
    const response = await apiClient.get<AuthResponse>('/auth/me');
    return response.data;
  },

  forgotPassword: async (
    email: string
  ): Promise<{ ok: true; message: string; resetToken?: string }> => {
    const response = await apiClient.post<{ ok: true; message: string; resetToken?: string }>(
      '/auth/forgot-password',
      { email }
    );
    return response.data;
  },

  resetPassword: async (
    token: string,
    newPassword: string
  ): Promise<{ ok: true; message: string }> => {
    const response = await apiClient.post<{ ok: true; message: string }>('/auth/reset-password', {
      token,
      new_password: newPassword,
    });
    return response.data;
  },
};
