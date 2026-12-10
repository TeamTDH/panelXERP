# Task 04 — Ô Mã gợi ý danh mục và sửa tay dòng tự do

Status: done

## Outcome
Người dùng gõ vào ô Mã của dòng đã lưu để chọn vật tư danh mục (một bước Hoàn tác), thấy ô đỏ khi mã không có trong danh mục, và sửa tay tên/hãng/ĐVT của dòng tự do.

## Scope
- In: D-03 (phía giao diện), D-04, D-05; component `EstimateLineCodeCell` (gợi ý theo `fetchItemPickerPage`, chọn bằng chuột hoặc Enter/mũi tên, rời ô thì tra đúng mã, không thấy → khoá `bom:<id>:itemCode` giữ chữ đã gõ và ô đỏ); chọn vật tư ghi năm khoá định danh và `bom:<id>:itemCost` theo D-04, trong một bước (`setDrafts`); trong lúc tra cứu mã chưa xong ghi cờ `bom:<id>:lookup` và bỏ nó khi xong, chọn lại đúng vật tư đã lưu thì `removeDrafts`; ô tên/hãng/ĐVT là ô nhập chỉ cho dòng tự do chưa chọn vật tư; dòng có vật tư, dòng đánh dấu xoá, và dòng mới (đã có luồng riêng) vẫn chỉ đọc; dán/điền vào cột định danh vẫn bị bỏ qua.
- Out: dán nhiều mã; sửa định danh dòng chưa lưu; backend.

## Coverage
- CP-04

## Ownership
- Create: `frontend/src/plugins/sales/estimate/components/EstimateLineCodeCell.tsx`, `frontend/src/plugins/sales/estimate/tests/bom-identity-edit.test.tsx`
- Modify: `frontend/src/plugins/sales/estimate/components/EstimateBomGrid.tsx`, `frontend/src/plugins/sales/estimate/components/EstimateCodeCell.tsx` (export `findByCode` và tách phần gợi ý dùng chung), `frontend/src/kernel/langs/vi/estimate.json`, `frontend/src/kernel/langs/en/estimate.json`, các test lưới cũ cần đổi kỳ vọng (`bom-grid-select`, `bom-context-menu`, `bom-grid-filter`, `bom-bulk-delete`, `estimate-editor`)
- Read: `frontend/src/plugins/catalog/_shared/gateways/item-gateway.ts`

Ghi chú: các test lưới cũ (`bom-grid-select`, `bom-context-menu`) coi ô định danh là ô chữ chỉ đọc; nếu ô nhập mới làm chúng đổi, sửa theo hành vi mới trong task này, không nới oracle.

## Steps
1. Test đỏ: gõ vào ô Mã của dòng đã lưu hiện danh sách gợi ý; chọn một vật tư → nháp có năm khoá định danh và `unitCost` mới trong một bước Hoàn tác; Hoàn tác trả lại.
2. Test đỏ: gõ một mã không có trong danh mục rồi rời ô → ô `aria-invalid`, chữ đã gõ còn nguyên, Lưu bị chặn; gõ mã đúng chưa chọn gợi ý rồi rời ô → tự chọn đúng vật tư.
3. Test đỏ: chọn lại đúng vật tư đã lưu → các khoá định danh bị bỏ; dòng tự do: sửa tên, hãng, ĐVT vào nháp, xoá trống tên → ô đỏ; dòng tự do gõ mã danh mục → thành dòng danh mục (các ô tên/hãng/ĐVT thành chỉ đọc).
4. Test đỏ: dòng có vật tư và dòng đánh dấu xoá không có ô nhập tên/hãng/ĐVT; dán và Điền xuống vào cột Mã vẫn được báo là bỏ qua.
5. Cài `EstimateLineCodeCell` và nối vào ô Mã, Tên, Hãng, ĐVT của dòng đã lưu trong lưới; chuỗi i18n (nhãn ô, báo "mã không có trong danh mục").

## Acceptance
- AC-05: đúng như plan.

## Dependencies
- task-02-draft-and-save.md
- task-03-identity-view.md

