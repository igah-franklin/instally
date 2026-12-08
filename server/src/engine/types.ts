export type Button = { id: string; label: string };

export type ConditionData =
  | { kind: 'has_tag'; tag: string }
  | { kind: 'field_equals'; field: string; value: string }
  | { kind: 'field_exists'; field: string }
  | { kind: 'channel_is'; channel: 'telegram' | 'messenger' | 'instagram' | 'sandbox' }
  | { kind: 'follows_account' };

export type Action =
  | { type: 'add_tag'; tag: string }
  | { type: 'remove_tag'; tag: string }
  | { type: 'set_field'; field: string; value: string }
  | { type: 'subscribe' }
  | { type: 'unsubscribe' }
  | { type: 'notify_human' };

export type FlowNode =
  | { id: string; type: 'start'; data: Record<string, never> }
  | { id: string; type: 'message'; data: { text: string; imageUrl?: string; buttons?: Button[] } }
  | { id: string; type: 'delay'; data: { seconds: number } }
  | { id: string; type: 'condition'; data: ConditionData }
  | { id: string; type: 'action'; data: { actions: Action[] } }
  | { id: string; type: 'input'; data: { question: string; field: string; validate?: 'any' | 'email' | 'phone' | 'number'; retry?: string } }
  | { id: string; type: 'ai'; data: { instructions: string; saveTo?: string } };

export type FlowEdge = { id: string; source: string; target: string; sourceHandle?: string | null };
export type FlowGraph = { nodes: (FlowNode & { position?: { x: number; y: number } })[]; edges: FlowEdge[] };

export type ChannelType = 'telegram' | 'messenger' | 'instagram' | 'sandbox';

export type ChannelRow = {
  id: string;
  workspace_id: string;
  type: ChannelType;
  name: string;
  external_id: string;
  credentials: Record<string, any>;
  status: string;
};

export type ContactRow = {
  id: string;
  workspace_id: string;
  channel_id: string;
  external_id: string;
  name: string | null;
  username: string | null;
  avatar_url: string | null;
  tags: string[];
  fields: Record<string, string>;
  subscribed: boolean;
  human_takeover: boolean;
  last_inbound_at: string | null;
};

export type RunRow = {
  id: string;
  workspace_id: string;
  flow_id: string;
  contact_id: string;
  node_id: string | null;
  status: 'running' | 'waiting_button' | 'waiting_input' | 'delayed' | 'done' | 'cancelled';
  context: { commentId?: string; retries?: number };
};

export type OutMessage = { text?: string; imageUrl?: string; buttons?: { label: string; payload: string }[] };

export type SendTarget = {
  channel: ChannelRow;
  externalId: string;
  /** First reply to a comment goes to the comment, not the user id (Meta private replies). */
  commentId?: string;
  /** Meta message tag when sending outside the 24h window. */
  messageTag?: string;
};
