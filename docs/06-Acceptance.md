# Acceptance and verification matrix
All tests are planned, not executed. Use synthetic fixtures and separate users.

| Test | Requirements | Given / When / Then |
|---|---|---|
| T01 | R01 R02 R04 R05 | Create pages, format text, switch layouts twice; content/order unchanged and searchable |
| T02 | R03 R21 | Draw with mouse/touch/stylus, transcribe and erase; reopen/export retains remaining strokes and text |
| T03 | R07 R08 R09 | Enter y=a(x-b)^2, change a=2,b=1,x=3; y=8, source and plot agree; invalid expression shows error |
| T04 | R10 R11 | Paste valid Mermaid/SVG; preview and export; malformed input preserves last valid view and flags stale |
| T05 | R12 R21 | Connect shapes, change label, export and reopen; positions/connectors retained |
| T06 | R13 R14 | Two editors edit different text concurrently; both converge; viewer writes rejected; revoke disconnects |
| T07 | R13 R15 | Concurrent graph/stroke edits, reconnect, duplicate updates; convergence, no lost acknowledged edits |
| T08 | R06 R15 R16 | Crash after durable ack before Git push; restart recovers edit; retry push idempotent |
| T09 | R06 R16 | External remote edit and local changes diverge; no force push; review and merge or abort |
| T10 | R17 R23 | Record technical phrase; review and insert at intended caret; no cloud request; cancel removes temporary audio |
| T11 | R18 | Same utterance in dictation and command modes yields literal text vs command preview; ambiguous/destructive command not executed |
| T12 | R19 R20 | TXT/PDF/DOCX fixtures with headings/table/images; preview and accept; source references and warnings retained |
| T13 | R19 R20 | Scanned PDF, corrupt DOCX, encrypted PDF, oversize file; actionable status and no silent empty note |
| T14 | R19 | Retry import accept twice with same key; one published revision; cancel before commit creates no page |
| T15 | R21 | Unzip export in plain editor; Markdown links resolve, source definitions readable, no secret or audio included |
| T16 | R22 | Keyboard only, mobile/tablet, accessible font toggle, denied mic; usable without pointer or speech |
| T17 | R11 R19 | Malicious SVG, Mermaid link, DOCX zip bomb, path traversal, external image URL; blocked safely |
| T18 | R14 | Unauthorized user requests asset/export/WS/Git job; all denied without disclosure |
| T19 | R15 | Git auth failure, disk full, worker killed; visible states and no false saved status |
| T20 | R24 | Insert template, customize and export independently of built-in renderer |

Benchmark p95 local/remote latency with 2 and 10 clients, report device/network and sample counts. Measure import extraction accuracy against human-labeled fixtures, ASR word error rate and technical-term accuracy for English/Indian English/Hinglish. Publish actual limits; do not advertise unmeasured multilingual or OCR fidelity. Security and restore drills must pass before public release.
