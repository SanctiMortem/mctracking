/**
 * useCommanders — fetch + mutations for /api/commanders.
 * DATA-005 (EPIC-01)
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@clerk/clerk-expo';
import i18n from 'i18next';

import { apiFetch } from '@/services/api';
import { errorText } from '@/services/errorText';
import type { Commander } from '@/db/index';

type CreateInput = {
  scryfall_id: string;
  name: string;
  color_identity: string[];
  art_crop: string | null;
  is_partner: boolean;
};
type UpdateInput = Partial<{
  name: string;
  color_identity: string[];
  art_crop: string | null;
  is_partner: boolean;
}>;

/** `list: false`: only its actions; the list is not asked for (and stays empty). */
export function useCommanders({ list = true }: { list?: boolean } = {}) {
  const { getToken } = useAuth();
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;
  const [commanders, setCommanders] = useState<Commander[]>([]);
  const [loading, setLoading] = useState(list);
  const [error, setError] = useState<string | null>(null);

  const fetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getTokenRef.current();
      const data = await apiFetch<Commander[]>('/api/commanders', 'GET', undefined, token ?? undefined);
      setCommanders(data);
    } catch (e) {
      setError(errorText(e, i18n.t));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { if (list) fetch(); }, [fetch, list]);

  const create = useCallback(async (input: CreateInput): Promise<Commander> => {
    const token = await getTokenRef.current();
    const created = await apiFetch<Commander>('/api/commanders', 'POST', input, token ?? undefined);
    setCommanders((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
    return created;
  }, []);

  const update = useCallback(async (id: string, input: UpdateInput): Promise<Commander> => {
    const token = await getTokenRef.current();
    const updated = await apiFetch<Commander>(`/api/commanders/${id}`, 'PATCH', input, token ?? undefined);
    setCommanders((prev) => prev.map((c) => (c.id === id ? updated : c)));
    return updated;
  }, []);

  const remove = useCallback(async (id: string): Promise<void> => {
    const token = await getTokenRef.current();
    await apiFetch(`/api/commanders/${id}`, 'DELETE', undefined, token ?? undefined);
    setCommanders((prev) => prev.filter((c) => c.id !== id));
  }, []);

  return { commanders, loading, error, refresh: fetch, create, update, remove };
}
