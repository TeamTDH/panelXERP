# Dấu rà soát dòng vật tư ở màn Dự toán
Specs-Contract: process-first-ready-v1

## Scope decision (GATE-SCOPE — 2026-12-12)
- Existing: lưu màu ô không đổi `updatedAt` (`backend/src/plugins/sales/estimate/services/estimate-edit.service.ts:254`); khoá và kiểm quyền ghi (`backend/src/plugins/sales/estimate/services/estimate.service.ts:472`); chép bản khi lập bản mới (`estimate.service.ts:541`); xác nhận dòng AI, chỉ lưu đúng/sai (`services/estimate-verify.service.ts`).
- Minimum change: đánh dấu "đã rà" theo dòng BOM, lưu ai và lúc nào; dấu tự mất khi dòng bị sửa; đi theo sang bản mới.
- Expansion signals: hơn 8 file bị đụng; 1 service mới; 1 subsystem.
- User decision: **KEEP, theo đề xuất, và được rà bản đã gửi** (issue #2 `TeamTDH/panelXERP`).

## Out of scope
- Đánh dấu theo ô; nút "rà tất cả"; bộ đếm, lọc "chưa rà"; chặn "Gửi dự toán".
- Cost lines (chi phí không phải vật tư).
- Bảng phẳng (`EstimateFlatTable`), PDF, báo giá.
- Lịch sử các lần đánh dấu/bỏ dấu (chỉ giữ dấu hiện tại).
- Sửa AI prefill: AI chỉ ghi đè khi yêu cầu còn `draft` (`services/estimate-ai-writer.service.ts:92`), còn dấu chỉ ghi được từ `estimating` và không có chuyển trạng thái nào quay về `draft`.

## Decisions
| ID | Chosen | Rejected | Why | Load-bearing assumption | Break signal → response |
|---|---|---|---|---|---|
| D-01 | 3 cột trên `sales_estimate_bom_lines`: `reviewed_by`, `reviewed_by_name`, `reviewed_at` | bảng riêng; join tên khi đọc | dấu đi theo dòng khi chép/xoá; tên chụp lại như `item_name`, không phải sửa mọi nơi gọi `loadRevisionView` | chỉ cần dấu hiện tại | cần lịch sử → spec mới |
| D-02 | Ghi dấu không đổi `updatedAt`, không tính lại tiền | đi qua `edit()` | đồng nghiệp đang nhập không bị 409; nháp tự lưu không bị coi là cũ | dấu không ảnh hưởng số liệu | dấu chi phối gửi dự toán → xét lại |
| D-03 | Request đánh dấu mang `baseUpdatedAt`; lệch thì 409 | tin giá trị đang hiện | người rà không được "rà" một số lượng họ chưa thấy | mọi sửa dòng đều đổi `updatedAt` (`estimate-edit.service.ts`, hàm `edit`) | có đường sửa không đổi mốc → thêm vào D-03 |
| D-04 | Chỉ bản mới nhất, draft hoặc submitted, yêu cầu đang `estimating`/`estimated` | cho rà sau khi đã báo giá | theo đúng luật ghi hiện có (`estimate.service.ts:68`) | trưởng phòng rà trước khi báo giá | cần rà sau báo giá → nới điều kiện |

## Coverage profile
| ID | Outcome | Change kinds | Material surfaces | Ambiguity/action | Risk/evidence | Required proof |
|---|---|---|---|---|---|---|
| CP-01 | Người có quyền đánh dấu/bỏ dấu, người khác bị từ chối | schema, API, authz | migration, controller, service, view | clear | critical: endpoint ghi mới có phân quyền | unit + installed (migration trên Postgres dev) |
| CP-02 | Dấu không bao giờ nằm trên nội dung người rà chưa thấy | state, concurrency | edit, revise | clear | elevated: dấu cũ gây hiểu sai | unit |
| CP-03 | Thấy ai rà, lúc nào, và tick được trên lưới | UI, i18n | grid, hook, service FE | clear | elevated: hợp đồng FE/BE | unit + live UI |

## Acceptance criteria
| ID | EARS criterion | Proof |
|---|---|---|
| AC-01 | When người được ghi dự toán đánh dấu một dòng của bản mới nhất (draft hoặc submitted), the system shall lưu id, tên, thời điểm và trả về trong dòng; đánh dấu lại giữ dấu đầu tiên; bỏ dấu xoá cả ba. | test backend (task 01) |
| AC-02 | When người gọi thiếu quyền, ngoài phạm vi, dòng thuộc bản cũ, yêu cầu không còn `estimating`/`estimated`, hoặc `baseUpdatedAt` cũ, the system shall từ chối và không ghi gì; ghi thành công không đổi `updatedAt` và tổng tiền. | test backend (task 01) |
| AC-03 | When số lượng, vật tư, tên, hãng hoặc đơn vị của dòng thực sự đổi, the system shall xoá dấu; đơn giá, ghi chú, màu ô, số lượng tủ đổi thì giữ. | test backend (task 02) |
| AC-04 | When "Lập bản mới", the system shall chép dấu kèm người và giờ gốc. | test backend (task 02) |
| AC-05 | When mở lưới BOM, the system shall hiện ai rà và lúc nào; người được ghi tick/bỏ tick được trên bản mới nhất; khoá khi lưới còn thay đổi chưa lưu; gặp 409 thì tải lại dự toán. | test frontend + UI thật (task 03) |

## Tasks
| # | Task | Priority | Criteria | Primary ownership | Dependencies | Status |
|---|---|---|---|---|---|---|
| 01 | API đánh dấu và bỏ dấu | P1 | AC-01, AC-02 | migration, review service, controller | - | done |
| 02 | Dấu đúng theo thời gian | P1 | AC-03, AC-04 | edit, estimate service | 01 | done |
| 03 | Cột "Đã rà" trên lưới BOM | P1 | AC-05 | `EstimateBomGrid.tsx`, hook, service FE | 01, 02 | done |

## Review log
- Round 1 (2026-12-12, 2 reviewer độc lập): F1 High, F2 High, F3 Medium, F4 Medium. User nhận cả 4; đã sửa.
- Round 2 (closure, reviewer mới): lần đầu F2 FAIL (chỉ đợi ~180s) và 2 mâu thuẫn C1, C2; sửa xong, replay lại PASS.
- Sweep: 4 file đọc lại, không còn mâu thuẫn. 3 task chuyển `pending`.

| ID | Decision | Original counterexample | Repaired at | Proved at | Replay | Closure |
|---|---|---|---|---|---|---|
| F1 | accept | thêm cột làm hỏng test đếm cột ngoài Ownership | `task-03-grid-column.md:17` | `tests/bom-grid-resize.test.tsx:272` | đọc tĩnh | PASS |
| F2 | accept | bằng chứng không chạm backend thật | `task-01-review-api.md:35` | `docker logs -t panelx-backend` (khởi động 207–307s, cửa sổ ≥600s) | log + curl | PASS |
| F3 | accept | yêu cầu về AI prefill không thể xảy ra | `plan.md:15` | `services/estimate-ai-writer.service.ts:92` | đọc tĩnh | PASS |
| F4 | accept | 409 không tải lại | `task-03-grid-column.md:9` | `kernel/core/hooks/useMutationFeedback.ts:81` | đọc tĩnh | PASS |
