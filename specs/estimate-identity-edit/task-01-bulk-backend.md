# Task 01 — Bulk backend: đổi mã và sửa định danh dòng tự do

Status: done

## Outcome
Một lần Lưu bulk có thể gắn lại dòng đã lưu sang vật tư danh mục khác (tên, hãng, ĐVT, giá vốn theo vật tư mới; dòng AI thành đã xác nhận) hoặc sửa tên/hãng/ĐVT của dòng tự do, trong cùng giao dịch với các thay đổi khác.

## Scope
- In: D-01, D-02, D-03; `BulkUpdateBomLineDto` thêm `itemId?`, `itemName?`, `itemBrand?`, `itemUnit?`; `applyUpdate` nhận phần định danh khi gọi từ bulk; kiểu `BulkBomLinesDto` phía frontend.
- Out: route một dòng; mọi thay đổi giao diện.

## Coverage
- CP-01

## Ownership
- Modify: `backend/src/plugins/sales/estimate/dto/bulk-bom-lines.dto.ts`, `backend/src/plugins/sales/estimate/dto/bom-line.dto.ts` (only `export` of the three length constants), `backend/src/plugins/sales/estimate/services/estimate-edit.service.ts`, `backend/src/plugins/sales/estimate/services/estimate-bulk-bom.spec.ts`, `backend/src/plugins/sales/estimate/services/estimate-race.spec.ts`, `backend/src/plugins/sales/estimate/estimate.controller.spec.ts`, `frontend/src/plugins/sales/estimate/types.ts`
- Read: `backend/src/plugins/sales/estimate/services/estimate-verify.service.ts`

## Steps
1. Test đỏ (service): bulk `update` có `itemId` của vật tư khác → dòng đổi `itemId`, `itemCode`, `itemName`, `itemBrand`, `itemUnit`, `unitCost` = giá tham chiếu, `quantity` và `note` giữ; dòng AI chưa xác nhận → `isVerified = true`, `aiNote` và `aiConfidence` về null (D-07); `itemId` bằng vật tư hiện tại → không đổi gì (giá giữ); vật tư đã xoá hoặc không có → 404 và không có thay đổi nào của request được ghi.
2. Test đỏ (service): dòng tự do nhận `itemName`, `itemBrand`, `itemUnit` (cắt khoảng trắng, hãng rỗng → null); tên hoặc ĐVT rỗng → 400; `itemName` cùng `itemId` → 400; `itemName` trên dòng có vật tư → 400; dòng tự do nhận `itemId` thành dòng danh mục.
3. Test đỏ (controller): thân bulk có `itemId` hoặc `itemName` hợp lệ qua pipe; `itemName` không phải chuỗi hoặc quá dài, `itemId` không nguyên → 400 với `errors[].field` = `update.N.…`; route một dòng vẫn từ chối `itemId`/`itemName` (`forbidNonWhitelisted`).
4. DTO: `export` ba hằng độ dài ở `bom-line.dto.ts`; bốn trường tuỳ chọn trên `BulkUpdateBomLineDto` bằng `@IsOptional` + `@IsString` + `@MaxLength` (hãng cho phép null), không dùng `@ValidateIf` của `CreateBomLineDto`; kiểu `BulkBomLinesDto` ở `types.ts` mang các trường đó.
5. Test đỏ (race, Postgres thật): bulk đổi mã sang vật tư X đồng thời với xoá vật tư X → hoặc relink thành công và xoá bị từ chối, hoặc xoá thắng và bulk trả 404 không ghi gì; không bao giờ có dòng trỏ vật tư đã xoá.
6. Service: trong `applyUpdate` (đường bulk) xử lý định danh trước `quantity`/`note` theo D-02/D-03; một lần `edit()` và một lần tính lại như cũ.

## Acceptance
- AC-01 và AC-02: đúng như plan.

## Dependencies
- none

