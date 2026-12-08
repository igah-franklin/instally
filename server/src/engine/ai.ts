import { config } from '../config.js';
import { q } from '../db/index.js';
import type { ContactRow } from './types.js';

/** Generate a reply with Claude using the recent conversation as context. */
export async function aiReply(contact: ContactRow, instructions: string): Promise<string> {
  if (!config.anthropic.apiKey) throw new Error('ANTHROPIC_API_KEY is not set');

  const history = await q<{ direction: string; text: string | null }>(
    `select direction, text from messages where contact_id = $1 and text is not null
     order by created_at desc limit 20`,
    [contact.id],
  );

  // Claude expects alternating turns starting with the user; merge consecutive same-role messages.
  const turns: { role: 'user' | 'assistant'; content: string }[] = [];
  for (const m of history.reverse()) {
    const role = m.direction === 'in' ? 'user' : 'assistant';
    const last = turns[turns.length - 1];
    if (last?.role === role) last.content += `\n${m.text}`;
    else turns.push({ role, content: m.text! });
  }
  while (turns[0]?.role === 'assistant') turns.shift();
  if (!turns.length) turns.push({ role: 'user', content: 'Hi' });
  if (turns[turns.length - 1].role === 'assistant') turns.push({ role: 'user', content: '(continue)' });

  const system = [
    instructions,
    `You are replying inside a direct-message chat. Keep replies short and conversational (under 600 characters), plain text, no markdown.`,
    contact.name ? `The person's name is ${contact.name}.` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': config.anthropic.apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({ model: config.anthropic.model, max_tokens: 400, system, messages: turns }),
  });
  const json: any = await res.json();
  if (!res.ok) throw new Error(`Claude: ${json.error?.message ?? res.status}`);
  return (json.content ?? [])
    .filter((b: any) => b.type === 'text')
    .map((b: any) => b.text)
    .join('')
    .trim();
}
