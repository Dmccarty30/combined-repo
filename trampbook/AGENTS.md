# Hermes Agent Configuration — IBEW Tramp Guide

## Wiki Knowledge Base
This project's wiki lives at `~/.hermes/wiki/` (symlinked to ~/wiki). 
Contains architecture docs, scraper pipeline details, and project decisions.
Open with Obsidian: `obsidian://open?vault=wiki`

## MCP Servers Active
- **codebase-memory-mcp** — graph-based code search (6252 nodes indexed)
- **agentmemory** — persistent memory/actions/lessons/insights
- **graphify** (in ~/.hermes/skills/graphify/) — knowledge graph visualization

## Helpful Skills
- `codebase-memory-mcp` — code graph queries (`search_code`, `trace_path`, `get_architecture`)
- `graphify` — visual knowledge graphs with community detection
- `llm-wiki` — durable markdown knowledge base management
- `hermes-history-ingest` — mine past sessions into the wiki
- `github-pr-workflow` — PR lifecycle management
- `test-driven-development` — structured test authoring

## Agent Instructions
- When asked about architecture, search the wiki first before digging into code
- For code changes, use codebase-memory-mcp tools (trace_path, search_code)
- After completing significant work here, save insights to ~/wiki/
