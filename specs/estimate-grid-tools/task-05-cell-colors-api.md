# Task 05 — API màu ô của dòng BOM và revise giữ màu

Status: done

## Outcome
Route `PATCH :id/bom-lines/colors` lưu/xoá màu từng ô của dòng đã lưu mà không đổi `updatedAt`/`updatedBy`; view bản dự toán trả `cellColors`; `revise` mang màu sang bản mới.

## Scope
- In: D-01, D-02; migration; entity; DTO; hàm service ghi riêng; map view; `copyTree` mang `cellColors`; kiểu `cellColors` ở `types.ts` frontend.
- Out: UI; màu cho dòng chi phí hoặc tủ.

## Coverage
- CP-05

## Ownership
- Create: `backend/src/plugins/sales/estimate/dto/cell-colors.dto.ts`, `backend/src/plugins/sales/estimate/database/migrations/1796819078624-add-estimate-cell-colors.ts`, `backend/src/plugins/sales/estimate/services/estimate-cell-colors.spec.ts`
- Modify: `backend/src/plugins/sales/estimate/estimate.controller.ts`, `backend/src/plugins/sales/estimate/services/estimate-edit.service.ts`, `backend/src/plugins/sales/estimate/services/estimate.service.ts`, `backend/src/plugins/sales/estimate/entities/estimate-bom-line.entity.ts`, `backend/src/plugins/sales/estimate/utils/estimate-revision.util.ts`, `backend/src/plugins/sales/estimate/estimate.controller.spec.ts`, `backend/src/plugins/sales/estimate/services/estimate.service.spec.ts`, `frontend/src/plugins/sales/estimate/types.ts`
- Read: `backend/src/plugins/sales/estimate/dto/bulk-bom-lines.dto.ts`, `backend/src/plugins/sales/estimate/database/migrations/1795364024211-add-estimate-ai-fields.ts`, `backend/src/plugins/sales/estimate/estimate-fixture.helper-spec.ts`, `backend/src/plugins/sales/estimate/services/estimate-ai-writer.service.ts`

Ghi chú: task chạm 9 file vì backend, migration và test phải đi cùng nhau; đã tách phần client sang task 06.

## Steps
1. Spec đỏ: tô một ô thì `cellColors` có khoá; `null` xoá; `updatedAt` và `updatedBy` không đổi, kể cả khi fixture có `amount` lệch so với tính lại.
2. Migration theo mẫu `1795364024211-add-estimate-ai-fields.ts` (`ADD COLUMN IF NOT EXISTS cell_colors jsonb NOT NULL DEFAULT '{}'`, có `down`, timestamp lớn hơn `1796101234567`); entity `@Column({ type: 'jsonb', name: 'cell_colors', default: () => "'{}'::jsonb" })`.
3. DTO: `IsIn` cho cột và màu, `ArrayMaxSize(200)`, bác trùng `(lineId, column)`.
4. Service: `lockForWrite` + `assertWritable` + `assertDraft` + `assertRequestEstimatable`; nạp dòng một lần theo `In(ids)`; mọi `lineId` phải thuộc bản; dựng object màu mới; ghi mà không `recalculateRevision`, không bump `updatedAt`/`updatedBy`.
5. Route đặt cạnh `bulk` và cập nhật chú thích dòng 282; thêm dòng quyền vào danh sách ở `estimate.controller.spec.ts`.
6. Map `cellColors` trong `toRevisionView`; thêm vào `copyTree`; kiểm `estimate-ai-writer.service.ts` có tạo dòng bằng cột liệt kê tay hay không và ghi kết quả vào Receipt.
7. Thêm `cellColors?: Record<string, string>` vào `EstimateBomLine` frontend.

## Acceptance
- AC-07: spec xác nhận lưu, xoá, `updatedAt`/`updatedBy` giữ nguyên với dữ liệu `amount` lệch; `findOne` và response route đều trả `cellColors`.
- AC-08: bản đã nộp → 409; request không estimating → 409; thiếu `estimate:update` → 403; kỹ sư không được giao → 404; cột/màu ngoài tập → 400; trùng `(lineId, column)` → 400; một `lineId` lạ → cả request bị từ chối, không ghi gì; `PATCH .../colors` không bị `:lineId` bắt.
- AC-09: sau `revise`, dòng bản mới có cùng `cellColors`.

## Dependencies
- none

