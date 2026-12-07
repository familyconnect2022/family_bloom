# Expo HAS CHANGED

Read the exact versioned docs at https://docs.expo.dev/versions/v57.0.0/ before writing any code.


# Family Bloom Android

Read `document/guides/BLOOM_DESIGN_SYSTEM.md` before making UI changes. Use the native Theme, safe areas and existing touch, feedback and navigation primitives. Run TypeScript, the Android Bloom UI Gate, the release source verifier and the existing CI jobs. Refresh the exact-byte source manifest whenever tracked source changes.

## Quy trình Android và Web

Mỗi phiên làm việc bắt đầu bằng đọc `AGENTS.md` của repository và `AGENTS.md`, `VERSION.json`, `MANIFEST.json`, `Ban_Giao/QUY_TRINH.md`, `Ban_Giao/WEB_ANDROID_PARITY.md` cùng tài liệu bàn giao hiện hành trên GitHub Full Code `dev`. Đối chiếu HEAD, CI và branch protection trước khi triển khai.

Tạo `test/**` từ `main` mới nhất. Chạy đầy đủ các gate áp dụng (CircleCI chính sau khi nghiệm thu P00; GitHub Actions dự phòng thủ công) trên đúng SHA ứng viên, kể cả với commit khôi phục. Sửa lỗi trên nhánh test và kiểm thử lại. Khi các gate đều thành công, cập nhật `main` bằng fast-forward tới SHA đã qua CI. Nếu `main` thay đổi khiến fast-forward không còn hợp lệ, tích hợp trên nhánh test và kiểm thử lại. Không squash, rebase, tạo commit mới sau PASS hoặc force push khi đưa bản đã kiểm thử lên `main`. Giữ nguyên cơ chế bảo vệ nhánh và các gate cần thiết.

CircleCI CI chỉ chạy các job trên nhánh test; không lặp lại trên `main`. Giữ GitHub Actions dự phòng thủ công. Vercel vẫn build và triển khai từ `main`. Xác minh `main` đúng SHA đã qua CI, Vercel Production READY đúng SHA Web và APK Android lấy từ run nhánh test của SHA tương ứng. Ghi SHA đầy đủ, run ID, provenance và SHA-256 Editor Bundle trong bàn giao.

## Full Code

After verified fast-forward of Android `main`, mirror the exact committed source and SHA into `familyconnect2022/family_bloom_fullcode` on `dev`, with its current CI evidence. Verify the source tree and manifest.

Promote only the exact version that passed CI and was accepted by the owner to Full Code `main`. When the owner requests a rollback, restore source from Full Code `main` in a new Android test-branch commit and follow the promotion process above. Preserve Git history. Exclude secrets, signing material, real environment files, user data and dependency/build caches. Source restoration must leave Firebase, Cloudinary and server data untouched.

## P00 CircleCI Android

- Cả hai context `ci/circleci: bloom-android-gate` và `ci/circleci: bloom-private-rules` phải SUCCESS trên cùng SHA. Xác minh artifact APK và SHA-256/provenance. APK debug và release unsigned chỉ dùng fixture CI, không phân phối như bản production.
- Giữ nguyên đầy đủ bước kiểm thử từ workflow Android, kiểm tra manifest byte-for-byte trước cài dependencies. Không ghi repo hoặc deploy từ CircleCI. Không dùng thông tin Firebase thật.
- P00 chưa đưa main cho đến bản nâng cấp chức năng đã PASS theo quyết định của chủ dự án. Chưa công nhận handoff Editor Bundle CircleCI cho đến kiểm thử import thực tế.
