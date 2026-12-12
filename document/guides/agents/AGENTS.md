# Expo HAS CHANGED

Read the exact versioned docs at https://docs.expo.dev/versions/v57.0.0/ before writing any code.


# Family Bloom Android

Read `document/guides/BLOOM_DESIGN_SYSTEM.md` before making UI changes. Use the native Theme, safe areas and existing touch, feedback and navigation primitives. Run TypeScript, the Android Bloom UI Gate, the release source verifier and the existing CI jobs. Refresh the exact-byte source manifest whenever tracked source changes.

## Quy trình Android và Web

Mỗi phiên làm việc bắt đầu bằng đọc `AGENTS.md` của repository và `AGENTS.md`, `VERSION.json`, `MANIFEST.json`, `Ban_Giao/QUY_TRINH.md`, `Ban_Giao/WEB_ANDROID_PARITY.md` cùng tài liệu bàn giao hiện hành trên GitHub Full Code `dev`. Đối chiếu HEAD, CI và branch protection trước khi triển khai.

Tạo `test/**` từ `main` mới nhất. Chạy đầy đủ GitHub Actions áp dụng trên đúng SHA ứng viên, kể cả với commit khôi phục. Sửa lỗi trên nhánh test và kiểm thử lại. Khi các gate đều thành công, cập nhật `main` bằng fast-forward tới SHA đã qua CI. Nếu `main` thay đổi khiến fast-forward không còn hợp lệ, tích hợp trên nhánh test và kiểm thử lại. Không squash, rebase, tạo commit mới sau PASS hoặc force push khi đưa bản đã kiểm thử lên `main`. Giữ nguyên cơ chế bảo vệ nhánh và các gate cần thiết.

GitHub Actions CI tự động chạy trên nhánh test, không lặp lại trên `main`. Vercel vẫn build và triển khai từ `main`. Xác minh `main` đúng SHA đã qua CI, Vercel Production READY đúng SHA Web và APK Android lấy từ run nhánh test của SHA tương ứng. Ghi SHA đầy đủ, run ID, provenance và SHA-256 Editor Bundle trong bàn giao.

## Full Code

After verified fast-forward of Android `main`, mirror the exact committed source and SHA into `familyconnect2022/family_bloom_fullcode` on `dev`, with its current CI evidence. Verify the source tree and manifest.

Promote only the exact version that passed CI and was accepted by the owner to Full Code `main`. When the owner requests a rollback, restore source from Full Code `main` in a new Android test-branch commit and follow the promotion process above. Preserve Git history. Exclude secrets, signing material, real environment files, user data and dependency/build caches. Source restoration must leave Firebase, Cloudinary and server data untouched.

## Bloom Unified Auto Test Engine 1.0 (approved 10 Dec 2026)
Mirror Web `tests/performance/unified-cases.json`, `unified-report.cjs` and its unit tests byte-for-byte in Android `scripts/tests/performance/`. All new behavior needs deterministic regression coverage or documented blocked coverage. L1 source/domain, L2 browser/native emulator, L3 authenticated cross-platform and benchmark. Synthetic fixtures only; never use real family data or production credentials. Portable browser evidence is not APK E2E. Unmeasured metrics are null or omitted. Keep exact source SHA, existing gates, session and idempotency rules. Compare measurements only under equivalent conditions. Do not promote incomplete or failing candidates.

## Android CI policy — owner approved 12 Dec 2026 ICT
Routine CircleCI requires source (existing source/domain, TypeScript, Metro, preflight and manifest checks) plus Firestore private rules. No Debug/Release APK compilation, signing or Android device emulator in routine CI. Firestore emulator remains mandatory. Owner builds and tests one real APK after exact-SHA promotion; native compile and device acceptance remain UNMEASURED until local evidence. Do not rerun CI on main. This supersedes older instructions requiring CI APK artifacts, not security gates. Use dev/g1-auto-test-android and promote only exact SHA passing both active gates.
