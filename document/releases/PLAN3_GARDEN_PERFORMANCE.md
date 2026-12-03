# Plan 3 AW performance candidate

Baseline Android 46bbc2c29e7ab96b5b40e22bf64cd4693382d410, Web 069c9f3. Version candidate V2.001-P01-AW-DEV.

Deterministic fixture metadata shared byte-for-byte with Web tests; 100/150/200 items, 36 categories. Node tests exercise real native article catalog session and draft catalogue functions through synthetic requests. No network, Firebase, Cloudinary, user accounts, seed writes or deletion. CI exports JSONL metrics. Node timing is not device FPS, RAM or actual screen latency. Full Android UI, real-network sync and physical device testing are separate next steps.

Run: node --test scripts/tests/performance/garden-performance.test.cjs

Native developer tools now include a RAM-only 100/150/200-row FlatList with local covers, search and status filter, using the exact same fixture bytes. Measures first frame, visible rows, scroll-to-end and filter-to-frame through the existing performance service. It is a synthetic native list, not the real Garden screen; live network, FPS/RAM and device validation remain separate.

## Optimisation candidate
Native production catalogue uses stable FlatList row renderer, keys, empty data and content style to reduce avoidable row work. The RAM harness pre-indexes normalized titles; fixture sizes and CI assertions remain unchanged. The optimized Web DraftCenter is not yet embedded in this APK candidate; port the verified offline bundle only after Web CI succeeds. Real-device performance is not inferred from Node timings.