## Verification Plan
- Command: `docker exec panelx-backend npx jest src/plugins/sales/estimate/services/estimate-bulk-bom.spec.ts src/plugins/sales/estimate/services/estimate-race.spec.ts src/plugins/sales/estimate/estimate.controller.spec.ts`
- Named probe: `estimate-bulk-bom.spec.ts` — ca "relink", "same item ignored", "item not live 404 writes nothing", "free line identity", "identity on item line 400", "itemName with itemId 400", "AI line verified and AI note cleared", "relink vs item delete race" (trong `estimate-race.spec.ts`); `estimate.controller.spec.ts` — ca "bulk accepts identity", "single-line route refuses identity", `errors[].field` của `update.N.itemName`.
- Reachability: source (jest trong container `panelx-backend`, service dùng kho giả như spec cũ); route bulk tồn tại ở `estimate.controller.ts`.
- Oracle: các cột của dòng sau khi lưu, mã lỗi HTTP, số lần `save` được gọi.
- Counterexample: nếu `applyUpdate` bỏ qua `isVerified` hoặc dùng giá cũ thì ca "relink" phải đỏ; nếu `UpdateBomLineDto` nhận `itemId` thì ca "single-line refuses" phải đỏ.
- Artifacts: không có.

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker exec panelx-backend npx jest src/plugins/sales/estimate/services/estimate-bulk-bom.spec.ts src/plugins/sales/estimate/services/estimate-race.spec.ts src/plugins/sales/estimate/estimate.controller.spec.ts
Exit: 0
Base: 6a096fb0d94b232a753250c07851afeb28c96d02
Head: c77a9bea914d0f9f8400ccbc66977ec298e91fd23d36b92bf50fdfc86ff8973d
```text
$ docker exec panelx-backend npx jest src/plugins/sales/estimate/services/estimate-bulk-bom.spec.ts src/plugins/sales/estimate/services/estimate-race.spec.ts src/plugins/sales/estimate/estimate.controller.spec.ts --verbose
PASS src/plugins/sales/estimate/services/estimate-bulk-bom.spec.ts (21.437 s)
    ✓ applies a valid batch (13 ms)
    ✓ saves lines across panels (3 ms)
    ✓ recalculates once (3 ms)
    ✓ rolls back on one bad line (17 ms)
    ✓ rejects foreign panel or line id (7 ms)
    ✓ rejects empty and over-200 batch (4 ms)
    ✓ 409 on submitted revision (7 ms)
    ✓ 409 on stale baseUpdatedAt (4 ms)
    ✓ note-only edit bumps updatedAt (3 ms)
      ✓ deletes lines and changes a panel quantity in one transaction and one recalculation (3 ms)
      ✓ works with only deletions, or only panel quantities (2 ms)
      ✓ lowers the unverified AI count when an unverified AI line goes (2 ms)
      ✓ lets a deletion and a new line share a panel (2 ms)
      ✓ bumps updatedAt even when a panel quantity stays as it was (2 ms)
      ✓ refuses the same line deleted twice and changes nothing (2 ms)
      ✓ refuses a line both changed and deleted and changes nothing (2 ms)
      ✓ refuses the same panel twice and changes nothing (2 ms)
      ✓ refuses a line or a panel that is not in the revision (4 ms)
      ✓ counts every kind of change towards the 200 limit (2 ms)
      ✓ puts every line back when a later part of the save fails (2 ms)
      ✓ answers 409 and deletes nothing from a stale base or a submitted revision (3 ms)
      ✓ relinks the line to another catalog item and keeps quantity and note (2 ms)
      ✓ marks an AI line verified and clears its AI note and confidence (2 ms)
      ✓ ignores the identity of the item the line already has (2 ms)
      ✓ answers 404 and writes nothing when the item is not live (2 ms)
      ✓ edits name, brand and unit of a free line, trimmed, an empty brand becoming null (3 ms)
      ✓ turns a free line into a catalog line when it gets an itemId (1 ms)
      ✓ answers 400 and writes nothing for an empty name (1 ms)
      ✓ answers 400 and writes nothing for an empty unit (2 ms)
      ✓ answers 400 and writes nothing for a name on a line that has an item (2 ms)
      ✓ answers 400 and writes nothing for a brand on a line that has an item (2 ms)
      ✓ answers 400 and writes nothing for a unit on a line that has an item (1 ms)
      ✓ answers 400 and writes nothing for a null brand on a line that has an item (2 ms)
      ✓ answers 400 when a name comes together with an itemId (2 ms)
PASS src/plugins/sales/estimate/estimate.controller.spec.ts (23.257 s)
      ✓ guards EstimateController.findAll with estimate:read (67 ms)
      ✓ guards EstimateController.listNotInCatalog with item:create (9 ms)
      ✓ guards EstimateController.findOne with estimate:read (9 ms)
      ✓ guards EstimateController.create with estimate:create (8 ms)
      ✓ guards EstimateController.revise with estimate:create (9 ms)
      ✓ guards EstimateController.submit with estimate:submit (7 ms)
      ✓ guards EstimateController.addPanel with estimate:update (8 ms)
      ✓ guards EstimateController.updatePanel with estimate:update (8 ms)
      ✓ guards EstimateController.deletePanel with estimate:update (9 ms)
      ✓ guards EstimateController.addBomLine with estimate:update (6 ms)
      ✓ guards EstimateController.updateBomLine with estimate:update (6 ms)
      ✓ guards EstimateController.bulkSaveBomLines with estimate:update (6 ms)
      ✓ guards EstimateController.saveCellColors with estimate:update (11 ms)
      ✓ guards EstimateController.deleteBomLine with estimate:update (7 ms)
      ✓ guards EstimateController.verifyBomLine with estimate:update (6 ms)
      ✓ guards EstimateController.verifyAll with estimate:update (7 ms)
      ✓ guards EstimateController.setUnitCost with estimate:price (5 ms)
      ✓ guards EstimateController.completePricing with estimate:price (6 ms)
      ✓ guards EstimateController.addCostLine with estimate:price (7 ms)
      ✓ guards EstimateController.updateCostLine with estimate:price (5 ms)
      ✓ guards EstimateController.deleteCostLine with estimate:price (5 ms)
      ✓ answers the not-in-catalog list to purchasing and 403 to sales and engineers (63 ms)
      ✓ answers 403 to an actor lacking estimate:update, and changes nothing (54 ms)
      ✓ answers 403 to engineer A and the engineering lead on every pricing route, and 200 to the sales owner (63 ms)
      ✓ answers 404 to a sales user who does not own the request on the pricing routes (30 ms)
      ✓ answers 404 to the administrator on a BOM line edit, and 200 to the director and the engineering lead (36 ms)
      ✓ answers 404 to the permission-holding engineer B for every write, leaving no trace (20 ms)
      ✓ answers 403 to sales and the manager, 404 to engineer B, and 200 to engineer A, with no money in the body (36 ms)
      ✓ builds, submits, is priced by sales, refuses edits, and revises (66 ms)
      ✓ lets Sales A read their estimate (200) and Sales B not (404); lists follow the scope (44 ms)
      ✓ sends an engineer no money key and no cost line on any route (69 ms)
      ✓ sends the engineering lead no money key and no cost line on any route (67 ms)
      ✓ keeps the figures for sales, the sales manager and the director (94 ms)
      ✓ keeps the figures in the body of a draft edit by the director (16 ms)
      ✓ reaches the bulk route, not the single-line one, and saves (21 ms)
      ✓ accepts identity on a bulk update and relinks the line (16 ms)
      ✓ accepts a name, brand and unit for a free line (24 ms)
      ✓ rejects an itemName that is not a string (400) with the field named (19 ms)
      ✓ rejects an itemName that is too long (400) with the field named (17 ms)
      ✓ rejects an itemUnit that is too long (400) with the field named (18 ms)
      ✓ rejects a fractional itemId (400) with the field named (17 ms)
      ✓ rejects a null itemId (400) with the field named (16 ms)
      ✓ still refuses identity on the single-line route (19 ms)
      ✓ rejects a unit cost on a created line (400) and changes nothing (16 ms)
      ✓ rejects a unit cost on an updated line (400) and changes nothing (18 ms)
      ✓ rejects an amount on an updated line (400) and changes nothing (20 ms)
      ✓ accepts a body with only deletions or only panel quantities (18 ms)
      ✓ rejects a delete entry that is not a number (400) with the field named, and changes nothing (24 ms)
      ✓ rejects a delete id below one (400) with the field named, and changes nothing (14 ms)
      ✓ rejects a panel quantity of zero (400) with the field named, and changes nothing (15 ms)
      ✓ rejects a fractional panel quantity (400) with the field named, and changes nothing (14 ms)
      ✓ rejects a huge panel quantity (400) with the field named, and changes nothing (18 ms)
      ✓ rejects more than 200 deletions (400) with the field named, and changes nothing (15 ms)
      ✓ rejects more than 200 changes spread over the arrays (400) (23 ms)
      ✓ answers 403 to a reader sending deletions and panel quantities, and changes nothing (15 ms)
      ✓ reaches the colors route, not the single-line one, and answers 403 to a reader (21 ms)
      ✓ rejects a column outside the set (400) and changes nothing (20 ms)
      ✓ rejects a color outside the palette (400) and changes nothing (15 ms)
      ✓ rejects a missing color (400) and changes nothing (16 ms)
      ✓ answers 403 to an actor lacking estimate:update, and changes nothing (20 ms)
      ✓ keeps the figures in the body for a price holder and drops them for an engineer (19 ms)
      ✓ rejects a panel with an unknown field (400) (25 ms)
      ✓ rejects a panel with a blank tag (400) (13 ms)
      ✓ rejects a panel with a missing tag (400) (11 ms)
      ✓ rejects a panel with a zero quantity (400) (12 ms)
      ✓ rejects a panel with a fractional panel quantity (400) (10 ms)
      ✓ rejects a panel with a huge panel quantity (400) (11 ms)
      ✓ rejects a BOM line with a quantity of 0 (400) (14 ms)
      ✓ rejects a BOM line with four decimals of quantity (400) (13 ms)
      ✓ rejects a BOM line with a negative unit cost (400) (12 ms)
      ✓ rejects a BOM line with three decimals of unit cost (400) (16 ms)
      ✓ rejects a BOM line with a client-sent amount (400) (13 ms)
      ✓ rejects a BOM line with a missing item (400) (17 ms)
      ✓ rejects a cost line with an unknown category (400) (22 ms)
      ✓ rejects a cost line with a negative amount (400) (17 ms)
      ✓ rejects a cost line with a fractional amount (400) (17 ms)
      ✓ rejects a cost line with a missing amount (400) (16 ms)
      ✓ rejects a unit cost with a negative unit cost (400) (16 ms)
      ✓ rejects a unit cost with three decimals (400) (16 ms)
      ✓ rejects a unit cost with a unit cost beyond the cap (400) (25 ms)
      ✓ rejects a unit cost with a missing unit cost (400) (17 ms)
      ✓ rejects a unit cost with a client-sent amount (400) (17 ms)
      ✓ rejects a unit cost on a draft BOM line (400) and prices the line at the reference price without it (16 ms)
      ✓ does not let a line change its item (13 ms)
      ✓ rejects a start without a request id (400) (11 ms)
PASS src/plugins/sales/estimate/services/estimate-race.spec.ts (44.332 s)
    ✓ stores the totals the server computed, as numbers (109 ms)
    ✓ lets exactly one of two concurrent submits through, with one notice and one status move (94 ms)
    ✓ lets exactly one of two concurrent revises open a draft (80 ms)
    ✓ keeps one current submitted revision across a revise-and-submit followed by another round (161 ms)
    ✓ refuses an edit that races a submit once the revision is frozen, and keeps the frozen figures (93 ms)
    ✓ never lets a bulk save change a revision a racing submit froze (101 ms)
    ✓ never lets a bulk save that deletes a line change a revision a racing submit froze (159 ms)
    ✓ refuses a second bulk save made from the same base, even after a note-only first one (117 ms)
    ✓ lets exactly one of two concurrent completes of the pricing through (102 ms)
    ✓ never prices the draft a racing revise opens: only revision 1 can carry the pricing (94 ms)
    ✓ gives two concurrent first drafts distinct codes (35 ms)
    ✓ lets only one of two concurrent creates for one request win (37 ms)
    ✓ reports an item as referenced while a live estimate has a BOM line for it (73 ms)
    ✓ serialises adding a BOM line with deleting its item: the line or the delete wins, never both (163 ms)
    ✓ serialises relinking a BOM line with deleting the new item: the relink or the delete wins, never both (163 ms)
    ✓ makes a relink wait for a delete of the new item that holds its row, then answers 404 (500 ms)
    ✓ finds an estimate by its own code or by its request code, accent- and case-insensitively (49 ms)
    ✓ rejects a second live estimate and a second draft at the database (38 ms)
Test Suites: 3 passed, 3 total
Tests:       137 passed, 137 total
```

Review: code-auditor independent re-review, PASS. Counterexample checked: removing FOR SHARE from lockLiveItem turns the deterministic race test red.
