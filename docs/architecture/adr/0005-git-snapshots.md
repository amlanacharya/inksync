# ADR 5: Build commits from objects, never force, review what differs

Status: proposed, 2026-12-26. Requirements: R06, R15, R16. Evidence: E4.

## Context

Git is the portable history. The worker can stop at any moment, and people may edit the repository elsewhere.

## Decision

- One repository per notebook, stored bare. Commits are built with `hash-object`, `mktree` and `commit-tree`. There is no working tree.
- Time, author and message come from the revision, so repeating a snapshot gives the same commit id.
- The branch moves with compare-and-swap. A stale worker fails.
- Push never forces. A refused push fetches the remote and opens a block-by-block review against the common ancestor.
- Accepted changes enter the live document through the durable log, then a merge commit with both parents is made.
- Restore writes old content as a new revision.
- Hooks, helpers, links, submodules and transports other than HTTPS are off. Tokens are passed in the environment, not in arguments or the remote address.

## Consequences

- Commits show InkSync as the committer. Contributor names go in the message.
- Block review does not understand edits inside a visual file. Those show as two versions to pick from.

## Alternatives

- A checked-out working tree: can be left half written.
- isomorphic-git: avoids the system program, but system Git is better tested.
- Automatic merge: hides decisions from the person.
