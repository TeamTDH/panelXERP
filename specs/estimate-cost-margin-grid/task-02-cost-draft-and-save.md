# Task 02 — Số tiền dòng chi phí vào nháp và nút Lưu định giá

Status: done

## Outcome
Số tiền dòng chi phí gõ nằm trong nháp tới khi bấm Lưu, cùng nút Lưu với đơn giá; còn nháp thì không "Hoàn tất giá".

## Scope
- In: D-02; `commit` bỏ nhánh lưu `updateCostLine` cho số tiền; `PricingSaveBar` gom `unitCost` và `amount` (`isPricingKey`), `toPricingPayload` trả `items` và `costLines`; ánh xạ lỗi `costLines.N.amount`; số tiền sai chặn Lưu; ô số tiền nhận dấu lỗi; cập nhật test cũ.
- In (thêm): xoá dòng chi phí bỏ nháp của nó; `dirty` và payload chỉ tính khoá có dòng còn trong bản; chuỗi `priceStale`; sửa comment cũ.
- Out: thêm/xoá/đổi loại/mô tả dòng chi phí là nháp; hoàn tác riêng.

## Coverage
- CP-02

## Ownership
- Modify: `frontend/src/plugins/sales/estimate/components/PricingSaveBar.tsx`, `frontend/src/plugins/sales/estimate/components/EstimateCostLines.tsx`, `frontend/src/plugins/sales/estimate/components/BomSaveBar.tsx` (chỉ comment), `frontend/src/plugins/sales/estimate/hooks/useEstimateEditor.ts`, `frontend/src/plugins/sales/estimate/constants.ts` (chỉ nếu cần), `frontend/src/kernel/langs/vi/estimate.json`, `frontend/src/kernel/langs/en/estimate.json`, `frontend/src/plugins/sales/estimate/tests/unit-cost-save.test.tsx`, `frontend/src/plugins/sales/estimate/tests/estimate-pricing.test.tsx`
- Read: `frontend/src/plugins/sales/estimate/utils/estimate-drafts.ts`, `frontend/src/plugins/sales/estimate/types.ts`

## Steps
1. Test đỏ: gõ số tiền rồi rời ô không gọi request; Lưu gửi `costLines` cùng `items` trong một request; số tiền gõ lại đúng giá cũ rồi Lưu không gửi và reset; thành công xoá đúng khoá đã gửi; 400 `costLines.N.amount` đánh dấu ô; 409/404 bỏ cả hai loại nháp; hết định giá bỏ nháp; còn nháp số tiền thì "Hoàn tất giá" khoá; thêm dòng chi phí vẫn gọi API ngay; tổng thay đổi > 1000 không gửi; xoá một dòng chi phí đang có nháp số tiền thì nháp biến mất và nút Hoàn tất giá bật lại; 400 không gắn ô (tổng vượt trần) hiện thông báo chung và giữ nháp; lỗi `costLines.0.amount` (đường dẫn thật của pipe) đánh dấu ô; 404 bỏ cả nháp đơn giá.
2. `estimate-pricing.test.tsx`: ca số tiền dòng chi phí lưu khi rời ô đổi thành "rời ô không gọi request, Lưu gọi bulk" (đổi theo quyết định, không nới); `unit-cost-save.test.tsx` ca "ignores the drafts of cost lines and of quantities" viết lại: nháp `cost:21:amount` nay vào `costLines`, nháp số lượng vẫn bị bỏ qua; ca phải vẫn assert `Number.isInteger(costLines[0].amount)` với đầu vào "1000,5".
3. `commit`: kiểu `cost` + `amount` trả sớm; `EstimateCostLines` bỏ `onBlur` lưu, giữ `onChange` nháp, nhận `failedKeys` và `aria-invalid`.
4. `PricingSaveBar`: `toPricingPayload` duyệt `revision.panels[].costLines`; số tiền dùng `parseDraft({ positive: false, integer: true })` và trần `MAX_COST_LINE_AMOUNT`; `keys` song song cho cả hai danh sách.
5. Quét `isPricingKey` trong `PricingSaveBar`: costKeys/dirty, cleanup khi unmount, `sent` và `resetDrafts`, bỏ nháp 409/404, nhánh "không có gì để gửi" (cả hai danh sách rỗng), trần 1000 (`items.length + costLines.length`); `toPricingPayload` trả `itemKeys` và `costKeys` riêng, lỗi 400 ánh xạ bằng regex `^items\.(\d+)\.unitCost` và `^costLines\.(\d+)\.amount`.
6. `EstimateCostLines`: `deleteCostLine.mutate` có `onSuccess: () => editor.discardDrafts(["cost:<id>:amount"])` (không dùng `removeDrafts`; lỗi xoá giữ nháp); `PricingSaveBar` thêm effect bỏ mọi khoá nháp `cost:*` và `bom:*:unitCost` không còn dòng trong `revision`.
7. Sửa comment cũ (`useEstimateEditor.ts` phần mở đầu, `BomSaveBar.tsx:220`), chuỗi `save.priceStale` (vi, en) nói cả đơn giá và số tiền chi phí, và dùng hằng frontend `ESTIMATE_COST_AMOUNT_MAX` (không phải tên hằng backend).

