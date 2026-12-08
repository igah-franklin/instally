import { config } from '../config.js';
import type { OutMessage, SendTarget } from '../engine/types.js';
import { sendMeta } from './meta.js';
import { sendTelegram } from './telegram.js';

/** Single entry point for outgoing messages on any channel. */
export async function sendToChannel(target: SendTarget, msg: OutMessage): Promise<{ id?: string }> {
  // The sandbox channel is the in-dashboard test chat: nothing leaves the server.
  if (target.channel.type === 'sandbox') return {};
  if (config.dryRun) {
    const to = target.commentId ? `comment ${target.commentId} (private reply)` : target.externalId;
    console.log(`[dry-run] ${target.channel.type} → ${to}${target.messageTag ? ` [${target.messageTag}]` : ''}:`, JSON.stringify(msg));
    return {};
  }
  switch (target.channel.type) {
    case 'telegram':
      return sendTelegram(target, msg);
    case 'messenger':
    case 'instagram':
      return sendMeta(target, msg);
  }
}
