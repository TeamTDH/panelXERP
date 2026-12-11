# Task 01 — Bulk backend: số tiền dòng chi phí

Status: done

## Outcome
Sales lưu số tiền nhiều dòng chi phí cùng đơn giá trong một request, một giao dịch.

## Scope
- In: D-01; `BulkPriceBomLinesDto.costLines`, `items` tuỳ chọn, `EstimatePricingService.setUnitCosts` xử lý cả hai danh sách; frontend `BulkUnitCostsDto` thêm `costLines`.
- Out: UI (task 02); route số tiền riêng.

## Coverage
- CP-01

## Ownership
- Modify: `backend/src/plugins/sales/estimate/dto/price-bom-line.dto.ts`, `backend/src/plugins/sales/estimate/services/estimate-pricing.service.ts`, `backend/src/plugins/sales/estimate/services/estimate-pricing.service.spec.ts`, `backend/src/plugins/sales/estimate/estimate.controller.spec.ts`, `frontend/src/plugins/sales/estimate/types.ts`
- Read: `backend/src/plugins/sales/estimate/dto/cost-line.dto.ts`, `backend/src/plugins/sales/estimate/utils/estimate-revision.util.ts`

## Steps
1. Test đỏ: hai dòng chi phí đổi số tiền cùng một đơn giá trong một lần; chỉ `costLines` (không `items`) chạy được; thân chỉ có `items` vẫn chạy; id trùng trong `costLines`, dòng chi phí của bản khác (404 nêu id), số tiền `""`/null/true/[]/âm/1.5/quá trần bị bác; thân rỗng, `{ items: null, costLines: null }`, hai danh sách rỗng và tổng số phần tử vượt 1000 bị bác trước khi mở giao dịch; cùng số id ở `items` và `costLines` được nhận; dòng chi phí của bản cũ cùng estimate và của estimate khác (cùng chủ và người khác) → 404; chỉ `costLines` vẫn che giá với actor không có `reference_price:read`; tổng tiền vượt `MAX_ESTIMATE_AMOUNT` → 400 không ghi gì; kỹ sư 403, sales khác chủ 404, bản đã định giá 409.
2. DTO: `CostLineAmountItemDto { lineId, amount }` (chỉ số JSON, không `@Type`); `items` và `costLines` mỗi cái `@IsOptional() @IsArray @ArrayMaxSize(MAX_UNIT_COST_ITEMS) @ValidateNested({ each: true }) @Type`. `@IsOptional` để `null` đi tới `?? []` của service; các ca controller cũ (`{}`, `{ items: [] }`, `items` không phải mảng) vẫn 400, nay phần rỗng/`null` do service trả.
3. Service: kiểm tổng 1..`MAX_UNIT_COST_ITEMS` và id trùng từng danh sách trước `price()`; trong `price()` đọc dòng chi phí một lần bằng `In(ids)`, lọc theo tủ của bản, thiếu thì 404 nêu id; chỉ lưu dòng đổi số tiền.
3b. Bỏ truy vấn `In(ids)` của BOM khi `items` rỗng và của dòng chi phí khi `costLines` rỗng; `dto.items ?? []` và `dto.costLines ?? []` ở service; id trùng chỉ kiểm trong từng danh sách.
4. Frontend `types.ts`: `BulkUnitCostsDto` thêm `costLines?`, `items?`.

## Acceptance
- AC-01.

## Dependencies
- none

