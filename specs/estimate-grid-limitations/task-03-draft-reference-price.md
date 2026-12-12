# Task 03 — Giá tham khảo trên dòng nháp

Status: done

## Outcome
Người có quyền xem giá thấy đơn giá, thành tiền và tổng của dòng mới ngay trước khi Lưu; người không có quyền không thấy gì.

## Scope
- In: ghi `new:<id>:unitCost` khi vật tư trả `referencePrice` (`null` ghi `0`, không có khoá thì không ghi).
- Out: gõ đơn giá cho dòng mới; gửi giá lên server.

## Coverage
- CP-03

## Ownership
- Modify: `frontend/src/plugins/sales/estimate/components/EstimateCodeCell.tsx`
- Modify: `frontend/src/plugins/sales/estimate/tests/bom-code-cell.test.tsx`, `tests/bom-save-bar.test.tsx`, `tests/unit-cost-grid.test.tsx`
- Read: `utils/estimate-drafts.ts`, `utils/draft-storage.ts`, `components/EstimateBomGrid.tsx`

## Steps
1. Test: dòng mới từ vật tư có `referencePrice` hiện đúng đơn giá và thành tiền; payload `create` không có `unitCost`.
2. Ghi khoá giá trong `newLineEntries`.
3. Test: người không có `reference_price:read` không thấy cột giá và copy không kèm giá.
4. Đi thử UI thật với hai tài khoản (có và không có quyền giá), giữ lại dữ liệu demo.

## Acceptance
- AC-04, AC-05 (xem plan).

## Dependencies
- task-02-exact-code-lookup.md

## Verification Plan
- Command: `docker exec panelx-frontend npx vitest run src/plugins/sales/estimate && docker exec panelx-frontend npx tsc --noEmit && docker exec panelx-backend npx jest src/plugins/catalog/item/item.controller.spec.ts`
- Named probe: ca mới trong ba file test; ca "never to an engineer" trong `item.controller.spec.ts`
- Reachability: container `panelx-frontend`, `panelx-backend` đang chạy
- Oracle: mọi test xanh, số test > 0
- Counterexample: bỏ dòng ghi khoá giá thì ca ở bước 1 đỏ
- Artifacts: ephemeral

## Failure Protocol
Dừng; không mở rộng phạm vi, không đổi Command hay làm yếu test; ghi kỳ vọng so với thực tế; sau 3 vòng thất bại thì hỏi người dùng.

## Receipt

Verification: PASS
Command: docker exec panelx-frontend npx vitest run src/plugins/sales/estimate && docker exec panelx-frontend npx tsc --noEmit && docker exec panelx-backend npx jest src/plugins/catalog/item/item.controller.spec.ts
Exit: 0
Base: 0439e081a83720bbc3eee6096231239222c8e368
Head: 5a29dc0ca6f6d73285b7c3490242c19247c48fb33a0238f1a7b09ce95819a9d7
```text
$ docker exec panelx-frontend npx vitest run src/plugins/sales/estimate && docker exec panelx-frontend npx tsc --noEmit && docker exec panelx-backend npx jest src/plugins/catalog/item/item.controller.spec.ts
 RUN  v4.1.10 /app
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx (41 tests) 5812ms
 ✓ src/plugins/sales/estimate/tests/bom-code-cell.test.tsx (14 tests) 2824ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-edit.test.tsx (11 tests) 2198ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-grid.test.tsx (17 tests) 1910ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts (22 tests) 231ms
 ✓ src/plugins/sales/estimate/tests/draft-persistence.test.tsx (14 tests) 134ms
 Test Files  34 passed (34)
      Tests  401 passed (401)
PASS src/plugins/catalog/item/item.controller.spec.ts (60.858 s)
Test Suites: 1 passed, 1 total
Tests:       45 passed, 45 total
```
