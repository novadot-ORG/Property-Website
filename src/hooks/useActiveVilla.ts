import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CARETAKER_PROFILES, type CaretakerVillaData } from '@/data/caretakerData';
import { adminApi, type AdminUser } from '@/services/api/admin.api';

export const ACTIVE_VILLA_STORAGE_KEY = 'aureva_active_villa_id';

function allLocalVillas(): CaretakerVillaData[] {
  const byId = new Map<string, CaretakerVillaData>();
  for (const profile of CARETAKER_PROFILES) {
    for (const villa of profile.assignedVillas) {
      if (!byId.has(villa.id)) byId.set(villa.id, villa);
    }
  }
  return [...byId.values()];
}

export function getActiveVillaIdFromSearch(search: string): string {
  const villas = allLocalVillas();
  const param = new URLSearchParams(search).get('villa');
  if (param && villas.some((v) => v.id === param)) {
    return param;
  }
  return villas[0]?.id ?? 'VILLA-01';
}

/**
 * The active Operations villa comes from the signed-in account's database
 * assignment: Operations accounts may switch only between their assigned
 * villas (URL ?villa= or the sidebar switcher's stored choice, both validated
 * against the assigned set). Super Admin accounts may preview any villa.
 * Villa names prefer the server-scoped properties list / account assignments.
 */
export function useActiveVilla(): {
  villaId: string;
  villaName: string;
  villa: CaretakerVillaData | undefined;
  villas: CaretakerVillaData[];
} {
  const [searchParams] = useSearchParams();
  const [account, setAccount] = useState<AdminUser | null>(null);
  const [serverVillas, setServerVillas] = useState<Array<{ id: string; name: string }>>([]);

  useEffect(() => {
    let cancelled = false;
    adminApi
      .me()
      .then((res) => {
        if (!cancelled) setAccount(res.user);
      })
      .catch(() => {});
    adminApi
      .getOpsProperties()
      .then((res) => {
        if (!cancelled) setServerVillas(res.properties.map((p) => ({ id: p.id, name: p.name })));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const villas = useMemo(() => allLocalVillas(), []);
  const isSuperAccount = account?.roles.some((r) => r.scope === 'super') ?? false;
  const assignedVillaIds = useMemo(() => {
    if (isSuperAccount || !account) return [];
    if (account.assignedVillas?.length) return account.assignedVillas.map((v) => v.id);
    if (account.villa_ids?.length) return account.villa_ids;
    return account.villa_id ? [account.villa_id] : [];
  }, [account, isSuperAccount]);

  const villaId = useMemo(() => {
    const param = searchParams.get('villa');
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(ACTIVE_VILLA_STORAGE_KEY);
    } catch {
      stored = null;
    }
    if (assignedVillaIds.length) {
      if (param && assignedVillaIds.includes(param)) return param;
      if (stored && assignedVillaIds.includes(stored)) return stored;
      return assignedVillaIds[0]!;
    }
    if (param && serverVillas.some((v) => v.id === param)) return param;
    if (stored && serverVillas.some((v) => v.id === stored)) return stored;
    if (account?.villa_id) return account.villa_id;
    return serverVillas[0]?.id || villas[0]?.id || 'VILLA-01';
  }, [account, assignedVillaIds, searchParams, serverVillas, villas]);

  // Heal a stale stored villa (previous user's session) back to the
  // validated active villa so scoped API calls stop sending a villa the
  // signed-in account is not assigned to.
  useEffect(() => {
    if (!account || assignedVillaIds.length === 0) return;
    try {
      if (localStorage.getItem(ACTIVE_VILLA_STORAGE_KEY) !== villaId) {
        localStorage.setItem(ACTIVE_VILLA_STORAGE_KEY, villaId);
      }
    } catch {
      // ignore storage errors
    }
  }, [account, assignedVillaIds, villaId]);

  const villa = useMemo(() => villas.find((v) => v.id === villaId), [villas, villaId]);
  const villaName =
    account?.assignedVillas?.find((v) => v.id === villaId)?.name ??
    serverVillas.find((v) => v.id === villaId)?.name ??
    (villaId === account?.villa_id ? account?.villa_name : undefined) ??
    villa?.name ??
    'Ashbourne Manor';

  return {
    villaId,
    villaName,
    villa,
    villas,
  };
}
