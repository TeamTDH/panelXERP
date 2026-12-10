# Task 02 — Nháp đơn giá và thanh Lưu định giá

Status: done

## Outcome
Đơn giá sales gõ nằm trong nháp tới khi bấm Lưu; Lưu gửi bulk một lần; còn nháp thì không "Hoàn tất giá" và không rời trang.

## Scope
- In: D-03 (phần client), D-06; `commit` bỏ nhánh lưu `setUnitCost` theo ô; mutation `saveUnitCosts`; `PricingSaveBar` mới (Lưu, Hoàn tác/Làm lại, `beforeunload`, Ctrl+Z/Y, chặn ô sai, báo lỗi chung); bộ ánh xạ lỗi `items.N.unitCost`; bỏ nháp `unitCost` khi 409, bản cũ (404) hoặc `pricing` thành false; ô giá nhận `failedKeys` và `aria-invalid`; `hasUnsavedEdit` tính khoá `unitCost`; cập nhật test pricing cũ.
- Out: chọn/dán/điền (task 03).

## Coverage
- CP-02

## Ownership
- Modify: `frontend/src/plugins/sales/estimate/hooks/useEstimateEditor.ts`, `frontend/src/plugins/sales/estimate/hooks/api/useEstimate.ts`, `frontend/src/plugins/sales/estimate/components/PricingSaveBar.tsx` (mới), `frontend/src/plugins/sales/estimate/components/BomSaveBar.tsx` (chỉ để dùng chung hàm hoặc hook listener), `frontend/src/plugins/sales/estimate/components/EstimateDetailPage.tsx`, `frontend/src/plugins/sales/estimate/components/EstimateBomGrid.tsx` (chỉ `failedKeys`/`aria-invalid` của ô giá và `hasUnsavedEdit`), `frontend/src/kernel/langs/vi/estimate.json`, `frontend/src/kernel/langs/en/estimate.json`, `frontend/src/plugins/sales/estimate/tests/unit-cost-save.test.tsx`, `frontend/src/plugins/sales/estimate/tests/estimate-pricing.test.tsx`
- Read: `frontend/src/plugins/sales/estimate/utils/estimate-drafts.ts`, `frontend/src/plugins/sales/estimate/types.ts`

## Steps
1. Test đỏ (`unit-cost-save.test.tsx`): gõ giá rồi rời ô không gọi request; Lưu gửi `{ items }` chỉ với dòng đổi giá; gõ lại đúng giá cũ rồi Lưu không gửi và reset; thành công xoá đúng khoá đã gửi (kể cả gõ thêm lúc đang gửi); 400 `items.N.unitCost` đánh dấu ô; 409 và 404 bản cũ bỏ nháp kèm thông báo; `pricing` thành false bỏ nháp; còn nháp thì "Hoàn tất giá" khoá và `beforeunload` được đăng ký; Ctrl+Z hoàn tác một lần dán.
2. `estimate-pricing.test.tsx:230-244`: đổi ca "PATCH khi rời ô" thành "rời ô không gọi request, Lưu gọi bulk" (hành vi đổi theo quyết định người dùng, không nới test).
3. `commit`: kiểu `bom` + `unitCost` trả sớm như `note`; ô sai ở lại nháp để Lưu chặn.
4. `PricingSaveBar`: khoá chỉ `bom:<id>:unitCost`; payload lấy theo dòng còn trong bản; không đổi → reset không gửi; tách hoặc dùng chung phần `beforeunload` và phím Ctrl+Z/Y với `BomSaveBar`.
5. `EstimateDetailPage`: mount `PricingSaveBar` khi `pricing`; cleanup nháp `unitCost` khi `pricing` thành false hoặc đổi bản. "Hoàn tất giá" đã bị chặn bởi `editor.unsaved` (giữ).
6. `EstimateBomGrid`: ô giá đọc `failedKeys`, có `aria-invalid`; `hasUnsavedEdit` tính `bom:<id>:unitCost`.

## Acceptance
- AC-02.

## Dependencies
- task-01-bulk-backend.md

