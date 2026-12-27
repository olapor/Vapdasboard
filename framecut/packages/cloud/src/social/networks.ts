import type { AppCredentials, SocialConfig } from '../config';
import type { NetworkId, SocialNetwork } from './network';
import { createTikTok } from './tiktok';
import { createYouTube } from './youtube';

export interface NetworkContext {
  app: AppCredentials;
  fetch: typeof fetch;
  now: () => number;
  /** Cambia el servidor en las pruebas. */
  at: (origin: string, path: string) => URL;
}

/** `undefined` si el propietario no ha puesto las claves de esa red. */
export function createNetwork(
  id: NetworkId,
  config: SocialConfig,
  fetcher: typeof fetch = fetch,
  now: () => number = Date.now,
): SocialNetwork | undefined {
  const app = config[id];
  if (!app) return undefined;
  const at = (origin: string, path: string) => new URL(path, config.testUrl ?? origin);
  const context = { app, fetch: fetcher, now, at };
  return id === 'youtube' ? createYouTube(context) : createTikTok(context);
}
