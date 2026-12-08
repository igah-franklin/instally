import { Redis } from 'ioredis';
import { config } from './config.js';

export const redis = new Redis(config.redisUrl, { maxRetriesPerRequest: null });

const CHANNEL = 'pingwell:events';

export type LiveEvent =
  | { type: 'message'; contactId: string; message: any }
  | { type: 'contact'; contact: any };

/** Fan out a live update to every dashboard tab of a workspace (works across processes). */
export async function publish(workspaceId: string, event: LiveEvent) {
  await redis.publish(CHANNEL, JSON.stringify({ workspaceId, event }));
}

type Listener = (event: LiveEvent) => void;
const listeners = new Map<string, Set<Listener>>();
let subscriber: Redis | null = null;

export function subscribe(workspaceId: string, fn: Listener): () => void {
  if (!subscriber) {
    subscriber = new Redis(config.redisUrl, { maxRetriesPerRequest: null });
    subscriber.subscribe(CHANNEL);
    subscriber.on('message', (_ch: string, raw: string) => {
      try {
        const { workspaceId: ws, event } = JSON.parse(raw);
        listeners.get(ws)?.forEach((l) => l(event));
      } catch {}
    });
  }
  if (!listeners.has(workspaceId)) listeners.set(workspaceId, new Set());
  listeners.get(workspaceId)!.add(fn);
  return () => listeners.get(workspaceId)?.delete(fn);
}
