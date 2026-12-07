import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import * as Updates from 'expo-updates';
import { ApiClient, ApiError, apiConfiguration, loginServer, normalizeServer, serverMatches } from '../lib/client';
import { canReserve, canReview } from '../lib/properties';
import type { Property, Snapshot, Tokens, User } from '../lib/types';
import { PortalSync, REFRESH_INTERVAL_MS, type SyncGroup } from '../lib/sync';

const empty: Snapshot = { properties: [], reservations: [], notices: [], trippings: [] };
const { locked: releaseApiLocked, server: defaultServer } = apiConfiguration(__DEV__, Updates.channel, process.env.EXPO_PUBLIC_RELEASE_API_LOCK === 'true', process.env.EXPO_PUBLIC_API_URL);
const Context = createContext<PortalValue | null>(null);
type PortalValue = {
  user: User | null; booting: boolean; server: string; data: Snapshot; refreshing: boolean; syncing: boolean;
  busy: boolean; lastSync: number; error: string; startupError: string; startupMessage: string; syncReady: boolean; loading: SyncGroup[]; loaded: SyncGroup[]; groupErrors: Partial<Record<SyncGroup, string>>;
  login: (server: string, username: string, password: string) => Promise<void>;
  logout: () => Promise<void>; restore: () => Promise<void>; dismissStartupError: () => void;
  refresh: () => Promise<Snapshot>; loadGroups: (groups: SyncGroup[]) => Promise<Snapshot>; reserve: (property: Property) => Promise<void>;
  review: (id: number, action: 'approve' | 'decline') => Promise<void>;
  updateTripping: (id: number, action: 'confirm' | 'request_reschedule', details?: Record<string, string>) => Promise<void>;
};

