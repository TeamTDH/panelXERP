# Task 05 — Xoá hàng loạt trên lưới và bảng Gộp

Status: done

## Outcome
Nút xoá từng dòng và mục "Xoá dòng" của menu đánh dấu xoá mọi dòng đã lưu trong vùng chọn (dòng chưa lưu thì bị bỏ khỏi nháp) trong một bước undo; dòng bị đánh dấu gạch ngang, chỉ đọc, ở cả lưới và bảng Gộp; không hộp xác nhận, không khoá khi còn nháp.

## Scope
- In: D-04, D-05; gỡ `ConfirmDialog` xoá, `lineToRemove` và khoá `lockedByDraft` của việc xoá; `requestRemove` đổi thành đánh dấu hoặc bỏ dòng mới rồi xoá vùng chọn và `badCells`; `hasUnsavedEdit` tính `del:`; dòng xoá bỏ qua khi dán, điền, tô màu; `requiredByItem` bỏ dòng xoá (cột Thiếu); dòng mới có nút bỏ riêng; bảng Gộp gạch ngang; dọn khoá i18n thừa.
- Out: route `DELETE` ở backend; khoá của verify và thêm bằng hộp thoại.

## Coverage
- CP-05

## Ownership
- Modify: `frontend/src/plugins/sales/estimate/components/EstimateBomGrid.tsx`, `frontend/src/plugins/sales/estimate/components/EstimateFlatTable.tsx`, `frontend/src/kernel/langs/vi/estimate.json`, `frontend/src/kernel/langs/en/estimate.json`, `frontend/src/plugins/sales/estimate/tests/bom-context-menu.test.tsx`, `frontend/src/plugins/sales/estimate/tests/estimate-editor.test.tsx`, `frontend/src/plugins/sales/estimate/tests/bom-save-bar.test.tsx`
- Create: `frontend/src/plugins/sales/estimate/tests/bom-bulk-delete.test.tsx`
- Read: `frontend/src/plugins/sales/estimate/hooks/useEstimateEditor.ts`

Ghi chú: task chạm 9 file vì hành vi xoá đổi và mọi test cũ dùng hộp xác nhận hoặc khoá xoá phải đổi cùng lúc, nếu không bộ test đỏ giữa chừng: `bom-context-menu.test.tsx` (hộp xác nhận, khoá khi nháp, không xoá dòng mới), `estimate-editor.test.tsx` (hỏi trước khi xoá, `apiDelete`), `bom-save-bar.test.tsx` (ca "khoá xoá, verify, thêm khi còn nháp" chỉ còn verify và thêm). Không nới oracle.

## Steps
1. Test đỏ: chọn ba dòng, "Xoá dòng" → `del:` cho cả ba trong một bước undo, không `alertdialog`; Hoàn tác trả lại.
2. `requestRemove(rows)`: dòng đã lưu → `setDrafts` đặt `del:<id>`; dòng chưa lưu → `removeDrafts` bỏ khoá `new:<id>:*`; một bước.
3. Hiển thị: dòng xoá `line-through opacity-60`, ô nhập `disabled`; chọn/dán/điền/tô màu bỏ qua dòng xoá (giữ căn hàng); `requiredByItem` bỏ dòng xoá nên cột Thiếu không tính; `hasUnsavedEdit` tính `del:` nên dòng xoá không bị lọc ẩn.
4. `requestRemove` xong thì `setSelection(null)`, xoá `badCells` và báo cáo dán (chỉ số hàng dồn khi bỏ dòng mới).
5. Gỡ `lineToRemove` và `ConfirmDialog`; nút xoá từng dòng (cả dòng mới) gọi `requestRemove`; bỏ khoá `lockedByDraft` của việc xoá và lý do khoá của mục menu.
6. `EstimateFlatTable`: dòng xoá gạch ngang. Khoá i18n `bom.deleted` (nhãn "Sẽ xoá khi Lưu"); xoá khoá thừa `bom.removeTitle`, `bom.removeDescription`, `bom.menu.unsavedRow` sau khi grep không còn dùng (giữ test khoá trùng và đủ cặp xanh).
7. Cập nhật ba file test cũ nêu ở Ghi chú theo hành vi mới.

## Acceptance
- AC-07: xoá nhiều dòng trong một bước; dòng chưa lưu bị bỏ khỏi nháp và vùng chọn bị xoá; dòng xoá gạch ngang và chỉ đọc ở lưới và bảng Gộp, vẫn hiện khi lọc; không hộp xác nhận; xoá vẫn dùng được khi còn nháp khác; Thiếu bỏ dòng xoá; nút bỏ có ở dòng mới.

