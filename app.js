import { compactMemories, countClusters, findConflicts, retrieveMemories, validateMemoryGraph } from "./memory-engine.js";

const STORAGE_KEY = "mnemo-agent-memory-graph-v1";
const agents = [
  { name: "Product", color: "#8b80ff", initials: "P", role: "Product strategy" },
  { name: "Research", color: "#4bd5b5", initials: "R", role: "User research" },
  { name: "Engineering", color: "#ffad70", initials: "E", role: "Technical design" },
];
const now = Date.now();
const hoursAgo = (hours) => new Date(now - hours * 60 * 60 * 1000).toISOString();

const seed = {
  memories: [
    { id: "m1", title: "Start onboarding with one clear action", content: "New users should reach their first useful result before seeing advanced configuration. A guided first task reduces setup anxiety.", topic: "Onboarding", agent: "Product", stance: "Prioritize a guided first task", confidence: 0.91, updatedAt: hoursAgo(1), tags: ["activation", "first-run"], sources: ["Product"] },
    { id: "m2", title: "Users need a safe sandbox before connecting data", content: "Interviews show teams hesitate to connect production sources without a preview environment and sample data.", topic: "Onboarding", agent: "Research", stance: "Offer a sandbox before connecting production data", confidence: 0.86, updatedAt: hoursAgo(3), tags: ["trust", "research"], sources: ["Research"] },
    { id: "m3", title: "Keep memory provenance visible", content: "Every retained fact needs an originating agent and timestamp so other agents can judge freshness and trace a claim back to its source.", topic: "Memory provenance", agent: "Engineering", stance: "Preserve source and timestamp", confidence: 0.96, updatedAt: hoursAgo(5), tags: ["traceability", "architecture"], sources: ["Engineering"] },
    { id: "m4", title: "Summaries should keep unresolved decisions", content: "Long-context summaries must retain open questions and disagreements, not just settled conclusions, or downstream agents mistake guesses for decisions.", topic: "Context compression", agent: "Research", stance: "Retain uncertainty and disagreements", confidence: 0.94, updatedAt: hoursAgo(7), tags: ["summarization", "uncertainty"], sources: ["Research"] },
    { id: "m5", title: "Use recency decay for volatile facts", content: "Implementation details and rollout status become stale quickly. Retrieval should reduce their weight over time while stable product principles remain useful.", topic: "Retrieval", agent: "Engineering", stance: "Decay volatile facts by age", confidence: 0.89, updatedAt: hoursAgo(10), tags: ["ranking", "freshness"], sources: ["Engineering"] },
    { id: "m6", title: "Avoid asking users to define an agent workflow", content: "The product should infer a starting workflow from a team's goal and offer edits, rather than asking for a blank-page configuration.", topic: "Onboarding", agent: "Product", stance: "Infer a workflow from the team goal", confidence: 0.82, updatedAt: hoursAgo(14), tags: ["activation", "setup"], sources: ["Product"] },
    { id: "m7", title: "Duplicate memories waste context budget", content: "The same conclusion is often repeated by agents with slightly different wording. Merge semantically similar notes but keep the full source list.", topic: "Memory optimization", agent: "Engineering", stance: "Merge duplicates and preserve provenance", confidence: 0.93, updatedAt: hoursAgo(19), tags: ["deduplication", "context"], sources: ["Engineering"] },
    { id: "m8", title: "Keep recent decisions near the top", content: "Agents should retrieve high-confidence recent decisions first, while still surfacing older foundational knowledge when it directly matches the task.", topic: "Retrieval", agent: "Product", stance: "Balance relevance, confidence, and freshness", confidence: 0.84, updatedAt: hoursAgo(24), tags: ["ranking", "decisions"], sources: ["Product"] },
    { id: "m9", title: "The first session should ask for configuration", content: "Teams value control over automation and prefer choosing integrations and agent roles before the system proposes a workflow.", topic: "Onboarding", agent: "Research", stance: "Ask teams to configure before proposing a workflow", confidence: 0.77, updatedAt: hoursAgo(31), tags: ["research", "setup"], sources: ["Research"] },
    { id: "m10", title: "Turn repeated facts into linked concepts", content: "A graph lets retrieval traverse related memories and surface context that keyword matching alone would miss.", topic: "Knowledge graph", agent: "Engineering", stance: "Connect related concepts", confidence: 0.9, updatedAt: hoursAgo(43), tags: ["relationships", "retrieval"], sources: ["Engineering"] },
    { id: "m11", title: "Preserve decision history when beliefs change", content: "When a recommendation changes, keep the earlier position as superseded and record why the team changed direction.", topic: "Memory provenance", agent: "Product", stance: "Keep superseded decisions with rationale", confidence: 0.88, updatedAt: hoursAgo(51), tags: ["decisions", "history"], sources: ["Product"] },
    { id: "m12", title: "A successful demo needs realistic sample data", content: "Use realistic but synthetic examples to show value before a team grants access to sensitive production information.", topic: "Trust and privacy", agent: "Research", stance: "Use synthetic data for demos", confidence: 0.85, updatedAt: hoursAgo(63), tags: ["privacy", "trust"], sources: ["Research"] },
  ],
  links: [
    { source: "m1", target: "m2", relation: "informs" }, { source: "m1", target: "m6", relation: "related" },
    { source: "m2", target: "m12", relation: "supports" }, { source: "m3", target: "m11", relation: "related" },
    { source: "m3", target: "m7", relation: "supports" }, { source: "m4", target: "m5", relation: "informs" },
    { source: "m5", target: "m8", relation: "related" }, { source: "m7", target: "m10", relation: "supports" },
    { source: "m8", target: "m10", relation: "related" }, { source: "m1", target: "m9", relation: "conflicts" },
    { source: "m6", target: "m9", relation: "conflicts" }, { source: "m2", target: "m6", relation: "informs" },
    { source: "m4", target: "m7", relation: "informs" },
  ],
};

