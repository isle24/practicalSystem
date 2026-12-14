export const START = 'start';
export const END = 'end';
export const MAX_STEPS = 100;

const terminalSize = { width: 132, height: 56 };
const stepSize = { width: 220, height: 142 };
let nextStepId = 0;

export function nodeSize(node) {
  return node.id === START || node.id === END ? terminalSize : stepSize;
}

function readPosition(value) {
  return Number.isFinite(value?.x) && Number.isFinite(value?.y) ? { x: value.x, y: value.y } : null;
}

export function makeStep(value = {}, id = `workflow-node-${++nextStepId}`) {
  const kind = value.kind || 'review';
  return {
    id,
    name: value.name ?? (kind === 'cc' ? '自动抄送' : '人工审批'),
    kind,
    mode: value.mode || 'any',
    signature_required: Boolean(value.signature_required),
    selector: {
      type: value.selector?.type || 'accounts',
      account_ids: (value.selector?.account_ids || []).map(Number),
      role_id: Number(value.selector?.role_id || 0),
      department: value.selector?.department || 'entity',
      dep_id: Number(value.selector?.dep_id || 0),
    },
    notification: {
      enabled: Boolean(value.notification?.enabled),
      channels: [...(value.notification?.channels || ['internal'])],
      template: value.notification?.template || 'workflow_pending',
    },
    position: readPosition(value.position) || readPosition(value),
  };
}

export function loadWorkflowGraph(steps, layout, stepIds = []) {
  const nodes = [
    { id: START, kind: START, name: '开始', position: readPosition(layout?.start) },
    ...steps.map((step, index) => makeStep(step, stepIds[index])),
    { id: END, kind: END, name: '结束', position: readPosition(layout?.end) },
  ];
  const edges = nodes.slice(1).map((node, index) => ({ from: nodes[index].id, to: node.id }));
  const arranged = arrangeWorkflowNodes(nodes, edges);
  for (const node of nodes) node.position ??= arranged.get(node.id);
  return { nodes, edges };
}

export function arrangeWorkflowNodes(nodes, edges) {
  const byId = new Map(nodes.map(node => [node.id, node]));
  const next = new Map(edges.map(edge => [edge.from, edge.to]));
  const incoming = new Set(edges.map(edge => edge.to));
  const roots = nodes.filter(node => !incoming.has(node.id));
  const positions = new Map();
  roots.forEach((root, row) => {
    let node = root;
    let x = 0;
    while (node) {
      const { width, height } = nodeSize(node);
      positions.set(node.id, { x, y: row * 188 + (stepSize.height - height) / 2 });
      x += width + 76;
      node = byId.get(next.get(node.id));
    }
  });
  return positions;
}

export function connectionIssue(edges, from, to) {
  if (from === to) return '请选择另一个节点的输入端口';
  if (edges.some(edge => edge.from === from && edge.to === to)) return '两个节点已经连接';
  if (edges.some(edge => edge.from === from)) return '该输出端口已有连线，请先移除原连线';
  if (edges.some(edge => edge.to === to)) return '该输入端口已有连线，请先移除原连线';
  const next = new Map(edges.map(edge => [edge.from, edge.to]));
  for (let id = to; id; id = next.get(id)) {
    if (id === from) return '这条连线会形成循环，请检查连接方向';
  }
  return '';
}

export function inspectWorkflowGraph(nodes, edges) {
  const byId = new Map(nodes.map(node => [node.id, node]));
  const next = new Map(edges.map(edge => [edge.from, edge.to]));
  const incoming = new Set(edges.map(edge => edge.to));
  const connected = new Set([START]);
  const orderedSteps = [];
  for (let id = next.get(START); id; id = next.get(id)) {
    connected.add(id);
    if (id !== END) orderedSteps.push(byId.get(id));
  }
  const issues = new Map();
  for (const { id } of nodes) {
    if (id !== START && !incoming.has(id)) issues.set(id, '请连接该节点的输入端口');
    else if (id !== END && !next.has(id)) issues.set(id, '请连接该节点的输出端口');
    else if (!connected.has(id)) issues.set(id, '请将该节点接入开始到结束的路径');
  }
  return { orderedSteps, issues };
}