## Acceptance
- AC-02.

## Dependencies
- task-01-cost-bulk-backend.md

## Verification Plan
- Command: `docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/unit-cost-save.test.tsx src/plugins/sales/estimate/tests/estimate-pricing.test.tsx`
- Named probe: "rời ô số tiền không gọi request", "Lưu gửi costLines cùng items", "gõ lại số tiền cũ không gửi", "chỉ khoá đã gửi bị xoá", "400 costLines đánh dấu ô", "409 bỏ cả hai loại nháp", "nháp số tiền chặn Hoàn tất giá", "thêm dòng chi phí vẫn lưu ngay", "trần 1000 tính cả hai danh sách", "xoá dòng chi phí có nháp (chỉ sau khi xoá thành công)", "xoá thất bại giữ nháp", "dòng không còn trong bản: nháp bị bỏ và Hoàn tất giá bật", "chỉ đổi số tiền (items rỗng) vẫn gửi", "lỗi costLines.N.amount đánh dấu đúng ô khi cả hai danh sách có phần tử", "400 tổng vượt trần thông báo chung", "số tiền gửi lên vẫn nguyên".
- Reachability: source (vitest); `EstimateCostLines` mount trong `EstimateEditor` khi `pricing`; sau khi xong chạy walkthrough UI thật bằng tài khoản sales.
- Oracle: thân request giả, tập khoá nháp, trạng thái nút.
- Counterexample: nếu `commit` còn gọi `updateCostLine` cho số tiền thì ca "rời ô không gọi request" phải đỏ.
- Artifacts: không có.

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/unit-cost-save.test.tsx src/plugins/sales/estimate/tests/estimate-pricing.test.tsx
Exit: 0
Base: e6ff0715c532e4b09ff9a066390e5ef6f7886826
Head: 0f1440e12a7b8976070244b852cc1b925b7e28308c17d28f603dfae277ea960c
```text
$ docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/unit-cost-save.test.tsx src/plugins/sales/estimate/tests/estimate-pricing.test.tsx --reporter=verbose
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > the unit cost draft of a pricing sales user > keeps a typed cost in the draft: leaving the field sends nothing 375ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > pricing a submitted estimate > shows the unit cost inputs, the cost lines and the complete action 566ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > pricing a submitted estimate > keeps a typed unit cost in the draft on blur and sends it to the pricing route only on Save 393ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > the unit cost draft of a pricing sales user > sends only the changed lines in one bulk request, and clears what it sent 585ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > pricing a submitted estimate > takes whole VND only for a cost line, sent with the Save and never on blur 313ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > pricing a submitted estimate > adds a cost line through the cost-line route of the panel 105ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > the unit cost draft of a pricing sales user > sends nothing and clears the draft when the cost typed back equals the saved one 412ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > pricing a submitted estimate > completes the pricing only after the confirmation 203ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > the unit cost draft of a pricing sales user > marks the cell the server refused and keeps the draft 196ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > pricing a submitted estimate > names the items without a cost when the server refuses to complete 158ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > the unit cost draft of a pricing sales user > drops the cost drafts and says the estimate changed on a 409 160ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > an estimate that is not being priced > shows a priced revision without inputs, marked as priced 93ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > the unit cost draft of a pricing sales user > drops the cost drafts and says the estimate changed on a 404 189ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > an estimate that is not being priced > shows an engineer the awaiting status and no price input 117ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > an estimate that is not being priced > offers no pricing on a draft, and no status either 88ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > an estimate that is not being priced > never sends a unit cost from a draft: no input, and a BOM save carries the quantity only 175ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > the unit cost draft of a pricing sales user > clears only the costs it sent when another is typed while the save is in flight 265ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > an estimate that is not being priced > offers no pricing once the request has moved on from estimated 102ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx > an estimate that is not being priced > offers no pricing on an older revision 81ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > the unit cost draft of a pricing sales user > still tells the reader when the 409 refetch shows the revision priced and the bar is gone 207ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > the unit cost draft of a pricing sales user > tells a 400 that names no cell in words and keeps the draft 182ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > the unit cost draft of a pricing sales user > blocks completing the pricing and a page leave while a cost is only a draft 107ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > the unit cost draft of a pricing sales user > undoes a typed cost with Ctrl+Z 89ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > the unit cost draft of a pricing sales user > drops the cost drafts when the revision stops being priceable 243ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > the cost line amount draft of a pricing sales user > keeps a typed amount in the draft: leaving the field sends nothing 128ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > the cost line amount draft of a pricing sales user > sends amounts with unit costs in one request, and only the amounts when no cost changed 224ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > the cost line amount draft of a pricing sales user > sends nothing and clears the draft when the amount typed back equals the saved one 189ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > the cost line amount draft of a pricing sales user > marks the cell the server names in either list 150ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > the cost line amount draft of a pricing sales user > tells a 400 that names no cell (a total beyond the cap) in words and keeps the draft 150ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > the cost line amount draft of a pricing sales user > drops the amount and the unit cost drafts on a 404 157ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > the cost line amount draft of a pricing sales user > drops the draft of a cost line once it is deleted, so completing the pricing is not locked 204ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > the cost line amount draft of a pricing sales user > keeps the draft when deleting the cost line fails 178ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > the cost line amount draft of a pricing sales user > drops the draft of a cost line that a refetch no longer has 145ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > toPricingPayload > lists changed lines, skips equal ones and names invalid cells 3ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > toPricingPayload > carries cost line amounts beside unit costs and ignores quantity drafts 4ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > toPricingPayload > marks the cost line amount 1.5 as invalid 3ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > toPricingPayload > marks the cost line amount abc as invalid 2ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > toPricingPayload > marks the cost line amount -1 as invalid 2ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > toPricingPayload > marks the cost line amount 1000000000001 as invalid 2ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > toPricingPayload > marks the cost line amount  as invalid 2ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > toPricingPayload > skips an amount equal to the saved one and an amount of a line that is gone 3ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-save.test.tsx > toPricingPayload > counts every changed line against the cap the server allows 3ms
 Test Files  2 passed (2)
      Tests  42 passed (42)
```

Reachability: real Chrome walkthrough as Demo Sales A on DT_2026_0009: added a cost line (saved at once, POST), typed an amount and a unit cost (backend log showed only the POST and no PATCH, DB amount still 0), pressed Save: one PATCH unit-costs/bulk returned 200 and the DB held 250000 and 12000 (total 312.002); then typed an amount and deleted the cost line: the line went, status showed saved, the complete-pricing button was enabled, Undo was off and Ctrl+Z did not bring the draft back. Complete-pricing was not pressed; the test cost line was deleted, the unit cost 12000 on TR-0N stays as demo data. Negative proof: 400 names the cell of either list, a 400 with no cell tells in words and keeps the draft, 404 drops both kinds of draft, a failed delete keeps the draft, a refetch without the line drops its draft. Mutation checks: orphan effect off turned the refetch test red; both discard mechanisms off turned the delete test red. Review: code-auditor returned PASS (3 Low, not fixed: orphan effect rebuilds a Set each render; a refetch lacking costLines would drop amount drafts; no UI-level Ctrl+Z after delete in tests). eslint and tsc clean for the estimate area; whole estimate vitest folder 329/329.
