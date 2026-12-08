import { Worker } from 'bullmq';
import { connection, QUEUE_NAME, type JobData } from './queue.js';
import { one } from './db/index.js';
import { resumeAfterDelay } from './engine/runner.js';
import { handleComment, handleInboundMessage } from './engine/inbound.js';
import { launchBroadcast, sendBroadcastTo } from './engine/broadcast.js';
import type { ChannelRow } from './engine/types.js';

/** Inbound events are normalised in the webhook handler and processed here. */
async function processInbound(event: any) {
  const channel = await one<ChannelRow>('select * from channels where id = $1 and status = $2', [event.channelId, 'active']);
  if (!channel) return;
  if (event.kind === 'comment') return handleComment(channel, event);
  return handleInboundMessage(channel, event);
}

export function startWorker() {
  const worker = new Worker<JobData>(
    QUEUE_NAME,
    async (job) => {
      const d = job.data;
      switch (d.kind) {
        case 'inbound':
          return processInbound(d.event);
        case 'resume':
          return resumeAfterDelay(d.runId, d.nodeId);
        case 'broadcast':
          return launchBroadcast(d.broadcastId);
        case 'broadcast-send':
          return sendBroadcastTo(d.broadcastId, d.contactId);
      }
    },
    {
      connection,
      concurrency: 8,
      // Stay well under Meta/Telegram send limits (Telegram: ~30 msg/s per bot).
      limiter: { max: 20, duration: 1000 },
    },
  );
  worker.on('failed', (job, err) => console.error(`Job ${job?.name} failed:`, err.message));
  return worker;
}

// `npm run worker` runs this file directly.
if (process.argv[1]?.endsWith('worker.js') || process.argv[1]?.endsWith('worker.ts')) {
  startWorker();
  console.log('Pingwell worker running');
}
