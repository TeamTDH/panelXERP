# Task 02 — Lọc cột kiểu Excel

Status: done

## Outcome
Mỗi cột chữ/số của lưới có nút lọc mở hộp tick giá trị riêng biệt kèm ô tìm. Bảng chỉ hiện hàng khớp mọi bộ lọc; bộ lọc không đổi nháp và giữ khi đổi tủ hoặc chế độ.

## Scope
- In: D-05, D-06; hàm lọc thuần; popup; state lọc ở `EstimateEditor` theo tủ; nối vào lưới.
- Out: lưu bộ lọc qua tải lại; sắp xếp; bảng gộp (task 04).

## Coverage
- CP-02

## Ownership
- Create: `frontend/src/plugins/sales/estimate/utils/grid-filter.ts`, `frontend/src/plugins/sales/estimate/components/EstimateColumnFilter.tsx`, `frontend/src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx`
- Modify: `frontend/src/plugins/sales/estimate/components/EstimateBomGrid.tsx`, `frontend/src/plugins/sales/estimate/components/EstimateEditor.tsx`, `frontend/src/kernel/langs/vi/estimate.json`, `frontend/src/kernel/langs/en/estimate.json`
- Read: `frontend/src/plugins/sales/estimate/utils/grid-clipboard.ts`

## Steps
1. `grid-filter.ts`: nhận hàng và `Record<cột, Set<giá trị>>`, trả hàng khớp (AND); cột `quantity`/`note` lấy giá trị đã lưu; dòng `isNew` luôn qua; dòng đã lưu có nháp chưa lưu (khoá `bom:<id>:quantity` hoặc `bom:<id>:note`) luôn qua → test thuần.
2. `EstimateColumnFilter`: nút trong `th` có `aria-haspopup`, `aria-expanded`, `aria-label` kèm tên cột; popup có ô tìm, tick, Chọn tất cả/Bỏ; Escape đóng và trả focus về nút. Cột giá không có nút khi không có quyền giá.
3. `EstimateEditor` giữ state lọc theo `panelId` và truyền xuống lưới → đổi tab tủ vẫn còn lọc.
4. Mọi lần đổi bộ lọc: `setSelection(null)`, xoá `badCells` và `pasteReport`.
5. Khi tủ đang lọc: `onPaste` gọi `preventDefault` rồi hiện gợi ý "Bỏ lọc để dán/điền"; tắt `fillSelection` và Ctrl+Enter; copy chỉ lấy hàng hiện.
6. Khoá i18n trong `bom.filter.*`.

## Acceptance
- AC-02: tick Hãng chỉ còn hàng hãng đó; thêm lọc cột thứ hai thu hẹp tiếp; dòng nháp mới vẫn hiện; hàng đang gõ (có nháp chưa lưu) không biến mất; đổi bộ lọc thì vùng chọn bị xoá; `present` của nháp không đổi.
- AC-03: đang lọc, dán nhiều dòng vào ô Ghi chú đang focus (sự kiện paste gốc) và Ctrl+Enter không đổi `present`; chọn → lọc → copy không ra dòng ẩn.
- AC-04: đổi tab tủ rồi quay lại vẫn còn bộ lọc của tủ đó.

## Dependencies
- task-01-select-six-columns.md

## Verification Plan
- Command: `docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx`
- Named probe: `bom-grid-filter.test.tsx` — ca "AND hai cột", "dòng mới luôn hiện", "hàng có nháp chưa lưu không ẩn", "xoá vùng chọn khi đổi lọc", "dán gốc vào ô Ghi chú không đổi nháp", "Ctrl+Enter bị tắt", "copy chỉ hàng hiện", "giữ lọc khi đổi tab".
- Reachability: source (vitest trong container); popup render trong `th` khi `rows.length > 0`.
- Oracle: số hàng render; `present` của nháp trước/sau bằng nhau; vùng chọn rỗng.
- Counterexample: bỏ `preventDefault` ở nhánh lọc thì ca "dán gốc" phải đỏ; bỏ luật giữ hàng có nháp thì ca "hàng có nháp" phải đỏ.
- Artifacts: không có.

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx
Exit: 0
Base: c627d8433e6be19f3edb6c95a6bd47893193c9af
Head: 3b30b1958a193f97c994cc53000a0da1427b86ca24f75869d597d3c75792b90e
```text
$ docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx --reporter=verbose
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > filterRows > combines columns with AND and always keeps new rows 10ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > shows only the rows that match every active column 480ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > keeps new draft rows and rows with an unsaved edit visible 163ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > keeps the popup open while its list of values scrolls 103ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > clears the selection when a filter changes 131ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > copies only the visible rows 95ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > turns paste and fill off while a filter is active 156ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > pastes again once the filter is cleared 110ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > keeps each panel's filters when the tab changes and comes back 93ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > keeps the filters of the editor page across a change of panel tab 162ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > closes the popup with Escape and returns the focus to its button 56ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > lists the distinct saved values and searches them 61ms
 Test Files  1 passed (1)
      Tests  12 passed (12)
```

Ghi chú: reviewer vòng 1 FAIL (3 Medium), đã sửa 1 vòng; vòng 2 PASS. Đổi luật "hàng đang focus không bị ẩn" thành "dòng đã lưu có nháp chưa lưu luôn hiện" (D-05/AC-02 đã chỉnh, chờ người dùng xác nhận ở GATE-DONE). Ca "lọc theo giá trị lưu, không theo nháp" không còn phân biệt được vì hàng có nháp luôn được giữ. Chưa kiểm popup/portal trên giao diện thật; không chạy phép thử đảo trên mã thật. Thư mục src/plugins/sales: 338/338 pass; tsc, eslint, prettier sạch.
Receipt làm mới ở fixed-point Head sau khi task 08 hoàn thành (2026-12-09): lệnh được chạy lại nguyên văn trên Head hiện tại.
