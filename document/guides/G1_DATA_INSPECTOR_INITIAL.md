# G1 Android initial candidate
Shared recorder source copied byte-for-byte from Web a93eab4fcf458957d2a8eb61affd9c5f1a02e8c0. Base f597b0231c8e1f1e20bc92640a9982d220ab8989. Existing verified developer tool screen gate, explicit recording, local JSON export/copy only. No cloud request by recorder. Registry starts/stops/acquire/release are calls in shared registry only, not backend targets or current listener totals. Retry behavior remains unchanged. On account/house/session/authorization state change recording discarded; cross-account scenario and cold boot not yet supported. All other metrics remain UNMEASURED. No schema, dependency, editor bundle or business behavior change. CI runs shared fixture plus existing gates. No main promotion.

## G1.1 baseline (device reports, 10 Dec 2026 ICT)
Web main 1260e438be349123ffbb8dbe6ab67bd1f359c22e; Android main aac4caaa3eec8b3be7ff5ee03bda39964ad74d19 (release anchors, not embedded in v1 JSON). Ten reports, all stopped, zero dropped. Only aggregate metrics retained in source; no user content or raw reports.
| Case | W attempts / failed | A attempts / failed | W/A cache miss |
| --- | --- | --- | --- |
| Open | 15 / 0 | 17 / 0 | 10 / 10 |
| Reopen five times | 51 / 0 | 56 / 0 | 50 / 50 |
| Publish | 13 / 0 | 47 / 1 | 0 / 0 |
| Draft | 27 / 0 | 107 / 15 | 0 / 0 |
| Tabs | 0 / 0 | 0 / 0 | not applicable |
Both readers: 0 cache reuse. Android draft test incomplete: owner reports sync works but My Posts list remains loading, cannot reopen/edit. 14 transport errors, including 11 clustered near 119–121s; causes not confirmed. Publish max completed request 21856ms; HTTP headers at 1345ms for that request. Android tabs 33 acquire/release, 25 start/stop; Web listener not measured. Do not interpret these as billed reads, or infer duplicate writes from aggregate request counts.
Backlog: PERF-01/02 session-scoped article cache and reread requests (AW); PERF-03/04 publication/draft verification (AW); PERF-05 API attribution (AW); PERF-06 Firestore/listener measurement; PERF-07 draft listing/loading (A, P0); PERF-08 cancellation/retry diagnosis (A); PERF-09 response completion latency; PERF-10 listener lifecycle; PERF-11 guided test UI.
## G1.2 candidate
Schema 2: existing counters retained; per-attempt ID, allowlisted action, route, HTTP status, safe error category, elapsed response-to-completion, explicit Web adapter retry marker. ABORTED indicates an aborted signal, not necessarily a network failure. Response-to-completion includes transfer, decode and other adapter work, not CPU-only. Unknown action/code becomes other/OTHER. No raw payload, token, ID, URL or error text. No change to request/retry policy. Caller retries and token timing not yet traced. Guided cases separate cold/warm reopen; Web does not offer uninstrumented tab test. No cache or draft behavior fix in this candidate. Test Web first; Android afterward. PERF-07 remains next.
