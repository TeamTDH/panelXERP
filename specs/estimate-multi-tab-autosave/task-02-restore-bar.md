# Task 02 — Khôi phục có hỏi, nháp theo số bản, mount sau khi tải

Status: done

## Outcome
Mở một bản có nháp lưu thì thấy thanh nháp đúng ngữ cảnh (Khôi phục/Bỏ, hoặc chỉ Bỏ khi bản đã đổi hoặc không sửa được); nháp gắn với số bản thật và không bao giờ sang hồ sơ khác.

## Scope
- In: tách phần giữ state nháp ra component con chỉ mount sau khi `estimate` tải, `key={estimateId-revision.revision}`; `useEstimateEditor` nhận `userId`, `revision`, `baseUpdatedAt`, quyền xem giá, dùng kho task 01, trả `pendingRestore {savedAt, stale, canRestore}`, `restore()`, `discard()`; `DraftRestoreBar`; khi ghim bản cũ thì flush nháp bản mới nhất, cờ chặn Nộp/Hoàn tất giá đọc cả `hasStoredDraft` của bản mới nhất; chuỗi vi/en; xác nhận quyền nào gate `cost:*:amount`.
- Out: đăng xuất, thanh tab, `save()` đăng ký (task 04), so từng ô với server.

## Coverage
- CP-02

## Ownership
- Modify: `frontend/src/plugins/sales/estimate/hooks/useEstimateEditor.ts`, `frontend/src/plugins/sales/estimate/components/EstimateDetailPage.tsx`, `frontend/src/kernel/langs/vi/estimate.json`, `frontend/src/kernel/langs/en/estimate.json`
- Create: `frontend/src/plugins/sales/estimate/components/DraftRestoreBar.tsx`, `frontend/src/plugins/sales/estimate/tests/draft-restore.test.tsx`
- Read: `frontend/src/plugins/sales/estimate/components/BomSaveBar.tsx`, `frontend/src/plugins/sales/estimate/components/PricingSaveBar.tsx`, `frontend/src/plugins/sales/estimate/components/EstimateCostLines.tsx`

## Steps
1. Tách `EstimateDetailPage` thành vỏ (tải dữ liệu, loading/404) và thân `EstimateDetailBody` có `key={estimate.id-revision.revision}`; thân chứa cả `DetailPageLayout` (kể cả `actions` đọc `editor.unsaved`) và `useEstimateEditor`. Không gọi hook sau `return` sớm; gọi `useEstimateEditor` hiện ở :63 phải gỡ khỏi đầu vỏ. Các test hiện có của thư mục `estimate` giữ nguyên hành vi (`userId` tuỳ chọn, thiếu thì không ghi) và phải chạy lại.
2. `pending` (state riêng): có khoá lưu cho khoá hiện tại và chưa chọn; **không suy từ `present` rỗng**, nên gõ khi chờ không ghi và không ẩn thanh. `stale` = `baseUpdatedAt` lưu khác `revision.updatedAt`; `canRestore` = `!stale && (editable || pricing)`. `restore()` gộp `{...stored, ...present}` (giá trị đang gõ thắng) rồi `pending=false`; `discard()` xoá khoá rồi `pending=false`. Save/`resetDrafts` gọi `clear()` của task 01 (xoá khoá kể cả sau Khôi phục).
3. `DraftRestoreBar`: giờ lưu, lý do khi chỉ có Bỏ, nút Khôi phục (nếu `canRestore`) và Bỏ; không áp gì trước khi bấm.
4. Ghim bản cũ: flush, giữ `hasStoredDraft` của bản mới nhất để chặn Nộp.
5. `userId` null → số: tính lại `pendingRestore`.
6. Test đổi `useParams` giữa hai id (xử lý `[UNVERIFIED]` của plan).

## Acceptance
- AC-02: thanh hỏi trước khi áp; stale chỉ Bỏ; bản không sửa được chỉ Bỏ; reload không xoá khoá trước khi chọn, kể cả khi người dùng gõ trong lúc thanh chờ (thanh còn, khoá còn nguyên); Khôi phục đưa nháp vào lưới; Khôi phục rồi Lưu xoá khoá và mở khoá nút Nộp; Bỏ xoá khoá; nháp của estimate/revision/user khác không áp; ghim bản cũ giữ chặn Nộp; `user=null→30` dựng lại thanh.

## Dependencies
- task-01-draft-storage.md