## Verification Plan
- Command: `docker exec panelx-backend npx jest src/plugins/sales/estimate/services/estimate-cell-colors.spec.ts src/plugins/sales/estimate/estimate.controller.spec.ts src/plugins/sales/estimate/services/estimate.service.spec.ts`
- Named probe: `estimate-cell-colors.spec.ts` — "không bump updatedAt với amount lệch", "tất cả hoặc không", "trùng khoá", "kỹ sư không được giao 404", "không estimating 409", "bản đã nộp 409"; `estimate.controller.spec.ts` — "403 thiếu quyền", "route colors không bị :lineId bắt"; `estimate.service.spec.ts` — "revise giữ màu".
- Reachability: source (jest trong container `panelx-backend`); route gắn trong `EstimateController`; dùng fixture có sẵn. Migration chạy thật trên DB dev kiểm ở GATE-DONE.
- Oracle: `updatedAt` trước và sau bằng nhau; mã trạng thái từng ca; `cellColors` ở bản mới.
- Counterexample: nếu đường ghi gọi `recalculateRevision` thì ca `amount` lệch phải đỏ; nếu `copyTree` bỏ `cellColors` thì ca revise phải đỏ.
- Artifacts: file migration.

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker exec panelx-backend npx jest src/plugins/sales/estimate/services/estimate-cell-colors.spec.ts src/plugins/sales/estimate/estimate.controller.spec.ts src/plugins/sales/estimate/services/estimate.service.spec.ts
Exit: 0
Base: c627d8433e6be19f3edb6c95a6bd47893193c9af
Head: 3b30b1958a193f97c994cc53000a0da1427b86ca24f75869d597d3c75792b90e
```text
$ docker exec panelx-backend npx jest src/plugins/sales/estimate/services/estimate-cell-colors.spec.ts src/plugins/sales/estimate/estimate.controller.spec.ts src/plugins/sales/estimate/services/estimate.service.spec.ts --verbose
PASS src/plugins/sales/estimate/services/estimate-cell-colors.spec.ts (20.673 s)
    ✓ stores and clears colors without touching the revision or any figure (25 ms)
    ✓ serves the colors in the revision a reader opens (3 ms)
    ✓ refuses the whole request when one line is not in the revision (6 ms)
    ✓ refuses a line of another estimate's revision (8 ms)
    ✓ refuses the same cell twice in one request (4 ms)
    ✓ answers 409 once the revision is submitted, and changes nothing (5 ms)
    ✓ answers 409 when the request is no longer being estimated (4 ms)
    ✓ answers 404 to an engineer who is not assigned to the request (4 ms)
PASS src/plugins/sales/estimate/services/estimate.service.spec.ts (20.905 s)
      ✓ makes the first draft DT_YYYY_0001 and moves the request assigned → estimating (15 ms)
      ✓ numbers the next estimate DT_YYYY_0002 (3 ms)
      ✓ answers 409 to a second estimate for the same request (4 ms)
      ✓ answers 409 for a request that is draft, and changes nothing (3 ms)
      ✓ answers 409 for a request that is estimated, and changes nothing (4 ms)
      ✓ answers 409 for a request that is quoted, and changes nothing (2 ms)
      ✓ answers 409 for a request that is cancelled, and changes nothing (2 ms)
      ✓ lets only the assigned engineer, the engineering lead or the director start it; anyone else, admin included, gets 404 (11 ms)
      ✓ answers 404 for an unknown or deleted request (3 ms)
      ✓ stores the server-computed totals of the two-panel fixture, with the cost lines sales adds (11 ms)
      ✓ defaults the unit cost to the item reference price, and to 0 without one (2 ms)
      ✓ stores a free-hand line with no item, an empty code and cost 0 (3 ms)
      ✓ rejects a free-hand line without a name or unit with 400 (2 ms)
      ✓ carries the cell colors into the revision it makes (6 ms)
      ✓ recomputes when a line changes or goes, and when the panel quantity changes (8 ms)
      ✓ keeps the snapshot of the item when the catalog item is renamed (3 ms)
      ✓ rejects an unknown or deleted item with 404 (2 ms)
      ✓ answers 409 to a duplicate panel tag in any case, and 404 to a panel or line of another estimate (3 ms)
      ✓ rejects a total beyond the amount cap with 400 and stores nothing (10 ms)
      ✓ answers 404 to the administrator on every write, though the administrator reads the estimate (2 ms)
      ✓ lets the director edit, submit and revise an estimate assigned to someone else (4 ms)
      ✓ lets the engineering lead edit, submit and revise an estimate assigned to someone else (3 ms)
      ✓ answers 404 to engineer B editing engineer A’s estimate, and changes nothing (2 ms)
      ✓ answers 404 to a sales owner or a manager holding no write scope, and lets the lead edit any estimate (2 ms)
      ✓ answers 404 for an unknown estimate (1 ms)
      ✓ refuses to write once the request is cancelled (2 ms)
      ✓ shows an estimate to its sales owner, assigned engineer, manager and lead, and 404 to others (2 ms)
      ✓ lists only the estimates of the requests the actor can read, with the toolbar filters (5 ms)
      ✓ rows of the list carry the request, customer and engineer names (2 ms)
      ✓ answers 404 for a revision that does not exist (2 ms)
      ✓ sets the request estimated, freezes the revision and notifies the sales owner once (4 ms)
      ✓ answers 409 to a second submit and does not notify again (2 ms)
      ✓ needs a panel, and a BOM line in every panel (400), leaving the draft as it was (3 ms)
      ✓ rolls everything back and notifies nobody when the transaction fails (20 ms)
      ✓ does not undo the submission when the notice cannot be sent (4 ms)
      ✓ answers 409 when the request is quoted, and stays a draft (3 ms)
      ✓ answers 409 to every edit of a submitted revision (3 ms)
      ✓ opens draft revision 2 as a copy with its snapshots; revision 1 stays the submitted one (2 ms)
      ✓ supersedes the previous revision only when the new draft is submitted (9 ms)
      ✓ answers 409 while a draft is open (2 ms)
      ✓ answers 409 once the request is quoted (2 ms)
      ✓ answers 409 once the request is won (2 ms)
      ✓ answers 409 once the request is lost (2 ms)
      ✓ answers 409 once the request is cancelled (2 ms)
      ✓ lets the lead revise any estimate (2 ms)
      ✓ answers 409, not 500, when the tag index refuses a concurrent insert (3 ms)
      ✓ stores and sums an integer amount exactly (3 ms)
      ✓ refuses to delete an item used in a BOM line (409), also in a bulk delete (3 ms)
      ✓ registers the check once under the name estimate (10 ms)
PASS src/plugins/sales/estimate/estimate.controller.spec.ts (41.262 s)
      ✓ guards EstimateController.findAll with estimate:read (32 ms)
      ✓ guards EstimateController.listNotInCatalog with item:create (8 ms)
      ✓ guards EstimateController.findOne with estimate:read (9 ms)
      ✓ guards EstimateController.create with estimate:create (7 ms)
      ✓ guards EstimateController.revise with estimate:create (9 ms)
      ✓ guards EstimateController.submit with estimate:submit (8 ms)
      ✓ guards EstimateController.addPanel with estimate:update (9 ms)
      ✓ guards EstimateController.updatePanel with estimate:update (8 ms)
      ✓ guards EstimateController.deletePanel with estimate:update (8 ms)
      ✓ guards EstimateController.addBomLine with estimate:update (7 ms)
      ✓ guards EstimateController.updateBomLine with estimate:update (14 ms)
      ✓ guards EstimateController.bulkSaveBomLines with estimate:update (10 ms)
      ✓ guards EstimateController.saveCellColors with estimate:update (13 ms)
      ✓ guards EstimateController.deleteBomLine with estimate:update (12 ms)
      ✓ guards EstimateController.verifyBomLine with estimate:update (10 ms)
      ✓ guards EstimateController.verifyAll with estimate:update (11 ms)
      ✓ guards EstimateController.setUnitCost with estimate:price (8 ms)
      ✓ guards EstimateController.completePricing with estimate:price (9 ms)
      ✓ guards EstimateController.addCostLine with estimate:price (9 ms)
      ✓ guards EstimateController.updateCostLine with estimate:price (6 ms)
      ✓ guards EstimateController.deleteCostLine with estimate:price (10 ms)
      ✓ answers the not-in-catalog list to purchasing and 403 to sales and engineers (67 ms)
      ✓ answers 403 to an actor lacking estimate:update, and changes nothing (92 ms)
      ✓ answers 403 to engineer A and the engineering lead on every pricing route, and 200 to the sales owner (67 ms)
      ✓ answers 404 to a sales user who does not own the request on the pricing routes (35 ms)
      ✓ answers 404 to the administrator on a BOM line edit, and 200 to the director and the engineering lead (39 ms)
      ✓ answers 404 to the permission-holding engineer B for every write, leaving no trace (18 ms)
      ✓ answers 403 to sales and the manager, 404 to engineer B, and 200 to engineer A, with no money in the body (38 ms)
      ✓ builds, submits, is priced by sales, refuses edits, and revises (55 ms)
      ✓ lets Sales A read their estimate (200) and Sales B not (404); lists follow the scope (26 ms)
      ✓ sends an engineer no money key and no cost line on any route (50 ms)
      ✓ sends the engineering lead no money key and no cost line on any route (58 ms)
      ✓ keeps the figures for sales, the sales manager and the director (73 ms)
      ✓ keeps the figures in the body of a draft edit by the director (15 ms)
      ✓ reaches the bulk route, not the single-line one, and saves (19 ms)
      ✓ rejects a unit cost on a created line (400) and changes nothing (21 ms)
      ✓ rejects a unit cost on an updated line (400) and changes nothing (22 ms)
      ✓ rejects an amount on an updated line (400) and changes nothing (19 ms)
      ✓ reaches the colors route, not the single-line one, and answers 403 to a reader (27 ms)
      ✓ rejects a column outside the set (400) and changes nothing (19 ms)
      ✓ rejects a color outside the palette (400) and changes nothing (22 ms)
      ✓ rejects a missing color (400) and changes nothing (20 ms)
      ✓ answers 403 to an actor lacking estimate:update, and changes nothing (21 ms)
      ✓ keeps the figures in the body for a price holder and drops them for an engineer (22 ms)
      ✓ rejects a panel with an unknown field (400) (18 ms)
      ✓ rejects a panel with a blank tag (400) (13 ms)
      ✓ rejects a panel with a missing tag (400) (12 ms)
      ✓ rejects a panel with a zero quantity (400) (30 ms)
      ✓ rejects a panel with a fractional panel quantity (400) (12 ms)
      ✓ rejects a panel with a huge panel quantity (400) (11 ms)
      ✓ rejects a BOM line with a quantity of 0 (400) (15 ms)
      ✓ rejects a BOM line with four decimals of quantity (400) (18 ms)
      ✓ rejects a BOM line with a negative unit cost (400) (14 ms)
      ✓ rejects a BOM line with three decimals of unit cost (400) (12 ms)
      ✓ rejects a BOM line with a client-sent amount (400) (12 ms)
      ✓ rejects a BOM line with a missing item (400) (16 ms)
      ✓ rejects a cost line with an unknown category (400) (19 ms)
      ✓ rejects a cost line with a negative amount (400) (16 ms)
      ✓ rejects a cost line with a fractional amount (400) (17 ms)
      ✓ rejects a cost line with a missing amount (400) (17 ms)
      ✓ rejects a unit cost with a negative unit cost (400) (22 ms)
      ✓ rejects a unit cost with three decimals (400) (15 ms)
      ✓ rejects a unit cost with a unit cost beyond the cap (400) (18 ms)
      ✓ rejects a unit cost with a missing unit cost (400) (17 ms)
      ✓ rejects a unit cost with a client-sent amount (400) (25 ms)
      ✓ rejects a unit cost on a draft BOM line (400) and prices the line at the reference price without it (16 ms)
      ✓ does not let a line change its item (13 ms)
      ✓ rejects a start without a request id (400) (13 ms)
Test Suites: 3 passed, 3 total
Tests:       125 passed, 125 total
```