let state = loadState();
let activeAgent = null;
let selectedId = null;
let query = "";
let showAll = false;
let toastTimer;
const svg = document.querySelector("#graph-svg");
const nodePositions = new Map();

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved) return validateMemoryGraph(saved);
  } catch (error) {
    console.warn("Could not load saved memories; using the sample graph.", error);
  }
  return structuredClone(seed);
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    document.querySelector(".sync-status").innerHTML = '<span class="status-dot"></span> All changes saved';
  } catch (error) {
    document.querySelector(".sync-status").innerHTML = '<span class="status-dot status-error"></span> Could not save locally';
    showToast("Browser storage is full; export your graph before continuing.");
    console.error("Could not save the memory graph.", error);
  }
}

function agentMeta(name) {
  return agents.find((agent) => agent.name === name) ?? { name, initials: name?.[0]?.toUpperCase() ?? "?", color: "#a6afbe", role: "Collaborator" };
}

function escapeHtml(text) {
  return String(text ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}

function renderAgents() {
  document.querySelector("#agent-list").innerHTML = agents.map((agent) => {
    const count = state.memories.filter((memory) => memory.agent === agent.name || memory.sources?.includes(agent.name)).length;
    return `<button class="agent-item ${activeAgent === agent.name ? "selected" : ""}" data-agent="${escapeHtml(agent.name)}"><span class="agent-avatar" style="--agent-color:${agent.color}">${agent.initials}</span><span>${agent.name}</span><span class="agent-memory-count">${count}</span></button>`;
  }).join("");
  document.querySelectorAll(".agent-item").forEach((button) => button.addEventListener("click", () => {
    activeAgent = activeAgent === button.dataset.agent ? null : button.dataset.agent;
    render();
  }));
}

function visibleMemories() {
  let memories = state.memories;
  if (activeAgent) memories = memories.filter((memory) => memory.agent === activeAgent || memory.sources?.includes(activeAgent));
  if (query) {
    const matchingIds = new Set(retrieveMemories(state.memories, query, { limit: state.memories.length }).map(({ memory }) => memory.id));
    memories = memories.filter((memory) => matchingIds.has(memory.id));
  }
  return memories;
}

function renderMetrics() {
  const conflicts = findConflicts(state.memories);
  const compactedCount = state.memories.reduce((sum, memory) => sum + Math.max(0, (memory.mergedIds?.length ?? 1) - 1), 0);
  document.querySelector("#metric-total").textContent = state.memories.length;
  document.querySelector("#metric-clusters").textContent = countClusters(state.memories, state.links);
  document.querySelector("#metric-conflicts").textContent = conflicts.length;
  document.querySelector("#metric-saved").textContent = compactedCount ? `${compactedCount}×` : "0%";
  document.querySelector("#new-count").textContent = state.memories.filter((memory) => Date.now() - new Date(memory.updatedAt).getTime() < 7 * 24 * 60 * 60 * 1000).length;
  document.querySelector("#nav-count").textContent = state.memories.length;
}

function relatedLinks(memories) {
  const ids = new Set(memories.map((memory) => memory.id));
  return state.links.filter((link) => ids.has(link.source) && ids.has(link.target));
}

function renderGraph() {
  const memories = visibleMemories();
  const width = Math.max(svg.clientWidth || 900, 420);
  const height = Math.max(svg.clientHeight || 430, 300);
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  const radius = Math.min(width * 0.42, height * 0.42);
  memories.forEach((memory, index) => {
    if (!nodePositions.has(memory.id)) {
      const angle = (index / Math.max(memories.length, 1)) * Math.PI * 2 - Math.PI / 2;
      const spread = 0.68 + (index % 3) * 0.08;
      nodePositions.set(memory.id, { x: width / 2 + Math.cos(angle) * radius * spread, y: height / 2 + Math.sin(angle) * radius * spread });
    }
  });
  const links = relatedLinks(memories);
  const edgeMarkup = links.map((link) => {
    const a = nodePositions.get(link.source);
    const b = nodePositions.get(link.target);
    if (!a || !b) return "";
    return `<line class="graph-edge ${link.relation === "conflicts" ? "edge-conflict" : ""}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"><title>${escapeHtml(link.relation)}</title></line>`;
  }).join("");
  const nodes = memories.map((memory) => {
    const point = nodePositions.get(memory.id);
    const meta = agentMeta(memory.agent);
    const matching = query ? retrieveMemories([memory], query).length > 0 : true;
    const isSelected = selectedId === memory.id;
    const radiusSize = isSelected ? 13 : 9 + Math.min(3, (memory.confidence ?? 0.5) * 3);
    return `<g class="graph-node ${matching ? "" : "node-muted"} ${isSelected ? "node-selected" : ""}" data-node="${escapeHtml(memory.id)}" tabindex="0" role="button" aria-label="${escapeHtml(memory.title)}">
      <circle class="node-halo" cx="${point.x}" cy="${point.y}" r="${radiusSize + 9}" fill="${meta.color}" opacity="${isSelected ? 0.15 : 0.06}"></circle>
      <circle class="node-core" cx="${point.x}" cy="${point.y}" r="${radiusSize}" fill="${meta.color}"></circle>
      <text class="node-label" x="${point.x}" y="${point.y + radiusSize + 19}">${escapeHtml(memory.title.length > 26 ? `${memory.title.slice(0, 24)}…` : memory.title)}</text>
    </g>`;
  }).join("");
  svg.innerHTML = `<g class="edge-layer">${edgeMarkup}</g><g class="node-layer">${nodes}</g>`;
  svg.querySelectorAll(".graph-node").forEach((node) => {
    node.addEventListener("click", () => selectMemory(node.dataset.node));
    node.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        selectMemory(node.dataset.node);
      }
    });
    node.addEventListener("pointerdown", (event) => startDrag(event, node.dataset.node));
  });
  document.querySelector("#visible-count").textContent = `${memories.length} of ${state.memories.length} memories · ${links.length} connections`;
}

