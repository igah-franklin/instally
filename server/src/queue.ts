import { Queue } from 'bullmq';
import { config } from './config.js';

export const QUEUE_NAME = 'pingwell';
export const connection = { url: config.redisUrl, maxRetriesPerRequest: null } as const;

export const queue = new Queue(QUEUE_NAME, { connection });

export type JobData =
  | { kind: 'resume'; runId: string; nodeId: string }
  | { kind: 'inbound'; event: any }
  | { kind: 'broadcast'; broadcastId: string }
  | { kind: 'broadcast-send'; broadcastId: string; contactId: string };

export async function enqueue(data: JobData, opts: { delayMs?: number; jobId?: string } = {}) {
  await queue.add(data.kind, data, {
    delay: opts.delayMs,
    jobId: opts.jobId,
    attempts: data.kind === 'inbound' ? 3 : 1,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: 1000,
    removeOnFail: 5000,
  });
}
