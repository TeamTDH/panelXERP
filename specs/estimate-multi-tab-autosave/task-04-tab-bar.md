# Task 04 — Thanh tab các dự toán đang mở, Lưu rồi đóng

Status: done

## Outcome
Màn chi tiết Dự toán có thanh tab các dự toán đang mở; bấm tab để chuyển, chấm vàng báo còn nháp, ✕ hỏi khi còn nháp và "Lưu rồi đóng" chờ kết quả Lưu; danh sách nhớ qua reload.

## Scope
- In: `estimate-tabs.ts` (khoá `panelx.estimate-tabs.<userId>` = `{v:1, items:[{id, code, revision}], current}`, đọc qua `parsePositiveIntId`, loại trùng, tối đa 20, `current` thuộc `items`; `revision` cập nhật khi thân trang thấy bản mới nhất); `EstimateTabBar` nằm ở vỏ `EstimateDetailPage` (không bị remount khi đổi tab; giữ cả trạng thái hộp thoại ✕) với code, chấm vàng khi `hasStoredDraft` của đúng `revision` ở tab, `+` tới danh sách; mở dự toán tự thêm tab; thanh hiện cả ở nhánh 404; ✕ tab sạch đóng ngay, tab có nháp chuyển sang rồi hỏi sau khi thân trang của tab đó đã tải xong: có `save()` đã đăng ký, không `pending`, không stale thì Lưu rồi đóng / Đóng bỏ nháp / Huỷ, ngược lại chỉ Đóng bỏ nháp / Huỷ; `BomSaveBar` và `PricingSaveBar` đăng ký `save(): Promise<boolean>` vào editor; "Lưu rồi đóng" chỉ đóng khi `true`.
- Out: thanh tab ngoài màn chi tiết, tạo dự toán mới từ tab, đồng bộ với tab trình duyệt khác.

## Coverage
- CP-04

## Ownership
- Create: `frontend/src/plugins/sales/estimate/utils/estimate-tabs.ts`, `frontend/src/plugins/sales/estimate/components/EstimateTabBar.tsx`, `frontend/src/plugins/sales/estimate/tests/estimate-tabs.test.tsx`
- Modify: `frontend/src/plugins/sales/estimate/components/EstimateDetailPage.tsx`, `frontend/src/plugins/sales/estimate/components/BomSaveBar.tsx`, `frontend/src/plugins/sales/estimate/components/PricingSaveBar.tsx`, `frontend/src/plugins/sales/estimate/hooks/useEstimateEditor.ts`, `frontend/src/kernel/langs/vi/estimate.json`, `frontend/src/kernel/langs/en/estimate.json`
- Read: `frontend/src/plugins/sales/estimate/utils/draft-storage.ts`, `frontend/src/kernel/core/components/ui/ConfirmDialog.tsx`, `frontend/src/kernel/core/hooks/useEntityIdParam.ts`

## Steps
1. `estimate-tabs.ts`: hàm thuần có test (`addTab`, `removeTab`, `nextAfterClose`, `parseTabs`); đọc/ghi nuốt lỗi như task 01; `userId` hợp lệ mới chạy.
2. `save()`: bọc `mutate` thành Promise trả `true` khi thành công và nháp rỗng, `false` khi 409/400/404 hoặc còn khoá lỗi; hai thanh đăng ký vào `editor`.
3. `EstimateTabBar` + gắn vào `EstimateDetailPage` (cả nhánh `fallback`); thêm tab khi `estimate` tải xong.
4. Hộp thoại ✕ bằng `ConfirmDialog`; tab nền được chuyển sang trước khi hỏi.
5. Test theo Acceptance; mock `@/kernel/i18n/navigation` của sáu file test hiện có chỉ có `useRouter`, `usePathname`, `Link` nên thanh chỉ dùng ba thứ này.

## Acceptance
- AC-04: theo criterion trong plan, gồm: ids hỏng/trùng/quá 20 bị loại; chấm vàng bỏ qua nháp của bản cũ; ✕ khi `pending`, stale hoặc chưa có `save()` chỉ còn Đóng bỏ nháp / Huỷ; "Lưu rồi đóng" thất bại giữ tab và nháp.

## Dependencies
- task-02-restore-bar.md
- task-03-logout-wipe.md