## Dependencies
- task-02-draft-model.md
- task-03-save-bar.md

## Verification Plan
- Command: `docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-bulk-delete.test.tsx src/plugins/sales/estimate/tests/bom-context-menu.test.tsx src/plugins/sales/estimate/tests/estimate-editor.test.tsx src/plugins/sales/estimate/tests/bom-save-bar.test.tsx src/plugins/sales/estimate/tests/estimate-i18n-keys.test.ts`
- Named probe: `bom-bulk-delete.test.tsx` — ca "xoá nhiều dòng một bước", "dòng mới bị bỏ và chọn bị xoá", "gạch ngang và chỉ đọc", "không hộp xác nhận", "xoá khi còn nháp", "Thiếu bỏ dòng xoá", "dòng xoá vẫn hiện khi lọc", "bảng Gộp gạch ngang"; `bom-context-menu.test.tsx`, `estimate-editor.test.tsx`, `bom-save-bar.test.tsx` — các ca cũ đã đổi theo hành vi mới; `estimate-i18n-keys.test.ts` — khoá không trùng và đủ cặp.
- Reachability: source (vitest trong container); nút xoá và menu render trong `EstimateBomGrid` khi `editable`.
- Oracle: `present` của nháp, class `line-through`, `disabled` của ô, số lần gọi `deleteBomLine` (phải 0).
- Counterexample: nếu menu vẫn gọi `deleteBomLine.mutate` thì ca "không gọi server" phải đỏ.
- Artifacts: không có.

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-bulk-delete.test.tsx src/plugins/sales/estimate/tests/bom-context-menu.test.tsx src/plugins/sales/estimate/tests/estimate-editor.test.tsx src/plugins/sales/estimate/tests/bom-save-bar.test.tsx src/plugins/sales/estimate/tests/estimate-i18n-keys.test.ts
Exit: 0
Base: d1dd6c36ed34ce634661f243a5ad0ccfadaf7c5f
Head: 8911d0d101cea391132e87bab802c348d8164d8d3c334d0ce4c5ef3ecf74fe92
```text
$ docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-bulk-delete.test.tsx src/plugins/sales/estimate/tests/bom-context-menu.test.tsx src/plugins/sales/estimate/tests/estimate-editor.test.tsx src/plugins/sales/estimate/tests/bom-save-bar.test.tsx src/plugins/sales/estimate/tests/estimate-i18n-keys.test.ts --reporter=verbose
 ✓ src/plugins/sales/estimate/tests/estimate-i18n-keys.test.ts > duplicateKeys > finds a key repeated in one object and ignores the same name in two objects 16ms
 ✓ src/plugins/sales/estimate/tests/estimate-i18n-keys.test.ts > estimate translations > has no key twice in one object, in either language 3ms
 ✓ src/plugins/sales/estimate/tests/estimate-i18n-keys.test.ts > estimate translations > has the same keys in vi and en 2ms
 ✓ src/plugins/sales/estimate/tests/estimate-i18n-keys.test.ts > estimate translations > names every cell color in both languages 5ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > opens on a right click with copy, fill down, colors and delete 398ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > copies the selected block as tab-separated text and closes 138ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > fills the selected rows down from the top one in one undo step 112ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > colors the selected cell through the color request 102ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > marks the line under the cursor for deletion, without asking and without the server 82ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > keeps delete available while another draft exists 85ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > takes a line that is not saved yet out of the draft 110ms
 ✓ src/plugins/sales/estimate/tests/bom-bulk-delete.test.tsx > bulk delete in the grid > strikes a deleted row through, makes it read only and shows why 188ms
 ✓ src/plugins/sales/estimate/tests/bom-bulk-delete.test.tsx > bulk delete in the grid > keeps a deleted row on screen under a filter that would hide it 46ms
 ✓ src/plugins/sales/estimate/tests/bom-bulk-delete.test.tsx > bulk delete in the grid > does not ask, does not call the server and works with another draft 79ms
 ✓ src/plugins/sales/estimate/tests/bom-bulk-delete.test.tsx > bulk delete in the grid > gives a line that is not saved a button that takes it out of the draft 95ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > deletes every row of the selection in one undo step 120ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > leaves a deleted row alone when a block is filled down 171ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > turns fill down off for one row and while a filter hides rows 142ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > opens from the keyboard, moves with the arrows and returns the focus on Escape 84ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > opens nothing for a reader who cannot edit 14ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > gives the focus back to the cell after a choice 74ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > keeps a refused item open and does nothing for it 51ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > keeps the menu inside the window when it opens low 60ms
 ✓ src/plugins/sales/estimate/tests/bom-bulk-delete.test.tsx > a block with deleted rows > takes a pasted value on the live rows only 145ms
 ✓ src/plugins/sales/estimate/tests/bom-bulk-delete.test.tsx > a block with deleted rows > lets the keyboard walk through a deleted row 75ms
 ✓ src/plugins/sales/estimate/tests/bom-bulk-delete.test.tsx > a block with deleted rows > removes a new line and marks a saved one in one undo step 320ms
 ✓ src/plugins/sales/estimate/tests/bom-bulk-delete.test.tsx > shortage and the flat view > counts no need for a line marked for deletion 2ms
 ✓ src/plugins/sales/estimate/tests/bom-bulk-delete.test.tsx > shortage and the flat view > strikes a deleted line through in the flat view too 16ms
 ✓ src/plugins/sales/estimate/tests/bom-bulk-delete.test.tsx > shortage and the flat view > keeps a deleted line visible in the flat view under a filter 11ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > estimate editor totals > shows the totals the server stored for the fixture 469ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > shows unsaved and enables save 890ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > estimate editor totals > follows a quantity as it is typed, and saves it with the grid's Save 564ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > unit cost draft still blocks submit 263ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > estimate editor totals > does not send an entry the server would refuse, and puts the saved value back 180ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > pending bulk blocks submit 306ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > deleting lines > marks a BOM line for deletion without asking, and Save sends exactly that id 246ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > locks verify and add while dirty, but not delete 104ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > deleting lines > brings the line back when the mark is undone 238ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > submit gating > offers no submit button without estimate:submit 152ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > double click sends once 218ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > submit gating > disables submit while a panel has no BOM line 144ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > clears the draft after a successful save 295ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > submit gating > disables submit while an entry is typed and not saved 198ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > keeps draft on 409 236ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > submit gating > asks for confirmation, then submits the estimate once 254ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > marks failing row 193ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > who may write > lets the director edit and submit a draft 115ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > who may write > shows a draft read-only to an administrator holding every estimate permission 72ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > keeps draft on refetch 119ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > maps drafts to update and create payload 2ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > carries deletions and panel quantities, taken from what the revision still has 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > ignores the quantity and note drafts of a line marked for deletion 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > refuses the panel quantity "0" and does not send it 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > refuses the panel quantity "" and does not send it 0ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > refuses the panel quantity "1.5" and does not send it 0ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > refuses the panel quantity "abc" and does not send it 0ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > sends a save that holds only a deletion 18ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > sends a save that holds only a panel quantity 14ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > saves a line marked for deletion even when its quantity draft was left blank 19ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > blocks a bad panel quantity and marks it 13ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > does not send more than 200 changes and says so 15ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > who may write > gives a draft row no unit cost input, only the stored figure 64ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > marks the panel the server refused from errors[].field, as production answers 13ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > maps panels.N to the panel that was sent, not to its place in the revision 15ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > sends exactly 200 changes 14ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > also tells a 400 that names no cell in words 16ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > tells the reader about a refusal that names no cell and keeps the draft 22ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > clears only what was sent when more is marked while the save is in flight 20ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > who may write > lets the engineering lead edit and submit someone else's draft 106ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > who may write > shows an engineer who is not the assigned one a read-only draft 46ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > who may write > stops editing once the request is quoted or closed 55ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > who may write > shows a draft's cost lines to the director without an edit control 94ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > read-only revisions > shows a submitted revision without a single input or edit control 71ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > read-only revisions > offers no revision once the request is quoted 46ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > read-only revisions > treats a draft as read-only for a reader without estimate:update 38ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > read-only revisions > shows an older revision for viewing only, with no revise or submit 63ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > without prices > shows the assigned engineer the panels and quantities with no money 82ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > without prices > keeps the engineering lead writing without any price 72ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > without prices > shows a submitted revision to an engineer with no money 70ms
 Test Files  5 passed (5)
      Tests  79 passed (79)
```

Reviewer: PASS_WITH_WARNINGS (2 Medium đã xử lý: ô nhập của dòng xoá đổi từ disabled sang readOnly để bàn phím không kẹt (lệch Steps ghi disabled, vẫn chỉ đọc); thêm test dán bỏ qua dòng xoá, đi bàn phím qua dòng xoá, xoá lẫn dòng mới và dòng đã lưu một bước undo, removeMany có entries). Ngoài Ownership: hooks/useDraftHistory.ts (removeMany nhận thêm entries để một bước undo) và tests/draft-history.test.ts (ca entries). Hạn chế: sau khi xoá, đóng menu trả focus về ô vừa bấm nên còn tối đa 1 ô được chọn.