Ghi chú: reviewer PASS ngay vòng 1 (2 Low không chặn: ca "tất cả hoặc không" chỉ chứng minh thứ tự kiểm tra trước khi ghi vì transaction giả; ca revise chỉ assert id khác chứ chưa chứng minh bản sao độc lập). Migration `1796819078624-add-estimate-cell-colors.ts` đã chạy trên DB dev panelxerp theo xác nhận của người dùng (lần đầu dùng timestamp tròn bị validate:migrations chặn nên đã revert, đổi tên rồi chạy lại); cột cell_colors jsonb NOT NULL DEFAULT {} xác nhận bằng information_schema; không có trigger trên sales_estimate_bom_lines và sales_estimate_revisions. Toàn bộ backend src/plugins/sales: 49 suite, 980 test pass (gồm các suite Postgres thật). Chưa kiểm updatedAt bằng ghi thật vào DB; không chạy phép thử đảo trên mã thật. estimate-ai-writer không sao chép dòng có sẵn nên không cần mang màu. 2 lỗi tsc có sẵn ở estimate-ai-prefill.service.spec.ts và estimate-not-in-catalog.service.spec.ts không thuộc task.
Receipt làm mới ở fixed-point Head sau khi task 08 hoàn thành (2026-12-09): lệnh được chạy lại nguyên văn trên Head hiện tại.
