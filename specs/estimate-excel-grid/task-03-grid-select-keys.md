# Task 03 — Chọn ô, phím di chuyển, Ghi chú qua nháp

Status: done

## Outcome
Trên lưới BOM, người dùng bôi vùng ô chữ nhật bằng chuột hoặc Shift+mũi tên, đi lại bằng Tab/Enter/mũi tên, và ô Ghi chú ghi vào nháp thay vì lưu server ngay.

## Scope
- In: vùng chọn trong một tủ cho cột Số lượng và Ghi chú; phím di chuyển; Ghi chú đi qua `Drafts`; cột Thiếu (`requiredByItem`) và tổng đọc nháp mới; cập nhật mock `EstimateEditor` của các test hiện có.
- Out: copy/paste (task 04), nút Lưu (task 05), sửa Mã/Tên/Hãng/ĐV.

## Coverage
- CP-03

## Ownership
- Modify: `frontend/src/plugins/sales/estimate/components/EstimateBomGrid.tsx`, `frontend/src/plugins/sales/estimate/components/EstimateEditor.tsx`, `frontend/src/plugins/sales/estimate/tests/estimate-free-line.test.tsx`, `frontend/src/plugins/sales/estimate/tests/estimate-stock-columns.test.tsx`
- Create: `frontend/src/plugins/sales/estimate/tests/bom-grid-select.test.tsx`
- Read: `frontend/src/plugins/sales/estimate/hooks/useDraftHistory.ts`

## Steps
1. Ô Ghi chú (đang ghi thẳng server qua `edits.updateBomLine`, EstimateBomGrid.tsx:344-364) chuyển sang `setDraft` kiểu `note`.
2. Vùng chọn: trạng thái `{anchor, focus}` theo (dòng, cột); kéo chuột và Shift+mũi tên mở rộng; Tab/Enter/mũi tên di chuyển ô đang sửa.
3. `requiredByItem` và `liveTotals` dùng nháp mới (số lượng và dòng mới) → cột Thiếu đổi ngay khi gõ.
4. Lưới hiển thị cả dòng nháp mới (id tạm âm từ task 02), đánh dấu "mới", gộp vào `requiredByItem` và tổng.
5. Cập nhật hai test cũ cho khớp prop/mock mới, không bỏ assertion.

## Acceptance
- AC-07: Tab chuyển sang ô kế; Shift+mũi tên mở rộng vùng; sửa Ghi chú không gọi server; đổi số lượng làm cột Thiếu đổi ngay.

## Dependencies
- task-02-draft-history.md

## Verification Plan
- Command: `docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-grid-select.test.tsx src/plugins/sales/estimate/tests/estimate-free-line.test.tsx src/plugins/sales/estimate/tests/estimate-stock-columns.test.tsx` (trong container `panelx-frontend`, workdir `/app`; host không có dependency; người dùng chốt cách chạy trong container 2026-12-08)
- Named probe: "moves with Tab and arrows", "extends selection with Shift+arrow", "note edit stays in draft", "shortage follows draft quantity"
- Reachability: vitest + Testing Library; cách mock `EstimateEditor` theo hai test hiện có
- Oracle: pass; bốn tên probe có mặt; không có `skip`/`todo`
- Counterexample: nếu ghi chú vẫn gọi `updateBomLine` thì test "note edit stays in draft" phải đỏ
- Artifacts: không

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-grid-select.test.tsx src/plugins/sales/estimate/tests/estimate-free-line.test.tsx src/plugins/sales/estimate/tests/estimate-stock-columns.test.tsx
Exit: 0
Base: 5756a9e76920abd7b6ced7e368d1d06fa4d0db0d
Head: 9c17048b8920817d5362d00de65e26bc80d36e227c217216bf6928ce9c5c2960
```text
$ docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-grid-select.test.tsx src/plugins/sales/estimate/tests/estimate-free-line.test.tsx src/plugins/sales/estimate/tests/estimate-stock-columns.test.tsx
 RUN  v4.1.10 /app
 ✓ src/plugins/sales/estimate/tests/estimate-stock-columns.test.tsx (5 tests) 458ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-select.test.tsx (6 tests) 884ms
     ✓ moves with Tab and arrows  374ms
 ✓ src/plugins/sales/estimate/tests/estimate-free-line.test.tsx (9 tests) 1074ms
     ✓ adds a free-hand line from its name and unit, with quantity 1 and no empty brand  410ms
 Test Files  3 passed (3)
      Tests  20 passed (20)
   Start at  14:14:14
   Duration  19.46s (transform 31.68s, setup 1.43s, import 44.92s, tests 2.42s, environment 7.62s)
```
