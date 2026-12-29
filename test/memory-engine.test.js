import test from "node:test";
import assert from "node:assert/strict";
import { compactMemories, countClusters, findConflicts, retrieveMemories, tokenize, validateMemoryGraph } from "../memory-engine.js";

const memory = (id, overrides = {}) => ({
  id,
  title: "Preserve decision provenance",
  content: "Keep the source agent and decision history available.",
  topic: "provenance",
  agent: "Engineering",
  stance: "Keep source history",
  confidence: 0.9,
  updatedAt: "2026-12-29T12:00:00.000Z",
  tags: [],
  sources: ["Engineering"],
  ...overrides,
});

test("tokenize ignores punctuation, common words, and case", () => {
  assert.deepEqual(Array.from(tokenize("Keep the source, SOURCE!")).sort(), ["keep", "source"]);
});

test("retrieval favors relevant matching memories and honors the result limit", () => {
  const memories = [
    memory("recent", { title: "Preserve decision provenance", updatedAt: "2026-12-29T12:00:00.000Z" }),
    memory("irrelevant", { title: "Choose a dashboard color", content: "Pick a theme.", topic: "design" }),
  ];
  const results = retrieveMemories(memories, "decision provenance", { now: Date.parse("2026-12-29T13:00:00.000Z"), limit: 1 });
  assert.equal(results.length, 1);
  assert.equal(results[0].memory.id, "recent");
  assert.ok(results[0].score > 50);
  assert.deepEqual(retrieveMemories(memories, "   "), []);
  assert.deepEqual(retrieveMemories(memories, "unrelated concepts"), []);
});

test("compaction merges near-duplicates but preserves conflicting stances", () => {
  const duplicate = memory("duplicate", { agent: "Product", sources: ["Product"], updatedAt: "2026-12-29T13:00:00.000Z" });
  const conflict = memory("conflict", { stance: "Discard source history" });
  const result = compactMemories([memory("original"), duplicate, conflict]);
  assert.equal(result.groups.length, 1);
  assert.deepEqual(result.removedIds, ["duplicate"]);
  assert.equal(result.memories.length, 2);
  assert.deepEqual(result.memories.find((item) => item.id === "original").sources, ["Engineering", "Product"]);
  assert.equal(findConflicts(result.memories).length, 1);
});

test("cluster counting ignores dangling links", () => {
  assert.equal(countClusters([memory("a"), memory("b"), memory("c")], [
    { source: "a", target: "b" },
    { source: "missing", target: "c" },
  ]), 2);
});

test("memory graph import accepts exported data and rejects broken links", () => {
  const exported = { exportedAt: "2026-12-29T14:00:00.000Z", memories: [memory("a"), memory("b")], links: [{ source: "a", target: "b", relation: "related" }] };
  assert.equal(validateMemoryGraph(exported).memories.length, 2);
  assert.throws(() => validateMemoryGraph({ memories: [memory("a")], links: [{ source: "a", target: "missing", relation: "related" }] }), /existing memories/);
});