## Verification Plan
- Command: `docker exec panelx-frontend npx vitest run src/plugins/sales/estimate`
- Named probe: "asks before restoring", "typing while restore is pending keeps the stored draft and the bar", "restore then save removes the stored key", "stale draft offers only discard", "read-only revision offers only discard", "reload keeps the stored draft until a choice", "does not carry a draft to another estimate", "does not carry a draft to another revision", "pinning keeps the submit block", "user id arriving late rebuilds the bar"
- Reachability: source — vitest trong `panelx-frontend`; đổi `[id]` thật trong Next cần walkthrough UI trước khi báo xong `[UNVERIFIED]`
- Oracle: assert trên nội dung bảng nháp của editor, nút hiện ra và `localStorage` sau từng hành động
- Counterexample: áp nháp ngay khi mở phải làm "asks before restoring" fail; khoá theo `pinnedRevision` phải làm "does not carry a draft to another revision" fail
- Artifacts: không

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker exec panelx-frontend npx vitest run src/plugins/sales/estimate
Exit: 0
Base: 74e6c666b37f8f599d7e079976e1410af6070f7e
Head: 561c983ef94150971c0bf0f341952eff494c058c23d7014c916b1e8a29c2473f
```text

 RUN  v4.1.10 /app

An update to %s inside a test was not wrapped in act(...).

When testing, code that causes React state updates should be wrapped into act(...):

act(() => {
  /* fire events that update state */
});
/* assert on the output */

This ensures that you're testing the behavior the user would see in the browser. Learn more at https://react.dev/link/wrap-tests-with-act EstimateDetailBody
An update to %s inside a test was not wrapped in act(...).

When testing, code that causes React state updates should be wrapped into act(...):

act(() => {
  /* fire events that update state */
});
/* assert on the output */

This ensures that you're testing the behavior the user would see in the browser. Learn more at https://react.dev/link/wrap-tests-with-act EstimateDetailBody
An update to %s inside a test was not wrapped in act(...).

When testing, code that causes React state updates should be wrapped into act(...):

act(() => {
  /* fire events that update state */
});
/* assert on the output */

This ensures that you're testing the behavior the user would see in the browser. Learn more at https://react.dev/link/wrap-tests-with-act EstimateDetailBody
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx (41 tests) 7540ms
     ✓ shows unsaved and enables save  1597ms
     ✓ unit cost draft still blocks submit  1309ms
     ✓ pending bulk blocks submit  887ms
     ✓ locks verify and add while dirty, but not delete  581ms
     ✓ double click sends once  504ms
     ✓ clears the draft after a successful save  571ms
     ✓ keeps draft on 409  752ms
     ✓ marks failing row  523ms
     ✓ keeps draft on refetch  356ms
 ✓ src/plugins/sales/estimate/tests/estimate-tabs.test.tsx (19 tests) 9127ms
     ✓ adds one tab per estimate  1212ms
     ✓ keeps tabs after reload  870ms
     ✓ switches to a tab on click  826ms
     ✓ marks a tab with a draft  550ms
     ✓ dot ignores a draft of an older revision  355ms
     ✓ closes a clean tab at once  510ms
     ✓ last tab goes to the list  379ms
     ✓ asks before closing a tab with a draft  613ms
     ✓ save and close closes the tab once the save worked  678ms
     ✓ save and close keeps the tab when save fails  507ms
     ✓ close and discard drops the draft and the tab  1197ms
     ✓ close with pending restore offers only discard  556ms
     ✓ close with stale draft offers only discard  400ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx (23 tests) 9392ms
     ✓ shows the totals the server stored for the fixture  590ms
     ✓ follows a quantity as it is typed, and saves it with the grid's Save  1148ms
     ✓ does not send an entry the server would refuse, and puts the saved value back  659ms
     ✓ marks a BOM line for deletion without asking, and Save sends exactly that id  1029ms
     ✓ brings the line back when the mark is undone  670ms
     ✓ offers no submit button without estimate:submit  507ms
     ✓ disables submit while a panel has no BOM line  338ms
     ✓ disables submit while an entry is typed and not saved  442ms
     ✓ asks for confirmation, then submits the estimate once  820ms
     ✓ shows an older revision for viewing only, with no revise or submit  342ms
     ✓ shows the assigned engineer the panels and quantities with no money  310ms
     ✓ keeps the engineering lead writing without any price  343ms
 ✓ src/plugins/sales/estimate/tests/draft-restore.test.tsx (10 tests) 10723ms
     ✓ asks before restoring  1327ms
     ✓ stale draft offers only discard  827ms
     ✓ read-only revision offers only discard  563ms
     ✓ reload keeps the stored draft until a choice  1461ms
     ✓ typing while restore is pending keeps the stored draft and the bar  1361ms
     ✓ restore then save removes the stored key  1376ms
     ✓ does not carry a draft to another estimate  918ms
     ✓ does not carry a draft to another revision  866ms
     ✓ pinning keeps the submit block  970ms
     ✓ user id arriving late rebuilds the bar  1046ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx (30 tests) 12672ms
     ✓ keeps a typed cost in the draft: leaving the field sends nothing  859ms
     ✓ sends only the changed lines in one bulk request, and clears what it sent  1213ms
     ✓ sends nothing and clears the draft when the cost typed back equals the saved one  1186ms
     ✓ marks the cell the server refused and keeps the draft  588ms
     ✓ drops the cost drafts and says the estimate changed on a 409  621ms
     ✓ drops the cost drafts and says the estimate changed on a 404  376ms
     ✓ clears only the costs it sent when another is typed while the save is in flight  476ms
     ✓ still tells the reader when the 409 refetch shows the revision priced and the bar is gone  823ms
     ✓ tells a 400 that names no cell in words and keeps the draft  354ms
     ✓ undoes a typed cost with Ctrl+Z  306ms
     ✓ drops the cost drafts when the revision stops being priceable  497ms
     ✓ sends amounts with unit costs in one request, and only the amounts when no cost changed  812ms
     ✓ sends nothing and clears the draft when the amount typed back equals the saved one  485ms
     ✓ marks the cell the server names in either list  527ms
     ✓ tells a 400 that names no cell (a total beyond the cap) in words and keeps the draft  415ms
     ✓ drops the amount and the unit cost drafts on a 404  408ms
     ✓ drops the draft of a cost line once it is deleted, so completing the pricing is not locked  812ms
     ✓ keeps the draft when deleting the cost line fails  702ms
     ✓ drops the draft of a cost line that a refetch no longer has  564ms
 ✓ src/plugins/sales/estimate/tests/estimate-review-mode.test.tsx (9 tests) 8442ms
     ✓ marks AI lines that are not verified, with confidence and note, and leaves manual lines plain  1316ms
     ✓ verifies one line through the API and shows it verified  653ms
     ✓ verifies every AI line at once  1562ms
     ✓ locks verify all while a draft is unsaved  981ms
     ✓ warns with the count but does not block, and Vẫn gửi submits  1058ms
     ✓ shows no warning once every AI line is verified  1033ms
     ✓ renders no price column or total on AI lines without reference_price:read  511ms
     ✓ still shows the price columns when the actor may read prices  618ms
     ✓ renders no AI mark, verify control or warning  700ms
 ✓ src/plugins/sales/estimate/tests/estimate-panel-quantity.test.tsx (5 tests) 6342ms
     ✓ follows the typed quantity without saving, also after leaving the field  1344ms
     ✓ keeps a wrong quantity in the draft after blur, marks it and blocks Save  2141ms
     ✓ sends the quantity with Save in the bulk body  928ms
     ✓ drops the draft of a panel when the panel dialog saves it  1152ms
     ✓ drops the drafts of a panel that is deleted  761ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx (13 tests) 5893ms
     ✓ colors the selected cells of saved lines in one request  1101ms
     ✓ clears the color of the selected cells  309ms
     ✓ does not color a line that is not saved yet, and says why  420ms
     ✓ sends the saved cells of a mixed selection and skips the new ones  395ms
     ✓ splits a big selection into requests of at most 200 cells  1901ms
     ✓ stops after a refused request and shows no error of its own  1099ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx (15 tests) 4771ms
     ✓ opens on a right click with copy, fill down, colors and delete  1384ms
     ✓ copies the selected block as tab-separated text and closes  476ms
     ✓ fills the selected rows down from the top one in one undo step  344ms
     ✓ colors the selected cell through the color request  316ms
     ✓ deletes every row of the selection in one undo step  314ms
     ✓ leaves a deleted row alone when a block is filled down  338ms
     ✓ turns fill down off for one row and while a filter hides rows  345ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx (12 tests) 7407ms
     ✓ shows the unit cost inputs, the cost lines and the complete action  1892ms
     ✓ keeps a typed unit cost in the draft on blur and sends it to the pricing route only on Save  1150ms
     ✓ takes whole VND only for a cost line, sent with the Save and never on blur  771ms
     ✓ adds a cost line through the cost-line route of the panel  353ms
     ✓ completes the pricing only after the confirmation  680ms
     ✓ names the items without a cost when the server refuses to complete  508ms
     ✓ shows a priced revision without inputs, marked as priced  333ms
     ✓ offers no pricing on a draft, and no status either  302ms
     ✓ never sends a unit cost from a draft: no input, and a BOM save carries the quantity only  748ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx (12 tests) 4240ms
     ✓ shows only the rows that match every active column  1155ms
     ✓ keeps new draft rows and rows with an unsaved edit visible  503ms
     ✓ copies only the visible rows  306ms
     ✓ turns paste and fill off while a filter is active  323ms
     ✓ keeps the filters of the editor page across a change of panel tab  481ms
 ✓ src/plugins/sales/estimate/tests/bom-flat-table.test.tsx (7 tests) 3625ms
     ✓ lists every line of every panel with its panel and cannot be edited  930ms
     ✓ shows unsaved new lines and the quantities typed in  482ms
     ✓ filters across panels and keeps its filters and the draft when switching  824ms
     ✓ hides the price columns without the price permission  310ms
     ✓ shows the same shortage as the grid  428ms
     ✓ reads the stock of an unsaved line whose item no saved line has  353ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx (16 tests) 4020ms
     ✓ pastes a TSV block  510ms
     ✓ refuses bad numbers per cell  466ms
     ✓ skips identity cells on paste and says how many  401ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-resize.test.tsx (10 tests) 2536ms
     ✓ lays the table out with fixed default widths  319ms
     ✓ resizes the dragged column and remembers it for the user  577ms
     ✓ keeps one <col> for every header cell in every permission combination  489ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-edit.test.tsx (11 tests) 3812ms
     ✓ suggests items and writes the choice into the draft as one undo step  1384ms
     ✓ marks a code the catalog does not know, keeps the text and blocks Save  303ms
     ✓ sets the lookup flag while the code is looked up and clears it after  385ms
     ✓ are typed into the draft, and an empty name or unit marks the cell  420ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-grid.test.tsx (16 tests) 1984ms
     ✓ pastes a column of costs into saved rows as one undo step  404ms
 ✓ src/plugins/sales/estimate/tests/estimate-free-line.test.tsx (9 tests) 2077ms
     ✓ adds a free-hand line from its name and unit, with quantity 1 and no empty brand  679ms
     ✓ keeps the form and what was typed until the line is saved, then closes it  341ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-view.test.tsx (6 tests) 1501ms
     ✓ shows the drafted code, name, brand and unit in the grid, and only on that line  527ms
     ✓ lists the drafted code in the filter, and not the code nobody uses any more  657ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-select.test.tsx (7 tests) 1838ms
     ✓ moves with Tab and arrows  871ms
An update to %s inside a test was not wrapped in act(...).

When testing, code that causes React state updates should be wrapped into act(...):

act(() => {
  /* fire events that update state */
});
/* assert on the output */

This ensures that you're testing the behavior the user would see in the browser. Learn more at https://react.dev/link/wrap-tests-with-act EstimateBomGrid
 ✓ src/plugins/sales/estimate/tests/bom-bulk-delete.test.tsx (10 tests) 1777ms
     ✓ strikes a deleted row through, makes it read only and shows why  344ms
     ✓ removes a new line and marks a saved one in one undo step  613ms
 ✓ src/plugins/sales/estimate/tests/bom-code-cell.test.tsx (6 tests) 1111ms
     ✓ suggests items while typing  704ms
     ✓ fills name brand unit on choice  301ms
 ✓ src/plugins/sales/estimate/tests/request-estimate-section.test.tsx (12 tests) 487ms
 ✓ src/plugins/sales/estimate/tests/estimate-layout-preview.test.tsx (4 tests) 507ms
     ✓ shows the price-free layout PDF fetched once with the app's api  324ms
 ✓ src/plugins/sales/estimate/tests/estimate-status-badge.test.tsx (5 tests) 179ms
 ✓ src/plugins/sales/estimate/tests/not-in-catalog-list.test.tsx (4 tests) 778ms
     ✓ lists each free line with its estimate and request, linking to the estimate  651ms
 ✓ src/plugins/sales/estimate/tests/estimate-stock-columns.test.tsx (5 tests) 860ms
     ✓ shows the shortage of 4 per panel over 2 panels against 5 available  311ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color-state.test.tsx (6 tests) 195ms
 ✓ src/plugins/sales/estimate/tests/draft-persistence.test.tsx (13 tests) 233ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts (21 tests) 235ms
 ✓ src/plugins/sales/estimate/tests/estimate-totals.test.ts (5 tests) 47ms
 ✓ src/plugins/sales/estimate/tests/draft-storage.test.ts (12 tests) 60ms
 ✓ src/plugins/sales/estimate/tests/estimate-i18n-keys.test.ts (4 tests) 50ms
 ✓ src/plugins/sales/estimate/tests/estimate-drafts-identity.test.ts (6 tests) 36ms

 Test Files  33 passed (33)
      Tests  384 passed (384)
   Start at  15:33:11
   Duration  88.75s (transform 121.34s, setup 8.40s, import 239.56s, tests 114.50s, environment 60.89s)
```
