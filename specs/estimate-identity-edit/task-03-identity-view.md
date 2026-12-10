# Task 03 — Hiển thị định danh trong nháp

Status: done

## Outcome
Khi nháp có định danh mới của một dòng, lưới, bảng Gộp, cột Thiếu, đọc tồn kho và tổng tiền đều dùng mã, tên, hãng, ĐVT, vật tư và giá vốn mới.

## Scope
- In: D-06; `gridRows`, `requiredByItem`, `revisionItemIds`, `hasUnsavedEdit` (dòng có khoá định danh không bị lọc ẩn), cột Mã/Tên/Hãng/ĐVT, ô Đơn giá, danh sách giá trị của bộ lọc ở lưới và bảng Gộp đọc qua `lineWithDrafts`; nhãn "đã đổi" cho dòng có định danh nháp; cập nhật chú thích của `grid-filter.ts` nếu nó nói nháp không đổi cái bộ lọc thấy.
- Out: cách nhập (task 04).

## Coverage
- CP-03

## Ownership
- Modify: `frontend/src/plugins/sales/estimate/components/EstimateBomGrid.tsx`, `frontend/src/plugins/sales/estimate/components/EstimateFlatTable.tsx`
- Create: `frontend/src/plugins/sales/estimate/tests/bom-identity-view.test.tsx`
- Modify (chỉ khi hành vi mới làm đổi kỳ vọng, không nới oracle): các test cũ đọc `bom-code-*` hoặc `textContent` của ô định danh (`bom-grid-filter`, `bom-bulk-delete`, `estimate-editor`, `bom-cell-color`, `bom-grid-paste`, `bom-grid-resize`, `estimate-pricing`).
- Read: `frontend/src/plugins/sales/estimate/utils/estimate-drafts.ts`, `frontend/src/plugins/sales/estimate/utils/grid-filter.ts`

## Steps
1. Test đỏ: lưới dựng với nháp `bom:11:itemId`, `itemCode`, `itemName`, `itemBrand`, `itemUnit` → ô mã/tên/hãng/ĐVT của dòng 11 hiện giá trị mới, dòng khác giữ nguyên; bảng Gộp hiện cùng giá trị.
2. Test đỏ: `requiredByItem` tính nhu cầu của dòng đã đổi theo `itemId` mới (không còn cộng vào vật tư cũ); `revisionItemIds` có vật tư mới và không còn vật tư cũ nếu không dòng nào dùng.
3. Test đỏ: bộ lọc cột Mã vẫn hiện dòng có định danh nháp dù giá trị mới không khớp bộ lọc (như dòng có nháp số lượng); danh sách giá trị của bộ lọc chứa mã mới của dòng đã đổi và không còn mã cũ nếu không dòng nào dùng; ô Đơn giá của dòng đã lưu hiện giá nháp (`itemCost`) cùng Thành tiền.
4. Cài: `gridRows` và các hàm trên dùng `lineWithDrafts`; thêm dấu hiệu dòng đã đổi định danh.

## Acceptance
- AC-04: đúng như plan.

## Dependencies
- task-02-draft-and-save.md