## Verification Plan
- Command: `docker exec panelx-frontend npx vitest run src/plugins/sales/estimate`
- Named probe: "adds one tab per estimate", "dot ignores a draft of an older revision", "close with pending restore offers only discard", "close with stale draft offers only discard", "close without a registered save offers only discard", "keeps tabs after reload", "rejects corrupt tab storage", "caps tabs at 20", "marks a tab with a draft", "asks before closing a tab with a draft", "save and close keeps the tab when save fails", "closes a tab that cannot open", "last tab goes to the list"
- Reachability: source — vitest trong `panelx-frontend`; điều hướng thật giữa hai `[id]` kiểm bằng walkthrough UI (memory ui-walkthrough-persistent-data) trước khi báo xong
- Oracle: assert trên danh sách tab đọc từ `localStorage`, URL điều hướng giả và khoá nháp còn hay mất
- Counterexample: thêm tab trùng phải làm "adds one tab per estimate" fail; đóng tab có nháp không hỏi phải làm "asks before closing a tab with a draft" fail; đóng ngay khi Lưu lỗi phải làm "save and close keeps the tab when save fails" fail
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
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx (41 tests) 6024ms
     ✓ shows unsaved and enables save  1376ms
     ✓ unit cost draft still blocks submit  683ms
     ✓ pending bulk blocks submit  726ms
     ✓ double click sends once  601ms
     ✓ clears the draft after a successful save  556ms
     ✓ keeps draft on 409  614ms
     ✓ marks failing row  442ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx (23 tests) 7405ms
     ✓ shows the totals the server stored for the fixture  623ms
     ✓ follows a quantity as it is typed, and saves it with the grid's Save  1141ms
     ✓ does not send an entry the server would refuse, and puts the saved value back  318ms
     ✓ marks a BOM line for deletion without asking, and Save sends exactly that id  650ms
     ✓ brings the line back when the mark is undone  507ms
     ✓ offers no submit button without estimate:submit  380ms
     ✓ disables submit while a panel has no BOM line  335ms
     ✓ disables submit while an entry is typed and not saved  425ms
     ✓ asks for confirmation, then submits the estimate once  541ms
 ✓ src/plugins/sales/estimate/tests/estimate-tabs.test.tsx (19 tests) 7437ms
     ✓ adds one tab per estimate  1275ms
     ✓ keeps tabs after reload  626ms
     ✓ switches to a tab on click  383ms
     ✓ dot ignores a draft of an older revision  344ms
     ✓ last tab goes to the list  304ms
     ✓ closing the open tab goes to its neighbour  308ms
     ✓ asks before closing a tab with a draft  508ms
     ✓ save and close closes the tab once the save worked  707ms
     ✓ save and close keeps the tab when save fails  463ms
     ✓ close and discard drops the draft and the tab  1139ms
     ✓ close with pending restore offers only discard  392ms
 ✓ src/plugins/sales/estimate/tests/draft-restore.test.tsx (10 tests) 9508ms
     ✓ asks before restoring  1347ms
     ✓ stale draft offers only discard  782ms
     ✓ reload keeps the stored draft until a choice  1105ms
     ✓ typing while restore is pending keeps the stored draft and the bar  1182ms
     ✓ restore then save removes the stored key  1187ms
     ✓ does not carry a draft to another estimate  925ms
     ✓ does not carry a draft to another revision  984ms
     ✓ pinning keeps the submit block  749ms
     ✓ user id arriving late rebuilds the bar  1035ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx (30 tests) 9688ms
     ✓ keeps a typed cost in the draft: leaving the field sends nothing  889ms
     ✓ sends only the changed lines in one bulk request, and clears what it sent  841ms
     ✓ sends nothing and clears the draft when the cost typed back equals the saved one  649ms
     ✓ marks the cell the server refused and keeps the draft  477ms
     ✓ drops the cost drafts and says the estimate changed on a 409  391ms
     ✓ drops the cost drafts and says the estimate changed on a 404  452ms
     ✓ clears only the costs it sent when another is typed while the save is in flight  523ms
     ✓ still tells the reader when the 409 refetch shows the revision priced and the bar is gone  678ms
     ✓ tells a 400 that names no cell in words and keeps the draft  333ms
     ✓ drops the cost drafts when the revision stops being priceable  457ms
     ✓ sends amounts with unit costs in one request, and only the amounts when no cost changed  453ms
     ✓ sends nothing and clears the draft when the amount typed back equals the saved one  404ms
     ✓ drops the amount and the unit cost drafts on a 404  385ms
     ✓ drops the draft of a cost line once it is deleted, so completing the pricing is not locked  706ms
     ✓ keeps the draft when deleting the cost line fails  445ms
     ✓ drops the draft of a cost line that a refetch no longer has  321ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx (12 tests) 5237ms
     ✓ shows the unit cost inputs, the cost lines and the complete action  1275ms
     ✓ keeps a typed unit cost in the draft on blur and sends it to the pricing route only on Save  701ms
     ✓ takes whole VND only for a cost line, sent with the Save and never on blur  457ms
     ✓ completes the pricing only after the confirmation  416ms
     ✓ names the items without a cost when the server refuses to complete  338ms
     ✓ never sends a unit cost from a draft: no input, and a BOM save carries the quantity only  605ms
 ✓ src/plugins/sales/estimate/tests/estimate-panel-quantity.test.tsx (5 tests) 4229ms
     ✓ follows the typed quantity without saving, also after leaving the field  794ms
     ✓ keeps a wrong quantity in the draft after blur, marks it and blocks Save  1410ms
     ✓ sends the quantity with Save in the bulk body  539ms
     ✓ drops the draft of a panel when the panel dialog saves it  894ms
     ✓ drops the drafts of a panel that is deleted  578ms
 ✓ src/plugins/sales/estimate/tests/bom-flat-table.test.tsx (7 tests) 3021ms
     ✓ lists every line of every panel with its panel and cannot be edited  976ms
     ✓ shows unsaved new lines and the quantities typed in  418ms
     ✓ filters across panels and keeps its filters and the draft when switching  707ms
     ✓ shows the same shortage as the grid  360ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-filter.test.tsx (12 tests) 3543ms
     ✓ shows only the rows that match every active column  1135ms
     ✓ keeps new draft rows and rows with an unsaved edit visible  339ms
     ✓ turns paste and fill off while a filter is active  302ms
     ✓ keeps the filters of the editor page across a change of panel tab  301ms
 ✓ src/plugins/sales/estimate/tests/estimate-review-mode.test.tsx (9 tests) 5280ms
     ✓ marks AI lines that are not verified, with confidence and note, and leaves manual lines plain  857ms
     ✓ verifies one line through the API and shows it verified  447ms
     ✓ verifies every AI line at once  1007ms
     ✓ locks verify all while a draft is unsaved  613ms
     ✓ warns with the count but does not block, and Vẫn gửi submits  773ms
     ✓ shows no warning once every AI line is verified  557ms
     ✓ renders no price column or total on AI lines without reference_price:read  348ms
     ✓ renders no AI mark, verify control or warning  406ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color.test.tsx (13 tests) 3829ms
     ✓ colors the selected cells of saved lines in one request  831ms
     ✓ splits a big selection into requests of at most 200 cells  1057ms
     ✓ stops after a refused request and shows no error of its own  832ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx (16 tests) 3355ms
     ✓ pastes a TSV block  574ms
     ✓ refuses bad numbers per cell  360ms
 ✓ src/plugins/sales/estimate/tests/estimate-free-line.test.tsx (9 tests) 2001ms
     ✓ adds a free-hand line from its name and unit, with quantity 1 and no empty brand  781ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-edit.test.tsx (11 tests) 2877ms
     ✓ suggests items and writes the choice into the draft as one undo step  1237ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx (15 tests) 3624ms
     ✓ opens on a right click with copy, fill down, colors and delete  846ms
     ✓ copies the selected block as tab-separated text and closes  471ms
 ✓ src/plugins/sales/estimate/tests/bom-code-cell.test.tsx (6 tests) 1308ms
     ✓ suggests items while typing  784ms
     ✓ fills name brand unit on choice  358ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-resize.test.tsx (10 tests) 2050ms
     ✓ resizes the dragged column and remembers it for the user  568ms
     ✓ keeps a width inside 60 to 600 px  320ms