## Verification Plan
- Command: `docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/unit-cost-save.test.tsx src/plugins/sales/estimate/tests/estimate-pricing.test.tsx src/plugins/sales/estimate/tests/bom-save-bar.test.tsx`
- Named probe: "rời ô không gọi request", "Lưu gửi bulk chỉ dòng đổi giá", "gõ lại giá cũ không gửi", "chỉ khoá đã gửi bị xoá", "400 đánh dấu ô", "409 bỏ nháp", "bản cũ bỏ nháp", "pricing kết thúc bỏ nháp", "nháp chặn Hoàn tất giá và beforeunload", "Ctrl+Z hoàn tác", "trần 1000 chặn trước khi gửi", cùng các ca cũ của `bom-save-bar` và `estimate-pricing`.
- Reachability: source (vitest); `PricingSaveBar` mount trong `EstimateDetailPage` khi `pricing`.
- Oracle: thân request giả, tập khoá nháp, trạng thái nút, listener đã đăng ký.
- Counterexample: nếu `commit` còn gọi `setUnitCost` thì ca "rời ô không gọi request" phải đỏ; nếu `hasUnsavedEdit` thiếu `unitCost` thì ca lọc ở task 03 phải đỏ.
- Artifacts: không có.

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/unit-cost-save.test.tsx src/plugins/sales/estimate/tests/estimate-pricing.test.tsx src/plugins/sales/estimate/tests/bom-save-bar.test.tsx
Exit: 0
Base: 44ab4b049a97fcbd5e210b792b15d2360f2f5a0f
Head: e14800d867341a2cf004c104f2840d1f26fa1419b6ca68bb4cc4072b08477130
```text
$ docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/unit-cost-save.test.tsx src/plugins/sales/estimate/tests/estimate-pricing.test.tsx src/plugins/sales/estimate/tests/bom-save-bar.test.tsx --reporter=verbose
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > the unit cost draft of a pricing sales user > keeps a typed cost in the draft: leaving the field sends nothing 553ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > pricing a submitted estimate > shows the unit cost inputs, the cost lines and the complete action 819ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > shows unsaved and enables save 930ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > pricing a submitted estimate > keeps a typed unit cost in the draft on blur and sends it to the pricing route only on Save 332ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > the unit cost draft of a pricing sales user > sends only the changed lines in one bulk request, and clears what it sent 652ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > pricing a submitted estimate > takes whole VND only for a cost line 237ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > unit cost draft still blocks submit 384ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > pricing a submitted estimate > adds a cost line through the cost-line route of the panel 119ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > pending bulk blocks submit 346ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > pricing a submitted estimate > completes the pricing only after the confirmation 235ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > the unit cost draft of a pricing sales user > sends nothing and clears the draft when the cost typed back equals the saved one 437ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > locks verify and add while dirty, but not delete 115ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > the unit cost draft of a pricing sales user > marks the cell the server refused and keeps the draft 283ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > pricing a submitted estimate > names the items without a cost when the server refuses to complete 227ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > an estimate that is not being priced > shows a priced revision without inputs, marked as priced 117ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > an estimate that is not being priced > shows an engineer the awaiting status and no price input 79ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > the unit cost draft of a pricing sales user > drops the cost drafts and says the estimate changed on a 409 181ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > double click sends once 227ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > the unit cost draft of a pricing sales user > drops the cost drafts and says the estimate changed on a 404 189ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > an estimate that is not being priced > offers no pricing on a draft, and no status either 122ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > clears the draft after a successful save 318ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > an estimate that is not being priced > never sends a unit cost from a draft: no input, and a BOM save carries the quantity only 223ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > keeps draft on 409 294ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > an estimate that is not being priced > offers no pricing once the request has moved on from estimated 126ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > an estimate that is not being priced > offers no pricing on an older revision 174ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > the unit cost draft of a pricing sales user > clears only the costs it sent when another is typed while the save is in flight 305ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > marks failing row 340ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > the unit cost draft of a pricing sales user > still tells the reader when the 409 refetch shows the revision priced and the bar is gone 357ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the grid's Save > keeps draft on refetch 124ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload > maps drafts to update and create payload 2ms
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
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload with identity drafts > marks a changed code with no chosen item, and an empty name or unit 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > toBulkPayload with identity drafts > ignores the identity drafts of a line marked for deletion 1ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > sends a save that holds only a deletion 21ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > sends a save that holds only a panel quantity 14ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > saves a line marked for deletion even when its quantity draft was left blank 14ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > blocks a bad panel quantity and marks it 11ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > the unit cost draft of a pricing sales user > tells a 400 that names no cell in words and keeps the draft 213ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > does not send more than 200 changes and says so 19ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > marks the panel the server refused from errors[].field, as production answers 17ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > maps panels.N to the panel that was sent, not to its place in the revision 21ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > sends exactly 200 changes 19ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > also tells a 400 that names no cell in words 16ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > tells the reader about a refusal that names no cell and keeps the draft 21ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > the unit cost draft of a pricing sales user > blocks completing the pricing and a page leave while a cost is only a draft 121ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > clears only what was sent when more is marked while the save is in flight 23ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > maps update.N.itemId and update.N.itemName to the cells of the lines sent 12ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > leaves no identity, cost or lookup key after a save, and the bar reads clean 25ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > keeps an identity typed while the save is in flight 19ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > marks the code of every relinked line when the server answers 404 36ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > locks Save while a code lookup is pending 30ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > does not wait for a lookup of a line that is gone or marked for deletion 8ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > drops a typed unit cost of a line being relinked instead of saving it 6ms
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx > the Save bar with deletions and panel quantities > takes the red mark off a key written or removed through setDrafts and removeDrafts 11ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > the unit cost draft of a pricing sales user > undoes a typed cost with Ctrl+Z 134ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > the unit cost draft of a pricing sales user > drops the cost drafts when the revision stops being priceable 233ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > toPricingPayload > lists changed lines, skips equal ones and names invalid cells 2ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > toPricingPayload > ignores the drafts of cost lines and of quantities 2ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > toPricingPayload > counts every changed line against the cap the server allows 1ms
 Test Files  3 passed (3)
      Tests  68 passed (68)
```

Reachability: PricingSaveBar is mounted by EstimateDetailPage when pricing; no code calls the per-cell unit-cost route any more. Negative proof: blur sends nothing, 409 and 404 drop the drafts with a notification, 400 items.N.unitCost marks the cell, a cost typed in flight survives the reset, the old pricing test was rewritten by decision. Review: code-auditor round 2 returned PASS. tsc and eslint clean for the estimate area; whole estimate vitest folder 297/297. Not covered: the 1000 cap at UI level, invalid typed values (NumberInput blocks them; paste comes in task 03).
