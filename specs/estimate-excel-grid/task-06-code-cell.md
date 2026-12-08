# Task 06 — Gõ mã có gợi ý, dán cột mã

Status: done

## Outcome
Ô Mã của dòng mới gõ tới đâu gợi ý danh mục tới đó, chọn xong tự điền tên, hãng, ĐV; dán một cột mã thêm các dòng mới vào nháp; mã ngoài danh mục chỉ báo lỗi ô.

## Scope
- In: ô Mã có gợi ý dùng lại nguồn tìm của picker (`fetchItemPickerPage`); dán cột mã tra mã theo lô (tối đa 200) rồi tạo dòng nháp; mã không có trong danh mục đánh dấu lỗi ô và không tạo dòng.
- Out: đổi mã dòng đã lưu; tạo dòng tự do từ mã lạ; cột Đơn giá.

## Coverage
- CP-06

## Ownership
- Create: `frontend/src/plugins/sales/estimate/components/EstimateCodeCell.tsx`, `frontend/src/plugins/sales/estimate/tests/bom-code-cell.test.tsx`
- Modify: `frontend/src/plugins/sales/estimate/components/EstimateBomGrid.tsx` (gắn ô Mã), `frontend/src/kernel/langs/en/estimate.json`, `frontend/src/kernel/langs/vi/estimate.json` (khoá `bom.code.*`)
- Read: `frontend/src/plugins/sales/estimate/components/EstimateItemPicker.tsx`, `frontend/src/plugins/catalog/_shared/gateways/item-gateway.ts`

## Steps
1. `EstimateCodeCell`: gọi `fetchItemPickerPage` theo từ khoá, chọn bằng phím.
2. Chọn xong thêm dòng nháp có `itemId` và thông tin sao chép từ item.
3. Dán cột mã: tra từng mã bằng `fetchItemPickerPage` với từ khoá là mã và chỉ nhận kết quả khớp chính xác `code` (tối đa 200 lượt gọi, chạy tuần tự có giới hạn song song 5);  mã khớp thêm dòng nháp, mã lạ đánh dấu lỗi ô (D-07). Danh sách trả về không chứa giá cho người không có quyền (đã do backend `presentItemPage` xử lý).

## Acceptance
- AC-12: gõ "MCCB" hiện gợi ý, chọn một mục điền tên, hãng, ĐV; dán 3 mã trong đó 1 mã lạ thêm 2 dòng nháp và đánh dấu 1 ô lỗi; dán hơn 200 mã chỉ xử lý 200 và báo phần còn lại.

## Dependencies
- task-01-bulk-bom-api.md
- task-02-draft-history.md
- task-04-clipboard-fill.md
- task-05-save-bar-conflict.md

## Verification Plan
- Command: `docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-code-cell.test.tsx` (trong container `panelx-frontend`, workdir `/app`; host không có dependency; người dùng chốt cách chạy trong container 2026-12-08)
- Named probe: "suggests items while typing", "fills name brand unit on choice", "unknown pasted code marks cell without row", "caps a paste at 200 codes"
- Reachability: vitest; mock `fetchItemPickerPage` `[UNVERIFIED: cần đọc cách mock hiện có]`
- Oracle: pass; bốn tên probe có mặt; không có `skip`/`todo`
- Counterexample: nếu mã lạ vẫn tạo dòng thì probe thứ ba phải đỏ
- Artifacts: không

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-code-cell.test.tsx
Exit: 0
Base: 5756a9e76920abd7b6ced7e368d1d06fa4d0db0d
Head: 399a6d4a99db752a0d549a6f857f361620e3975c36c6fa45764ba8f59d08f482
```text
$ docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-code-cell.test.tsx --reporter=verbose
 RUN  v4.1.10 /app
 ✓ src/plugins/sales/estimate/tests/bom-code-cell.test.tsx > the code cell > suggests items while typing 453ms
 ✓ src/plugins/sales/estimate/tests/bom-code-cell.test.tsx > the code cell > fills name brand unit on choice 276ms
 ✓ src/plugins/sales/estimate/tests/bom-code-cell.test.tsx > the code cell > unknown pasted code marks cell without row 32ms
 ✓ src/plugins/sales/estimate/tests/bom-code-cell.test.tsx > the code cell > caps a paste at 200 codes 19ms
 ✓ src/plugins/sales/estimate/tests/bom-code-cell.test.tsx > the code cell > allocates temporary ids against the draft at write time 8ms
 ✓ src/plugins/sales/estimate/tests/bom-code-cell.test.tsx > the code cell > keeps the column header key a plain string 1ms
 Test Files  1 passed (1)
      Tests  6 passed (6)
   Duration  3.02s (transform 745ms, setup 301ms, import 779ms, tests 795ms, environment 911ms)
```