An update to %s inside a test was not wrapped in act(...).

When testing, code that causes React state updates should be wrapped into act(...):

act(() => {
  /* fire events that update state */
});
/* assert on the output */

This ensures that you're testing the behavior the user would see in the browser. Learn more at https://react.dev/link/wrap-tests-with-act EstimateBomGrid
 ✓ src/plugins/sales/estimate/tests/unit-cost-grid.test.tsx (16 tests) 2008ms
     ✓ pastes a column of costs into saved rows as one undo step  455ms
 ✓ src/plugins/sales/estimate/tests/bom-bulk-delete.test.tsx (10 tests) 1572ms
     ✓ strikes a deleted row through, makes it read only and shows why  362ms
     ✓ removes a new line and marks a saved one in one undo step  544ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-select.test.tsx (7 tests) 1720ms
     ✓ moves with Tab and arrows  793ms
 ✓ src/plugins/sales/estimate/tests/not-in-catalog-list.test.tsx (4 tests) 689ms
     ✓ lists each free line with its estimate and request, linking to the estimate  568ms
 ✓ src/plugins/sales/estimate/tests/estimate-layout-preview.test.tsx (4 tests) 395ms
 ✓ src/plugins/sales/estimate/tests/request-estimate-section.test.tsx (12 tests) 1101ms
     ✓ shows the total to a reader of prices  563ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-view.test.tsx (6 tests) 1936ms
     ✓ shows the drafted code, name, brand and unit in the grid, and only on that line  658ms
     ✓ lists the drafted code in the filter, and not the code nobody uses any more  858ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts (21 tests) 475ms
 ✓ src/plugins/sales/estimate/tests/estimate-stock-columns.test.tsx (5 tests) 859ms
     ✓ shows the shortage of 4 per panel over 2 panels against 5 available  490ms
 ✓ src/plugins/sales/estimate/tests/estimate-status-badge.test.tsx (5 tests) 193ms
 ✓ src/plugins/sales/estimate/tests/draft-persistence.test.tsx (13 tests) 155ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color-state.test.tsx (6 tests) 153ms
 ✓ src/plugins/sales/estimate/tests/estimate-totals.test.ts (5 tests) 74ms
 ✓ src/plugins/sales/estimate/tests/draft-storage.test.ts (12 tests) 57ms
 ✓ src/plugins/sales/estimate/tests/estimate-i18n-keys.test.ts (4 tests) 38ms
 ✓ src/plugins/sales/estimate/tests/estimate-drafts-identity.test.ts (6 tests) 33ms

 Test Files  33 passed (33)
      Tests  384 passed (384)
   Start at  15:31:08
   Duration  78.01s (transform 121.09s, setup 8.11s, import 215.53s, tests 91.88s, environment 57.57s)

```
