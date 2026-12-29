# Mnemo 0.2 — Agent Memory Graph

Mnemo is a local-first prototype for organizing long-running, multi-agent work as a graph instead of a pile of summaries. It keeps facts, decisions, uncertainty, provenance, and relationships visible so a later agent can recover useful context without treating every note as equally current or equally trustworthy.

## Run it

Requires Python 3 and Node.js 20 or newer. No third-party runtime packages are needed.

```sh
npm test
npm start
```

Open [http://localhost:4173](http://localhost:4173). The sample workspace is stored in browser `localStorage`; use **Export** to download a JSON backup.

## What the prototype demonstrates

- An interactive memory graph with agent filters, draggable nodes, and inspectable linked context.
- Search and retrieval ranked by lexical relevance, confidence, and recency.
- Conservative duplicate compaction: only same-topic, same-stance memories are candidates; provenance is retained and conflicting positions are never merged.
- Explicit stance-based conflict surfacing so contradictory context remains inspectable.
- Browser-local persistence, memory capture, and validated JSON import/export.

This is a front-end prototype, not a shared multi-user memory service. Agents do not yet write to it over an API, and retrieval currently uses lexical matching rather than embeddings.

## Version 0.2

Click a graph node or memory row to inspect the full note, confidence, stance, source agents, tags, and connected memories. Import a JSON backup to replace the current browser graph; the app validates the file and asks before replacing existing notes.
