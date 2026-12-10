# Task 01 — Bulk backend: đơn giá nhiều dòng

Status: done

## Outcome
Sales lưu đơn giá nhiều dòng của bản đã gửi trong một request, một giao dịch.

## Scope
- In: D-01, D-02, D-03 (phần backend); DTO `BulkPriceBomLinesDto`, hằng `MAX_UNIT_COST_ITEMS` = 1000, route `PATCH :id/bom-lines/unit-costs/bulk`, `EstimatePricingService.setUnitCosts`; frontend: kiểu `BulkUnitCostsDto`, mục trong `estimateApiRoutes`, hàm `saveUnitCosts`.
- Out: UI (task 02, 03); gỡ route cũ; regenerate `kernel/core/api/generated/api.ts` (để nguyên).

## Coverage
- CP-01

## Ownership
- Modify: `backend/src/plugins/sales/estimate/dto/price-bom-line.dto.ts`, `backend/src/plugins/sales/estimate/constants/estimate.constant.ts`, `backend/src/plugins/sales/estimate/estimate.controller.ts`, `backend/src/plugins/sales/estimate/services/estimate-pricing.service.ts`, `backend/src/plugins/sales/estimate/services/estimate-pricing.service.spec.ts`, `backend/src/plugins/sales/estimate/estimate.controller.spec.ts`, `frontend/src/plugins/sales/estimate/types.ts`, `frontend/src/plugins/sales/estimate/constants.ts`, `frontend/src/plugins/sales/estimate/services/estimate.service.ts`
- Read: `backend/src/plugins/sales/estimate/dto/bulk-bom-lines.dto.ts` (mẫu decorator), `backend/src/plugins/sales/estimate/utils/estimate-revision.util.ts`

## Steps
1. Test đỏ trong `estimate-pricing.service.spec.ts`: hai dòng đổi giá một lần; id trùng, dòng lạ (404 nêu id), danh sách rỗng, vượt trần, `unitCost` `""`/`null`/`true`/`[]`/âm/3 số lẻ/quá lớn đều bị bác và không ghi gì; tổng vượt `MAX_ESTIMATE_AMOUNT` → 400 không ghi gì; bản chưa gửi, đã định giá, không phải bản mới nhất bị bác như route cũ.
2. DTO: `items` có `@IsArray @ArrayMinSize(1) @ArrayMaxSize(MAX_UNIT_COST_ITEMS) @ValidateNested({ each: true }) @Type`; phần tử có `lineId` (`@IsInt @Min(1)`, không `@Type`: chỉ nhận số JSON) và `unitCost` chỉ nhận số hoặc chuỗi số (không đổi `""`, `[]`, boolean thành số).
3. Service `setUnitCosts`: kiểm số lượng và trùng id **trước** `price()`; trong `price()` đọc các dòng một lần bằng `In(ids)` thuộc bản, thiếu dòng nào thì 404 nêu id; chỉ lưu dòng đổi giá.
4. Controller: route mới với `@RequirePermission(ESTIMATE_PRICE)`. Test controller dùng pipe thật: 400 phần tử sai, 403 kỹ sư, 404 sales khác chủ, 200 quản lý KD và giám đốc, phản hồi vẫn che giá với actor không có quyền đọc giá, route cũ `:lineId/unit-cost` vẫn 200.
5. Frontend: `BulkUnitCostsDto`, `estimateApiRoutes.bulkUnitCosts`, `saveUnitCosts` trong `estimate.service.ts`.

## Acceptance
- AC-01.

## Dependencies
- none