## Verification Plan
- Command: `docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests`
- Named probe: `bom-identity-view.test.tsx` — ca "grid shows drafted identity", "flat shows drafted identity", "required moves to new item", "stock ids follow", "filter keeps changed row", "filter list uses drafted values", "unit cost cell shows drafted cost"; cả thư mục test giữ làm hồi quy.
- Reachability: source (vitest trong container); lưới và bảng Gộp dựng trong `EstimateEditor`.
- Oracle: nội dung các ô, bản đồ `requiredByItem`, mảng `revisionItemIds`, hàng còn lại sau lọc.
- Counterexample: nếu `requiredByItem` vẫn đọc `line.itemId` thì ca "required moves to new item" phải đỏ.
- Artifacts: không có.

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests
Exit: 0
Base: 6a096fb0d94b232a753250c07851afeb28c96d02
Head: c77a9bea914d0f9f8400ccbc66977ec298e91fd23d36b92bf50fdfc86ff8973d
```text
$ docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests --reporter=verbose
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > opens on a right click with copy, fill down, colors and delete 1047ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > copies the selected block as tab-separated text and closes 162ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > fills the selected rows down from the top one in one undo step 146ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > coloring cells on the grid > colors the selected cells of saved lines in one request 653ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > colors the selected cell through the color request 125ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > coloring cells on the grid > clears the color of the selected cells 111ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > marks the line under the cursor for deletion, without asking and without the server 104ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > coloring cells on the grid > colors the line under the cursor when a filter hides other lines 106ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > coloring cells on the grid > does not color a line that is not saved yet, and says why 106ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > keeps delete available while another draft exists 101ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > takes a line that is not saved yet out of the draft 88ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > deletes every row of the selection in one undo step 131ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > leaves a deleted row alone when a block is filled down 159ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > coloring cells on the grid > sends the saved cells of a mixed selection and skips the new ones 104ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > turns fill down off for one row and while a filter hides rows 138ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > opens from the keyboard, moves with the arrows and returns the focus on Escape 71ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > opens nothing for a reader who cannot edit 12ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > gives the focus back to the cell after a choice 69ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > keeps a refused item open and does nothing for it 52ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > keeps the menu inside the window when it opens low 52ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > coloring cells on the grid > splits a big selection into requests of at most 200 cells 547ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > coloring cells on the grid > stops after a refused request and shows no error of its own 513ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > coloring cells on the grid > shows the stored colors on the cells 27ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > coloring cells on the grid > offers no colors to a reader who cannot edit 23ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > coloring cells on the grid > keeps the color of a selected cell and marks the selection with a ring 35ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > coloring cells on the grid > holds the place of the color bar before anything is selected 28ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > coloring cells on the grid > keeps the browser from highlighting page text while cells are dragged over 33ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > colors in the flat table > shows the stored colors of every panel's cells 15ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > estimate editor totals > shows the totals the server stored for the fixture 504ms
 ✓ src/plugins/sales/estimate/tests/estimate-review-mode.test.tsx > review mode > marks AI lines that are not verified, with confidence and note, and leaves manual lines plain 665ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > pricing a submitted estimate > shows the unit cost inputs, the cost lines and the complete action 989ms
 ✓ src/plugins/sales/estimate/tests/estimate-review-mode.test.tsx > review mode > verifies one line through the API and shows it verified 351ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > pricing a submitted estimate > sends a typed unit cost to the pricing route, never to the draft BOM route 320ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > estimate editor totals > follows a quantity as it is typed, and saves it with the grid's Save 914ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > pricing a submitted estimate > takes whole VND only for a cost line 250ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > estimate editor totals > does not send an entry the server would refuse, and puts the saved value back 228ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > pricing a submitted estimate > adds a cost line through the cost-line route of the panel 142ms
 ✓ src/plugins/sales/estimate/tests/estimate-review-mode.test.tsx > review mode > verifies every AI line at once 875ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > deleting lines > marks a BOM line for deletion without asking, and Save sends exactly that id 495ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > pricing a submitted estimate > completes the pricing only after the confirmation 516ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > deleting lines > brings the line back when the mark is undone 411ms
 ✓ src/plugins/sales/estimate/tests/estimate-review-mode.test.tsx > review mode > locks verify all while a draft is unsaved 611ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > pricing a submitted estimate > names the items without a cost when the server refuses to complete 379ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > submit gating > offers no submit button without estimate:submit 240ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > an estimate that is not being priced > shows a priced revision without inputs, marked as priced 185ms
 ✓ src/plugins/sales/estimate/tests/estimate-review-mode.test.tsx > submit with unverified AI lines > warns with the count but does not block, and Vẫn gửi submits 370ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > an estimate that is not being priced > shows an engineer the awaiting status and no price input 127ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > an estimate that is not being priced > offers no pricing on a draft, and no status either 178ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > submit gating > disables submit while a panel has no BOM line 201ms
 ✓ src/plugins/sales/estimate/tests/estimate-review-mode.test.tsx > submit with unverified AI lines > shows no warning once every AI line is verified 361ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > submit gating > disables submit while an entry is typed and not saved 326ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > an estimate that is not being priced > never sends a unit cost from a draft: no input, and a BOM save carries the quantity only 313ms
 ✓ src/plugins/sales/estimate/tests/estimate-review-mode.test.tsx > prices stay gated > renders no price column or total on AI lines without reference_price:read 212ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > an estimate that is not being priced > offers no pricing once the request has moved on from estimated 169ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > an estimate that is not being priced > offers no pricing on an older revision 154ms
 ✓ src/plugins/sales/estimate/tests/estimate-review-mode.test.tsx > prices stay gated > still shows the price columns when the actor may read prices 161ms
 ✓ src/plugins/sales/estimate/tests/estimate-review-mode.test.tsx > an estimate without AI lines > renders no AI mark, verify control or warning 225ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > submit gating > asks for confirmation, then submits the estimate once 452ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > who may write > lets the director edit and submit a draft 173ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > who may write > shows a draft read-only to an administrator holding every estimate permission 156ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > who may write > gives a draft row no unit cost input, only the stored figure 137ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > who may write > lets the engineering lead edit and submit someone else's draft 163ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > who may write > shows an engineer who is not the assigned one a read-only draft 75ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > who may write > stops editing once the request is quoted or closed 84ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > who may write > shows a draft's cost lines to the director without an edit control 291ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > read-only revisions > shows a submitted revision without a single input or edit control 139ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > read-only revisions > offers no revision once the request is quoted 73ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > read-only revisions > treats a draft as read-only for a reader without estimate:update 110ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > read-only revisions > shows an older revision for viewing only, with no revise or submit 115ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > without prices > shows the assigned engineer the panels and quantities with no money 155ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > without prices > keeps the engineering lead writing without any price 192ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > without prices > shows a submitted revision to an engineer with no money 166ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-edit.test.tsx > the Code cell of a saved line > suggests items and writes the choice into the draft as one undo step 1019ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > pastes a TSV block 467ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-edit.test.tsx > the Code cell of a saved line > applies an exact code on blur without picking a suggestion 157ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-edit.test.tsx > the Code cell of a saved line > marks a code the catalog does not know, keeps the text and blocks Save 170ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > reads Vietnamese numbers 113ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-edit.test.tsx > the Code cell of a saved line > sets the lookup flag while the code is looked up and clears it after 169ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > refuses bad numbers per cell 335ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-edit.test.tsx > the Code cell of a saved line > drops the answer of a lookup that the reader typed over 130ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > keeps quoted multi-line note 102ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > ignores trailing empty row 117ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-edit.test.tsx > the Code cell of a saved line > leaves no empty undo step behind the lookup flag 181ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-edit.test.tsx > the Code cell of a saved line > drops the identity drafts when the saved item is chosen again 142ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > reports skipped rows 156ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > fills selection with one value 232ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-edit.test.tsx > the Code cell of a saved line > chooses the item a line already has without leaving a draft 185ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > copies the whole block after moving with the keyboard 172ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-edit.test.tsx > the name, brand and unit of a free line > are typed into the draft, and an empty name or unit marks the cell 226ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > copies a single cell whole, and only a part of its text natively 130ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > leaves a paste into the unit cost field to that field 88ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-edit.test.tsx > the name, brand and unit of a free line > stop being typed when a catalog code turns the free line into an item line 177ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-edit.test.tsx > the name, brand and unit of a free line > are read only on a line with an item, and nothing is typed into a deleted line 51ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > fills a three-decimal quantity without reading it as thousands 134ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > reports rows over the paste limit and leaves a note paste to the browser 85ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > copy omits price columns without permission 130ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > copies all six columns of a block 150ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > skips identity cells on paste and says how many 151ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > does not fill identity cells with Ctrl+Enter 90ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > filterRows > combines columns with AND and always keeps new rows 25ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > shows only the rows that match every active column 941ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > shows unsaved and enables save 1245ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > keeps new draft rows and rows with an unsaved edit visible 406ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > keeps the popup open while its list of values scrolls 185ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > unit cost draft still blocks submit 511ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > clears the selection when a filter changes 257ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > copies only the visible rows 189ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > pending bulk blocks submit 550ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > turns paste and fill off while a filter is active 355ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > locks verify and add while dirty, but not delete 168ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > pastes again once the filter is cleared 203ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > double click sends once 362ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > keeps each panel's filters when the tab changes and comes back 250ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > keeps the filters of the editor page across a change of panel tab 347ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > closes the popup with Escape and returns the focus to its button 94ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > lists the distinct saved values and searches them 111ms
 ✓ src/plugins/sales/estimate/tests/bom-flat-table.test.tsx > flat table > lists every line of every panel with its panel and cannot be edited 1041ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > clears the draft after a successful save 505ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-resize.test.tsx > readStoredWidths > drops corrupt storage and out-of-range values 21ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > keeps draft on 409 382ms
 ✓ src/plugins/sales/estimate/tests/bom-flat-table.test.tsx > flat table > shows unsaved new lines and the quantities typed in 252ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-resize.test.tsx > EstimateBomGrid column resize > lays the table out with fixed default widths 212ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > marks failing row 364ms
 ✓ src/plugins/sales/estimate/tests/bom-flat-table.test.tsx > flat table > filters across panels and keeps its filters and the draft when switching 643ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-resize.test.tsx > EstimateBomGrid column resize > resizes the dragged column and remembers it for the user 383ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > keeps draft on refetch 197ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > maps drafts to update and create payload 3ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > carries deletions and panel quantities, taken from what the revision still has 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > ignores the quantity and note drafts of a line marked for deletion 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > refuses the panel quantity "0" and does not send it 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > refuses the panel quantity "" and does not send it 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > refuses the panel quantity "1.5" and does not send it 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > refuses the panel quantity "abc" and does not send it 0ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload with identity drafts > sends only itemId for a chosen item, with the quantity and note 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload with identity drafts > sends the changed texts of a free line, trimmed, and nothing equal to the saved ones 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload with identity drafts > sends only itemId when a free line has both an item and texts 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload with identity drafts > sends nothing for the item the line already has 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload with identity drafts > marks a changed code with no chosen item, and an empty name or unit 2ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload with identity drafts > ignores the identity drafts of a line marked for deletion 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > sends a save that holds only a deletion 34ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > sends a save that holds only a panel quantity 30ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > saves a line marked for deletion even when its quantity draft was left blank 25ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > blocks a bad panel quantity and marks it 20ms
 ✓ src/plugins/sales/estimate/tests/bom-flat-table.test.tsx > flat table > hides the price columns without the price permission 224ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-resize.test.tsx > EstimateBomGrid column resize > keeps a width inside 60 to 600 px 248ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > does not send more than 200 changes and says so 24ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > marks the panel the server refused from errors[].field, as production answers 42ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > maps panels.N to the panel that was sent, not to its place in the revision 38ms
 ✓ src/plugins/sales/estimate/tests/bom-flat-table.test.tsx > flat table > shows the price columns to a reader who may see prices 166ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > sends exactly 200 changes 38ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > also tells a 400 that names no cell in words 21ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > tells the reader about a refusal that names no cell and keeps the draft 40ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > clears only what was sent when more is marked while the save is in flight 37ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-resize.test.tsx > EstimateBomGrid column resize > resizes with the arrow keys when the handle has the focus 146ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-resize.test.tsx > EstimateBomGrid column resize > goes back to the default on a double click 201ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > maps update.N.itemId and update.N.itemName to the cells of the lines sent 24ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > leaves no identity, cost or lookup key after a save, and the bar reads clean 20ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > keeps an identity typed while the save is in flight 40ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > marks the code of every relinked line when the server answers 404 47ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > locks Save while a code lookup is pending 29ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > does not wait for a lookup of a line that is gone or marked for deletion 26ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > drops a typed unit cost of a line being relinked instead of saving it 10ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > takes the red mark off a key written or removed through setDrafts and removeDrafts 13ms
 ✓ src/plugins/sales/estimate/tests/bom-flat-table.test.tsx > flat table > shows the same shortage as the grid 296ms
 ✓ src/plugins/sales/estimate/tests/bom-flat-table.test.tsx > flat table > reads the stock of an unsaved line whose item no saved line has 184ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-resize.test.tsx > EstimateBomGrid column resize > starts from the widths stored for this user and ignores corrupt ones 100ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-resize.test.tsx > EstimateBomGrid column resize > ignores a right click and lets go of a drag left behind on unmount 90ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-resize.test.tsx > EstimateBomGrid column resize > keeps one <col> for every header cell in every permission combination 239ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-resize.test.tsx > EstimateBomGrid column resize > stores nothing without a signed-in user 69ms
 ✓ src/plugins/sales/estimate/tests/estimate-panel-quantity.test.tsx > panel quantity in the draft > follows the typed quantity without saving, also after leaving the field 641ms
 ✓ src/plugins/sales/estimate/tests/estimate-panel-quantity.test.tsx > panel quantity in the draft > keeps a wrong quantity in the draft after blur, marks it and blocks Save 858ms
 ✓ src/plugins/sales/estimate/tests/estimate-panel-quantity.test.tsx > panel quantity in the draft > sends the quantity with Save in the bulk body 385ms
 ✓ src/plugins/sales/estimate/tests/estimate-panel-quantity.test.tsx > panel quantity in the draft > drops the draft of a panel when the panel dialog saves it 573ms
 ✓ src/plugins/sales/estimate/tests/estimate-panel-quantity.test.tsx > panel quantity in the draft > drops the drafts of a panel that is deleted 246ms
 ✓ src/plugins/sales/estimate/tests/bom-code-cell.test.tsx > the code cell > suggests items while typing 636ms
 ✓ src/plugins/sales/estimate/tests/estimate-free-line.test.tsx > EstimateBomGrid free-hand lines > labels a line with no catalog item and leaves a catalog line unlabelled 185ms
 ✓ src/plugins/sales/estimate/tests/estimate-free-line.test.tsx > EstimateBomGrid free-hand lines > sends only catalog ids to the stock read and shows dashes on the free line 79ms
 ✓ src/plugins/sales/estimate/tests/bom-code-cell.test.tsx > the code cell > fills name brand unit on choice 298ms
 ✓ src/plugins/sales/estimate/tests/bom-code-cell.test.tsx > the code cell > unknown pasted code marks cell without row 65ms
 ✓ src/plugins/sales/estimate/tests/bom-code-cell.test.tsx > the code cell > caps a paste at 200 codes 27ms
 ✓ src/plugins/sales/estimate/tests/bom-code-cell.test.tsx > the code cell > allocates temporary ids against the draft at write time 12ms
 ✓ src/plugins/sales/estimate/tests/bom-code-cell.test.tsx > the code cell > keeps the column header key a plain string 1ms
 ✓ src/plugins/sales/estimate/tests/estimate-free-line.test.tsx > EstimateBomGrid free-hand lines > sends no stock request when every line is free-hand 26ms
 ✓ src/plugins/sales/estimate/tests/estimate-free-line.test.tsx > EstimateBomGrid free-hand lines > adds a free-hand line from its name and unit, with quantity 1 and no empty brand 533ms
 ✓ src/plugins/sales/estimate/tests/estimate-free-line.test.tsx > EstimateBomGrid free-hand lines > keeps the add button disabled until both a name and a unit are typed 181ms
 ✓ src/plugins/sales/estimate/tests/estimate-free-line.test.tsx > EstimateBomGrid free-hand lines > keeps the form and what was typed until the line is saved, then closes it 251ms
 ✓ src/plugins/sales/estimate/tests/estimate-free-line.test.tsx > EstimateBomGrid free-hand lines > sends a typed brand, trimmed 151ms
 ✓ src/plugins/sales/estimate/tests/estimate-free-line.test.tsx > EstimateBomGrid free-hand lines > disables the add button while a line is being saved 125ms
 ✓ src/plugins/sales/estimate/tests/estimate-free-line.test.tsx > EstimateBomGrid free-hand lines > offers no free-line form on a read-only grid 39ms
 ✓ src/plugins/sales/estimate/tests/bom-bulk-delete.test.tsx > bulk delete in the grid > strikes a deleted row through, makes it read only and shows why 275ms
 ✓ src/plugins/sales/estimate/tests/bom-bulk-delete.test.tsx > bulk delete in the grid > keeps a deleted row on screen under a filter that would hide it 76ms
 ✓ src/plugins/sales/estimate/tests/bom-bulk-delete.test.tsx > bulk delete in the grid > does not ask, does not call the server and works with another draft 167ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-select.test.tsx > EstimateBomGrid cell selection > moves with Tab and arrows 578ms
 ✓ src/plugins/sales/estimate/tests/bom-bulk-delete.test.tsx > bulk delete in the grid > gives a line that is not saved a button that takes it out of the draft 98ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-select.test.tsx > EstimateBomGrid cell selection > selects the identity columns with the keyboard and the mouse 304ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-select.test.tsx > EstimateBomGrid cell selection > extends selection with Shift+arrow 129ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-select.test.tsx > EstimateBomGrid cell selection > selects a dragged block and a shift-clicked block 126ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-select.test.tsx > EstimateBomGrid cell selection > note edit stays in draft 76ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-select.test.tsx > EstimateBomGrid cell selection > shortage follows draft quantity 118ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-select.test.tsx > EstimateBomGrid cell selection > lists unsaved new lines and counts them 87ms
 ✓ src/plugins/sales/estimate/tests/bom-bulk-delete.test.tsx > a block with deleted rows > takes a pasted value on the live rows only 126ms
 ✓ src/plugins/sales/estimate/tests/bom-bulk-delete.test.tsx > a block with deleted rows > lets the keyboard walk through a deleted row 94ms
 ✓ src/plugins/sales/estimate/tests/bom-bulk-delete.test.tsx > a block with deleted rows > removes a new line and marks a saved one in one undo step 551ms
 ✓ src/plugins/sales/estimate/tests/bom-bulk-delete.test.tsx > shortage and the flat view > counts no need for a line marked for deletion 4ms
 ✓ src/plugins/sales/estimate/tests/bom-bulk-delete.test.tsx > shortage and the flat view > strikes a deleted line through in the flat view too 40ms
 ✓ src/plugins/sales/estimate/tests/bom-bulk-delete.test.tsx > shortage and the flat view > keeps a deleted line visible in the flat view under a filter 22ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-view.test.tsx > a line with a drafted identity > shows the drafted code, name, brand and unit in the grid, and only on that line 370ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-view.test.tsx > a line with a drafted identity > shows the same values in the flat view 47ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-view.test.tsx > a line with a drafted identity > moves the need to the new item and reads the stock of the new one 3ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-view.test.tsx > a line with a drafted identity > keeps the changed row visible under a filter that would hide it 67ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-view.test.tsx > a line with a drafted identity > lists the drafted code in the filter, and not the code nobody uses any more 528ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-view.test.tsx > a line with a drafted identity > shows the price of the new item in the Unit cost cell and counts it in the amount 90ms
 ✓ src/plugins/sales/estimate/tests/not-in-catalog-list.test.tsx > NotInCatalogList > lists each free line with its estimate and request, linking to the estimate 556ms
 ✓ src/plugins/sales/estimate/tests/not-in-catalog-list.test.tsx > NotInCatalogList > shows the empty state when nothing is waiting 30ms
 ✓ src/plugins/sales/estimate/tests/not-in-catalog-list.test.tsx > NotInCatalogList > sends no request and says so for a user without item:create 27ms
 ✓ src/plugins/sales/estimate/tests/not-in-catalog-list.test.tsx > NotInCatalogList > shows an error, not a blank page, when the read fails 42ms
 ✓ src/plugins/sales/estimate/tests/estimate-layout-preview.test.tsx > EstimateLayoutPreview > shows the price-free layout PDF fetched once with the app's api 177ms
 ✓ src/plugins/sales/estimate/tests/estimate-layout-preview.test.tsx > EstimateLayoutPreview > fetches again when a material changes 56ms
 ✓ src/plugins/sales/estimate/tests/estimate-layout-preview.test.tsx > EstimateLayoutPreview > does not fetch again when only a cost changes, since no price is printed 37ms
 ✓ src/plugins/sales/estimate/tests/estimate-layout-preview.test.tsx > EstimateLayoutPreview > shows an error, not a blank frame, when the preview fails 32ms
 ✓ src/plugins/sales/estimate/tests/estimate-stock-columns.test.tsx > EstimateBomGrid stock columns > shows the shortage of 4 per panel over 2 panels against 5 available 287ms
 ✓ src/plugins/sales/estimate/tests/estimate-stock-columns.test.tsx > EstimateBomGrid stock columns > counts an item across every panel of the revision, not per line 43ms
 ✓ src/plugins/sales/estimate/tests/estimate-stock-columns.test.tsx > EstimateBomGrid stock columns > finds no shortage for 0.1 per panel over 3 panels against 0.3 available 43ms
 ✓ src/plugins/sales/estimate/tests/estimate-stock-columns.test.tsx > EstimateBomGrid stock columns > hides the columns and sends no request without stock:availability 39ms
 ✓ src/plugins/sales/estimate/tests/estimate-stock-columns.test.tsx > EstimateBomGrid stock columns > shows a placeholder while loading and a dash on error, leaving the quantity editable 92ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useDraftHistory > undo reverts a multi-cell set in one step 74ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useDraftHistory > typing into one cell is one undo step 8ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useDraftHistory > reset ignores entries the save did not carry 6ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useDraftHistory > reset clears each key still equal to what was sent and keeps the rest 7ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useDraftHistory > reset leaves no trail to undo back over what was saved 10ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useDraftHistory > reset keeps the redo trail of what was not saved and drops the saved keys from it 5ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useDraftHistory > reset drops what is left of a new line the save created 6ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useDraftHistory > reset clears everything when nothing changed after the send 4ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useDraftHistory > discard is not an undo step 5ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useDraftHistory edge cases > does not bring a saved value back through undo 6ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useDraftHistory edge cases > makes no step for the same value and keeps at most 100 42ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useDraftHistory edge cases > ignores undo and redo with nothing to step to 3ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > removeMany and deletion marks > removes keys and sets entries in the same undo step 4ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > removeMany and deletion marks > removes several keys as one undo step and redo removes them again 4ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > removeMany and deletion marks > does not merge a removal into the typing that came before it 2ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > removeMany and deletion marks > marks lines for deletion with one key each 1ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > panelFigures > panelFigures follows draft rows 5ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > panelFigures > leaves a line marked for deletion out of the figures 3ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useEstimateEditor panel quantity > keeps a typed panel quantity after the field is left, even a wrong one, and never saves it by itself 23ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useEstimateEditor panel quantity > removes drafts through removeDrafts 9ms
 ✓ src/plugins/sales/estimate/tests/request-estimate-section.test.tsx > RequestEstimateSection > shows the total to a reader of prices 150ms
 ✓ src/plugins/sales/estimate/tests/request-estimate-section.test.tsx > RequestEstimateSection > shows no total, no figure and no zero when the response has none 22ms
 ✓ src/plugins/sales/estimate/tests/request-estimate-section.test.tsx > RequestEstimateSection > hides the start button from a holder of the permission who is neither the assigned engineer nor a lead 10ms
 ✓ src/plugins/sales/estimate/tests/request-estimate-section.test.tsx > RequestEstimateSection > shows the start button to an engineering lead who is not the assignee 21ms
 ✓ src/plugins/sales/estimate/tests/request-estimate-section.test.tsx > RequestEstimateSection > starts the estimate of an assigned request and opens it 80ms
 ✓ src/plugins/sales/estimate/tests/request-estimate-section.test.tsx > RequestEstimateSection > offers no start on a request that is not assigned, nor without estimate:create 30ms
 ✓ src/plugins/sales/estimate/tests/request-estimate-section.test.tsx > RequestEstimateSection > shows the code, revision and status of an existing estimate 26ms
 ✓ src/plugins/sales/estimate/tests/request-estimate-section.test.tsx > RequestEstimateSection > shows one status for a submitted estimate priced at null 24ms
 ✓ src/plugins/sales/estimate/tests/request-estimate-section.test.tsx > RequestEstimateSection > shows one status for a submitted estimate priced at 2026-11-11T08:00:00Z 25ms
 ✓ src/plugins/sales/estimate/tests/request-estimate-section.test.tsx > RequestEstimateSection > renders nothing, and asks for nothing, without estimate:read 6ms
 ✓ src/plugins/sales/estimate/tests/request-estimate-section.test.tsx > EstimateTable > shows the total column to a reader of prices 55ms
 ✓ src/plugins/sales/estimate/tests/request-estimate-section.test.tsx > EstimateTable > drops the total column and any figure without prices 31ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color-state.test.tsx > cell color palette > names a class and a label for every color 48ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color-state.test.tsx > patchCellColors > copies only the colors of the lines the cache already has 4ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color-state.test.tsx > useEstimateEdits.saveCellColors > patches the colors in the cache and nothing else, and refetches nothing 81ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color-state.test.tsx > useEstimateEdits.saveCellColors > keeps the old color when the server refuses 31ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color-state.test.tsx > useEstimateEdits.saveCellColors > patches the revision the page shows when it is not the latest 11ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color-state.test.tsx > useEstimateEdits.saveCellColors > clears the colors of a line the answer carries none for 24ms
 ✓ src/plugins/sales/estimate/tests/estimate-status-badge.test.tsx > EstimateStatusBadge > labels draft with pricedAt null as one badge reading Nháp 107ms
 ✓ src/plugins/sales/estimate/tests/estimate-status-badge.test.tsx > EstimateStatusBadge > labels submitted with pricedAt null as one badge reading Chờ điền giá 9ms
 ✓ src/plugins/sales/estimate/tests/estimate-status-badge.test.tsx > EstimateStatusBadge > labels submitted with pricedAt 2026-11-11T08:00:00Z as one badge reading Đã điền giá 9ms
 ✓ src/plugins/sales/estimate/tests/estimate-status-badge.test.tsx > EstimateStatusBadge > labels superseded with pricedAt null as one badge reading Đã thay thế 13ms
 ✓ src/plugins/sales/estimate/tests/estimate-status-badge.test.tsx > EstimateStatusBadge > labels submitted with pricedAt undefined as one badge reading Đã gửi 13ms
 ✓ src/plugins/sales/estimate/tests/estimate-i18n-keys.test.ts > duplicateKeys > finds a key repeated in one object and ignores the same name in two objects 28ms
 ✓ src/plugins/sales/estimate/tests/estimate-i18n-keys.test.ts > estimate translations > has no key twice in one object, in either language 6ms
 ✓ src/plugins/sales/estimate/tests/estimate-i18n-keys.test.ts > estimate translations > has the same keys in vi and en 4ms
 ✓ src/plugins/sales/estimate/tests/estimate-i18n-keys.test.ts > estimate translations > names every cell color in both languages 6ms
 ✓ src/plugins/sales/estimate/tests/estimate-drafts-identity.test.ts > lineWithDrafts > lays the drafted identity and cost over the saved line 18ms
 ✓ src/plugins/sales/estimate/tests/estimate-drafts-identity.test.ts > lineWithDrafts > returns the line as it is when nothing is drafted 1ms
 ✓ src/plugins/sales/estimate/tests/estimate-drafts-identity.test.ts > lineWithDrafts > keeps the saved item when only a code is being typed 1ms
 ✓ src/plugins/sales/estimate/tests/estimate-drafts-identity.test.ts > panelFigures with a relinked line > uses the reference price of the new item, before a drafted unit cost 1ms
 ✓ src/plugins/sales/estimate/tests/estimate-drafts-identity.test.ts > identityDrafts > writes the six keys, the price being a number, null as zero or absent 2ms
 ✓ src/plugins/sales/estimate/tests/estimate-drafts-identity.test.ts > panelDraftKeys > lists the identity, cost and lookup keys of the lines of a deleted panel 2ms
 ✓ src/plugins/sales/estimate/tests/estimate-totals.test.ts > estimate display totals > equal the server's figures for the two-panel fixture 16ms
 ✓ src/plugins/sales/estimate/tests/estimate-totals.test.ts > estimate display totals > round half-up where a binary float would round down 1ms
 ✓ src/plugins/sales/estimate/tests/estimate-totals.test.ts > estimate display totals > read half-typed or blank entries as zero rather than throwing 1ms
 ✓ src/plugins/sales/estimate/tests/estimate-totals.test.ts > estimate display totals > multiply the cost lines by the panel quantity too 1ms
 ✓ src/plugins/sales/estimate/tests/estimate-totals.test.ts > a line marked for deletion > does not count towards the panel or the revision total 1ms
 Test Files  27 passed (27)
      Tests  283 passed (283)
```

Review: code-auditor independent review, PASS. Counterexample checked: with EstimateBomGrid and EstimateFlatTable reverted, all 6 cases of bom-identity-view.test.tsx fail. Limits: the flat view shows drafted values but has no changed-row marker; the marker in the grid is a tooltip and a data attribute only; a user without price permission relinking keeps the old price in totals until Save (D-04).