export function PortalProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [booting, setBooting] = useState(true);
  const [server, setServer] = useState(defaultServer);
  const [client, setClient] = useState<ApiClient | null>(null);
  const [data, setData] = useState<Snapshot>(empty);
  const [refreshing, setRefreshing] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lastSync, setLastSync] = useState(0);
  const [error, setError] = useState('');
  const [startupError, setStartupError] = useState('');
  const [startupMessage, setStartupMessage] = useState('Loading your account...');
  const [syncReady, setSyncReady] = useState(false);
  const [loading, setLoading] = useState<SyncGroup[]>([]);
  const [loaded, setLoaded] = useState<SyncGroup[]>([]);
  const [groupErrors, setGroupErrors] = useState<Partial<Record<SyncGroup, string>>>({});
  const activeGroups = useRef(new Set<SyncGroup>());
  const sync = useRef<PortalSync | null>(null);
  const mutation = useRef(false);
  const session = useRef(0);
  const storageQueue = useRef(Promise.resolve());

  const saveTokens = useCallback((tokens: Tokens | null) => {
    const write = () => tokens ? SecureStore.setItemAsync('portal.tokens', JSON.stringify(tokens)) : SecureStore.deleteItemAsync('portal.tokens');
    storageQueue.current = storageQueue.current.catch(() => {}).then(write);
    return storageQueue.current;
  }, []);
  const makeClient = useCallback((url: string) => new ApiClient(url, saveTokens, () => {
    session.current++;
    setUser(null); setData(empty); setLastSync(0);
    setError('Your session expired. Please sign in again.');
  }), [saveTokens]);

  const restore = useCallback(async () => {
    setBooting(true); setStartupError(''); setStartupMessage('Loading your account...');
    try {
      const [url, saved] = await Promise.all([SecureStore.getItemAsync('portal.server'), SecureStore.getItemAsync('portal.tokens')]);
      setError('');
      const normalized = normalizeServer(releaseApiLocked ? defaultServer : (url || defaultServer));
      const savedServerMatches = !releaseApiLocked || serverMatches(url, normalized);
      setServer(normalized);
      if (saved && savedServerMatches) {
        const api = makeClient(normalized);
        const tokens = JSON.parse(saved) as Tokens;
        if (!tokens.access || !tokens.refresh) throw new Error('Please sign in again.');
        api.setTokens(tokens);
        setStartupMessage('Connecting to CityFavor...');
        const profile = await api.request<User>('profile/');
        setClient(api); setUser(profile);
      }
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Unable to restore your session.';
      if (caught instanceof ApiError && [400, 401, 403].includes(caught.status)) setError(message);
      else setStartupError(message);
    }
    finally { setBooting(false); }
  }, [makeClient]);
  useEffect(() => {
    const task = setTimeout(() => { void restore(); }, 0);
    return () => clearTimeout(task);
  }, [restore]);

  const login = async (url: string, username: string, password: string) => {
    const normalized = loginServer(url, defaultServer, releaseApiLocked);
    const api = makeClient(normalized);
    // Bind saved tokens to their server before storing a successful login.
    await saveTokens(null);
    await SecureStore.setItemAsync('portal.server', normalized);
    const profile = await api.login(username.trim(), password);
    session.current++;
    setServer(normalized); setClient(api); setUser(profile); setError('');
    activeGroups.current.clear(); setLoaded([]); setLoading([]); setGroupErrors({}); setData(empty); setLastSync(0);
  };
  const logout = async () => {
    session.current++;
    client?.setTokens(null);
    setUser(null); setClient(null); setData(empty); setLastSync(0); setError('');
    sync.current?.stop(); sync.current = null; activeGroups.current.clear(); setLoaded([]); setLoading([]); setGroupErrors({}); setSyncReady(false);
    await saveTokens(null);
  };
  const refresh = useCallback(async (): Promise<Snapshot> => {
    if (!sync.current) throw new ApiError('Please sign in.', 401);
    setRefreshing(true);
    try { return await sync.current.refresh(true, [...activeGroups.current]); }
    finally { setRefreshing(false); }
  }, []);
  const loadGroups = useCallback((groups: SyncGroup[]): Promise<Snapshot> => {
    if (!sync.current) return Promise.reject(new ApiError('Please wait for the portal to connect.'));
    groups.forEach((group) => activeGroups.current.add(group));
    return sync.current.refresh(false, groups);
  }, []);
  useEffect(() => {
    if (!client || !user) return;
    const version = session.current;
    const engine = new PortalSync(client, (state) => {
      if (version !== session.current) return;
      setSyncReady(true); setData(state.data); setLastSync(state.lastSync);
      setError(state.error); setSyncing(state.loading.length > 0); setLoading(state.loading); setLoaded(state.loaded); setGroupErrors(state.groupErrors);
    }, Date.now, user.role);
    sync.current = engine; engine.start();
    const update = (force = false) => {
      if (AppState.currentState === 'active') void engine.refresh(force, [...activeGroups.current]).catch(() => {});
    };
    update();
    const timer = setInterval(update, REFRESH_INTERVAL_MS);
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') update(true); });
    return () => {
      clearInterval(timer); subscription.remove(); engine.stop();
      if (sync.current === engine) { sync.current = null; setSyncReady(false); }
    };
  }, [client, user]);
  const perform = async (required: SyncGroup[], operation: (snapshot: Snapshot) => Promise<void>) => {
    if (mutation.current) throw new Error('Please wait for the current request.');
    const engine = sync.current;
    if (!engine) throw new ApiError('Please sign in.', 401);
    mutation.current = true; setBusy(true);
    let attempted = false;
    try {
      const snapshot = await engine.refresh(true, required);
      attempted = true;
      await operation(snapshot);
    } finally {
      // Reads may confirm an uncertain write, but writes are never automatically retried.
      if (attempted) void engine.refreshAfterWrite([...new Set([...activeGroups.current, ...required])]).catch(() => {});
      mutation.current = false; setBusy(false);
    }
  };
  const reserve = async (property: Property) => perform(['inventory'], async (snapshot) => {
    const fresh = snapshot.properties.find((item) => item.key === property.key);
    if (!fresh || !user || !canReserve(user.role, fresh)) throw new Error('This lot is no longer available for reservation.');
    await client!.request('reservation-requests/', { method: 'POST', body: JSON.stringify({ lot_id: fresh.reservationId }) });
  });
  const review = async (id: number, action: 'approve' | 'decline') => perform(['inventory', 'reservations'], async (snapshot) => {
    if (!user || !canReview(user.role)) throw new Error('Your role cannot review reservations.');
    const reservation = snapshot.reservations.find((item) => item.id === id);
    if (!reservation || reservation.status !== 'pending') throw new Error('This reservation has already been reviewed.');
    if (action === 'approve' && !['available', 'pending'].includes(reservation.lot.status)) throw new Error('This lot is no longer available for approval.');
    await client!.request(`reservation-requests/${id}/${action}/`, { method: 'POST' });
  });
  const updateTripping = async (id: number, action: 'confirm' | 'request_reschedule', details: Record<string, string> = {}) => perform(['trippings', 'notices'], async (snapshot) => {
    if (!user || user.role !== 'client') throw new Error('Only clients can respond to a property tripping proposal.');
    const schedule = snapshot.trippings.find((item) => item.id === id);
    if (!schedule || !['pending_confirmation', 'confirmed'].includes(schedule.status)) throw new Error('This property tripping schedule is no longer awaiting your response.');
    await client!.request(`property-trippings/${id}/`, { method: 'PATCH', body: JSON.stringify({ action, ...details }) });
  });
  return <Context.Provider value={{ user, booting, server, data, refreshing, syncing, busy, lastSync, error, startupError, startupMessage, syncReady, loading, loaded, groupErrors, login, logout, restore, dismissStartupError: () => setStartupError(''), refresh, loadGroups, reserve, review, updateTripping }}>{children}</Context.Provider>;
}
export function usePortal() {
  const value = useContext(Context);
  if (!value) throw new Error('PortalProvider is missing.');
  return value;
}