## Verification Plan
- Command: `docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests`
- Named probe: `bom-identity-edit.test.tsx` — ca "choose item one undo step", "unknown code marks the cell and blocks Save", "exact code applies on blur", "choose saved item drops drafts", "free line edits name brand unit", "empty name marks", "free line typed catalog code becomes item line", "item line and deleted line stay read only", "paste into code column skipped", "lookup flag set then cleared"; cả thư mục test giữ làm hồi quy.
- Reachability: source (vitest trong container); ô mới dựng trong `EstimateBomGrid` khi `editable`.
- Oracle: khoá nháp (`present`), `aria-invalid`, `readOnly`, số bước Hoàn tác, thân request qua `BomSaveBar` ở các test tích hợp.
- Counterexample: nếu chọn vật tư ghi hai bước nháp riêng thì ca "choose item one undo step" phải đỏ; nếu ô cho sửa tên dòng có vật tư thì ca "item line read only" phải đỏ.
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
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > filterRows > combines columns with AND and always keeps new rows 9ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > shows only the rows that match every active column 480ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > keeps new draft rows and rows with an unsaved edit visible 170ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > keeps the popup open while its list of values scrolls 127ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > estimate editor totals > shows the totals the server stored for the fixture 435ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > clears the selection when a filter changes 277ms
 ✓ src/plugins/sales/estimate/tests/estimate-review-mode.test.tsx > review mode > marks AI lines that are not verified, with confidence and note, and leaves manual lines plain 576ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > copies only the visible rows 220ms
 ✓ src/plugins/sales/estimate/tests/estimate-review-mode.test.tsx > review mode > verifies one line through the API and shows it verified 360ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > turns paste and fill off while a filter is active 265ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > pricing a submitted estimate > shows the unit cost inputs, the cost lines and the complete action 964ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > pastes again once the filter is cleared 210ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > shows unsaved and enables save 1210ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > estimate editor totals > follows a quantity as it is typed, and saves it with the grid's Save 900ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > pricing a submitted estimate > sends a typed unit cost to the pricing route, never to the draft BOM route 382ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > keeps each panel's filters when the tab changes and comes back 197ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > estimate editor totals > does not send an entry the server would refuse, and puts the saved value back 350ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > pricing a submitted estimate > takes whole VND only for a cost line 326ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > unit cost draft still blocks submit 571ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > keeps the filters of the editor page across a change of panel tab 402ms
 ✓ src/plugins/sales/estimate/tests/estimate-review-mode.test.tsx > review mode > verifies every AI line at once 1028ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > closes the popup with Escape and returns the focus to its button 267ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx > EstimateBomGrid column filter > lists the distinct saved values and searches them 188ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > pricing a submitted estimate > adds a cost line through the cost-line route of the panel 289ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > deleting lines > marks a BOM line for deletion without asking, and Save sends exactly that id 608ms
 ✓ src/plugins/sales/estimate/tests/estimate-review-mode.test.tsx > review mode > locks verify all while a draft is unsaved 559ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > pricing a submitted estimate > completes the pricing only after the confirmation 495ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > pending bulk blocks submit 689ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > deleting lines > brings the line back when the mark is undone 295ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > locks verify and add while dirty, but not delete 232ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > pricing a submitted estimate > names the items without a cost when the server refuses to complete 355ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > submit gating > offers no submit button without estimate:submit 251ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > an estimate that is not being priced > shows a priced revision without inputs, marked as priced 179ms
 ✓ src/plugins/sales/estimate/tests/estimate-review-mode.test.tsx > submit with unverified AI lines > warns with the count but does not block, and Vẫn gửi submits 526ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > an estimate that is not being priced > shows an engineer the awaiting status and no price input 106ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > double click sends once 303ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > submit gating > disables submit while a panel has no BOM line 178ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > an estimate that is not being priced > offers no pricing on a draft, and no status either 181ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > submit gating > disables submit while an entry is typed and not saved 388ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > clears the draft after a successful save 391ms
 ✓ src/plugins/sales/estimate/tests/estimate-review-mode.test.tsx > submit with unverified AI lines > shows no warning once every AI line is verified 480ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > an estimate that is not being priced > never sends a unit cost from a draft: no input, and a BOM save carries the quantity only 336ms
 ✓ src/plugins/sales/estimate/tests/estimate-review-mode.test.tsx > prices stay gated > renders no price column or total on AI lines without reference_price:read 165ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > keeps draft on 409 421ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > an estimate that is not being priced > offers no pricing once the request has moved on from estimated 153ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > an estimate that is not being priced > offers no pricing on an older revision 170ms
 ✓ src/plugins/sales/estimate/tests/estimate-review-mode.test.tsx > prices stay gated > still shows the price columns when the actor may read prices 163ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > submit gating > asks for confirmation, then submits the estimate once 475ms
 ✓ src/plugins/sales/estimate/tests/estimate-review-mode.test.tsx > an estimate without AI lines > renders no AI mark, verify control or warning 246ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > who may write > lets the director edit and submit a draft 202ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > marks failing row 397ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > who may write > shows a draft read-only to an administrator holding every estimate permission 175ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > keeps draft on refetch 187ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > maps drafts to update and create payload 3ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > carries deletions and panel quantities, taken from what the revision still has 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > ignores the quantity and note drafts of a line marked for deletion 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > refuses the panel quantity "0" and does not send it 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > refuses the panel quantity "" and does not send it 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > refuses the panel quantity "1.5" and does not send it 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > refuses the panel quantity "abc" and does not send it 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload with identity drafts > sends only itemId for a chosen item, with the quantity and note 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload with identity drafts > sends the changed texts of a free line, trimmed, and nothing equal to the saved ones 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload with identity drafts > sends only itemId when a free line has both an item and texts 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload with identity drafts > sends nothing for the item the line already has 2ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload with identity drafts > marks a changed code with no chosen item, and an empty name or unit 2ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload with identity drafts > ignores the identity drafts of a line marked for deletion 1ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > who may write > gives a draft row no unit cost input, only the stored figure 126ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > sends a save that holds only a deletion 33ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > sends a save that holds only a panel quantity 20ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > saves a line marked for deletion even when its quantity draft was left blank 22ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > blocks a bad panel quantity and marks it 16ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > does not send more than 200 changes and says so 22ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > who may write > lets the engineering lead edit and submit someone else's draft 185ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > marks the panel the server refused from errors[].field, as production answers 21ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > maps panels.N to the panel that was sent, not to its place in the revision 45ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > sends exactly 200 changes 20ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > also tells a 400 that names no cell in words 19ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > who may write > shows an engineer who is not the assigned one a read-only draft 74ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > tells the reader about a refusal that names no cell and keeps the draft 28ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > clears only what was sent when more is marked while the save is in flight 30ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > maps update.N.itemId and update.N.itemName to the cells of the lines sent 16ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > leaves no identity, cost or lookup key after a save, and the bar reads clean 28ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > who may write > stops editing once the request is quoted or closed 99ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > keeps an identity typed while the save is in flight 27ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > marks the code of every relinked line when the server answers 404 30ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > locks Save while a code lookup is pending 34ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > does not wait for a lookup of a line that is gone or marked for deletion 17ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > drops a typed unit cost of a line being relinked instead of saving it 11ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > takes the red mark off a key written or removed through setDrafts and removeDrafts 13ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > who may write > shows a draft's cost lines to the director without an edit control 196ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > read-only revisions > shows a submitted revision without a single input or edit control 116ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > read-only revisions > offers no revision once the request is quoted 84ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > read-only revisions > treats a draft as read-only for a reader without estimate:update 82ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > read-only revisions > shows an older revision for viewing only, with no revise or submit 123ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > without prices > shows the assigned engineer the panels and quantities with no money 230ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > without prices > keeps the engineering lead writing without any price 148ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > without prices > shows a submitted revision to an engineer with no money 107ms
 ✓ src/plugins/sales/estimate/tests/bom-flat-table.test.tsx > flat table > lists every line of every panel with its panel and cannot be edited 892ms
 ✓ src/plugins/sales/estimate/tests/bom-flat-table.test.tsx > flat table > shows unsaved new lines and the quantities typed in 410ms
 ✓ src/plugins/sales/estimate/tests/bom-flat-table.test.tsx > flat table > filters across panels and keeps its filters and the draft when switching 642ms
 ✓ src/plugins/sales/estimate/tests/bom-flat-table.test.tsx > flat table > hides the price columns without the price permission 295ms
 ✓ src/plugins/sales/estimate/tests/bom-flat-table.test.tsx > flat table > shows the price columns to a reader who may see prices 156ms
 ✓ src/plugins/sales/estimate/tests/bom-flat-table.test.tsx > flat table > shows the same shortage as the grid 316ms
 ✓ src/plugins/sales/estimate/tests/bom-flat-table.test.tsx > flat table > reads the stock of an unsaved line whose item no saved line has 209ms
 ✓ src/plugins/sales/estimate/tests/estimate-panel-quantity.test.tsx > panel quantity in the draft > follows the typed quantity without saving, also after leaving the field 663ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > pastes a TSV block 449ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > reads Vietnamese numbers 155ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > refuses bad numbers per cell 332ms
 ✓ src/plugins/sales/estimate/tests/estimate-panel-quantity.test.tsx > panel quantity in the draft > keeps a wrong quantity in the draft after blur, marks it and blocks Save 869ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > keeps quoted multi-line note 105ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > ignores trailing empty row 84ms
 ✓ src/plugins/sales/estimate/tests/estimate-panel-quantity.test.tsx > panel quantity in the draft > sends the quantity with Save in the bulk body 323ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > reports skipped rows 141ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-edit.test.tsx > the Code cell of a saved line > suggests items and writes the choice into the draft as one undo step 1049ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > fills selection with one value 180ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > copies the whole block after moving with the keyboard 117ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-edit.test.tsx > the Code cell of a saved line > applies an exact code on blur without picking a suggestion 171ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > copies a single cell whole, and only a part of its text natively 134ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-edit.test.tsx > the Code cell of a saved line > marks a code the catalog does not know, keeps the text and blocks Save 228ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > leaves a paste into the unit cost field to that field 132ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > opens on a right click with copy, fill down, colors and delete 671ms
 ✓ src/plugins/sales/estimate/tests/estimate-panel-quantity.test.tsx > panel quantity in the draft > drops the draft of a panel when the panel dialog saves it 678ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-edit.test.tsx > the Code cell of a saved line > sets the lookup flag while the code is looked up and clears it after 229ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > fills a three-decimal quantity without reading it as thousands 190ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > reports rows over the paste limit and leaves a note paste to the browser 94ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-edit.test.tsx > the Code cell of a saved line > drops the answer of a lookup that the reader typed over 118ms
 ✓ src/plugins/sales/estimate/tests/estimate-panel-quantity.test.tsx > panel quantity in the draft > drops the drafts of a panel that is deleted 337ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > copies the selected block as tab-separated text and closes 368ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-edit.test.tsx > the Code cell of a saved line > leaves no empty undo step behind the lookup flag 147ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > copy omits price columns without permission 104ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-edit.test.tsx > the Code cell of a saved line > drops the identity drafts when the saved item is chosen again 105ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > fills the selected rows down from the top one in one undo step 234ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > copies all six columns of a block 187ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > colors the selected cell through the color request 181ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-edit.test.tsx > the Code cell of a saved line > chooses the item a line already has without leaving a draft 97ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > skips identity cells on paste and says how many 167ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > does not fill identity cells with Ctrl+Enter 108ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > marks the line under the cursor for deletion, without asking and without the server 110ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-edit.test.tsx > the name, brand and unit of a free line > are typed into the draft, and an empty name or unit marks the cell 163ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-edit.test.tsx > the name, brand and unit of a free line > stop being typed when a catalog code turns the free line into an item line 166ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-edit.test.tsx > the name, brand and unit of a free line > are read only on a line with an item, and nothing is typed into a deleted line 46ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > keeps delete available while another draft exists 119ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > takes a line that is not saved yet out of the draft 141ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > deletes every row of the selection in one undo step 174ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > leaves a deleted row alone when a block is filled down 193ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > turns fill down off for one row and while a filter hides rows 176ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > opens from the keyboard, moves with the arrows and returns the focus on Escape 154ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > opens nothing for a reader who cannot edit 16ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > gives the focus back to the cell after a choice 87ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > keeps a refused item open and does nothing for it 88ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > keeps the menu inside the window when it opens low 64ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > coloring cells on the grid > colors the selected cells of saved lines in one request 685ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > coloring cells on the grid > clears the color of the selected cells 157ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > coloring cells on the grid > colors the line under the cursor when a filter hides other lines 237ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > coloring cells on the grid > does not color a line that is not saved yet, and says why 200ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > coloring cells on the grid > sends the saved cells of a mixed selection and skips the new ones 186ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-resize.test.tsx > readStoredWidths > drops corrupt storage and out-of-range values 18ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > coloring cells on the grid > splits a big selection into requests of at most 200 cells 819ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > coloring cells on the grid > stops after a refused request and shows no error of its own 802ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > coloring cells on the grid > shows the stored colors on the cells 41ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > coloring cells on the grid > offers no colors to a reader who cannot edit 33ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-resize.test.tsx > EstimateBomGrid column resize > lays the table out with fixed default widths 226ms
 ✓ src/plugins/sales/estimate/tests/estimate-free-line.test.tsx > EstimateBomGrid free-hand lines > labels a line with no catalog item and leaves a catalog line unlabelled 170ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > coloring cells on the grid > keeps the color of a selected cell and marks the selection with a ring 41ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > coloring cells on the grid > holds the place of the color bar before anything is selected 65ms
 ✓ src/plugins/sales/estimate/tests/bom-bulk-delete.test.tsx > bulk delete in the grid > strikes a deleted row through, makes it read only and shows why 251ms
 ✓ src/plugins/sales/estimate/tests/bom-bulk-delete.test.tsx > bulk delete in the grid > keeps a deleted row on screen under a filter that would hide it 71ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > coloring cells on the grid > keeps the browser from highlighting page text while cells are dragged over 73ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx > colors in the flat table > shows the stored colors of every panel's cells 25ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-resize.test.tsx > EstimateBomGrid column resize > resizes the dragged column and remembers it for the user 501ms
 ✓ src/plugins/sales/estimate/tests/bom-bulk-delete.test.tsx > bulk delete in the grid > does not ask, does not call the server and works with another draft 114ms
 ✓ src/plugins/sales/estimate/tests/bom-bulk-delete.test.tsx > bulk delete in the grid > gives a line that is not saved a button that takes it out of the draft 76ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-resize.test.tsx > EstimateBomGrid column resize > keeps a width inside 60 to 600 px 243ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-resize.test.tsx > EstimateBomGrid column resize > resizes with the arrow keys when the handle has the focus 115ms
 ✓ src/plugins/sales/estimate/tests/bom-bulk-delete.test.tsx > a block with deleted rows > takes a pasted value on the live rows only 138ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-resize.test.tsx > EstimateBomGrid column resize > goes back to the default on a double click 121ms
 ✓ src/plugins/sales/estimate/tests/estimate-free-line.test.tsx > EstimateBomGrid free-hand lines > sends only catalog ids to the stock read and shows dashes on the free line 101ms
 ✓ src/plugins/sales/estimate/tests/estimate-free-line.test.tsx > EstimateBomGrid free-hand lines > sends no stock request when every line is free-hand 53ms
 ✓ src/plugins/sales/estimate/tests/estimate-free-line.test.tsx > EstimateBomGrid free-hand lines > adds a free-hand line from its name and unit, with quantity 1 and no empty brand 619ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-resize.test.tsx > EstimateBomGrid column resize > starts from the widths stored for this user and ignores corrupt ones 110ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-resize.test.tsx > EstimateBomGrid column resize > ignores a right click and lets go of a drag left behind on unmount 71ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-resize.test.tsx > EstimateBomGrid column resize > keeps one <col> for every header cell in every permission combination 274ms
 ✓ src/plugins/sales/estimate/tests/estimate-free-line.test.tsx > EstimateBomGrid free-hand lines > keeps the add button disabled until both a name and a unit are typed 145ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-resize.test.tsx > EstimateBomGrid column resize > stores nothing without a signed-in user 138ms
 ✓ src/plugins/sales/estimate/tests/bom-bulk-delete.test.tsx > a block with deleted rows > lets the keyboard walk through a deleted row 149ms
 ✓ src/plugins/sales/estimate/tests/bom-bulk-delete.test.tsx > a block with deleted rows > removes a new line and marks a saved one in one undo step 655ms
 ✓ src/plugins/sales/estimate/tests/bom-bulk-delete.test.tsx > shortage and the flat view > counts no need for a line marked for deletion 2ms
 ✓ src/plugins/sales/estimate/tests/bom-bulk-delete.test.tsx > shortage and the flat view > strikes a deleted line through in the flat view too 34ms
 ✓ src/plugins/sales/estimate/tests/bom-bulk-delete.test.tsx > shortage and the flat view > keeps a deleted line visible in the flat view under a filter 27ms
 ✓ src/plugins/sales/estimate/tests/estimate-free-line.test.tsx > EstimateBomGrid free-hand lines > keeps the form and what was typed until the line is saved, then closes it 229ms
 ✓ src/plugins/sales/estimate/tests/estimate-free-line.test.tsx > EstimateBomGrid free-hand lines > sends a typed brand, trimmed 202ms
 ✓ src/plugins/sales/estimate/tests/estimate-free-line.test.tsx > EstimateBomGrid free-hand lines > disables the add button while a line is being saved 164ms
 ✓ src/plugins/sales/estimate/tests/estimate-free-line.test.tsx > EstimateBomGrid free-hand lines > offers no free-line form on a read-only grid 63ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-select.test.tsx > EstimateBomGrid cell selection > moves with Tab and arrows 842ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-select.test.tsx > EstimateBomGrid cell selection > selects the identity columns with the keyboard and the mouse 244ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-select.test.tsx > EstimateBomGrid cell selection > extends selection with Shift+arrow 136ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-select.test.tsx > EstimateBomGrid cell selection > selects a dragged block and a shift-clicked block 155ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-select.test.tsx > EstimateBomGrid cell selection > note edit stays in draft 97ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-select.test.tsx > EstimateBomGrid cell selection > shortage follows draft quantity 148ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-select.test.tsx > EstimateBomGrid cell selection > lists unsaved new lines and counts them 92ms
 ✓ src/plugins/sales/estimate/tests/bom-code-cell.test.tsx > the code cell > suggests items while typing 519ms
 ✓ src/plugins/sales/estimate/tests/bom-code-cell.test.tsx > the code cell > fills name brand unit on choice 290ms
 ✓ src/plugins/sales/estimate/tests/bom-code-cell.test.tsx > the code cell > unknown pasted code marks cell without row 56ms
 ✓ src/plugins/sales/estimate/tests/bom-code-cell.test.tsx > the code cell > caps a paste at 200 codes 25ms
 ✓ src/plugins/sales/estimate/tests/bom-code-cell.test.tsx > the code cell > allocates temporary ids against the draft at write time 10ms
 ✓ src/plugins/sales/estimate/tests/bom-code-cell.test.tsx > the code cell > keeps the column header key a plain string 1ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-view.test.tsx > a line with a drafted identity > shows the drafted code, name, brand and unit in the grid, and only on that line 290ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-view.test.tsx > a line with a drafted identity > shows the same values in the flat view 32ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-view.test.tsx > a line with a drafted identity > moves the need to the new item and reads the stock of the new one 4ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-view.test.tsx > a line with a drafted identity > keeps the changed row visible under a filter that would hide it 67ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-view.test.tsx > a line with a drafted identity > lists the drafted code in the filter, and not the code nobody uses any more 530ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-view.test.tsx > a line with a drafted identity > shows the price of the new item in the Unit cost cell and counts it in the amount 91ms
 ✓ src/plugins/sales/estimate/tests/not-in-catalog-list.test.tsx > NotInCatalogList > lists each free line with its estimate and request, linking to the estimate 631ms
 ✓ src/plugins/sales/estimate/tests/not-in-catalog-list.test.tsx > NotInCatalogList > shows the empty state when nothing is waiting 51ms
 ✓ src/plugins/sales/estimate/tests/not-in-catalog-list.test.tsx > NotInCatalogList > sends no request and says so for a user without item:create 21ms
 ✓ src/plugins/sales/estimate/tests/not-in-catalog-list.test.tsx > NotInCatalogList > shows an error, not a blank page, when the read fails 37ms
 ✓ src/plugins/sales/estimate/tests/estimate-stock-columns.test.tsx > EstimateBomGrid stock columns > shows the shortage of 4 per panel over 2 panels against 5 available 237ms
 ✓ src/plugins/sales/estimate/tests/estimate-stock-columns.test.tsx > EstimateBomGrid stock columns > counts an item across every panel of the revision, not per line 55ms
 ✓ src/plugins/sales/estimate/tests/estimate-stock-columns.test.tsx > EstimateBomGrid stock columns > finds no shortage for 0.1 per panel over 3 panels against 0.3 available 40ms
 ✓ src/plugins/sales/estimate/tests/estimate-stock-columns.test.tsx > EstimateBomGrid stock columns > hides the columns and sends no request without stock:availability 59ms
 ✓ src/plugins/sales/estimate/tests/request-estimate-section.test.tsx > RequestEstimateSection > shows the total to a reader of prices 162ms
 ✓ src/plugins/sales/estimate/tests/request-estimate-section.test.tsx > RequestEstimateSection > shows no total, no figure and no zero when the response has none 32ms
 ✓ src/plugins/sales/estimate/tests/request-estimate-section.test.tsx > RequestEstimateSection > hides the start button from a holder of the permission who is neither the assigned engineer nor a lead 12ms
 ✓ src/plugins/sales/estimate/tests/estimate-stock-columns.test.tsx > EstimateBomGrid stock columns > shows a placeholder while loading and a dash on error, leaving the quantity editable 128ms
 ✓ src/plugins/sales/estimate/tests/request-estimate-section.test.tsx > RequestEstimateSection > shows the start button to an engineering lead who is not the assignee 37ms
 ✓ src/plugins/sales/estimate/tests/request-estimate-section.test.tsx > RequestEstimateSection > starts the estimate of an assigned request and opens it 117ms
 ✓ src/plugins/sales/estimate/tests/request-estimate-section.test.tsx > RequestEstimateSection > offers no start on a request that is not assigned, nor without estimate:create 44ms
 ✓ src/plugins/sales/estimate/tests/request-estimate-section.test.tsx > RequestEstimateSection > shows the code, revision and status of an existing estimate 36ms
 ✓ src/plugins/sales/estimate/tests/request-estimate-section.test.tsx > RequestEstimateSection > shows one status for a submitted estimate priced at null 23ms
 ✓ src/plugins/sales/estimate/tests/request-estimate-section.test.tsx > RequestEstimateSection > shows one status for a submitted estimate priced at 2026-11-11T08:00:00Z 18ms
 ✓ src/plugins/sales/estimate/tests/request-estimate-section.test.tsx > RequestEstimateSection > renders nothing, and asks for nothing, without estimate:read 4ms
 ✓ src/plugins/sales/estimate/tests/request-estimate-section.test.tsx > EstimateTable > shows the total column to a reader of prices 54ms
 ✓ src/plugins/sales/estimate/tests/request-estimate-section.test.tsx > EstimateTable > drops the total column and any figure without prices 19ms
 ✓ src/plugins/sales/estimate/tests/estimate-layout-preview.test.tsx > EstimateLayoutPreview > shows the price-free layout PDF fetched once with the app's api 182ms
 ✓ src/plugins/sales/estimate/tests/estimate-layout-preview.test.tsx > EstimateLayoutPreview > fetches again when a material changes 71ms
 ✓ src/plugins/sales/estimate/tests/estimate-layout-preview.test.tsx > EstimateLayoutPreview > does not fetch again when only a cost changes, since no price is printed 34ms
 ✓ src/plugins/sales/estimate/tests/estimate-layout-preview.test.tsx > EstimateLayoutPreview > shows an error, not a blank frame, when the preview fails 34ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color-state.test.tsx > cell color palette > names a class and a label for every color 21ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color-state.test.tsx > patchCellColors > copies only the colors of the lines the cache already has 2ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color-state.test.tsx > useEstimateEdits.saveCellColors > patches the colors in the cache and nothing else, and refetches nothing 49ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color-state.test.tsx > useEstimateEdits.saveCellColors > keeps the old color when the server refuses 15ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color-state.test.tsx > useEstimateEdits.saveCellColors > patches the revision the page shows when it is not the latest 8ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color-state.test.tsx > useEstimateEdits.saveCellColors > clears the colors of a line the answer carries none for 13ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useDraftHistory > undo reverts a multi-cell set in one step 88ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useDraftHistory > typing into one cell is one undo step 8ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useDraftHistory > reset ignores entries the save did not carry 6ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useDraftHistory > reset clears each key still equal to what was sent and keeps the rest 5ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useDraftHistory > reset leaves no trail to undo back over what was saved 6ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useDraftHistory > reset keeps the redo trail of what was not saved and drops the saved keys from it 6ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useDraftHistory > reset drops what is left of a new line the save created 3ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useDraftHistory > reset clears everything when nothing changed after the send 4ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useDraftHistory > discard is not an undo step 9ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useDraftHistory edge cases > does not bring a saved value back through undo 10ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useDraftHistory edge cases > makes no step for the same value and keeps at most 100 39ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useDraftHistory edge cases > ignores undo and redo with nothing to step to 2ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > removeMany and deletion marks > removes keys and sets entries in the same undo step 3ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > removeMany and deletion marks > removes several keys as one undo step and redo removes them again 3ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > removeMany and deletion marks > does not merge a removal into the typing that came before it 3ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > removeMany and deletion marks > marks lines for deletion with one key each 2ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > panelFigures > panelFigures follows draft rows 4ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > panelFigures > leaves a line marked for deletion out of the figures 2ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useEstimateEditor panel quantity > keeps a typed panel quantity after the field is left, even a wrong one, and never saves it by itself 27ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useEstimateEditor panel quantity > removes drafts through removeDrafts 6ms
 ✓ src/plugins/sales/estimate/tests/estimate-i18n-keys.test.ts > duplicateKeys > finds a key repeated in one object and ignores the same name in two objects 27ms
 ✓ src/plugins/sales/estimate/tests/estimate-i18n-keys.test.ts > estimate translations > has no key twice in one object, in either language 3ms
 ✓ src/plugins/sales/estimate/tests/estimate-i18n-keys.test.ts > estimate translations > has the same keys in vi and en 3ms
 ✓ src/plugins/sales/estimate/tests/estimate-i18n-keys.test.ts > estimate translations > names every cell color in both languages 5ms
 ✓ src/plugins/sales/estimate/tests/estimate-status-badge.test.tsx > EstimateStatusBadge > labels draft with pricedAt null as one badge reading Nháp 92ms
 ✓ src/plugins/sales/estimate/tests/estimate-status-badge.test.tsx > EstimateStatusBadge > labels submitted with pricedAt null as one badge reading Chờ điền giá 9ms
 ✓ src/plugins/sales/estimate/tests/estimate-status-badge.test.tsx > EstimateStatusBadge > labels submitted with pricedAt 2026-11-11T08:00:00Z as one badge reading Đã điền giá 8ms
 ✓ src/plugins/sales/estimate/tests/estimate-status-badge.test.tsx > EstimateStatusBadge > labels superseded with pricedAt null as one badge reading Đã thay thế 6ms
 ✓ src/plugins/sales/estimate/tests/estimate-status-badge.test.tsx > EstimateStatusBadge > labels submitted with pricedAt undefined as one badge reading Đã gửi 11ms
 ✓ src/plugins/sales/estimate/tests/estimate-drafts-identity.test.ts > lineWithDrafts > lays the drafted identity and cost over the saved line 22ms
 ✓ src/plugins/sales/estimate/tests/estimate-drafts-identity.test.ts > lineWithDrafts > returns the line as it is when nothing is drafted 2ms
 ✓ src/plugins/sales/estimate/tests/estimate-drafts-identity.test.ts > lineWithDrafts > keeps the saved item when only a code is being typed 2ms
 ✓ src/plugins/sales/estimate/tests/estimate-drafts-identity.test.ts > panelFigures with a relinked line > uses the reference price of the new item, before a drafted unit cost 2ms
 ✓ src/plugins/sales/estimate/tests/estimate-drafts-identity.test.ts > identityDrafts > writes the six keys, the price being a number, null as zero or absent 5ms
 ✓ src/plugins/sales/estimate/tests/estimate-drafts-identity.test.ts > panelDraftKeys > lists the identity, cost and lookup keys of the lines of a deleted panel 2ms
 ✓ src/plugins/sales/estimate/tests/estimate-totals.test.ts > estimate display totals > equal the server's figures for the two-panel fixture 15ms
 ✓ src/plugins/sales/estimate/tests/estimate-totals.test.ts > estimate display totals > round half-up where a binary float would round down 1ms
 ✓ src/plugins/sales/estimate/tests/estimate-totals.test.ts > estimate display totals > read half-typed or blank entries as zero rather than throwing 1ms
 ✓ src/plugins/sales/estimate/tests/estimate-totals.test.ts > estimate display totals > multiply the cost lines by the panel quantity too 1ms
 ✓ src/plugins/sales/estimate/tests/estimate-totals.test.ts > a line marked for deletion > does not count towards the panel or the revision total 1ms
 Test Files  27 passed (27)
      Tests  283 passed (283)
```

Review: code-auditor, three rounds, final PASS. Counterexamples checked: relaxing the free-line text-field condition fails 2 cases; removing the lookup token bump and the discard compaction fails the stale-lookup and undo-step cases. Limits: the suggestion list placement/scroll (portal, fixed) is not measurable in jsdom; paste into the Code column reuses the existing skip test in bom-grid-paste; the unknown-code message is local state and is lost if the cell unmounts (Save still blocks).
