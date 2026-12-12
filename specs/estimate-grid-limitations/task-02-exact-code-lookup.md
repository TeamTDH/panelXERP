# Task 02 — Tra mã chính xác

Status: done

## Outcome
Mã có trong catalog luôn được nhận ra khi dán cột mã hoặc gõ mã vào dòng đã lưu.

## Scope
- In: `findByCode` dùng `resolveItemCode` rồi `getItem`; dán cột mã thì nêu tên các mã tra lỗi.
- Out: gợi ý khi đang gõ (vẫn dùng tìm kiếm, 8 kết quả); API backend.

## Coverage
- CP-02

## Ownership
- Modify: `frontend/src/plugins/sales/estimate/components/EstimateCodeCell.tsx`
- Modify: `frontend/src/plugins/catalog/_shared/gateways/item-gateway.ts`
- Modify: `frontend/src/plugins/sales/estimate/tests/bom-code-cell.test.tsx`, `tests/bom-identity-edit.test.tsx`
- Modify: `frontend/src/kernel/langs/vi/estimate.json`, `frontend/src/kernel/langs/en/estimate.json`
- Read: `components/EstimateLineCodeCell.tsx`, `frontend/src/plugins/catalog/item/services/item.service.ts`

## Steps
1. Thêm test: mã đúng không nằm trong kết quả tìm kiếm vẫn tạo dòng. Chạy, thấy đỏ.
2. Thêm hàm bọc trong `item-gateway.ts` cho tra chính xác và lấy chi tiết, giống `fetchItemPickerPage`; không re-export (ESLint cấm).
3. `findByCode`: `resolve` → nếu `code` trùng (không phân biệt hoa thường) thì `getItem(id)`, không thì `null`. 404 và mã dài hơn 255 ký tự trả `null`; lỗi khác ném ra để hiện "tra cứu lỗi".
4. Bỏ comment `shortcut:` cũ; cập nhật mock gateway trong hai file test.
5. Test: một mã tra bị lỗi trong lúc dán → thông báo nêu đúng mã đó, các mã khác vẫn thành dòng. Truyền danh sách mã vào `lookupFailed` ở cả hai file ngôn ngữ.

## Acceptance
- AC-03 (xem plan).

## Dependencies
- task-01-no-duplicate-after-save.md

## Verification Plan
- Command: `docker exec panelx-frontend npx vitest run src/plugins/sales/estimate && docker exec panelx-frontend npx tsc --noEmit && docker exec panelx-frontend npx eslint src/plugins/sales/estimate src/plugins/catalog/_shared`
- Named probe: ca mới trong `bom-code-cell.test.tsx` (mã đúng, mã khác hoa thường, 404, lỗi mạng)
- Reachability: container `panelx-frontend` đang chạy
- Oracle: mọi test xanh, tsc và eslint không lỗi
- Counterexample: bản đọc 50 hit phải làm ca ở bước 1 đỏ
- Artifacts: ephemeral

## Failure Protocol
Dừng; không mở rộng phạm vi, không đổi Command hay làm yếu test; ghi kỳ vọng so với thực tế; sau 3 vòng thất bại thì hỏi người dùng.

## Receipt

Verification: PASS
Command: docker exec panelx-frontend npx vitest run src/plugins/sales/estimate && docker exec panelx-frontend npx tsc --noEmit && docker exec panelx-frontend npx eslint src/plugins/sales/estimate src/plugins/catalog/_shared
Exit: 0
Base: 0439e081a83720bbc3eee6096231239222c8e368
Head: 5a29dc0ca6f6d73285b7c3490242c19247c48fb33a0238f1a7b09ce95819a9d7
```text
$ docker exec panelx-frontend npx vitest run src/plugins/sales/estimate && docker exec panelx-frontend npx tsc --noEmit && docker exec panelx-frontend npx eslint src/plugins/sales/estimate src/plugins/catalog/_shared
 RUN  v4.1.10 /app
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx (41 tests) 5247ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-edit.test.tsx (11 tests) 1953ms
 ✓ src/plugins/sales/estimate/tests/bom-code-cell.test.tsx (14 tests) 2783ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-grid.test.tsx (17 tests) 1330ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts (22 tests) 210ms
 ✓ src/plugins/sales/estimate/tests/draft-persistence.test.tsx (14 tests) 126ms
 Test Files  34 passed (34)
      Tests  401 passed (401)
```
