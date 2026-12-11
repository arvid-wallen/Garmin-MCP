import { createHash } from 'node:crypto';

import type { GarminSettings } from '../config.js';
import { GarminClient, type FetchLike } from './client.js';

const DEFAULT_MAX_CLIENTS = 200;

/**
 * One GarminClient per Personal API key, so each person's bearer token is
 * cached and reused for that person only. Keyed by a hash of the key, never
 * the key itself. Least recently used clients are dropped beyond the cap.
 */
export class GarminClientPool {
  private readonly clients = new Map<string, GarminClient>();

  constructor(
    private readonly settings: GarminSettings,
    private readonly fetchImpl?: FetchLike,
    private readonly maxClients = DEFAULT_MAX_CLIENTS,
  ) {}

  get(apiKey: string): GarminClient {
    const id = createHash('sha256').update(apiKey).digest('hex');
    let client = this.clients.get(id);
    if (client) {
      this.clients.delete(id);
    } else {
      client = new GarminClient({ ...this.settings, apiKey }, this.fetchImpl);
      while (this.clients.size >= this.maxClients) this.clients.delete(this.clients.keys().next().value!);
    }
    this.clients.set(id, client);
    return client;
  }

  get size(): number {
    return this.clients.size;
  }
}
