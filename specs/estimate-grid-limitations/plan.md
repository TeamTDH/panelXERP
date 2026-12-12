# Sửa hạn chế còn lại của lưới Dự toán (issue #3)
Specs-Contract: process-first-ready-v1

## Scope decision (GATE-SCOPE — 2026-12-12)
- Existing:
  - Tra mã chỉ đọc 50 hit đầu: [EstimateCodeCell.tsx:56-61](../../frontend/src/plugins/sales/estimate/components/EstimateCodeCell.tsx#L56-L61). Đã có API tra chính xác `GET /items/resolve` ([item-stock-settings.service.ts:53-70](../../backend/src/plugins/catalog/item/services/item-stock-settings.service.ts#L53-L70), [item.service.ts:35](../../frontend/src/plugins/catalog/item/services/item.service.ts#L35)) và `getItem` ([item.service.ts:30](../../frontend/src/plugins/catalog/item/services/item.service.ts#L30)).
  - `reset()` chỉ xoá khoá đã gửi còn nằm trong `present`, nên dòng mới bị undo lúc đang lưu vẫn nằm trong `future`: [useDraftHistory.ts:170-209](../../frontend/src/plugins/sales/estimate/hooks/useDraftHistory.ts#L170-L209). Id tạm tính từ khoá đang có nên bị dùng lại: [EstimateCodeCell.tsx:32-55](../../frontend/src/plugins/sales/estimate/components/EstimateCodeCell.tsx#L32-L55).
  - Khoá `new:<id>:unitCost` đã được lưới, tổng tiền đọc và được bộ lưu nháp lọc theo quyền: [EstimateBomGrid.tsx:212](../../frontend/src/plugins/sales/estimate/components/EstimateBomGrid.tsx#L212), [estimate-drafts.ts:198-202](../../frontend/src/plugins/sales/estimate/utils/estimate-drafts.ts#L198-L202), [draft-storage.ts:53-59](../../frontend/src/plugins/sales/estimate/utils/draft-storage.ts#L53-L59); chưa ai ghi khoá này.
- Minimum change: tra mã chính xác; chống dòng trùng sau undo lúc đang lưu; hiện giá tham khảo trên dòng nháp.
- Expansion signals: không. Chỉ frontend, không đổi API, không đổi DB.
- User decision: **KEEP**. Thêm: dòng nháp hiện giá tham khảo; mã trùng giữ nguyên.

- Mở rộng (GATE-SCOPE lại, 2026-12-12): khi kiểm chứng task 01 phát hiện màn Báo giá mất biên lợi nhuận đã gõ nếu Lưu thất bại quá nhanh (lỗi có từ trước, đo được cả khi không có bản sửa). Người dùng chọn **A**: sửa luôn trong task 01.

## Out of scope (giữ nguyên, có chủ ý)
- Thông báo mã lạ giữ đến khi gõ tiếp: người dùng cần đọc danh sách mã lỗi.
- Mã trùng tạo dòng trùng (quyết định người dùng); dán một mã là dán thường.
- Dòng mới bị server từ chối vì vật tư ngừng dùng chỉ báo bằng toast, không đánh dấu dòng.
- Cho gõ đơn giá trên dòng mới (cần đổi DTO và cổng quyền).
- Sửa số lượng/ghi chú của dòng mới trong lúc đang lưu vẫn mất khi lưu xong (hành vi hiện có).

## Decisions
| ID | Chosen | Rejected | Why | Load-bearing assumption | Break signal → response |
|---|---|---|---|---|---|
| D-01 | `resolveItemCode` rồi `getItem`, chỉ nhận khi `code` trùng (không phân biệt hoa thường) | Lật hết trang tìm kiếm; thêm tham số API mới | Đúng tuyệt đối, tối đa 2 request mỗi mã, không đổi backend | Mỗi endpoint nhận tối đa 600 request/phút ([user-throttler.guard.ts:15](../../backend/src/kernel/core/auth/guards/user-throttler.guard.ts#L15)); một lần dán ≤200 mã | Dán báo lỗi tra cứu do 429 → làm API tra theo lô |
| D-02 | Sửa ở `reset()`: mọi dòng mới đã gửi bị xoá khỏi cả `past`, `present`, `future`; id tạm đếm lùi từ `-Date.now()`, không trùng kể cả giữa các lần tải trang | Khoá Ctrl+Z/Y khi đang lưu | Sửa một chỗ chặn mọi đường (phím, nút, xoá dòng) | `new:<id>:panelId` luôn đi cùng dòng mới được gửi | Còn đường tạo trùng → khoá thao tác khi đang lưu |
| D-03 | Giá xem trước ghi vào `new:<id>:unitCost` khi server trả `referencePrice`; không gửi lên server | Gọi thêm API giá | Server đã lọc theo quyền; server vẫn tự định giá khi lưu ([estimate-edit.service.ts:464](../../backend/src/plugins/sales/estimate/services/estimate-edit.service.ts#L464)) | Giá xem trước có thể lệch nếu catalog đổi trước khi Lưu | Người dùng phàn nàn lệch giá → làm mới giá khi khôi phục nháp |

## Coverage profile
| ID | Outcome | Change kinds | Material surfaces | Ambiguity/action | Risk/evidence | Required proof |
|---|---|---|---|---|---|---|
| CP-01 | Lưu rồi undo/redo không tạo dòng trùng, không làm mất dòng chưa gửi | fix | trạng thái nháp, bất đồng bộ | none | elevated: ghi trùng dữ liệu | source (vitest) |
| CP-02 | Mã có trong catalog luôn được nhận ra, dù catalog dày | fix | UI, API tra mã | none | elevated: tích hợp endpoint | source (vitest) |
| CP-03 | Dòng nháp hiện giá tham khảo cho người có quyền; người không có quyền không thấy và không copy được giá | add | UI, phân quyền giá | none | elevated: lộ giá | source (vitest, jest) |

## Acceptance criteria
| ID | EARS criterion | Proof |
|---|---|---|
| AC-01 | When a save that carried new lines succeeds, the grid shall remove those lines from the present and from every undo and redo state, even if they were undone while the request was in flight. | `docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/draft-history.test.ts` |
| AC-02 | While a save is in flight, when the reader adds another line, the grid shall keep that line after the save succeeds. | `docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/draft-history.test.ts src/plugins/sales/estimate/tests/bom-code-cell.test.tsx` |
| AC-03 | When an exact catalog code is pasted or entered, the grid shall resolve it regardless of letter case and of how many other items match it; an unknown code, or a code whose lookup failed, shall be named in the report and create no row. | `docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-code-cell.test.tsx src/plugins/sales/estimate/tests/bom-identity-edit.test.tsx` |
| AC-04 | Where the reader may see prices, a new draft line shall show the item's reference price and count it in the totals; the save payload shall not carry it. | `docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-code-cell.test.tsx src/plugins/sales/estimate/tests/bom-save-bar.test.tsx` |
| AC-05 | If the reader may not see prices, the grid shall show and copy no price, and the item API shall omit `referencePrice`. | `docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/unit-cost-grid.test.tsx && docker exec panelx-backend npx jest src/plugins/catalog/item/item.controller.spec.ts` |
| AC-06 | When a save finishes while unsaved entries remain, the grid shall keep them in the stored draft; a stored draft restored after new lines were added shall keep both. | `docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/draft-persistence.test.tsx` |
| AC-07 | If a quotation pricing save fails, the grid shall keep the typed margins through later reads. | `docker exec panelx-frontend npx vitest run src/plugins/sales/quotation/tests/quotation-margin-history.test.tsx` |

## Tasks
| # | Task | Priority | Criteria | Primary ownership | Dependencies | Status |
|---|---|---|---|---|---|---|
| 01 | Không tạo trùng hoặc mất dòng quanh lúc lưu | P1 | AC-01, AC-02, AC-06, AC-07 | `hooks/useDraftHistory.ts`, `components/EstimateCodeCell.tsx` | - | done |
| 02 | Tra mã chính xác | P1 | AC-03 | `components/EstimateCodeCell.tsx`, `catalog/_shared/gateways/item-gateway.ts` | 01 | done |
| 03 | Giá tham khảo trên dòng nháp | P2 | AC-04, AC-05 | `components/EstimateCodeCell.tsx` và test | 02 | done |

## Review log
- Round 1 (2026-12-12): 2 reviewer độc lập, 7 finding sau khi gộp; người dùng nhận cả 7: F1 id trùng nháp chờ khôi phục, F2 assert id cố định, F3 thiếu test đỏ cho AC-02, F4 nháp mất khỏi storage sau khi lưu, F5 thiếu test báo giá, F6 không nêu mã tra lỗi, F7 re-export bị lint cấm. Bảo mật: không có finding.

| ID | Decision | Original counterexample | Repaired at | Proved at | Replay | Closure |
|---|---|---|---|---|---|---|
| F1 | accept | Thêm dòng khi đang chờ Khôi phục, trùng id `-1`, hai dòng bị trộn | [task-01:25](task-01-no-duplicate-after-save.md#L25) | [useEstimateEditor.ts:171-174](../../frontend/src/plugins/sales/estimate/hooks/useEstimateEditor.ts#L171-L174) | Id từ `-Date.now()` không trùng khoá cũ | PASS |
| F2 | accept | Assert id cố định đỏ, task cấm làm yếu test | [task-01:26](task-01-no-duplicate-after-save.md#L26) | [bom-code-cell.test.tsx:161](../../frontend/src/plugins/sales/estimate/tests/bom-code-cell.test.tsx#L161) | Được phép đổi assert | PASS |
| F3 | accept | AC-02 không có test đỏ trước khi sửa | [task-01:24](task-01-no-duplicate-after-save.md#L24) | [EstimateCodeCell.tsx:38-42](../../frontend/src/plugins/sales/estimate/components/EstimateCodeCell.tsx#L38-L42) | Ca ghép đỏ trên code hiện tại | PASS |
| F4 | accept | Dòng thêm lúc đang lưu mất khỏi `localStorage` | [task-01:27](task-01-no-duplicate-after-save.md#L27) | [useDraftHistory.ts:189](../../frontend/src/plugins/sales/estimate/hooks/useDraftHistory.ts#L189) | Bước 6 ghi lại nháp | PASS |
| F5 | accept | Báo giá dùng `reset()` mà không được kiểm thử | [task-01:36](task-01-no-duplicate-after-save.md#L36) | [QuotationPricingEditor.tsx:181-185](../../frontend/src/plugins/sales/quotation/components/QuotationPricingEditor.tsx#L181-L185) | Command đã gồm `sales/quotation` | PASS |
| F6 | accept | Tra lỗi một phần không nêu mã, dán lại tạo trùng | [task-02:27](task-02-exact-code-lookup.md#L27) | [EstimateCodeCell.tsx:244](../../frontend/src/plugins/sales/estimate/components/EstimateCodeCell.tsx#L244) | Thông báo nêu đúng mã lỗi | PASS |
| F7 | accept | Re-export qua gateway bị ESLint cấm, không chạy lint | [task-02:24](task-02-exact-code-lookup.md#L24) | [eslint.config.mjs](../../frontend/eslint.config.mjs) | Hàm bọc và `eslint` trong Command | PASS |

- Closure replay trên giấy do một reviewer của round 1 thực hiện (được gọi lại, không phải context mới); không phải người viết bản sửa. Ca test mới chưa chạy vì code chưa có.
- Sweep: đọc lại 4 file; deltas F1–F7 và cụm "của dòng đã lưu" ở task 01; không còn mâu thuẫn. 3 task chuyển `pending`.
- Thực thi (2026-12-12): 3 task `done`. Đi thử UI thật với `director` (thấy giá) và `engineer_a` (không thấy giá) trên DT_2026_0008, giữ lại dữ liệu demo. Với role mẫu chỉ giám đốc vừa sửa được dự toán vừa xem được giá.
- GATE-DONE (2026-12-12): người dùng chốt hoàn thành sau khi xem receipt 3 task và kết quả đi thử UI.
