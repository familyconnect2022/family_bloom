# Plan 3 AW performance candidate

Baseline Android 46bbc2c29e7ab96b5b40e22bf64cd4693382d410, Web 069c9f3. Version candidate V2.001-P01-AW-DEV.

Deterministic fixture metadata shared byte-for-byte with Web tests; 100/150/200 items, 36 categories. Node tests exercise real native article catalog session and draft catalogue functions through synthetic requests. No network, Firebase, Cloudinary, user accounts, seed writes or deletion. CI exports JSONL metrics. Node timing is not device FPS, RAM or actual screen latency. Full Android UI, real-network sync and physical device testing are separate next steps.

Run: node --test scripts/tests/performance/garden-performance.test.cjs

Native developer tools now include a RAM-only 100/150/200-row FlatList with local covers, search and status filter, using the exact same fixture bytes. Measures first frame, visible rows, scroll-to-end and filter-to-frame through the existing performance service. It is a synthetic native list, not the real Garden screen; live network, FPS/RAM and device validation remain separate.

## Optimisation candidate
Native production catalogue uses stable FlatList row renderer, keys, empty data and content style to reduce avoidable row work. The RAM harness pre-indexes normalized titles; fixture sizes and CI assertions remain unchanged. The optimized Web DraftCenter is not yet embedded in this APK candidate; port the verified offline bundle only after Web CI succeeds. Real-device performance is not inferred from Node timings.

## Shared offline editor integration
Web 103bc89a3f33585774f38137175df244b5e9de94 passed Web Gate and artifact handoff (run 47093117425, artifact 15712426820). Exact verified HTML SHA-256 62193cf2bb1c5704fed710b1310d40060a6951815ffd6710fdd5317df2723410; 2448996 bytes; MathLive license unchanged. Android baseline bbbe58b passed native CI. The shared editor is imported without rebuilding or changing its bytes; rerun Android CI and validate on a physical device. The failed experimental WebKit containment CSS is not included. No Firebase or Cloudinary changes.

### Android integration CI correction

Run 47103097912: 90/92 editor and media contract tests passed; two stale Plan 2 release pins rejected the new verified Plan 3 commit and SHA-256. Updated the exact Web commit, run ID, artifact ID, SHA-256 and byte count assertions to the verified handoff values without changing the bundle, removing assertions or weakening any gate. Android source manifest refreshed for the changed test and this release note. Full Android CI and device testing remain required.
