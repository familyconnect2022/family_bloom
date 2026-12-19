# Expo HAS CHANGED

Consult the relevant exact-version Expo SDK 57 documentation at https://docs.expo.dev/versions/v57.0.0/ when changing Expo APIs, native integration, configuration or SDK-dependent behavior.


# Family Bloom Android

Read `document/guides/BLOOM_DESIGN_SYSTEM.md` before making UI changes. Use the native Theme, safe areas and existing touch, feedback and navigation primitives. Run TypeScript, the Android Bloom UI Gate, the release source verifier and the existing CI jobs. Refresh the exact-byte source manifest whenever tracked source changes.

## Quy trình code, CI và Full Code

Áp dụng [quy trình hiện hành duy nhất trên Full Code dev](https://github.com/familyconnect2022/family_bloom_fullcode/blob/dev/AGENTS.md). Quy trình này thay thế hướng dẫn bàn giao cũ: hoàn thành code, test và CI; Owner báo kết quả; fast-forward main đúng SHA PASS; Owner kiểm tra thực tế. Không đồng bộ Full Code tự động. Chỉ tạo Full Code sau khi Owner nghiệm thu Android/Web và yêu cầu. Không đọc lặp toàn bộ snapshot hoặc tài liệu không liên quan.

## Bloom Unified Auto Test Engine 1.0 (approved 10 Dec 2026)
Mirror Web `tests/performance/unified-cases.json`, `unified-report.cjs` and its unit tests byte-for-byte in Android `scripts/tests/performance/`. All new behavior needs deterministic regression coverage or documented blocked coverage. L1 source/domain, L2 browser/native emulator, L3 authenticated cross-platform and benchmark. Synthetic fixtures only; never use real family data or production credentials. Portable browser evidence is not APK E2E. Unmeasured metrics are null or omitted. Keep exact source SHA, existing gates, session and idempotency rules. Compare measurements only under equivalent conditions. Do not promote incomplete or failing candidates.

## Android CI policy — owner approved 12 Dec 2026 ICT
Routine CircleCI requires source (existing source/domain, TypeScript, Metro, preflight and manifest checks) plus Firestore private rules. No Debug/Release APK compilation, signing or Android device emulator in routine CI. Firestore emulator remains mandatory. Owner builds and tests one real APK after exact-SHA promotion; native compile and device acceptance remain UNMEASURED until local evidence. Do not rerun CI on main. Use a test branch accepted by the current CircleCI configuration and promote only the exact SHA passing both active gates.
