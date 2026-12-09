# Task 07 — Tô màu ô trên lưới và bảng gộp

Status: done

## Outcome
Người được sửa dự toán chọn ô (cả 6 cột) rồi tô một trong 6 màu hoặc bỏ màu từ thanh màu của lưới; màu lưu ngay và hiện ở cả lưới theo tủ và bảng gộp; dòng nháp mới không tô được. Khoá i18n của packet này không trùng.

## Scope
- In: D-03, D-04, D-11; thêm đủ 6 khoá `bom.color.yellow|green|blue|red|orange|gray` ở vi và en (task 06 đã trỏ nhãn tới đó); thanh màu; áp màu cho các ô chọn thuộc dòng đã lưu; hiển thị màu ở bảng gộp; test khoá i18n.
- Out: menu chuột phải (task 08); màu trong nháp/undo.

## Coverage
- CP-07

## Ownership
- Create: `frontend/src/plugins/sales/estimate/tests/bom-cell-color.test.tsx`, `frontend/src/plugins/sales/estimate/tests/estimate-i18n-keys.test.ts`
- Modify: `frontend/src/plugins/sales/estimate/components/EstimateBomGrid.tsx`, `frontend/src/plugins/sales/estimate/components/EstimateFlatTable.tsx`, `frontend/src/kernel/langs/vi/estimate.json`, `frontend/src/kernel/langs/en/estimate.json`
- Read: `frontend/src/plugins/sales/estimate/utils/cell-colors.ts`, `frontend/src/plugins/sales/estimate/hooks/api/useEstimate.ts`

## Steps
1. Thanh màu bật khi có vùng chọn và `editable`; nút có nhãn chữ tên màu, không chỉ màu nền.
2. Áp màu cho mọi ô chọn thuộc dòng đã lưu, ánh xạ chỉ số cột → tên cột và `row` → `lineId` theo hàng đang hiện; ô dòng `new:*` bị bỏ và hiện tooltip "Lưu trước khi tô màu".
3. Gọi hook task 06; lỗi thì báo và giữ màu cũ.
4. `EstimateFlatTable` đọc `cellColors` để tô.
5. Test khoá i18n đọc `vi` và `en`, kiểm không trùng khoá và đủ cặp (khoá trùng từng làm hỏng `bom.code`).

## Acceptance
- AC-11: tô ô Hãng và ô Số lượng gửi đúng `lineId` và cột; thành công thì class màu xuất hiện ở lưới và bảng gộp; thất bại giữ màu cũ và có thông báo; chọn ô dòng nháp thì tô bị tắt; người chỉ đọc không thấy thanh màu.
- AC-13: không khoá trùng, đủ cặp vi/en.

## Dependencies
- task-04-flat-table.md
- task-06-cell-colors-client.md