let draggingId = null;
function startDrag(event, id) {
  if (event.button !== 0) return;
  draggingId = id;
  svg.setPointerCapture(event.pointerId);
  const move = (moveEvent) => {
    if (draggingId !== id) return;
    const bounds = svg.getBoundingClientRect();
    const view = svg.viewBox.baseVal;
    nodePositions.set(id, {
      x: (moveEvent.clientX - bounds.left) * view.width / bounds.width,
      y: (moveEvent.clientY - bounds.top) * view.height / bounds.height,
    });
    renderGraph();
  };
  const end = () => { draggingId = null; svg.removeEventListener("pointermove", move); svg.removeEventListener("pointerup", end); };
  svg.addEventListener("pointermove", move);
  svg.addEventListener("pointerup", end);
}

function selectMemory(id) {
  selectedId = id;
  const memory = state.memories.find((item) => item.id === id);
  renderGraph();
  if (!memory) return;
  renderMemoryDetails(memory);
  document.querySelector("#details-dialog").showModal();
}

function renderMemoryDetails(memory) {
  const meta = agentMeta(memory.agent);
  const updatedAt = new Date(memory.updatedAt);
  document.querySelector("#detail-title").textContent = memory.title;
  document.querySelector("#detail-content").textContent = memory.content;
  document.querySelector("#detail-topic").textContent = memory.topic;
  document.querySelector("#detail-agent").textContent = memory.agent;
  document.querySelector("#detail-confidence").textContent = `${Math.round((memory.confidence ?? 0) * 100)}%`;
  document.querySelector("#detail-updated").textContent = Number.isNaN(updatedAt.getTime()) ? "Unknown" : updatedAt.toLocaleString();
  document.querySelector("#detail-stance").textContent = memory.stance || "No stance recorded";
  document.querySelector("#detail-sources").textContent = (memory.sources?.length ? memory.sources : [memory.agent]).join(", ");
  document.querySelector("#detail-agent").style.color = meta.color;
  document.querySelector("#detail-tags").innerHTML = (memory.tags ?? []).length
    ? memory.tags.map((tag) => `<span class="detail-tag">${escapeHtml(tag)}</span>`).join("")
    : '<span class="detail-empty">No tags</span>';

  const related = state.links
    .filter((link) => link.source === memory.id || link.target === memory.id)
    .map((link) => {
      const id = link.source === memory.id ? link.target : link.source;
      return { memory: state.memories.find((item) => item.id === id), relation: link.relation };
    })
    .filter((item) => item.memory);
  document.querySelector("#detail-relations").innerHTML = related.length
    ? related.map(({ memory: item, relation }) => `<button class="related-memory" data-related-id="${escapeHtml(item.id)}"><span>${escapeHtml(item.title)}</span><small>${escapeHtml(relation)}</small></button>`).join("")
    : '<span class="detail-empty">No linked memories yet</span>';
  document.querySelectorAll(".related-memory").forEach((button) => button.addEventListener("click", () => {
    document.querySelector("#details-dialog").close();
    selectMemory(button.dataset.relatedId);
  }));
}

