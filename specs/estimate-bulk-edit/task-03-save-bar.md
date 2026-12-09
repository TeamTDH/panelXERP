# Task 03 — Nút Lưu mang số lượng tủ và dòng bị xoá

Status: done

## Outcome
Bấm Lưu gửi `delete` và `panels` cùng các thay đổi dòng trong một request; ô bị từ chối được đánh dấu; chỉ các khoá đã gửi bị xoá khỏi nháp.

## Scope
- In: D-03, D-06, D-07, D-08; `toBulkPayload`, `isGridKey`, nhánh "không có gì để gửi", chặn >200, ánh xạ lỗi `panels.N.quantity`, thông báo chung cho lỗi không gắn ô.
- Out: giao diện đánh dấu xoá (task 05); ô số lượng tủ (task 04).

## Coverage
- CP-03

## Ownership
- Modify: `frontend/src/plugins/sales/estimate/components/BomSaveBar.tsx`, `frontend/src/plugins/sales/estimate/tests/bom-save-bar.test.tsx`, `frontend/src/kernel/langs/vi/estimate.json`, `frontend/src/kernel/langs/en/estimate.json`
- Read: `frontend/src/plugins/sales/estimate/utils/estimate-drafts.ts`, `frontend/src/plugins/sales/estimate/types.ts`

## Steps
1. Test đỏ: nháp có `del:11` và `panel:1:quantity` = "3" → `toBulkPayload` trả `delete: [11]` và `panels: [{ id: 1, quantity: 3 }]`; số lượng tủ bằng giá trị đã lưu thì không gửi.
2. `toBulkPayload`: lặp theo `revision.panels` và dòng của chúng, nên `panels` và `delete` chỉ chứa tủ, dòng còn trong bản (khoá nháp của tủ đã xoá bị bỏ qua); dòng có `del:` bỏ qua cả `update` lẫn kiểm tra số lượng/ghi chú nháp; số lượng tủ dùng `parseDraft({ positive: true, integer: true })`, sai thì vào `invalidKeys`.
3. `isGridKey`: thêm `del:<id>` và `panel:<id>:quantity`.
4. Nhánh "không có gì để gửi" của `save()` đếm `update + create + delete + panels`; chỉ khi cả bốn rỗng mới reset và thôi. Tổng > 200 thì không gửi, hiện thông báo khoá i18n `save.tooMany`.
5. `refusedKeys` đọc `response.data.errors[].field` (production dùng `validationExceptionFactory`: `message` chỉ còn câu chữ không có đường dẫn, `errors` mới có `field` như `panels.0.quantity`; bản hiện tại đọc `message` nên chưa bao giờ đánh dấu được ô ở production) và ánh xạ `update.N.*`, `create.N.*`, `panels.N.quantity`; test dùng thân đúng dạng production (`errors`), giữ đọc `message` làm phương án dự phòng; lỗi 400 không có chỉ số (`delete`, trùng, tổng) và 404 hiện thông báo chung `save.refused` ở thanh Lưu, giữ nháp.
6. Thông báo "chưa lưu" và nút Lưu bật khi chỉ có dấu xoá hoặc số lượng tủ.

## Acceptance
- AC-05: payload đúng và đi cả khi chỉ có dấu xoá hoặc chỉ có số lượng tủ; tủ đã xoá không vào `panels`; dòng xoá có số lượng nháp sai vẫn Lưu được; >200 thay đổi không gửi và có thông báo; 400 đánh dấu ô tủ, lỗi không gắn ô hiện thông báo chung; 409 giữ nháp; sau Lưu thành công chỉ khoá đã gửi bị xoá (kể cả khi đánh dấu xoá thêm lúc đang gửi) và khoá gõ thêm còn nguyên.

## Dependencies
- task-01-bulk-backend.md
- task-02-draft-model.md

## Verification Plan
- Command: `docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-save-bar.test.tsx`
- Named probe: `bom-save-bar.test.tsx` — ca "payload có delete và panels", "tủ không đổi không gửi", "bấm Lưu chỉ có xoá gửi request", "bấm Lưu chỉ có số lượng tủ gửi request", "tủ đã xoá không vào panels", "dòng xoá bỏ kiểm tra nháp sai", "201 thay đổi không gửi", "400 không gắn ô hiện thông báo chung", "đánh dấu xoá lúc đang gửi", "chỉ khoá đã gửi bị xoá".
- Reachability: source (vitest trong container); `BomSaveBar` mount trong `EstimateDetailPage`.
- Oracle: thân request giả, tập khoá lỗi, `present` của nháp.
- Counterexample: nếu nhánh "không có gì để gửi" chỉ đếm `update + create` thì ca "chỉ có xoá gửi request" phải đỏ; nếu `isGridKey` thiếu `del:` thì ca "chỉ khoá đã gửi bị xoá" phải đỏ.
- Artifacts: không có.

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-save-bar.test.tsx
Exit: 0
Base: d1dd6c36ed34ce634661f243a5ad0ccfadaf7c5f
Head: 8911d0d101cea391132e87bab802c348d8164d8d3c334d0ce4c5ef3ecf74fe92
```text
$ docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-save-bar.test.tsx --reporter=verbose
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > shows unsaved and enables save 676ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > unit cost draft still blocks submit 251ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > pending bulk blocks submit 221ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > locks verify and add while dirty, but not delete 100ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > double click sends once 167ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > clears the draft after a successful save 231ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > keeps draft on 409 232ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > marks failing row 190ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > keeps draft on refetch 102ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > maps drafts to update and create payload 2ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > carries deletions and panel quantities, taken from what the revision still has 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > ignores the quantity and note drafts of a line marked for deletion 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > refuses the panel quantity "0" and does not send it 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > refuses the panel quantity "" and does not send it 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > refuses the panel quantity "1.5" and does not send it 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > refuses the panel quantity "abc" and does not send it 0ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > sends a save that holds only a deletion 20ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > sends a save that holds only a panel quantity 12ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > saves a line marked for deletion even when its quantity draft was left blank 17ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > blocks a bad panel quantity and marks it 13ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > does not send more than 200 changes and says so 16ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > marks the panel the server refused from errors[].field, as production answers 13ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > maps panels.N to the panel that was sent, not to its place in the revision 13ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > sends exactly 200 changes 12ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > also tells a 400 that names no cell in words 14ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > tells the reader about a refusal that names no cell and keeps the draft 13ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > clears only what was sent when more is marked while the save is in flight 21ms
 Test Files  1 passed (1)
      Tests  27 passed (27)
```

Reviewer: PASS (3 Low, đã xử lý bằng 3 test thêm: ánh xạ panels.N theo panel đã gửi, đúng 200 thay đổi, 400 không gắn ô). Ngoài Ownership: tests/estimate-editor.test.tsx và tests/estimate-pricing.test.tsx (body mong đợi nay có delete: [] và panels: []). refusedKeys đọc errors[].field. Trạng thái trung gian: số lượng tủ chỉ nằm trong nháp cho tới task 04.
