# Task 05 — Nút Lưu cấp bản, xung đột, khoá nút khi có nháp

Status: done

## Outcome
Người dùng thấy còn nháp chưa lưu, bấm Lưu để gửi cả bản dự toán một lần, nhận báo xung đột khi server đã đổi, và không thể làm mất nháp bằng xoá/verify/thêm dòng.

## Scope
- In: thanh Lưu/Hoàn tác/Làm lại; mutation `saveBomLines` gọi endpoint task 01 kèm `baseUpdatedAt`; 409 giữ nguyên nháp và hỏi tải lại; lỗi 400 theo dòng đánh dấu đúng ô; khoá nút xoá, verify, thêm bằng hộp thoại khi còn nháp; Lưu tắt khi đang gửi; cảnh báo rời trang; `unsaved` của trang = cũ OR `dirty` OR đang gửi.
- Out: tự lưu nháp, đồng bộ nhiều tab.

## Coverage
- CP-05

## Ownership
- Create: `frontend/src/plugins/sales/estimate/components/BomSaveBar.tsx`, `frontend/src/plugins/sales/estimate/tests/bom-save-bar.test.tsx`
- Modify: `frontend/src/plugins/sales/estimate/components/EstimateBomGrid.tsx` (khoá nút xoá/verify/thêm, đánh dấu ô lỗi), `frontend/src/plugins/sales/estimate/hooks/api/useEstimate.ts`, `frontend/src/plugins/sales/estimate/services/estimate.service.ts`, `frontend/src/plugins/sales/estimate/constants.ts`, `frontend/src/plugins/sales/estimate/components/EstimateDetailPage.tsx`, `frontend/src/kernel/langs/en/estimate.json`, `frontend/src/kernel/langs/vi/estimate.json`, `frontend/src/plugins/sales/estimate/hooks/useEstimateEditor.ts` (nháp tự lưu qua `useDraftHistory`, `failedKeys`, `unsaved`), `frontend/src/plugins/sales/estimate/types.ts` (`BulkBomLinesDto`), `frontend/src/plugins/sales/estimate/utils/map-estimate-api-errors.ts` (khoá `stale`), và các test estimate cũ cập nhật theo mô hình Lưu (`estimate-editor`, `estimate-pricing`, `estimate-free-line`, `estimate-stock-columns`)
- Read: `frontend/src/plugins/sales/estimate/hooks/useDraftHistory.ts`, `docs/feature-standard/references/i18n-keys.md`

## Steps
1. Thêm route hằng, hàm service và mutation theo kiểu `useMutationFeedback` đã dùng ở `useEstimate.ts:239-250`.
2. Hàm `toBulkPayload(drafts, revision)` ánh xạ nháp sang `update[]` (dòng có id thật) và `create[]` (id tạm âm, kèm `panelId`) cùng `baseUpdatedAt = revision.updatedAt`.
3. `BomSaveBar`: Lưu bật khi `dirty` và tắt khi đang gửi; Ctrl+Z/Y; `beforeunload`.
4. Chặn Nộp/Định giá bằng `editor.unsaved || dirty || bulk.isPending` (EstimateDetailPage.tsx:137,185,186), không thay thế cờ cũ.
5. Khoá nút xoá/verify/thêm bằng hộp thoại khi `dirty` (trong `EstimateBomGrid.tsx`), có chú thích lý do; refetch hoặc AI prefill khi `dirty` không xoá nháp.
6. Thêm khoá i18n cho cả `en` và `vi` theo quy ước tài liệu (đọc file trước khi sửa).

## Acceptance
- AC-10: sửa một ô → hiện "chưa lưu", Lưu bật; gõ đơn giá khi định giá hoặc sửa số lượng tủ chưa blur vẫn chặn Nộp; đang gửi bulk chặn Nộp; xoá/verify/thêm bị khoá khi còn nháp; Lưu đúp chỉ gửi một request.
- AC-11: 409 giữ nguyên nháp và hiện thông báo xung đột; lỗi theo dòng đánh dấu đúng ô; lưu thành công thì nháp về sạch.

## Dependencies
- task-01-bulk-bom-api.md
- task-02-draft-history.md
- task-03-grid-select-keys.md
- task-04-clipboard-fill.md

## Verification Plan
- Command: `docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-save-bar.test.tsx` (trong container `panelx-frontend`, workdir `/app`; host không có dependency; người dùng chốt cách chạy trong container 2026-12-08)
- Named probe: "shows unsaved and enables save", "unit cost draft still blocks submit", "pending bulk blocks submit", "locks delete verify and add while dirty", "double click sends once", "keeps draft on 409", "marks failing row", "keeps draft on refetch", "maps drafts to update and create payload"
- Reachability: vitest; mock API theo cách các test estimate hiện có (`estimate-editor.test.tsx`) `[UNVERIFIED: cần đọc cách mock]`
- Oracle: pass; chín tên probe có mặt; không có `skip`/`todo`
- Counterexample: nếu cờ `unsaved` cũ bị thay thế hẳn thì probe "unit cost draft still blocks submit" phải đỏ
- Artifacts: không

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-save-bar.test.tsx
Exit: 0
Base: 5756a9e76920abd7b6ced7e368d1d06fa4d0db0d
Head: 4d38cadc0dfebd69e4820ae264e02c6cbf7a939eb6339e1c94a2f063c4606084
```text
$ docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-save-bar.test.tsx --reporter=verbose
 RUN  v4.1.10 /app
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > shows unsaved and enables save 631ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > unit cost draft still blocks submit 235ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > pending bulk blocks submit 219ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > locks delete verify and add while dirty 81ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > double click sends once 167ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > clears the draft after a successful save 198ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > keeps draft on 409 164ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > marks failing row 127ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > keeps draft on refetch 85ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > maps drafts to update and create payload 2ms
 Test Files  1 passed (1)
      Tests  10 passed (10)
   Duration  21.80s (transform 16.79s, setup 358ms, import 18.62s, tests 1.91s, environment 749ms)
```