## Verification Plan
- Command: `docker exec panelx-backend npx jest src/plugins/sales/estimate/services/estimate-pricing.service.spec.ts src/plugins/sales/estimate/estimate.controller.spec.ts`
- Named probe: ca "lưu hai đơn giá một giao dịch", "id trùng bị bác", "dòng lạ 404 nêu id, không ghi gì", "danh sách rỗng và vượt trần bị bác", "giá `\"\"`/null/true/[]/âm/3 số lẻ bị bác", "tổng vượt trần 400 không ghi gì", "bản đã định giá bị bác", "kỹ sư 403", "sales khác chủ 404", "quản lý 200", "phản hồi che giá", "route cũ vẫn 200".
- Reachability: source (jest); route khai báo trong `EstimateController`; không có nhãn thứ tự route vì hai đường dẫn khác đoạn cuối.
- Oracle: giá trong DB sau mỗi ca, số dòng ghi (không đếm `recalculateRevision`), mã trạng thái.
- Counterexample: nếu DTO bỏ `@ValidateNested` thì ca "giá âm bị bác" qua pipe phải đỏ; nếu `@Type(()=>Number)` được giữ cho `unitCost` thì ca `""` phải đỏ.
- Artifacts: không có.

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker exec panelx-backend npx jest src/plugins/sales/estimate/services/estimate-pricing.service.spec.ts src/plugins/sales/estimate/estimate.controller.spec.ts
Exit: 0
Base: 44ab4b049a97fcbd5e210b792b15d2360f2f5a0f
Head: e14800d867341a2cf004c104f2840d1f26fa1419b6ca68bb4cc4072b08477130
```text
$ docker exec panelx-backend npx jest src/plugins/sales/estimate/services/estimate-pricing.service.spec.ts src/plugins/sales/estimate/estimate.controller.spec.ts --verbose
PASS src/plugins/sales/estimate/services/estimate-pricing.service.spec.ts (18.759 s)
      ✓ leaves the submitted revision unpriced (17 ms)
      ✓ answers 404 to a sales user who does not own the request, on every method, and changes nothing (6 ms)
      ✓ lets the owner, a sales manager and the director price any request they can see (9 ms)
      ✓ answers 404 for an unknown estimate and for a line of another estimate (7 ms)
      ✓ sets a unit cost and adds, edits and removes a cost line, recomputing every time (9 ms)
      ✓ rejects a figure beyond the amount cap with 400 and stores nothing (3 ms)
      ✓ answers 409 unless the latest revision is submitted and the request is estimated (4 ms)
      ✓ answers 409 while the latest revision is a draft (5 ms)
        ✓ prices several lines in one call and recomputes the totals (5 ms)
        ✓ refuses a duplicate id, an empty list and too many items before taking any lock (5 ms)
        ✓ answers 404 naming the line when one is not of the revision and stores nothing (20 ms)
        ✓ rejects a total beyond the amount cap with 400 and stores nothing (8 ms)
        ✓ answers 409 once the revision is priced and when it is superseded by a draft (5 ms)
        ✓ answers 404 to another sales user and 409 once the revision is not priceable (3 ms)
      ✓ answers 400 naming the item with no cost, then 200 once it is priced (5 ms)
      ✓ names every item with no cost, not only the first (4 ms)
      ✓ names a free-hand line by its name, and lets sales price it like any other line (4 ms)
      ✓ answers 409 to a second complete and to every price edit after the first (26 ms)
      ✓ returns a revision the actor may read, and notifies nobody (6 ms)
      ✓ copies the unit costs and cost lines, starts unpriced, and is priced again after the next submit (10 ms)
      ✓ carries latestPricedAt: null for a draft and an unpriced submit, the time once priced (8 ms)
PASS src/plugins/sales/estimate/estimate.controller.spec.ts (20.963 s)
      ✓ guards EstimateController.findAll with estimate:read (72 ms)
      ✓ guards EstimateController.listNotInCatalog with item:create (14 ms)
      ✓ guards EstimateController.findOne with estimate:read (14 ms)
      ✓ guards EstimateController.create with estimate:create (16 ms)
      ✓ guards EstimateController.revise with estimate:create (13 ms)
      ✓ guards EstimateController.submit with estimate:submit (14 ms)
      ✓ guards EstimateController.addPanel with estimate:update (11 ms)
      ✓ guards EstimateController.updatePanel with estimate:update (9 ms)
      ✓ guards EstimateController.deletePanel with estimate:update (11 ms)
      ✓ guards EstimateController.addBomLine with estimate:update (7 ms)
      ✓ guards EstimateController.updateBomLine with estimate:update (8 ms)
      ✓ guards EstimateController.bulkSaveBomLines with estimate:update (9 ms)
      ✓ guards EstimateController.saveCellColors with estimate:update (8 ms)
      ✓ guards EstimateController.deleteBomLine with estimate:update (8 ms)
      ✓ guards EstimateController.verifyBomLine with estimate:update (7 ms)
      ✓ guards EstimateController.verifyAll with estimate:update (8 ms)
      ✓ guards EstimateController.setUnitCost with estimate:price (7 ms)
      ✓ guards EstimateController.completePricing with estimate:price (7 ms)
      ✓ guards EstimateController.addCostLine with estimate:price (9 ms)
      ✓ guards EstimateController.updateCostLine with estimate:price (5 ms)
      ✓ guards EstimateController.deleteCostLine with estimate:price (15 ms)
      ✓ answers the not-in-catalog list to purchasing and 403 to sales and engineers (73 ms)
      ✓ answers 403 to an actor lacking estimate:update, and changes nothing (53 ms)
      ✓ answers 403 to engineer A and the engineering lead on every pricing route, and 200 to the sales owner (69 ms)
      ✓ prices several lines over HTTP through the real pipe and keeps the single-line route (41 ms)
      ✓ keeps prices out of the answer of the bulk unit-cost route for an actor without reference-price read (25 ms)
      ✓ answers 400 to an empty list on the bulk unit-cost route and stores nothing (23 ms)
      ✓ answers 400 to no list on the bulk unit-cost route and stores nothing (21 ms)
      ✓ answers 400 to a list that is not an array on the bulk unit-cost route and stores nothing (23 ms)
      ✓ answers 400 to a blank cost on the bulk unit-cost route and stores nothing (21 ms)
      ✓ answers 400 to a null cost on the bulk unit-cost route and stores nothing (38 ms)
      ✓ answers 400 to a boolean cost on the bulk unit-cost route and stores nothing (20 ms)
      ✓ answers 400 to an array cost on the bulk unit-cost route and stores nothing (18 ms)
      ✓ answers 400 to a negative cost on the bulk unit-cost route and stores nothing (21 ms)
      ✓ answers 400 to three decimals on the bulk unit-cost route and stores nothing (20 ms)
      ✓ answers 400 to an exponent-form fraction on the bulk unit-cost route and stores nothing (22 ms)
      ✓ answers 400 to a cost beyond the cap on the bulk unit-cost route and stores nothing (22 ms)
      ✓ answers 400 to a line id that is not an integer on the bulk unit-cost route and stores nothing (20 ms)
      ✓ answers 400 to a text line id on the bulk unit-cost route and stores nothing (26 ms)
      ✓ answers 400 to a stray field on the bulk unit-cost route and stores nothing (18 ms)
      ✓ answers 400 to more than 1000 items on the bulk unit-cost route (94 ms)
      ✓ answers 404 to a sales user who does not own the request on the pricing routes (47 ms)
      ✓ answers 404 to the administrator on a BOM line edit, and 200 to the director and the engineering lead (38 ms)
      ✓ answers 404 to the permission-holding engineer B for every write, leaving no trace (19 ms)
      ✓ answers 403 to sales and the manager, 404 to engineer B, and 200 to engineer A, with no money in the body (36 ms)
      ✓ builds, submits, is priced by sales, refuses edits, and revises (65 ms)
      ✓ lets Sales A read their estimate (200) and Sales B not (404); lists follow the scope (24 ms)
      ✓ sends an engineer no money key and no cost line on any route (45 ms)
      ✓ sends the engineering lead no money key and no cost line on any route (59 ms)
      ✓ keeps the figures for sales, the sales manager and the director (53 ms)
      ✓ keeps the figures in the body of a draft edit by the director (11 ms)
      ✓ reaches the bulk route, not the single-line one, and saves (16 ms)
      ✓ accepts identity on a bulk update and relinks the line (22 ms)
      ✓ accepts a name, brand and unit for a free line (18 ms)
      ✓ rejects an itemName that is not a string (400) with the field named (16 ms)
      ✓ rejects an itemName that is too long (400) with the field named (13 ms)
      ✓ rejects an itemUnit that is too long (400) with the field named (17 ms)
      ✓ rejects a fractional itemId (400) with the field named (16 ms)
      ✓ rejects a null itemId (400) with the field named (13 ms)
      ✓ still refuses identity on the single-line route (15 ms)
      ✓ rejects a unit cost on a created line (400) and changes nothing (13 ms)
      ✓ rejects a unit cost on an updated line (400) and changes nothing (15 ms)
      ✓ rejects an amount on an updated line (400) and changes nothing (23 ms)
      ✓ accepts a body with only deletions or only panel quantities (18 ms)
      ✓ rejects a delete entry that is not a number (400) with the field named, and changes nothing (17 ms)
      ✓ rejects a delete id below one (400) with the field named, and changes nothing (13 ms)
      ✓ rejects a panel quantity of zero (400) with the field named, and changes nothing (13 ms)
      ✓ rejects a fractional panel quantity (400) with the field named, and changes nothing (15 ms)
      ✓ rejects a huge panel quantity (400) with the field named, and changes nothing (16 ms)
      ✓ rejects more than 200 deletions (400) with the field named, and changes nothing (15 ms)
      ✓ rejects more than 200 changes spread over the arrays (400) (30 ms)
      ✓ answers 403 to a reader sending deletions and panel quantities, and changes nothing (18 ms)
      ✓ reaches the colors route, not the single-line one, and answers 403 to a reader (46 ms)
      ✓ rejects a column outside the set (400) and changes nothing (43 ms)
      ✓ rejects a color outside the palette (400) and changes nothing (50 ms)
      ✓ rejects a missing color (400) and changes nothing (60 ms)
      ✓ answers 403 to an actor lacking estimate:update, and changes nothing (29 ms)
      ✓ keeps the figures in the body for a price holder and drops them for an engineer (19 ms)
      ✓ rejects a panel with an unknown field (400) (11 ms)
      ✓ rejects a panel with a blank tag (400) (12 ms)
      ✓ rejects a panel with a missing tag (400) (14 ms)
      ✓ rejects a panel with a zero quantity (400) (13 ms)
      ✓ rejects a panel with a fractional panel quantity (400) (15 ms)
      ✓ rejects a panel with a huge panel quantity (400) (11 ms)
      ✓ rejects a BOM line with a quantity of 0 (400) (14 ms)
      ✓ rejects a BOM line with four decimals of quantity (400) (16 ms)
      ✓ rejects a BOM line with a negative unit cost (400) (14 ms)
      ✓ rejects a BOM line with three decimals of unit cost (400) (14 ms)
      ✓ rejects a BOM line with a client-sent amount (400) (14 ms)
      ✓ rejects a BOM line with a missing item (400) (14 ms)
      ✓ rejects a cost line with an unknown category (400) (22 ms)
      ✓ rejects a cost line with a negative amount (400) (18 ms)
      ✓ rejects a cost line with a fractional amount (400) (19 ms)
      ✓ rejects a cost line with a missing amount (400) (28 ms)
      ✓ rejects a unit cost with a negative unit cost (400) (16 ms)
      ✓ rejects a unit cost with three decimals (400) (13 ms)
      ✓ rejects a unit cost with a unit cost beyond the cap (400) (14 ms)
      ✓ rejects a unit cost with a missing unit cost (400) (12 ms)
      ✓ rejects a unit cost with a client-sent amount (400) (14 ms)
      ✓ rejects a unit cost on a draft BOM line (400) and prices the line at the reference price without it (14 ms)
      ✓ does not let a line change its item (12 ms)
      ✓ rejects a start without a request id (400) (11 ms)
Test Suites: 2 passed, 2 total
Tests:       123 passed, 123 total
```

Reachability: the route is registered in EstimateController and exercised over HTTP with the real ValidationPipe. Negative proof: 400 cases (blank, null, boolean, array, negative, three decimals, 1e-7, over cap, stray field, bad ids, empty, over 1000), 403 for engineer and lead, 404 for other sales and foreign line, 409 priced or superseded. Review: code-auditor round 2 returned PASS. Not covered: load of 1000 lines.
