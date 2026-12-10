# Task 03 — Lưới chế độ định giá: chọn, dán, điền cột Đơn giá

Status: done

## Outcome
Khi sales định giá, chọn nhiều ô Đơn giá rồi dán TSV hoặc điền một giá vào cả khối; hoàn tác được.

## Scope
- In: D-04, D-05; cờ `gridActive`; nhánh `unitCost` ở `fieldAt`/`valueAt`/`entryFor`/`put`/điền/Tab/`clamp`; `cellProps`/`tdProps` cho ô giá; parser tiền và định dạng copy; dán bị từ chối khi đang lọc; test dùng đúng tổ hợp `editable=false, pricing=true`.
- Out: lọc/tô màu/menu chuột phải cho cột Đơn giá; `GRID_COLUMNS` giữ nguyên.

## Coverage
- CP-03

## Ownership
- Modify: `frontend/src/plugins/sales/estimate/components/EstimateBomGrid.tsx`, `frontend/src/plugins/sales/estimate/utils/grid-clipboard.ts`, `frontend/src/plugins/sales/estimate/tests/unit-cost-grid.test.tsx`, `frontend/src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx`, `frontend/src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx`

## Steps
1. Test đỏ (`editable={false} pricing`): dán 3 giá vào 3 dòng đã lưu → ba khoá `bom:<id>:unitCost` trong một bước undo; một giá điền vào khối; `0` được nhận; `1500.123`, âm, chữ, ô trống đánh dấu ô; dán/chọn vào cột khác không ghi khoá nào (không có khoá `note`/`quantity`); Tab và mũi tên đi đúng ô giá; copy ra dấu phẩy thập phân; dán khi đang lọc bị từ chối; dòng có giá nháp vẫn hiện dưới bộ lọc cột khác; nháp chi phí không lọt vào payload đơn giá.
2. `gridActive = editable || pricing` cho `onPaste`, `onCopy`, phím, điền và nhánh dán-khi-lọc (:463, :470, :553 theo bản hiện tại); menu chuột phải, màu ô, ô định danh giữ theo `editable`.
3. `fieldAt`/`valueAt`/`entryFor`/`put`/điền có nhánh `PRICE_COL`; trong chế độ định giá mọi cột khác bị bỏ qua; Tab và `clamp` dùng tập cột chế độ này.
4. `grid-clipboard.ts`: `parseMoney` (số kiểu Việt, 0..`ESTIMATE_UNIT_COST_MAX`, 2 số lẻ) và định dạng copy.
5. Cập nhật test dán/lọc cũ nếu cần để chạy với cờ mới, không nới.

## Acceptance
- AC-03.

## Dependencies
- task-02-draft-and-save.md

