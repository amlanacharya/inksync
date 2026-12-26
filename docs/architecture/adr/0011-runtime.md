# ADR 11: One Node server, one Python worker, one database

Status: proposed, 2026-12-26. Requirements: R14, R15, R23. Evidence: E2 for PostgreSQL.

## Context

This is a personal open-source project that others should be able to host.

## Decision

- TypeScript workspace with the packages in [04](../04-content-and-components.md). Fastify and Hocuspocus share a Node program.
- PostgreSQL holds documents, jobs, search and accounts. Jobs are claimed with `SKIP LOCKED`. Search uses PostgreSQL text search.
- Assets are files on disk, named by content hash.
- Docker Compose with Caddy for HTTPS.
- Accounts use an existing library, with better-auth as the candidate.

## Consequences

- One live server per page. Running several needs routing by page, which is not planned.

## Alternatives

- Redis, a queue service, Kubernetes or object storage: not needed at this size.
