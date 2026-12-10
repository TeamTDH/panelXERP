# Task 02 — Mô hình nháp và nút Lưu mang định danh

Status: done

## Outcome
Nháp giữ được định danh đã đổi của một dòng đã lưu; nút Lưu gửi nó trong `update`, chặn ô sai ở client, đưa lỗi của server về đúng ô và chỉ xoá các khoá đã gửi.

## Scope
- In: D-04, D-05; kiểu `DraftField` cho khoá `bom:<id>:itemCode|itemId|itemName|itemBrand|itemUnit|itemCost` và cờ tra cứu `bom:<id>:lookup`; một hàm áp nháp lên dòng (D-06) dùng chung cho các task sau; `toBulkPayload`, `isGridKey`, `refusedKeys`, xử lý 404 và khoá Lưu khi còn `lookup`; `panelFigures` đọc `itemCost` trước `unitCost`; `useEstimateEditor` xoá dấu đỏ của khoá được ghi hoặc xoá bằng `setDrafts`/`removeDrafts`; `EstimateEditor.dropPanelDrafts` bỏ cả khoá định danh.
- Out: giao diện lưới (task 03, 04).

## Coverage
- CP-02

## Ownership
- Modify: `frontend/src/plugins/sales/estimate/utils/estimate-drafts.ts`, `frontend/src/plugins/sales/estimate/components/BomSaveBar.tsx`, `frontend/src/plugins/sales/estimate/components/EstimateEditor.tsx`, `frontend/src/plugins/sales/estimate/hooks/useEstimateEditor.ts`, `frontend/src/kernel/langs/vi/estimate.json`, `frontend/src/kernel/langs/en/estimate.json`, `frontend/src/plugins/sales/estimate/tests/bom-save-bar.test.tsx`, `frontend/src/plugins/sales/estimate/tests/estimate-panel-quantity.test.tsx`
- Create: `frontend/src/plugins/sales/estimate/tests/estimate-drafts-identity.test.ts`
- Read: `frontend/src/plugins/sales/estimate/hooks/useDraftHistory.ts`, `frontend/src/plugins/sales/estimate/types.ts`

## Steps
1. Test đỏ (`estimate-drafts-identity.test.ts`): hàm `lineWithDrafts(line, drafts)` trả dòng với `itemId`, `itemCode`, `itemName`, `itemBrand`, `itemUnit` lấy từ nháp khi có, giữ nguyên khi không; `panelFigures` dùng `bom:<id>:itemCost` (ưu tiên hơn `unitCost`) khi có.
2. Test đỏ (`bom-save-bar.test.tsx`): có `bom:11:itemId` → `update` mang `itemId` (và `quantity`/`note` nếu cũng đổi); dòng tự do có `bom:12:itemName`/`itemBrand`/`itemUnit` khác bản lưu → gửi cả ba đã cắt khoảng trắng; `bom:11:itemCode` khác mã lưu mà không có `itemId` → ô sai, không gửi request; tên hoặc ĐVT rỗng của dòng tự do → ô sai; lỗi 400 `update.N.itemId` hoặc `update.N.itemName` → khoá của dòng đó vào `failedKeys`; Lưu xong chỉ xoá các khoá đã gửi (khoá gõ thêm trong lúc gửi được giữ); khoá nháp của dòng bị `del:` không gây ô sai.
3. Test đỏ: chọn lại đúng vật tư đã lưu (cùng `itemId` với bản lưu) không gửi gì và không để lại khoá; dòng tự do có cả khoá `itemId` và `itemName` chỉ gửi `itemId`; Lưu thành công không để lại khoá định danh, `itemCost` hay `lookup` nào và `dirty` = false; 404 khi payload có `itemId` đánh dấu ô Mã của mọi dòng đổi mã và hiện chuỗi "vật tư không còn trong danh mục"; còn cờ `lookup` thì nút Lưu khoá; ba trường hợp giá tham chiếu (số, null → "0", không có quyền → không ghi `itemCost`).
3b. Test đỏ (`estimate-panel-quantity.test.tsx`): xoá tủ bỏ cả khoá định danh, `itemCost` và `lookup` của các dòng của tủ; ghi hoặc xoá khoá bằng `setDrafts`/`removeDrafts` làm mất dấu đỏ của khoá đó.
4. Cài `lineWithDrafts`, mở rộng `DraftField`, `toBulkPayload`, `isGridKey` (thêm năm khoá định danh, `itemCost` và `lookup`), `refusedKeys` (ánh xạ `update.N.itemId|itemName|itemBrand|itemUnit` về khoá `bom:<id>:itemCode` hoặc khoá tương ứng); chuỗi i18n cho nhãn ô sai nếu cần.

