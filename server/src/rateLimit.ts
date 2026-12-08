import type { FastifyInstance, FastifyRequest } from 'fastify';
import rateLimit from '@fastify/rate-limit';
import { redis } from './redis.js';

/**
 * Every client gets a generous global budget; sensitive or costly routes tighten it with `limit()`.
 * Counters live in Redis so the limits hold across API processes.
 */
export async function registerRateLimit(app: FastifyInstance) {
  await app.register(rateLimit, {
    global: true,
    max: 600,
    timeWindow: '1 minute',
    redis,
    nameSpace: 'pingwell:rl:',
    // A Redis hiccup should not take the API down with it.
    skipOnError: true,
    // Meta and Telegram deliver webhooks in bursts from a few IPs; the live stream is one long request.
    allowList: (req) => /^\/(webhooks\/|health\b|api\/events\b)/.test(req.url),
    errorResponseBuilder: (_req, ctx) =>
      Object.assign(new Error(`Too many requests. Try again in ${ctx.after}.`), { statusCode: ctx.statusCode }),
  });
}

/**
 * Route options for a tighter limit. By default it counts per IP; `'email'` counts per IP and the
 * email in the body, so one person mistyping can't lock out everyone behind the same office NAT.
 */
export function limit(max: number, timeWindow: string, by?: 'email') {
  return {
    config: {
      rateLimit: {
        max,
        timeWindow,
        ...(by === 'email' && {
          // The body is only parsed by preHandler.
          hook: 'preHandler' as const,
          keyGenerator: (req: FastifyRequest) => `${req.ip}:${String((req.body as any)?.email ?? '').trim().toLowerCase()}`,
        }),
      },
    },
  };
}
