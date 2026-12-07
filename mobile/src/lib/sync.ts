import type { ApiClient } from './client';
import { buildProperties } from './properties';
import type { Blueprint, Notice, PropertyTripping, Reservation, Snapshot, Role } from './types';

export type SyncGroup = 'inventory' | 'reservations' | 'notices' | 'trippings';
export type SyncState = { data: Snapshot; lastSync: number; error: string; refreshing: boolean; loading: SyncGroup[]; loaded: SyncGroup[]; groupErrors: Partial<Record<SyncGroup, string>> };
const groups: SyncGroup[] = ['inventory', 'reservations', 'notices', 'trippings'];
export const REFRESH_INTERVAL_MS = 45000;

// One flight and retry clock per group. Secondary data never gates property publication.
export class PortalSync {
  private data: Snapshot = { properties: [], reservations: [], notices: [], trippings: [] };
  private lastSync = 0;
  private loaded = new Set<SyncGroup>();
  private stopped = false;
  private flights: Partial<Record<SyncGroup, Promise<void>>> = {};
  private errors: Partial<Record<SyncGroup, string>> = {};
  private failures = { inventory: 0, reservations: 0, notices: 0, trippings: 0 };
  private due = { inventory: 0, reservations: 0, notices: 0, trippings: 0 };
  private revision = { inventory: 0, reservations: 0, notices: 0, trippings: 0 };
  private followups: Partial<Record<SyncGroup, Promise<void>>> = {};
  constructor(private api: Pick<ApiClient, 'request'>, private changed: (state: SyncState) => void, private now = Date.now, private role: Role = 'client') {}
  start() { this.publish(); }
  stop() { this.stopped = true; }
  private publish() {
    if (!this.stopped) this.changed({ data: this.data, lastSync: this.lastSync,
      error: groups.map((group) => this.errors[group]).filter(Boolean).join(' '),
      refreshing: !!this.flights.inventory, loading: groups.filter((group) => !!this.flights[group]), loaded: [...this.loaded], groupErrors: { ...this.errors } });
  }
  private load(group: SyncGroup): Promise<void> {
    if (this.flights[group]) return this.flights[group]!;
    const revision = this.revision[group];
    const started = this.now();
    const pending = (async () => {
      if (group === 'inventory') {
        // Nested lots carry their real Blueprint foreign key; standalone inventory is not fetched.
        const blueprints = await this.api.request<Blueprint[]>('blueprints/');
        if (!this.stopped && revision === this.revision[group]) {
          this.data = { ...this.data, blueprints: blueprints.filter((blueprint) => blueprint.status === 'published'), properties: buildProperties(blueprints, this.role) };
          this.lastSync = this.now();
        }
      } else if (group === 'reservations') {
        const reservations = await this.api.request<Reservation[]>('reservation-requests/');
        if (!this.stopped && revision === this.revision[group]) this.data = { ...this.data, reservations };
      } else if (group === 'notices') {
        const notices = await this.api.request<Notice[]>('notifications/');
        if (!this.stopped && revision === this.revision[group]) this.data = { ...this.data, notices };
      } else {
        const trippings = await this.api.request<PropertyTripping[]>('property-trippings/');
        if (!this.stopped && revision === this.revision[group]) this.data = { ...this.data, trippings };
      }
    })().then(() => {
      if (revision !== this.revision[group]) return;
      this.loaded.add(group); delete this.errors[group]; this.failures[group] = 0;
      this.due[group] = started + REFRESH_INTERVAL_MS;
    }).catch((error: unknown) => {
      if (revision !== this.revision[group]) throw error;
      this.failures[group]++;
      this.due[group] = this.now() + Math.min(120000, 30000 * 2 ** Math.min(this.failures[group] - 1, 2));
      this.errors[group] = `${group === 'inventory' ? 'Lot data' : group === 'reservations' ? 'Reservations' : group === 'notices' ? 'Notifications' : 'Property trippings'} could not refresh. ${error instanceof Error ? error.message : 'Check your connection.'}`;
      throw error;
    }).finally(() => { delete this.flights[group]; this.publish(); });
    this.flights[group] = pending;
    this.publish();
    return pending;
  }
  async refreshAfterWrite(requested: SyncGroup[] = groups): Promise<void> {
    // Responses started before a write cannot confirm its outcome.
    const pending = requested.map((group) => {
      this.revision[group]++;
      this.due[group] = 0;
      if (group === 'inventory') this.errors[group] = 'Lot data is awaiting server confirmation.';
      if (this.followups[group]) return this.followups[group]!;
      const previous = this.flights[group];
      const followup = (async () => {
        if (previous) await previous.catch(() => {});
        while (!this.stopped) {
          const revision = this.revision[group];
          try { await this.load(group); }
          catch (error) { if (revision === this.revision[group]) throw error; }
          if (revision === this.revision[group]) break;
        }
      })().finally(() => { delete this.followups[group]; });
      this.followups[group] = followup;
      return followup;
    });
    this.publish();
    const results = await Promise.allSettled(pending);
    const failed = results.find((result) => result.status === 'rejected');
    if (failed?.status === 'rejected') throw failed.reason;
  }
  async refresh(force = true, requested: SyncGroup[] = groups): Promise<Snapshot> {
    if (this.stopped) throw new Error('Session changed.');
    const results = await Promise.allSettled(requested.map((group) =>
      this.followups[group] || this.flights[group] || (force || this.now() >= this.due[group] ? this.load(group) : Promise.resolve())));
    if (this.stopped) throw new Error('Session changed.');
    const failed = results.find((result) => result.status === 'rejected');
    if (failed?.status === 'rejected') throw failed.reason;
    return this.data;
  }
}