function renderMemoryList() {
  const memories = [...visibleMemories()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const shown = showAll ? memories : memories.slice(0, 3);
  document.querySelector("#memory-list").innerHTML = shown.length ? shown.map((memory) => {
    const meta = agentMeta(memory.agent);
    return `<button class="memory-row" data-memory="${escapeHtml(memory.id)}"><span class="memory-agent-dot" style="--agent-color:${meta.color}"></span><span class="memory-row-copy"><strong>${escapeHtml(memory.title)}</strong><small>${escapeHtml(memory.topic)} <span>·</span> ${escapeHtml(memory.agent)}</small></span><span class="memory-confidence">${Math.round((memory.confidence ?? 0) * 100)}%</span><span class="row-arrow">↗</span></button>`;
  }).join("") : '<div class="empty-state">No memories match this view. Try another search or agent.</div>';
  document.querySelectorAll(".memory-row").forEach((button) => button.addEventListener("click", () => selectMemory(button.dataset.memory)));
}

function renderInsights() {
  const conflicts = findConflicts(state.memories);
  const conflictTopics = new Set(conflicts.map((conflict) => conflict.topic));
  const insights = [
    { icon: "⇄", kind: "warning", title: `${conflicts.length} stance conflicts across ${conflictTopics.size} topics`, detail: conflicts.length ? "The graph preserves each position instead of silently choosing one." : "No disagreements found in the current graph." },
    { icon: "⌁", kind: "success", title: "Provenance is part of every memory", detail: "Source agent and confidence stay attached as context is merged." },
    { icon: "◌", kind: "neutral", title: "Retrieval balances signal and freshness", detail: "Keyword relevance, confidence, and recency all influence ranking." },
  ];
  document.querySelector("#insights-list").innerHTML = insights.map((insight) => `<div class="insight-row"><span class="insight-icon ${insight.kind}">${insight.icon}</span><span><strong>${escapeHtml(insight.title)}</strong><small>${escapeHtml(insight.detail)}</small></span></div>`).join("");
}

function render() {
  renderAgents();
  renderMetrics();
  renderGraph();
  renderMemoryList();
  renderInsights();
}

function showToast(message) {
  const toast = document.querySelector("#toast");
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 3000);
}

