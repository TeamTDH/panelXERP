# Task 04 — Copy/paste TSV và điền loạt

Status: done

## Outcome
Người dùng Ctrl+C vùng chọn, Ctrl+V khối TSV từ Excel/Google Sheet, hoặc gõ một giá trị rồi áp cho cả vùng chọn.

## Scope
- In: parser TSV (ngoặc kép, `""`, CRLF, bỏ dòng cuối rỗng); quy tắc số D-04; dán chỉ vào dòng đang có, phần thừa bỏ và báo; giá trị sai không áp và báo theo ô; copy không kèm cột giá khi thiếu quyền; giới hạn kích thước dán bằng 200 phần tử như D-03.
- Out: tạo dòng khi dán quá cuối; dán cột mã (task 06); cột Đơn giá.

## Coverage
- CP-04

## Ownership
- Create: `frontend/src/plugins/sales/estimate/utils/grid-clipboard.ts`, `frontend/src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx`
- Modify: `frontend/src/plugins/sales/estimate/components/EstimateBomGrid.tsx`
- Read: `frontend/src/plugins/sales/estimate/utils/estimate-drafts.ts`

## Steps
1. `grid-clipboard.ts`: `parseTsv` và `parseQuantity` (D-04, bỏ khoảng trắng và nbsp trước khi đọc: "1,5"→1,5; "1.500,5"→1500,5; "1.500"→1500; tối đa 3 chữ số thập phân; >1.000.000 hoặc ≤0 là lỗi).
2. Dán: ghi các ô hợp lệ bằng `setMany` (một bước undo); trả danh sách lỗi theo ô và số dòng bị bỏ.
3. Copy: TSV của vùng chọn, bỏ cột giá nếu `ItemPermission.referencePriceRead` thiếu.
4. Điền loạt: gõ giá trị vào vùng chọn rồi xác nhận.

## Acceptance
- AC-08: dán TSV 3×2 vào ô đầu điền đúng 6 ô; "abc", "-1", "1.000.001" không áp và báo ô; "1,5", "1.500,5", "1.500" ra 1,5, 1500,5, 1500; ô quote nhiều dòng và dòng cuối rỗng không sinh hàng ma; dán dài hơn số dòng chỉ áp vào dòng đang có và báo số dòng bỏ.
- AC-08 (điền loạt): gõ một giá trị rồi xác nhận thì mọi ô trong vùng chọn nhận giá trị đó trong một bước undo.
- AC-09: người không có quyền giá copy ra TSV không có cột giá.

## Dependencies
- task-03-grid-select-keys.md

## Verification Plan
- Command: `docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx` (trong container `panelx-frontend`, workdir `/app`; host không có dependency; người dùng chốt cách chạy trong container 2026-12-08)
- Named probe: "pastes a TSV block", "reads Vietnamese numbers", "keeps quoted multi-line note", "ignores trailing empty row", "reports skipped rows", "fills selection with one value", "reads 1.000.000 and nbsp-padded numbers", "copy omits price columns without permission"
- Reachability: vitest + Testing Library
- Oracle: pass; tám tên probe có mặt; không có `skip`/`todo`
- Counterexample: nếu copy vẫn kèm cột giá khi thiếu quyền thì probe cuối phải đỏ; nếu "1.500" ra 1,5 thì probe số phải đỏ
- Artifacts: không

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx
Exit: 0
Base: 5756a9e76920abd7b6ced7e368d1d06fa4d0db0d
Head: d7e649b829d6b5a4249243b0666e22927d51184012b86c42327c1ae0076ee37e
```text
$ docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx
 RUN  v4.1.10 /app
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx (13 tests) 856ms
 Test Files  1 passed (1)
      Tests  13 passed (13)
   Start at  14:38:43
   Duration  11.74s (transform 8.15s, setup 291ms, import 9.74s, tests 856ms, environment 676ms)
```