## Acceptance
- AC-03: đúng như plan.

## Dependencies
- task-01-bulk-backend.md

## Verification Plan
- Command: `docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-save-bar.test.tsx src/plugins/sales/estimate/tests/estimate-drafts-identity.test.ts src/plugins/sales/estimate/tests/estimate-panel-quantity.test.tsx src/plugins/sales/estimate/tests/estimate-i18n-keys.test.ts`
- Named probe: `bom-save-bar.test.tsx` — ca "sends itemId", "sends free-line identity trimmed", "changed code without item blocks Save", "empty name blocks Save", "maps update.N.itemId", "clears only sent identity keys", "same saved item sends nothing", "free line with itemId sends only itemId", "no key left after Save, dirty false", "404 marks changed codes", "lookup pending locks Save", "reference price null/undefined"; `estimate-panel-quantity.test.tsx` — "deleting a panel drops identity keys"; `useEstimateEditor` — "setDrafts clears the red mark"; `estimate-drafts-identity.test.ts` — "lineWithDrafts", "panelFigures uses relinked cost".
- Reachability: source (vitest trong container `panelx-frontend`); `BomSaveBar` được `EstimateDetailPage` dựng khi sửa được.
- Oracle: thân request `PATCH …/bom-lines/bulk` (`apiPatch` được gọi với), `failedKeys`, các khoá nháp còn lại.
- Counterexample: nếu `toBulkPayload` bỏ khoá mới thì ca "sends itemId" phải đỏ; nếu `isGridKey` thiếu khoá mới thì ca "clears only sent identity keys" phải đỏ.
- Artifacts: không có.

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-save-bar.test.tsx src/plugins/sales/estimate/tests/estimate-drafts-identity.test.ts src/plugins/sales/estimate/tests/estimate-panel-quantity.test.tsx src/plugins/sales/estimate/tests/estimate-i18n-keys.test.ts
Exit: 0
Base: 6a096fb0d94b232a753250c07851afeb28c96d02
Head: c77a9bea914d0f9f8400ccbc66977ec298e91fd23d36b92bf50fdfc86ff8973d
```text
$ docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-save-bar.test.tsx src/plugins/sales/estimate/tests/estimate-drafts-identity.test.ts src/plugins/sales/estimate/tests/estimate-panel-quantity.test.tsx src/plugins/sales/estimate/tests/estimate-i18n-keys.test.ts --reporter=verbose
 ✓ src/plugins/sales/estimate/tests/estimate-drafts-identity.test.ts > lineWithDrafts > lays the drafted identity and cost over the saved line 28ms
 ✓ src/plugins/sales/estimate/tests/estimate-drafts-identity.test.ts > lineWithDrafts > returns the line as it is when nothing is drafted 2ms
 ✓ src/plugins/sales/estimate/tests/estimate-drafts-identity.test.ts > lineWithDrafts > keeps the saved item when only a code is being typed 1ms
 ✓ src/plugins/sales/estimate/tests/estimate-drafts-identity.test.ts > panelFigures with a relinked line > uses the reference price of the new item, before a drafted unit cost 3ms
 ✓ src/plugins/sales/estimate/tests/estimate-drafts-identity.test.ts > identityDrafts > writes the six keys, the price being a number, null as zero or absent 4ms
 ✓ src/plugins/sales/estimate/tests/estimate-drafts-identity.test.ts > panelDraftKeys > lists the identity, cost and lookup keys of the lines of a deleted panel 4ms
 ✓ src/plugins/sales/estimate/tests/estimate-i18n-keys.test.ts > duplicateKeys > finds a key repeated in one object and ignores the same name in two objects 32ms
 ✓ src/plugins/sales/estimate/tests/estimate-i18n-keys.test.ts > estimate translations > has no key twice in one object, in either language 5ms
 ✓ src/plugins/sales/estimate/tests/estimate-i18n-keys.test.ts > estimate translations > has the same keys in vi and en 4ms
 ✓ src/plugins/sales/estimate/tests/estimate-i18n-keys.test.ts > estimate translations > names every cell color in both languages 7ms
 ✓ src/plugins/sales/estimate/tests/estimate-panel-quantity.test.tsx > panel quantity in the draft > follows the typed quantity without saving, also after leaving the field 277ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > shows unsaved and enables save 646ms
 ✓ src/plugins/sales/estimate/tests/estimate-panel-quantity.test.tsx > panel quantity in the draft > keeps a wrong quantity in the draft after blur, marks it and blocks Save 567ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > unit cost draft still blocks submit 301ms
 ✓ src/plugins/sales/estimate/tests/estimate-panel-quantity.test.tsx > panel quantity in the draft > sends the quantity with Save in the bulk body 259ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > pending bulk blocks submit 350ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > locks verify and add while dirty, but not delete 138ms
 ✓ src/plugins/sales/estimate/tests/estimate-panel-quantity.test.tsx > panel quantity in the draft > drops the draft of a panel when the panel dialog saves it 437ms
 ✓ src/plugins/sales/estimate/tests/estimate-panel-quantity.test.tsx > panel quantity in the draft > drops the drafts of a panel that is deleted 213ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > double click sends once 216ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > clears the draft after a successful save 221ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > keeps draft on 409 196ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > marks failing row 163ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > keeps draft on refetch 78ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > maps drafts to update and create payload 2ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > carries deletions and panel quantities, taken from what the revision still has 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > ignores the quantity and note drafts of a line marked for deletion 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > refuses the panel quantity "0" and does not send it 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > refuses the panel quantity "" and does not send it 0ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > refuses the panel quantity "1.5" and does not send it 0ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > refuses the panel quantity "abc" and does not send it 0ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload with identity drafts > sends only itemId for a chosen item, with the quantity and note 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload with identity drafts > sends the changed texts of a free line, trimmed, and nothing equal to the saved ones 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload with identity drafts > sends only itemId when a free line has both an item and texts 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload with identity drafts > sends nothing for the item the line already has 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload with identity drafts > marks a changed code with no chosen item, and an empty name or unit 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload with identity drafts > ignores the identity drafts of a line marked for deletion 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > sends a save that holds only a deletion 17ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > sends a save that holds only a panel quantity 13ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > saves a line marked for deletion even when its quantity draft was left blank 12ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > blocks a bad panel quantity and marks it 11ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > does not send more than 200 changes and says so 11ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > marks the panel the server refused from errors[].field, as production answers 11ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > maps panels.N to the panel that was sent, not to its place in the revision 16ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > sends exactly 200 changes 11ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > also tells a 400 that names no cell in words 10ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > tells the reader about a refusal that names no cell and keeps the draft 10ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > clears only what was sent when more is marked while the save is in flight 14ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > maps update.N.itemId and update.N.itemName to the cells of the lines sent 9ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > leaves no identity, cost or lookup key after a save, and the bar reads clean 11ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > keeps an identity typed while the save is in flight 16ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > marks the code of every relinked line when the server answers 404 15ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > locks Save while a code lookup is pending 11ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > does not wait for a lookup of a line that is gone or marked for deletion 7ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > drops a typed unit cost of a line being relinked instead of saving it 5ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > takes the red mark off a key written or removed through setDrafts and removeDrafts 7ms
 Test Files  4 passed (4)
      Tests  56 passed (56)
```

Review: code-auditor independent re-review, PASS. Limits: the panel-delete identity-key probe is a pure panelDraftKeys test (identity keys cannot be seeded through the UI before task 04); a 404 with an itemId in the payload is worded as item gone even if a panel or line vanished (D-05); Unit cost cell and flat table still read unitCost until task 03.