## Verification Plan
- Command: `docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/unit-cost-grid.test.tsx src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx`
- Named probe: "dán nhiều giá một bước undo", "điền một giá vào khối", "0 được nhận", "3 số lẻ, âm, chữ, trống bị đánh dấu", "cột khác không ghi khoá", "Tab và mũi tên", "copy dấu phẩy", "dán khi lọc bị từ chối", "dòng nháp hiện dưới lọc", "nháp chi phí không vào payload".
- Reachability: source (vitest, `editable=false pricing`); lưới mount trong `EstimateEditor`; sau khi xong chạy lại walkthrough UI thật (tài khoản sales) trước khi coi là xong.
- Oracle: khoá nháp sau dán, tập ô lỗi, kết quả undo, văn bản copy.
- Counterexample: nếu `put` vẫn rơi về `note` thì ca "cột khác không ghi khoá" phải đỏ; nếu dán dùng `parseQuantity` thì ca "0 được nhận" phải đỏ.
- Artifacts: không có.

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/unit-cost-grid.test.tsx src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx
Exit: 0
Base: 44ab4b049a97fcbd5e210b792b15d2360f2f5a0f
Head: e14800d867341a2cf004c104f2840d1f26fa1419b6ca68bb4cc4072b08477130
```text
$ docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/unit-cost-grid.test.tsx src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx --reporter=verbose
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > pastes a TSV block 274ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-grid.test.tsx > the unit cost column of the pricing grid > pastes a column of costs into saved rows as one undo step 199ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-grid.test.tsx > the unit cost column of the pricing grid > fills a selected block with one pasted value 84ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-grid.test.tsx > the unit cost column of the pricing grid > fills the block with the value of the active cell on Ctrl+Enter 194ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-grid.test.tsx > the unit cost column of the pricing grid > refuses 1500.123: the cell is marked and nothing is drafted 64ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > reads Vietnamese numbers 132ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-grid.test.tsx > the unit cost column of the pricing grid > refuses -5: the cell is marked and nothing is drafted 55ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-grid.test.tsx > the unit cost column of the pricing grid > refuses abc: the cell is marked and nothing is drafted 51ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-grid.test.tsx > the unit cost column of the pricing grid > refuses 1e3: the cell is marked and nothing is drafted 54ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-grid.test.tsx > the unit cost column of the pricing grid > refuses 99999999999: the cell is marked and nothing is drafted 45ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-grid.test.tsx > the unit cost column of the pricing grid > takes a zero cost, which the server accepts 52ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > refuses bad numbers per cell 296ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > keeps quoted multi-line note 85ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-grid.test.tsx > the unit cost column of the pricing grid > writes only unit costs: other columns of the pasted text are dropped 44ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-grid.test.tsx > the unit cost column of the pricing grid > moves with Tab to the cost of the next row 50ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > ignores trailing empty row 85ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > reports skipped rows 87ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-grid.test.tsx > the unit cost column of the pricing grid > copies the selected costs with the decimal comma 62ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-grid.test.tsx > the unit cost column of the pricing grid > marks an empty cell inside a pasted block and drafts the others 49ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-grid.test.tsx > the unit cost column of the pricing grid > selects only the cost cell: the code cell is not painted and a drag onto another column adds nothing 46ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-grid.test.tsx > the unit cost column of the pricing grid > refuses a paste while a filter hides rows 50ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-grid.test.tsx > the unit cost column of the pricing grid > keeps a row with a typed cost on screen under a filter that would hide it 62ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > fills selection with one value 123ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > copies the whole block after moving with the keyboard 88ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > copies a single cell whole, and only a part of its text natively 79ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > leaves a paste into the unit cost field to that field 47ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > fills a three-decimal quantity without reading it as thousands 76ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > reports rows over the paste limit and leaves a note paste to the browser 68ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > copy omits price columns without permission 59ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > copies all six columns of a block 90ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > skips identity cells on paste and says how many 114ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > does not fill identity cells with Ctrl+Enter 64ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > filterRows > combines columns with AND and always keeps new rows 11ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > shows only the rows that match every active column 483ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > keeps new draft rows and rows with an unsaved edit visible 141ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > keeps the popup open while its list of values scrolls 86ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > clears the selection when a filter changes 124ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > copies only the visible rows 119ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > turns paste and fill off while a filter is active 154ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > pastes again once the filter is cleared 105ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > keeps each panel's filters when the tab changes and comes back 101ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > keeps the filters of the editor page across a change of panel tab 141ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > closes the popup with Escape and returns the focus to its button 51ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > lists the distinct saved values and searches them 50ms
 Test Files  3 passed (3)
      Tests  44 passed (44)
```

Design note: the pricing grid is one column wide (index 0 is the unit cost, colCount 1) instead of a PRICE_COL beside GRID_COLUMNS, which stays unchanged. Reachability: real UI walkthrough as sales_a on DT_2026_0009 (editable false, pricing true): Ctrl+Enter fill of three rows, a pasted block of three lines with one invalid cell (red, nothing drafted), then Save wrote 1500.50, 2000, 15000, 1500.50 and 2000 in one bulk request (checked in Postgres); Save then showed saved and the complete-pricing button was enabled again. Pricing was not completed, so the demo estimate stays awaiting pricing. Mutation checks: swapping parseMoney for parseQuantity and removing the unitCost branch of fieldAt turned tests red. Review: code-auditor round 2 returned PASS. Not covered: arrow-key probe, copy to a real clipboard (clipboard write is denied in the test browser).