document.querySelector("#search-input").addEventListener("input", (event) => {
  query = event.target.value.trim();
  showAll = Boolean(query);
  render();
});
document.querySelector("#compact-button").addEventListener("click", () => {
  const result = compactMemories(state.memories);
  if (!result.groups.length) {
    showToast("No safe duplicates found. Conflicting memories were preserved.");
    return;
  }
  const removedIds = new Set(result.removedIds);
  const redirects = new Map();
  for (const group of result.groups) {
    for (const duplicate of group.slice(1)) redirects.set(duplicate.id, group[0].id);
  }
  state.memories = result.memories;
  const remappedLinks = state.links.map((link) => ({
    ...link,
    source: redirects.get(link.source) ?? link.source,
    target: redirects.get(link.target) ?? link.target,
  })).filter((link) => link.source !== link.target && !removedIds.has(link.source) && !removedIds.has(link.target));
  state.links = [...new Map(remappedLinks.map((link) => [`${link.source}:${link.target}:${link.relation}`, link])).values()];
  saveState();
  render();
  showToast(`Merged ${result.removedIds.length} duplicate ${result.removedIds.length === 1 ? "memory" : "memories"}; source history preserved.`);
});
document.querySelector("#add-button").addEventListener("click", () => document.querySelector("#memory-dialog").showModal());
document.querySelectorAll(".close-dialog").forEach((button) => button.addEventListener("click", () => button.closest("dialog").close()));
document.querySelector("#memory-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const topic = String(form.get("topic")).trim();
  const stance = String(form.get("stance")).trim();
  const memory = {
    id: `m-${crypto.randomUUID()}`,
    title: String(form.get("title")).trim(),
    content: String(form.get("content")).trim(),
    topic,
    agent: String(form.get("agent")),
    stance,
    confidence: 0.7,
    updatedAt: new Date().toISOString(),
    tags: [],
    sources: [String(form.get("agent"))],
  };
  state.memories.unshift(memory);
  const related = state.memories.slice(1).find((item) => item.topic.toLowerCase() === topic.toLowerCase());
  if (related) state.links.push({ source: memory.id, target: related.id, relation: stance && related.stance && stance.toLowerCase() !== related.stance.toLowerCase() ? "conflicts" : "related" });
  saveState();
  event.currentTarget.reset();
  document.querySelector("#memory-dialog").close();
  showAll = true;
  render();
  showToast("Memory added to the shared graph.");
});
document.querySelector("#export-button").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), ...state }, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "mnemo-memory-graph.json";
  anchor.click();
  URL.revokeObjectURL(url);
  showToast("Memory graph exported as JSON.");
});
document.querySelector("#import-button").addEventListener("click", () => document.querySelector("#import-input").click());
document.querySelector("#import-input").addEventListener("change", async (event) => {
  const [file] = event.target.files ?? [];
  event.target.value = "";
  if (!file) return;

  let imported;
  try {
    imported = validateMemoryGraph(JSON.parse(await file.text()));
  } catch (error) {
    showToast(`Could not import graph: ${error.message}`);
    console.error("Could not import the memory graph.", error);
    return;
  }

  if (!window.confirm(`Replace the current ${state.memories.length} memories with ${imported.memories.length} imported memories?`)) return;
  state = imported;
  selectedId = null;
  nodePositions.clear();
  saveState();
  render();
  showToast(`Imported ${state.memories.length} memories.`);
});
document.querySelector("#reset-view").addEventListener("click", () => {
  nodePositions.clear();
  activeAgent = null;
  query = "";
  showAll = false;
  document.querySelector("#search-input").value = "";
  render();
});
document.querySelector("#clear-agent-filter").addEventListener("click", () => { activeAgent = null; render(); });
document.querySelector("#show-all").addEventListener("click", () => { showAll = !showAll; renderMemoryList(); });
document.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    document.querySelector("#search-input").focus();
  }
});
window.addEventListener("resize", renderGraph);

render();
