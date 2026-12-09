# Task 04 — Bảng phẳng chỉ xem xuyên các tủ

Status: done

## Outcome
Nút "Theo tủ / Gộp" ở `EstimateEditor`. Chế độ gộp hiện mọi dòng BOM của mọi tủ trong một bảng chỉ đọc có cột Tủ đầu tiên, lọc được; quay lại không mất nháp hay bộ lọc.

## Scope
- In: D-08; hàm dựng dòng hiển thị dùng chung với lưới; `EstimateFlatTable`; nút chuyển; bộ lọc dùng chung; ẩn cột giá và bộ lọc cột giá khi không có quyền.
- Out: sửa/dán/Lưu/thêm/xoá ở chế độ gộp; màu ô (task 07).

## Coverage
- CP-04

## Ownership
- Create: `frontend/src/plugins/sales/estimate/components/EstimateFlatTable.tsx`, `frontend/src/plugins/sales/estimate/tests/bom-flat-table.test.tsx`
- Modify: `frontend/src/plugins/sales/estimate/components/EstimateEditor.tsx`, `frontend/src/plugins/sales/estimate/components/EstimateBomGrid.tsx`, `frontend/src/kernel/langs/vi/estimate.json`, `frontend/src/kernel/langs/en/estimate.json`
- Read: `frontend/src/plugins/sales/estimate/hooks/useEstimateEditor.ts`

## Steps
1. Rút hàm dựng dòng hiển thị khỏi thân `EstimateBomGrid` (dòng 197-213, 584-594) thành hàm dùng chung gồm dòng nháp mới theo tủ, số lượng/đơn giá nháp, cột Thiếu theo `requiredByItem` toàn bản → test hiện có của lưới vẫn xanh.
2. `EstimateFlatTable`: một hàng mỗi dòng của mọi tủ, cột Tủ đầu, ô chỉ đọc, bộ lọc D-05 dùng state ở Editor.
3. `EstimateEditor` giữ cờ chế độ trong state, không gọi `reset`/`discard` khi chuyển.
4. Không gắn `onPaste`/`onCopy` sửa; khi `!canSeePrice` không có cột giá và không có nút lọc cột giá trong DOM.
5. Khoá i18n `bom.flat.*`.

## Acceptance
- AC-06: đủ dòng hai tủ và cột Tủ; lọc Hãng thu hẹp hàng; không có ô nhập; sửa một ô ở chế độ theo tủ rồi chuyển qua lại, nháp và bộ lọc còn nguyên; người không có quyền giá không thấy cột giá và nút lọc giá; số liệu Thiếu giống lưới.

## Dependencies
- task-03-column-resize.md

## Verification Plan
- Command: `docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-flat-table.test.tsx src/plugins/sales/estimate/tests/estimate-stock-columns.test.tsx`
- Named probe: `bom-flat-table.test.tsx` — ca "đủ dòng hai tủ", "chỉ đọc", "lọc", "giữ nháp và lọc khi chuyển", "ẩn cột giá và lọc giá", "dòng nháp mới hiện", "Thiếu khớp lưới"; `estimate-stock-columns.test.tsx` — hồi quy sau khi rút hàm dùng chung.
- Reachability: source (vitest trong container); nút chuyển render trong `EstimateEditor` khi bản có tủ.
- Oracle: số hàng, số `input`, `present` của nháp trước/sau, giá trị cột Thiếu.
- Counterexample: nếu chuyển chế độ gọi `reset` thì ca "giữ nháp" phải đỏ.
- Artifacts: không có.

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-flat-table.test.tsx src/plugins/sales/estimate/tests/estimate-stock-columns.test.tsx
Exit: 0
Base: c627d8433e6be19f3edb6c95a6bd47893193c9af
Head: 3b30b1958a193f97c994cc53000a0da1427b86ca24f75869d597d3c75792b90e
```text
$ docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-flat-table.test.tsx src/plugins/sales/estimate/tests/estimate-stock-columns.test.tsx --reporter=verbose
 ✓ src/plugins/sales/estimate/tests/estimate-stock-columns.test.tsx > EstimateBomGrid stock columns > shows the shortage of 4 per panel over 2 panels against 5 available 131ms
 ✓ src/plugins/sales/estimate/tests/estimate-stock-columns.test.tsx > EstimateBomGrid stock columns > counts an item across every panel of the revision, not per line 34ms
 ✓ src/plugins/sales/estimate/tests/estimate-stock-columns.test.tsx > EstimateBomGrid stock columns > finds no shortage for 0.1 per panel over 3 panels against 0.3 available 55ms
 ✓ src/plugins/sales/estimate/tests/estimate-stock-columns.test.tsx > EstimateBomGrid stock columns > hides the columns and sends no request without stock:availability 35ms
 ✓ src/plugins/sales/estimate/tests/estimate-stock-columns.test.tsx > EstimateBomGrid stock columns > shows a placeholder while loading and a dash on error, leaving the quantity editable 86ms
 ✓ src/plugins/sales/estimate/tests/bom-flat-table.test.tsx > flat table > lists every line of every panel with its panel and cannot be edited 398ms
 ✓ src/plugins/sales/estimate/tests/bom-flat-table.test.tsx > flat table > shows unsaved new lines and the quantities typed in 177ms
 ✓ src/plugins/sales/estimate/tests/bom-flat-table.test.tsx > flat table > filters across panels and keeps its filters and the draft when switching 311ms
 ✓ src/plugins/sales/estimate/tests/bom-flat-table.test.tsx > flat table > hides the price columns without the price permission 125ms
 ✓ src/plugins/sales/estimate/tests/bom-flat-table.test.tsx > flat table > shows the price columns to a reader who may see prices 136ms
 ✓ src/plugins/sales/estimate/tests/bom-flat-table.test.tsx > flat table > shows the same shortage as the grid 217ms
 ✓ src/plugins/sales/estimate/tests/bom-flat-table.test.tsx > flat table > reads the stock of an unsaved line whose item no saved line has 106ms
 Test Files  2 passed (2)
      Tests  12 passed (12)
```

Ghi chú: reviewer vòng 1 FAIL (High: regex revisionItemIds mất dấu `\` khi tách hàm; Medium: test không chạm dòng nháp), đã sửa 1 vòng; test mới đã chạy ra đỏ với regex lỗi (nhận "-" thay vì "2") rồi xanh; vòng 2 PASS. Chế độ Gộp có một bộ lọc riêng cho mọi tủ và chưa có bộ lọc cột Tủ (ghi ở Review log, cần xác nhận ở GATE-DONE). Chưa kiểm giao diện thật. src/plugins/sales: 355/355 pass; tsc, eslint, prettier sạch.
Receipt làm mới ở fixed-point Head sau khi task 08 hoàn thành (2026-12-09): lệnh được chạy lại nguyên văn trên Head hiện tại.