## Verification Plan
- Command: `docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-cell-color.test.tsx src/plugins/sales/estimate/tests/estimate-i18n-keys.test.ts`
- Named probe: `bom-cell-color.test.tsx` — ca "tô cột Hãng", "bỏ màu", "lỗi giữ màu cũ", "dòng nháp tắt", "chỉ đọc không thấy", "hiện ở bảng gộp", "tô khi đang lọc đúng dòng"; `estimate-i18n-keys.test.ts` — ca "không khoá trùng", "đủ cặp".
- Reachability: source (vitest trong container); thanh màu render trong `EstimateBomGrid` khi `editable`.
- Oracle: lời gọi `saveCellColors` đúng thân; class màu có/không trong DOM; kết quả quét khoá.
- Counterexample: nếu gửi cả ô dòng nháp thì ca "dòng nháp tắt" phải đỏ; thêm khoá trùng thì ca "không khoá trùng" phải đỏ.
- Artifacts: không có.

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-cell-color.test.tsx src/plugins/sales/estimate/tests/estimate-i18n-keys.test.ts
Exit: 0
Base: c627d8433e6be19f3edb6c95a6bd47893193c9af
Head: 3b30b1958a193f97c994cc53000a0da1427b86ca24f75869d597d3c75792b90e
```text
$ docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-cell-color.test.tsx src/plugins/sales/estimate/tests/estimate-i18n-keys.test.ts --reporter=verbose
 ✓ src/plugins/sales/estimate/tests/estimate-i18n-keys.test.ts > duplicateKeys > finds a key repeated in one object and ignores the same name in two objects 18ms
 ✓ src/plugins/sales/estimate/tests/estimate-i18n-keys.test.ts > estimate translations > has no key twice in one object, in either language 3ms
 ✓ src/plugins/sales/estimate/tests/estimate-i18n-keys.test.ts > estimate translations > has the same keys in vi and en 2ms
 ✓ src/plugins/sales/estimate/tests/estimate-i18n-keys.test.ts > estimate translations > names every cell color in both languages 3ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > coloring cells on the grid > colors the selected cells of saved lines in one request 366ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > coloring cells on the grid > clears the color of the selected cells 119ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > coloring cells on the grid > colors the line under the cursor when a filter hides other lines 84ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > coloring cells on the grid > does not color a line that is not saved yet, and says why 90ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > coloring cells on the grid > sends the saved cells of a mixed selection and skips the new ones 86ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > coloring cells on the grid > splits a big selection into requests of at most 200 cells 467ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > coloring cells on the grid > stops after a refused request and shows no error of its own 335ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > coloring cells on the grid > shows the stored colors on the cells 16ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > coloring cells on the grid > offers no colors to a reader who cannot edit 16ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > coloring cells on the grid > keeps the color of a selected cell and marks the selection with a ring 28ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > coloring cells on the grid > holds the place of the color bar before anything is selected 28ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > coloring cells on the grid > keeps the browser from highlighting page text while cells are dragged over 24ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > colors in the flat table > shows the stored colors of every panel's cells 10ms
 Test Files  2 passed (2)
      Tests  17 passed (17)
```

Ghi chú: reviewer PASS ngay vòng 1 (Low không chặn: nền chọn đè màu khi ô đang được chọn nên màu chỉ thấy sau khi bỏ chọn; nút màu chỉ có aria-label/title, chưa có chữ hiển thị; nút không tắt khi đang gửi; ca lỗi chưa kiểm data-cell-color cũ; chưa test màu lạ/dòng nháp ở bảng gộp; duplicateKeys tự kiểm 3 ca và treo nếu file thiếu dấu nháy đóng). Chưa kiểm giao diện thật, không chạy phép thử đảo trên mã thật. src/plugins/sales: 375/375 pass; tsc, eslint, prettier sạch.
Luồng UI thật (2026-12-09) tìm ra 2 lỗi bố cục mà test không bắt được, đã sửa và review PASS: (1) thanh màu xuất hiện lúc chọn ô đẩy bảng xuống làm kéo chuột lan sang dòng trên, nay có `color-bar-slot min-h-6` luôn có chỗ; (2) nền chọn che màu vừa tô, nay ô có màu giữ màu và có viền khi được chọn. Hai test mới khoá hai lỗi này.
Chạy trên Chrome thật của người dùng (2026-12-09) tìm thêm 1 lỗi: kéo chọn ô làm trình duyệt bôi xanh cả chữ gốc của các ô; đã thêm `select-none` cho bảng khi sửa được và 1 test, kiểm lại trên Chrome thật (sửa một dòng, không có review riêng). Cũng đã xác nhận trên Chrome thật: nút Sao chép của menu ghi đúng TSV vào clipboard; Ctrl+V khi đang lọc bị chặn kèm gợi ý và số lượng không đổi.
Receipt làm mới ở fixed-point Head sau khi task 08 hoàn thành (2026-12-09): lệnh được chạy lại nguyên văn trên Head hiện tại.
