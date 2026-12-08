import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  MiniMap,
  addEdge,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { api, type Channel } from '../lib/api';
import { KIND_META, defaultData, newId, nodeTypes, type NodeKind } from '../components/flowNodes';
import { NodeEditor } from '../components/NodeEditor';
import { TriggerEditor, type Trigger } from '../components/TriggerEditor';
import { TestChat } from '../components/TestChat';
import { LivePing, Switch, useToast } from '../components/ui';

const PALETTE: NodeKind[] = ['message', 'input', 'condition', 'action', 'delay', 'ai'];

/** Handles a node currently exposes; edges from handles that no longer exist are dropped. */
function validHandles(n: Node): string[] {
  const d = n.data as any;
  switch (n.type) {
    case 'message':
      return d.buttons?.length ? d.buttons.map((b: any) => `btn:${b.id}`) : ['next'];
    case 'condition':
      return ['true', 'false'];
    default:
      return ['next'];
  }
}

function Builder() {
  const { id } = useParams();
  const toast = useToast();
  const rf = useReactFlow();
  const [name, setName] = useState('');
  const [active, setActive] = useState(false);
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [triggers, setTriggers] = useState<Trigger[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<'step' | 'triggers'>('triggers');
  const [savedSnap, setSavedSnap] = useState<string | null>(null);
  const markSaved = useRef(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [aiConfigured, setAiConfigured] = useState(true);

  useEffect(() => {
    Promise.all([api(`/api/flows/${id}`), api('/api/channels'), api('/api/config')]).then(([flow, chs, cfg]) => {
      setName(flow.name);
      setActive(flow.active);
      setNodes(
        flow.graph.nodes.map((n: any, i: number) => ({
          ...n,
          position: n.position ?? { x: 80 + i * 300, y: 160 },
          deletable: n.type !== 'start',
        })),
      );
      setEdges(flow.graph.edges.map((e: any) => ({ ...e, sourceHandle: e.sourceHandle ?? 'next' })));
      setTriggers(flow.triggers);
      setChannels(chs);
      setAiConfigured(cfg.aiConfigured);
      markSaved.current = true;
      // Open at a readable zoom; flows wider than the canvas start from the left, where they begin.
      setTimeout(() => {
        const el = document.querySelector('.canvas') as HTMLElement | null;
        const ns = rf.getNodes();
        if (!el || !ns.length) return;
        const b = rf.getNodesBounds(ns);
        const W = el.clientWidth;
        const H = el.clientHeight;
        const zoom = Math.min(1, Math.max(0.75, Math.min((W - 80) / b.width, (H - 80) / b.height)));
        const x = b.width * zoom <= W - 80 ? (W - b.width * zoom) / 2 - b.x * zoom : 40 - b.x * zoom;
        const y = (H - b.height * zoom) / 2 - b.y * zoom;
        rf.setViewport({ x, y, zoom });
      }, 120);
    });
  }, [id]);

  // Compare the meaningful content (not selection or measured sizes) with the last saved version.
  const snapshot = useMemo(
    () =>
      JSON.stringify({
        name,
        n: nodes.map((n) => [n.id, n.type, n.data, Math.round(n.position.x), Math.round(n.position.y)]),
        e: edges.map((e) => [e.source, e.target, e.sourceHandle ?? 'next']),
        t: triggers.map(({ type, channel_id, active, config }) => ({ type, channel_id: channel_id ?? null, active, config })),
      }),
    [name, nodes, edges, triggers],
  );
  useEffect(() => {
    if (markSaved.current) {
      markSaved.current = false;
      setSavedSnap(snapshot);
    }
  }, [snapshot]);
  const dirty = savedSnap !== null && snapshot !== savedSnap;

  const save = useCallback(async () => {
    setSaving(true);
    try {
      const graph = {
        nodes: nodes.map((n) => ({ id: n.id, type: n.type, position: n.position, data: n.data })),
        edges: edges.map((e) => ({ id: e.id, source: e.source, target: e.target, sourceHandle: e.sourceHandle ?? 'next' })),
      };
      await api(`/api/flows/${id}`, { method: 'PUT', body: { name, graph } });
      await api(`/api/flows/${id}/triggers`, {
        method: 'PUT',
        body: triggers.map(({ type, channel_id, active, config }) => ({ type, channel_id, active, config })),
      });
      setSavedSnap(snapshot);
    } catch (e: any) {
      toast(e.message, true);
      throw e;
    } finally {
      setSaving(false);
    }
  }, [nodes, edges, triggers, name, id, snapshot]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 's') {
        e.preventDefault();
        save().then(() => toast('Saved')).catch(() => {});
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [save]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const onConnect = useCallback(
    (c: Connection) =>
      setEdges((eds) =>
        // one outgoing connection per output handle
        addEdge(
          { ...c, id: newId('e') },
          eds.filter((e) => !(e.source === c.source && (e.sourceHandle ?? 'next') === (c.sourceHandle ?? 'next'))),
        ),
      ),
    [],
  );

  const addNode = (kind: NodeKind) => {
    const center = rf.screenToFlowPosition({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
    const node: Node = { id: newId('n'), type: kind, position: { x: center.x - 120 + Math.random() * 40, y: center.y - 60 + Math.random() * 40 }, data: defaultData(kind) };
    // Auto-connect from the selected step's free "next" output for quicker building.
    const from = nodes.find((n) => n.id === selected);
    if (from && validHandles(from).includes('next') && !edges.some((e) => e.source === from.id && (e.sourceHandle ?? 'next') === 'next')) {
      node.position = { x: from.position.x + 320, y: from.position.y };
      setEdges((eds) => [...eds, { id: newId('e'), source: from.id, target: node.id, sourceHandle: 'next' }]);
    }
    setNodes((ns) => [...ns.map((n) => ({ ...n, selected: false })), { ...node, selected: true }]);
    setSelected(node.id);
    setTab('step');
  };

  const updateNode = (nodeId: string, data: any) => {
    setNodes((ns) => ns.map((n) => (n.id === nodeId ? { ...n, data } : n)));
    const node = nodes.find((n) => n.id === nodeId);
    if (node) {
      const handles = validHandles({ ...node, data });
      setEdges((eds) => eds.filter((e) => e.source !== nodeId || handles.includes(e.sourceHandle ?? 'next')));
    }
  };

  const deleteNode = (nodeId: string) => {
    setNodes((ns) => ns.filter((n) => n.id !== nodeId));
    setEdges((eds) => eds.filter((e) => e.source !== nodeId && e.target !== nodeId));
    setSelected(null);
    setTab('triggers');
  };

  const selectedNode = useMemo(() => nodes.find((n) => n.id === selected), [nodes, selected]);

  const toggleActive = async (v: boolean) => {
    if (v && dirty) await save();
    setActive(v);
    await api(`/api/flows/${id}`, { method: 'PUT', body: { active: v } });
    toast(v ? (triggers.length ? 'Flow is live' : 'Flow is live — add a trigger so contacts can enter it') : 'Flow paused');
  };

  return (
    <div className="builder">
      <div className="builder-head">
        <Link to="/flows" className="btn btn-ghost btn-sm">
          ← Flows
        </Link>
        <input className="title" value={name} onChange={(e) => setName(e.target.value)} aria-label="Flow name" />
        <span className="small faint">{saving ? 'Saving…' : dirty ? 'Unsaved changes' : 'All changes saved'}</span>
        <div className="spacer" />
        <label className="row small" style={{ margin: 0, color: active ? 'var(--ok)' : 'var(--muted)' }}>
          <Switch checked={active} onChange={toggleActive} />
          <LivePing live={active} />
          {active ? 'Live' : 'Off'}
        </label>
        <button className={testing ? 'btn-ghost' : ''} onClick={() => setTesting((t) => !t)}>
          {testing ? 'Hide test chat' : 'Test'}
        </button>
        <button className="btn-primary" disabled={!dirty || saving} onClick={() => save().then(() => toast('Saved')).catch(() => {})}>
          Save
        </button>
      </div>

      <div className="builder-body">
        <div className="palette">
          <div className="eyebrow" style={{ margin: '4px 4px 8px' }}>
            Add step
          </div>
          {PALETTE.map((k) => (
            <button key={k} onClick={() => addNode(k)} title={KIND_META[k].hint}>
              <span className="sw" style={{ background: KIND_META[k].color }} />
              {KIND_META[k].label}
            </button>
          ))}
          <div className="small faint" style={{ margin: '14px 4px 0', lineHeight: 1.6 }}>
            Drag from a step's right edge to the next step. Select a step and press Backspace to delete it.
          </div>
        </div>

        <div className="canvas">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onNodeClick={(_, n) => {
              setSelected(n.id);
              setTab('step');
            }}
            onPaneClick={() => setSelected(null)}
            onNodesDelete={(del) => del.some((n) => n.id === selected) && (setSelected(null), setTab('triggers'))}
            defaultEdgeOptions={{ type: 'smoothstep' }}
            colorMode="dark"
            minZoom={0.2}
            proOptions={{ hideAttribution: true }}
          >
            <Background gap={24} color="var(--line)" />
            <Controls showInteractive={false} />
            <MiniMap pannable zoomable nodeColor="var(--surface-3)" maskColor="rgba(0,0,0,.5)" />
          </ReactFlow>
          {testing && id && <TestChat flowId={id} beforeRun={async () => (dirty ? save() : undefined)} onClose={() => setTesting(false)} />}
        </div>

        <div className="inspector">
          <div className="tabs">
            <button className={tab === 'triggers' ? 'on' : ''} onClick={() => setTab('triggers')}>
              Triggers {triggers.length ? `(${triggers.length})` : ''}
            </button>
            <button className={tab === 'step' ? 'on' : ''} onClick={() => setTab('step')}>
              Step
            </button>
          </div>
          <div className="body">
            {tab === 'triggers' && <TriggerEditor triggers={triggers} onChange={setTriggers} channels={channels} />}
            {tab === 'step' &&
              (selectedNode ? (
                <NodeEditor
                  key={selectedNode.id}
                  kind={selectedNode.type as NodeKind}
                  data={selectedNode.data}
                  onChange={(d) => updateNode(selectedNode.id, d)}
                  onDelete={() => deleteNode(selectedNode.id)}
                  aiConfigured={aiConfigured}
                />
              ) : (
                <p className="muted">Select a step on the canvas to edit it, or add one from the left.</p>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function FlowBuilder() {
  return (
    <ReactFlowProvider>
      <Builder />
    </ReactFlowProvider>
  );
}
