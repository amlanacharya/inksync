# Risk register

Likelihood is judged before the mitigation. "Evidence" points to the experiment in [07-experiments.md](07-experiments.md).

| # | Risk | Likelihood | Harm | Mitigation | Evidence | Left over |
|---|---|---|---|---|---|---|
| K1 | A server crash loses edits the person saw as saved | High with stock setup | Data loss | Write to PostgreSQL before acknowledging | E2 | Disk loss: covered by backups |
| K2 | Import, restore or Git review bypass the durable log | High | Data loss | One function for all server-side edits, writing the log first | E2 | A code path that forgets it: lint rule in S1.4 |
| K3 | A database outage looks like "access denied", and the client gives up | High | Edits stuck in the tab | Separate reason codes, and automatic re-attach | E2 | |
| K4 | Markdown content is changed or dropped by the editor | High | Data loss | Per-block check, source kept when it fails | E1 | Unsupported blocks are edited as source |
| K5 | Neighbouring blocks merge on export | Medium | Changed meaning | Alternating list markers, whole-page check before each commit | E1 | |
| K6 | An outdated tab deletes unknown blocks for everyone | Medium | Data loss | One generic visual node, client version check | E3 | |
| K7 | Two people edit one visual at once and one edit vanishes | High with Excalidraw's merge | Data loss | Property-level sync, conflict shown with both values | E3, E6 | Excalidraw adapter still to be built (S2.5) |
| K8 | Outside Git edits are overwritten | Medium | Data loss | No force push, block-level review | E4 | |
| K9 | Two workers commit the same notebook | Medium | Broken history | Compare-and-swap on the branch, repeatable commit ids | E4 | |
| K10 | A hostile repository runs code on the server | Low | Severe | No working tree, hooks and helpers off, path and link checks | E4 | Git vulnerabilities: keep Git patched |
| K11 | Hostile SVG or Mermaid attacks a reader | Medium | Severe | Clean, then show only as an image, strict policy | E6 | Safari and Firefox untested |
| K12 | A formula runs code or hangs the page | Medium | Severe | Allowlist, size and sample limits | E5 | |
| K13 | A hostile document exhausts the worker | Medium | Outage | Checks before parsing, memory and time limits, no network | E7 | Container limits still to be tested (S3.4) |
| K14 | PDF layout is converted wrongly | High for complex pages | Wrong notes | Review beside the original, page image kept when unsure | One generated PDF: headings, table and pages correct. No real documents yet | Open: S3.0 |
| K15 | Speech is slow on CPU, or poor with Indian English and technical terms | Unknown | Feature unusable | Glossary, model choice, whisper.cpp as alternative | Faster than real time on 4 cores. 15.5% of words wrong on Indian English lectures. Hinglish and glossary untested | Open: S3.0 |
| K16 | Handwriting makes documents large | Medium | Slow loading | One document per page, compaction, packed strokes if needed | E3: about 20 bytes a point | Long pages untested |
| K17 | Palm contact or pen latency on real tablets | Medium | Poor writing feel | Pen takes priority over touch while in use | Simulated only | Device test in S2.6 |
| K18 | Revoked people keep Git access | Certain by design | Privacy | Sharing screen says that Git access is managed at the remote | None needed | Copies already cloned cannot be recalled |
| K19 | Deleted text remains in Git history | Certain by design | Privacy | Explained before connecting a remote, with a purge guide | None needed | |

Rule from AGENTS.md: work stops on any open data-loss or security risk. K14 and K15 are quality risks, and they gate P3 only.
