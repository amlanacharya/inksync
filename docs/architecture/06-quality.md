# Testing, security and recovery

## Testing

| Level | Tool | Covers | Runs |
|---|---|---|---|
| Unit | vitest, pytest | Content model, Markdown, formulas, commands, checks before import | Every push |
| Service | vitest with real PostgreSQL and Git | Durable log, permissions, snapshots, jobs, kill tests | Every push |
| Browser | Playwright: Chromium, Firefox, WebKit | T01 to T20, two people at once, keyboard only, phone and tablet sizes | Every push for Chromium, daily for the others |
| Accessibility | axe in Playwright, plus a manual screen reader pass | Every screen S01 to S10 | Every push, manual before release |
| Devices | A real tablet with a pen, and a phone | Handwriting, microphone | S2.6, S3.1 and release |
| Quality | Labelled samples | Speech word error rate, technical terms, document structure | S3.0, then when a model changes |

Rules:

- A test uses the real service it names. No mocks of the database, Git or the live server.
- Every fixed defect gets a test that failed before the fix.
- The E1, E2 and E3 tests move into the product suite. They must pass before Tiptap, Yjs or Hocuspocus is upgraded.
- The Markdown fixture set grows with every construct a user reports.
- Reports give sample counts, hardware and network. Missed targets are published too.

## Security

| Boundary | Threat | Control | Test |
|---|---|---|---|
| Browser to server | Reading or changing another person's notes | One permission function for HTTP, live, assets, export and jobs. Same answer for missing and forbidden | T18 |
| Live connection | Viewer writes, access after removal | Role checked before the log, connection closed on revoke | T06, T18 |
| Session | Theft, cross-site requests | Secure, HttpOnly, SameSite cookies, origin check on WebSocket, sign-in rate limit | S1.1 |
| Pasted and imported visuals | Script, tracking | ADR 6 | T17 |
| Formulas and voice | Code execution, destructive action | ADR 7 and ADR 10 | T03, T11 |
| Uploaded documents | Archive bombs, parser faults, outside loads | Checks first, then a worker with no network, no secrets, limits and a read-only disk | T13, T17 |
| Git remote | Hooks, unsafe paths, access to internal addresses | ADR 5. HTTPS only, private address ranges refused after name lookup, redirects off | T09, T17 |
| Git tokens | Leak through logs, arguments or files | Encrypted in the database with a key from the environment, limited to one repository | T15, T18 |
| Logs | Private text exposed | Ids and codes only. A test searches logs for note text | T19 |
| Dependencies | Known or malicious packages | Lockfiles, audit and licence checks, install scripts off by default | Continuous integration |

Not protected against: the person who runs the server, who can read everything on it, and collaborators who keep their own copies.

## Recovery

| Failure | What people see | What happens |
|---|---|---|
| Browser loses connection | "Not saved yet" | Edits stay in the tab and are sent on reconnect |
| Live server stops | "Saving" | On restart, the page is rebuilt from snapshot and log |
| Database unavailable | "Saving", never "Saved" | No acknowledgement, retry with growing delay |
| Disk full | An error on the page | Writes refused, reading and export still work |
| Snapshot worker stops | "Saved, Git pending" | Next run repeats the same commit |
| Push refused | "Needs review" | Fetch and review, nothing overwritten |
| Damaged log entry | Page opens read-only | Last good state shown, entry kept for repair |
| Import or speech worker stops | "Failed", with retry | Job is claimed again, at most three attempts, nothing published |
| Server lost | Outage | Restore from backup |

**Backups.** Nightly database dump, asset folder and local repositories, with write-ahead log archiving as an option. The database is copied first and assets are never deleted within the backup window, so a restored database cannot refer to a missing file. Backups contain private notes and must be encrypted.

**Restore drill.** Part of S4.7 and repeated for each release: restore to an empty machine, compare every page with its last commit, and record the time taken.

**Upgrades.** Database changes only add until the next release, so the previous version still runs. Content files are upgraded on the next commit, and the previous commit remains.

**Deletion.** Removing something from InkSync does not remove it from Git history or from copies others hold. The sharing and Git screens say so. A documented owner procedure rewrites history when content must really go. That is the only place history is rewritten, and it is never automatic.
