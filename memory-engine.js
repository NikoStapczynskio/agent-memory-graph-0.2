const DAY = 24 * 60 * 60 * 1000;
const STOP_WORDS = new Set(["a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "in", "into", "is", "it", "of", "on", "or", "our", "that", "the", "their", "this", "to", "use", "we", "with"]);

export function tokenize(value) {
  return new Set(
    String(value ?? "")
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu)
      ?.filter((word) => word.length > 1 && !STOP_WORDS.has(word)) ?? [],
  );
}

function overlapScore(left, right) {
  if (!left.size || !right.size) return 0;
  let common = 0;
  for (const word of left) if (right.has(word)) common++;
  return common / (left.size + right.size - common);
}

function memoryText(memory) {
  return `${memory.title} ${memory.content} ${memory.topic} ${(memory.tags ?? []).join(" ")}`;
}

export function findConflicts(memories) {
  const groups = new Map();
  for (const memory of memories) {
    if (!memory.stance?.trim()) continue;
    const key = String(memory.topic ?? "").trim().toLowerCase();
    if (!key) continue;
    const group = groups.get(key) ?? [];
    group.push(memory);
    groups.set(key, group);
  }

  const conflicts = [];
  for (const group of groups.values()) {
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        if (group[i].stance.trim().toLowerCase() !== group[j].stance.trim().toLowerCase()) {
          conflicts.push({ topic: group[i].topic, memories: [group[i], group[j]] });
        }
      }
    }
  }
  return conflicts;
}

export function retrieveMemories(memories, query, { limit = 6, now = Date.now() } = {}) {
  const queryWords = tokenize(query);
  if (!queryWords.size) return [];

  return memories
    .map((memory) => {
      const words = tokenize(memoryText(memory));
      let matched = 0;
      for (const word of queryWords) if (words.has(word)) matched++;
      const coverage = matched / queryWords.size;
      const confidence = Number.isFinite(memory.confidence) ? memory.confidence : 0.5;
      const age = Math.max(0, now - new Date(memory.updatedAt).getTime());
      const recency = Number.isFinite(age) ? Math.exp(-age / (30 * DAY)) : 0;
      return { memory, coverage, score: Math.round((coverage * 0.75 + confidence * 0.15 + recency * 0.1) * 100) };
    })
    .filter((result) => result.coverage > 0)
    .sort((a, b) => b.score - a.score || b.memory.updatedAt.localeCompare(a.memory.updatedAt))
    .slice(0, Math.max(0, limit));
}

export function compactMemories(memories, { threshold = 0.68 } = {}) {
  const remaining = new Set(memories.map((memory) => memory.id));
  const groups = [];

  for (const memory of memories) {
    if (!remaining.has(memory.id)) continue;
    remaining.delete(memory.id);
    const group = [memory];
    for (const candidate of memories) {
      if (!remaining.has(candidate.id)) continue;
      const sameTopic = String(memory.topic).trim().toLowerCase() === String(candidate.topic).trim().toLowerCase();
      const sameStance = (memory.stance ?? "").trim().toLowerCase() === (candidate.stance ?? "").trim().toLowerCase();
      if (!sameTopic || !sameStance) continue;
      if (overlapScore(tokenize(memoryText(memory)), tokenize(memoryText(candidate))) >= threshold) {
        group.push(candidate);
        remaining.delete(candidate.id);
      }
    }
    if (group.length > 1) groups.push(group);
  }

  const removed = new Set(groups.flatMap((group) => group.slice(1).map((memory) => memory.id)));
  const compacted = memories
    .filter((memory) => !removed.has(memory.id))
    .map((memory) => {
      const group = groups.find((items) => items[0].id === memory.id);
      if (!group) return memory;
      const latest = group.reduce((a, b) => (a.updatedAt > b.updatedAt ? a : b));
      const confidence = group.reduce((sum, item) => sum + Number(item.confidence || 0), 0) / group.length;
      return {
        ...latest,
        id: group[0].id,
        confidence: Math.min(0.99, Number(confidence.toFixed(2))),
        sources: [...new Set(group.flatMap((item) => item.sources?.length ? item.sources : [item.agent]))],
        mergedIds: [...new Set(group.flatMap((item) => [item.id, ...(item.mergedIds ?? [])]))],
      };
    });

  return { memories: compacted, groups, removedIds: [...removed] };
}

export function countClusters(memories, links) {
  const adjacency = new Map(memories.map((memory) => [memory.id, new Set()]));
  for (const link of links) {
    if (!adjacency.has(link.source) || !adjacency.has(link.target)) continue;
    adjacency.get(link.source).add(link.target);
    adjacency.get(link.target).add(link.source);
  }
  let clusters = 0;
  const visited = new Set();
  for (const id of adjacency.keys()) {
    if (visited.has(id)) continue;
    clusters++;
    const stack = [id];
    visited.add(id);
    while (stack.length) {
      for (const neighbor of adjacency.get(stack.pop())) {
        if (!visited.has(neighbor)) {
          visited.add(neighbor);
          stack.push(neighbor);
        }
      }
    }
  }
  return clusters;
}