## Verification Plan
- Command: `docker exec panelx-backend npx jest src/plugins/sales/estimate/services/estimate-pricing.service.spec.ts src/plugins/sales/estimate/estimate.controller.spec.ts`
- Named probe: "lưu số tiền hai dòng chi phí cùng đơn giá", "chỉ costLines", "chỉ items vẫn chạy", "id trùng costLines bị bác", "dòng chi phí bản khác 404 nêu id", "số tiền sai bị bác qua pipe thật", "thân rỗng và null bị bác trước khoá", "cùng id ở hai danh sách được nhận", "dòng chi phí bản cũ/estimate khác 404", "chỉ costLines che giá", "tổng vượt trần 400 không ghi gì", "kỹ sư 403", "sales khác 404", "bản đã định giá 409".
- Reachability: source (jest); cùng route bulk đã đăng ký ở packet C.
- Oracle: số tiền trong DB sau mỗi ca, `transaction` không được mở với đầu vào xấu, mã trạng thái.
- Counterexample: nếu `ArrayMinSize(1)` còn trên `items` thì ca "chỉ costLines" phải đỏ; nếu dùng `@Type(() => Number)` cho `amount` thì ca `""` phải đỏ.
- Artifacts: không có.

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker exec panelx-backend npx jest src/plugins/sales/estimate/services/estimate-pricing.service.spec.ts src/plugins/sales/estimate/estimate.controller.spec.ts
Exit: 0
Base: e6ff0715c532e4b09ff9a066390e5ef6f7886826
Head: 0f1440e12a7b8976070244b852cc1b925b7e28308c17d28f603dfae277ea960c
```text
$ docker exec panelx-backend npx jest src/plugins/sales/estimate/services/estimate-pricing.service.spec.ts src/plugins/sales/estimate/estimate.controller.spec.ts --verbose
PASS src/plugins/sales/estimate/services/estimate-pricing.service.spec.ts (19.918 s)
      ✓ leaves the submitted revision unpriced (12 ms)
      ✓ answers 404 to a sales user who does not own the request, on every method, and changes nothing (4 ms)
      ✓ lets the owner, a sales manager and the director price any request they can see (8 ms)
      ✓ answers 404 for an unknown estimate and for a line of another estimate (8 ms)
      ✓ sets a unit cost and adds, edits and removes a cost line, recomputing every time (4 ms)
      ✓ rejects a figure beyond the amount cap with 400 and stores nothing (8 ms)
      ✓ answers 409 unless the latest revision is submitted and the request is estimated (5 ms)
      ✓ answers 409 while the latest revision is a draft (4 ms)
        ✓ prices several lines in one call and recomputes the totals (5 ms)
        ✓ refuses a duplicate id, an empty list and too many items before taking any lock (4 ms)
        ✓ answers 404 naming the line when one is not of the revision and stores nothing (16 ms)
        ✓ rejects a total beyond the amount cap with 400 and stores nothing (8 ms)
        ✓ answers 409 once the revision is priced and when it is superseded by a draft (4 ms)
        ✓ answers 404 to another sales user and 409 once the revision is not priceable (2 ms)
          ✓ saves unit costs and cost line amounts together, whatever the ids share (3 ms)
          ✓ takes a body with cost lines only (2 ms)
          ✓ refuses a repeated cost line id, an empty body and null lists before taking any lock (3 ms)
          ✓ counts both lists against the cap (2 ms)
          ✓ answers 404 naming a cost line of another estimate and stores nothing (4 ms)
          ✓ answers 404 for a cost line of an older revision of the same estimate (3 ms)
          ✓ rejects a total beyond the amount cap with 400 and stores nothing (4 ms)
          ✓ answers 404 to another sales user and 409 once priced (2 ms)
      ✓ answers 400 naming the item with no cost, then 200 once it is priced (5 ms)
      ✓ names every item with no cost, not only the first (4 ms)
      ✓ names a free-hand line by its name, and lets sales price it like any other line (4 ms)
      ✓ answers 409 to a second complete and to every price edit after the first (7 ms)
      ✓ returns a revision the actor may read, and notifies nobody (5 ms)
      ✓ copies the unit costs and cost lines, starts unpriced, and is priced again after the next submit (6 ms)
      ✓ carries latestPricedAt: null for a draft and an unpriced submit, the time once priced (6 ms)
PASS src/plugins/sales/estimate/estimate.controller.spec.ts (22.286 s)
      ✓ guards EstimateController.findAll with estimate:read (61 ms)
      ✓ guards EstimateController.listNotInCatalog with item:create (9 ms)
      ✓ guards EstimateController.findOne with estimate:read (8 ms)
      ✓ guards EstimateController.create with estimate:create (10 ms)
      ✓ guards EstimateController.revise with estimate:create (8 ms)
      ✓ guards EstimateController.submit with estimate:submit (10 ms)
      ✓ guards EstimateController.addPanel with estimate:update (8 ms)
      ✓ guards EstimateController.updatePanel with estimate:update (8 ms)
      ✓ guards EstimateController.deletePanel with estimate:update (12 ms)
      ✓ guards EstimateController.addBomLine with estimate:update (6 ms)
      ✓ guards EstimateController.updateBomLine with estimate:update (7 ms)
      ✓ guards EstimateController.bulkSaveBomLines with estimate:update (8 ms)
      ✓ guards EstimateController.saveCellColors with estimate:update (7 ms)
      ✓ guards EstimateController.deleteBomLine with estimate:update (7 ms)
      ✓ guards EstimateController.verifyBomLine with estimate:update (5 ms)
      ✓ guards EstimateController.verifyAll with estimate:update (8 ms)
      ✓ guards EstimateController.setUnitCost with estimate:price (6 ms)
      ✓ guards EstimateController.completePricing with estimate:price (7 ms)
      ✓ guards EstimateController.addCostLine with estimate:price (6 ms)
      ✓ guards EstimateController.updateCostLine with estimate:price (5 ms)
      ✓ guards EstimateController.deleteCostLine with estimate:price (7 ms)
      ✓ answers the not-in-catalog list to purchasing and 403 to sales and engineers (57 ms)
      ✓ answers 403 to an actor lacking estimate:update, and changes nothing (48 ms)
      ✓ answers 403 to engineer A and the engineering lead on every pricing route, and 200 to the sales owner (69 ms)
      ✓ prices several lines over HTTP through the real pipe and keeps the single-line route (34 ms)
      ✓ keeps prices out of the answer of the bulk unit-cost route for an actor without reference-price read (24 ms)
      ✓ answers 400 to an empty list on the bulk unit-cost route and stores nothing (21 ms)
      ✓ answers 400 to no list on the bulk unit-cost route and stores nothing (20 ms)
      ✓ answers 400 to a list that is not an array on the bulk unit-cost route and stores nothing (24 ms)
      ✓ answers 400 to a blank cost on the bulk unit-cost route and stores nothing (21 ms)
      ✓ answers 400 to a null cost on the bulk unit-cost route and stores nothing (18 ms)
      ✓ answers 400 to a boolean cost on the bulk unit-cost route and stores nothing (19 ms)
      ✓ answers 400 to an array cost on the bulk unit-cost route and stores nothing (37 ms)
      ✓ answers 400 to a negative cost on the bulk unit-cost route and stores nothing (22 ms)
      ✓ answers 400 to three decimals on the bulk unit-cost route and stores nothing (16 ms)
      ✓ answers 400 to an exponent-form fraction on the bulk unit-cost route and stores nothing (17 ms)
      ✓ answers 400 to a cost beyond the cap on the bulk unit-cost route and stores nothing (15 ms)
      ✓ answers 400 to a line id that is not an integer on the bulk unit-cost route and stores nothing (15 ms)
      ✓ answers 400 to a text line id on the bulk unit-cost route and stores nothing (17 ms)
      ✓ answers 400 to a stray field on the bulk unit-cost route and stores nothing (15 ms)
      ✓ answers 400 to more than 1000 items on the bulk unit-cost route (91 ms)
      ✓ answers 404 to a sales user who does not own the request on the pricing routes (74 ms)
      ✓ answers 404 to the administrator on a BOM line edit, and 200 to the director and the engineering lead (79 ms)
      ✓ answers 404 to the permission-holding engineer B for every write, leaving no trace (26 ms)
        ✓ saves cost lines alone or with unit costs through the real pipe (24 ms)
        ✓ answers 403 to an engineer, 404 to another sales user and keeps the amount (23 ms)
        ✓ answers 400 to an empty body and stores nothing (19 ms)
        ✓ answers 400 to two empty lists and stores nothing (14 ms)
        ✓ answers 400 to null lists and stores nothing (17 ms)
        ✓ answers 400 to no cost line and stores nothing (16 ms)
        ✓ answers 400 to a blank amount and stores nothing (27 ms)
        ✓ answers 400 to a null amount and stores nothing (17 ms)
        ✓ answers 400 to a boolean amount and stores nothing (23 ms)
        ✓ answers 400 to an array amount and stores nothing (20 ms)
        ✓ answers 400 to a text amount and stores nothing (20 ms)
        ✓ answers 400 to a negative amount and stores nothing (29 ms)
        ✓ answers 400 to a fractional amount and stores nothing (33 ms)
        ✓ answers 400 to an amount beyond the cap and stores nothing (27 ms)
        ✓ answers 400 to a text line id and stores nothing (23 ms)
        ✓ answers 400 to a stray field and stores nothing (24 ms)
        ✓ keeps prices out of an answer that carries cost lines only (22 ms)
      ✓ answers 403 to sales and the manager, 404 to engineer B, and 200 to engineer A, with no money in the body (48 ms)
      ✓ builds, submits, is priced by sales, refuses edits, and revises (72 ms)
      ✓ lets Sales A read their estimate (200) and Sales B not (404); lists follow the scope (31 ms)
      ✓ sends an engineer no money key and no cost line on any route (62 ms)
      ✓ sends the engineering lead no money key and no cost line on any route (63 ms)
      ✓ keeps the figures for sales, the sales manager and the director (64 ms)
      ✓ keeps the figures in the body of a draft edit by the director (13 ms)
      ✓ reaches the bulk route, not the single-line one, and saves (16 ms)
      ✓ accepts identity on a bulk update and relinks the line (13 ms)
      ✓ accepts a name, brand and unit for a free line (16 ms)
      ✓ rejects an itemName that is not a string (400) with the field named (21 ms)
      ✓ rejects an itemName that is too long (400) with the field named (16 ms)
      ✓ rejects an itemUnit that is too long (400) with the field named (13 ms)
      ✓ rejects a fractional itemId (400) with the field named (12 ms)
      ✓ rejects a null itemId (400) with the field named (11 ms)
      ✓ still refuses identity on the single-line route (13 ms)
      ✓ rejects a unit cost on a created line (400) and changes nothing (15 ms)
      ✓ rejects a unit cost on an updated line (400) and changes nothing (11 ms)
      ✓ rejects an amount on an updated line (400) and changes nothing (13 ms)
      ✓ accepts a body with only deletions or only panel quantities (17 ms)
      ✓ rejects a delete entry that is not a number (400) with the field named, and changes nothing (16 ms)
      ✓ rejects a delete id below one (400) with the field named, and changes nothing (11 ms)
      ✓ rejects a panel quantity of zero (400) with the field named, and changes nothing (15 ms)
      ✓ rejects a fractional panel quantity (400) with the field named, and changes nothing (13 ms)
      ✓ rejects a huge panel quantity (400) with the field named, and changes nothing (15 ms)
      ✓ rejects more than 200 deletions (400) with the field named, and changes nothing (21 ms)
      ✓ rejects more than 200 changes spread over the arrays (400) (24 ms)
      ✓ answers 403 to a reader sending deletions and panel quantities, and changes nothing (18 ms)
      ✓ reaches the colors route, not the single-line one, and answers 403 to a reader (17 ms)
      ✓ rejects a column outside the set (400) and changes nothing (15 ms)
      ✓ rejects a color outside the palette (400) and changes nothing (18 ms)
      ✓ rejects a missing color (400) and changes nothing (15 ms)
      ✓ answers 403 to an actor lacking estimate:update, and changes nothing (14 ms)
      ✓ keeps the figures in the body for a price holder and drops them for an engineer (14 ms)
      ✓ rejects a panel with an unknown field (400) (8 ms)
      ✓ rejects a panel with a blank tag (400) (10 ms)
      ✓ rejects a panel with a missing tag (400) (8 ms)
      ✓ rejects a panel with a zero quantity (400) (10 ms)
      ✓ rejects a panel with a fractional panel quantity (400) (10 ms)
      ✓ rejects a panel with a huge panel quantity (400) (8 ms)
      ✓ rejects a BOM line with a quantity of 0 (400) (24 ms)
      ✓ rejects a BOM line with four decimals of quantity (400) (10 ms)
      ✓ rejects a BOM line with a negative unit cost (400) (14 ms)
      ✓ rejects a BOM line with three decimals of unit cost (400) (10 ms)
      ✓ rejects a BOM line with a client-sent amount (400) (11 ms)
      ✓ rejects a BOM line with a missing item (400) (12 ms)
      ✓ rejects a cost line with an unknown category (400) (15 ms)
      ✓ rejects a cost line with a negative amount (400) (21 ms)
      ✓ rejects a cost line with a fractional amount (400) (17 ms)
      ✓ rejects a cost line with a missing amount (400) (15 ms)
      ✓ rejects a unit cost with a negative unit cost (400) (15 ms)
      ✓ rejects a unit cost with three decimals (400) (12 ms)
      ✓ rejects a unit cost with a unit cost beyond the cap (400) (11 ms)
      ✓ rejects a unit cost with a missing unit cost (400) (14 ms)
      ✓ rejects a unit cost with a client-sent amount (400) (13 ms)
      ✓ rejects a unit cost on a draft BOM line (400) and prices the line at the reference price without it (17 ms)
      ✓ does not let a line change its item (13 ms)
      ✓ rejects a start without a request id (400) (21 ms)
Test Suites: 2 passed, 2 total
Tests:       148 passed, 148 total
```

Reachability: the same route registered in EstimateController is exercised over HTTP with the real ValidationPipe (whitelist, forbidNonWhitelisted). Negative proof: 400 for empty body, null lists, two empty lists, blank/null/boolean/array/text/negative/fractional/oversized amounts, text line id, stray field, over-cap count; 404 naming a cost line of another estimate and of an older revision; 403 engineer; 404 other sales; 409 priced; total over the amount cap rolls back both lists. The same number in both lists is accepted. Mutation check: leaving costLines out of the count turned 5 service tests red. Review: code-auditor returned PASS. tsc shows only two pre-existing errors in untouched specs; eslint clean.
