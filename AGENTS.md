# Family Bloom Android

Before working in this repository, read `document/guides/agents/AGENTS.md` and follow its Expo SDK, Full Code handoff and test-branch CI requirements.

## C14 — Quy định bắt buộc cho mọi module hiện tại và mới

Đọc [quy định C14 trong Full Code](https://github.com/familyconnect2022/family_bloom_fullcode/blob/dev/AGENTS.md) cùng CP06 và C10. Dùng lại chủ sở hữu dữ liệu, cache có phạm vi, registry realtime, bộ lập lịch media và cơ chế ghi phù hợp. Không tạo bản sao của Core theo màn hình. Mỗi thay đổi dữ liệu phải nêu phạm vi quyền, thời hạn, cách vô hiệu hóa, chống yêu cầu và ghi trùng, xác nhận, xử lý lỗi, bằng chứng Android/Web và giới hạn chưa đo. Không dùng cache để thay xác minh quyền. Quyết định nhạy cảm chờ máy chủ xác nhận.
