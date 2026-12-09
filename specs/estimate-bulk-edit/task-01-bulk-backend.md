# Task 01 — Bulk save xoá dòng và đổi số lượng tủ ở backend

Status: done

## Outcome
`PATCH :id/bom-lines/bulk` nhận thêm `delete` (id dòng) và `panels` (số lượng tủ) và áp dụng cùng các thay đổi khác trong một giao dịch, một lần tính lại; mọi lỗi làm bác cả request.

## Scope
- In: D-01, D-02; cả bốn mảng tuỳ chọn (DTO mặc định `[]`, service `?? []`); kiểm tổng 1..200; xoá dòng và đổi số lượng tủ trong `bulkSaveBomLines`; kiểu `BulkBomLinesDto` ở frontend (cả bốn mảng `?`).
- Out: route xoá từng dòng; sửa mô tả/tên tủ.

## Coverage
- CP-01

## Ownership
- Modify: `backend/src/plugins/sales/estimate/dto/bulk-bom-lines.dto.ts`, `backend/src/plugins/sales/estimate/services/estimate-edit.service.ts`, `backend/src/plugins/sales/estimate/services/estimate-bulk-bom.spec.ts`, `backend/src/plugins/sales/estimate/services/estimate-race.spec.ts`, `backend/src/plugins/sales/estimate/estimate.controller.spec.ts`, `frontend/src/plugins/sales/estimate/types.ts`
- Read: `backend/src/plugins/sales/estimate/dto/panel.dto.ts`, `backend/src/plugins/sales/estimate/utils/estimate-revision.util.ts`

Ghi chú: 6 file vì race spec (Postgres thật) phải phủ xoá và đổi số lượng tủ song song với nộp bản.

## Steps
1. Viết spec đỏ trong `estimate-bulk-bom.spec.ts`: xoá một dòng và đổi số lượng một tủ trong một request, kiểm một lần `recalculateRevision`, dòng mất khỏi kho, tổng đúng; cập nhật helper `batch` cho kiểu mới.
2. DTO: `update`, `create` (cũ), `delete` (`@IsInt({ each })`, `@Min(1, { each })`) và `panels` (phần tử lồng `id`, `quantity` dùng chung `MAX_PANEL_QUANTITY` và decorator của `CreatePanelDto`), cả bốn `@IsOptional` mặc định `[]`; mọi khoá mới phải có decorator vì pipe bật `forbidNonWhitelisted`.
3. Service: dùng `dto.update ?? []`... cho cả bốn; tổng trong 1..200 (0 → 400; 201 rải trên nhiều mảng → 400); bác id xoá trùng, id vừa `update` vừa `delete`, tủ trùng trong `panels`; ghi theo thứ tự số lượng tủ, cập nhật, xoá (`lineOfRevision`), tạo; mọi 404/400 xảy ra trong giao dịch nên đảo ngược được.
4. Ca bulk spec thêm: xoá dòng cuối của tủ (tủ còn 0 dòng, `total` về 0, không lỗi); xoá dòng AI chưa xác minh (`unverifiedAiCount` giảm); `delete` + `create` cùng tủ; `panels` trùng tủ, tủ của bản khác, số lượng 0, 1.5 và vượt `MAX_PANEL_QUANTITY`; số lượng tủ giữ nguyên vẫn tăng `updatedAt`; ca lỗi giữa chừng đảo ngược cả xoá.
5. Controller spec: thân không có `delete`/`panels`, thân chỉ có `delete`, thân chỉ có `panels` đều 200; `delete: ["x"]` và `panels: [{ id: 1, quantity: 0 }]` → 400 (kiểm `errors[].field` thật); 201 thay đổi rải trên các mảng → 400; 403 và "không lộ giá" chạy lại với thân có `delete`/`panels`.
6. `estimate-race.spec.ts` (Postgres thật): bulk có `delete` + `panels` đua với `submit`; dòng bị xoá chỉ khi bulk thắng và tổng khớp, bản đã đóng băng không đổi (kỳ vọng như ca bulk hiện có).
7. Cập nhật `BulkBomLinesDto` ở `types.ts`: `update?`, `create?`, `delete?: number[]`, `panels?: Array<{ id: number; quantity: number }>`.

## Acceptance
- AC-01: spec xác nhận xoá + đổi số lượng tủ + cập nhật + tạo trong một giao dịch và một lần tính lại; từng ca lỗi (trùng, vừa sửa vừa xoá, dòng lạ, tủ lạ hoặc của bản khác, số lượng sai, rỗng, >200) bị bác và kho không đổi; thiếu mảng nào cũng chạy.
- AC-02: controller spec: thân cũ, thân chỉ `delete`, thân chỉ `panels` đều 200; phần tử sai → 400; 201 thay đổi → 400; 403; không lộ giá.
- AC-03: `baseUpdatedAt` lệch hoặc bản đã nộp → 409 và không xoá dòng nào, không đổi số lượng nào; race với `submit` trên Postgres thật không đổi bản đã đóng băng.

## Dependencies
- none

## Verification Plan
- Command: `docker exec panelx-backend npx jest src/plugins/sales/estimate/services/estimate-bulk-bom.spec.ts src/plugins/sales/estimate/services/estimate-race.spec.ts src/plugins/sales/estimate/estimate.controller.spec.ts`
- Named probe: `estimate-bulk-bom.spec.ts` — ca "xoá và đổi số lượng tủ một giao dịch", "một lần tính lại", "xoá dòng cuối của tủ", "xoá dòng AI", từng ca bác, "409 không xoá gì"; `estimate-race.spec.ts` — ca "bulk xoá đua với submit"; `estimate.controller.spec.ts` — ca "thân cũ/chỉ delete/chỉ panels vẫn chạy", "400 phần tử sai", "201 thay đổi", "403", "không lộ giá".
- Reachability: source (jest trong container `panelx-backend`, race spec dùng Postgres thật của container); route đã gắn trong `EstimateController`.
- Oracle: số dòng trong kho giả, `quantity` của tủ, số lần gọi `recalculateRevision`, mã lỗi.
- Counterexample: nếu xoá chạy ngoài giao dịch hoặc sau khi ghi lỗi thì ca "bác cả request" phải đỏ.
- Artifacts: không có.

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker exec panelx-backend npx jest src/plugins/sales/estimate/services/estimate-bulk-bom.spec.ts src/plugins/sales/estimate/services/estimate-race.spec.ts src/plugins/sales/estimate/estimate.controller.spec.ts
Exit: 0
Base: d1dd6c36ed34ce634661f243a5ad0ccfadaf7c5f
Head: 8911d0d101cea391132e87bab802c348d8164d8d3c334d0ce4c5ef3ecf74fe92
```text
$ docker exec panelx-backend npx jest src/plugins/sales/estimate/services/estimate-bulk-bom.spec.ts src/plugins/sales/estimate/services/estimate-race.spec.ts src/plugins/sales/estimate/estimate.controller.spec.ts --verbose
PASS src/plugins/sales/estimate/services/estimate-race.spec.ts (31.147 s)
    ✓ stores the totals the server computed, as numbers (171 ms)
    ✓ lets exactly one of two concurrent submits through, with one notice and one status move (145 ms)
    ✓ lets exactly one of two concurrent revises open a draft (165 ms)
    ✓ keeps one current submitted revision across a revise-and-submit followed by another round (173 ms)
    ✓ refuses an edit that races a submit once the revision is frozen, and keeps the frozen figures (128 ms)
    ✓ never lets a bulk save change a revision a racing submit froze (148 ms)
    ✓ never lets a bulk save that deletes a line change a revision a racing submit froze (193 ms)
    ✓ refuses a second bulk save made from the same base, even after a note-only first one (135 ms)
    ✓ lets exactly one of two concurrent completes of the pricing through (150 ms)
    ✓ never prices the draft a racing revise opens: only revision 1 can carry the pricing (154 ms)
    ✓ gives two concurrent first drafts distinct codes (75 ms)
    ✓ lets only one of two concurrent creates for one request win (40 ms)
    ✓ reports an item as referenced while a live estimate has a BOM line for it (108 ms)
    ✓ serialises adding a BOM line with deleting its item: the line or the delete wins, never both (260 ms)
    ✓ finds an estimate by its own code or by its request code, accent- and case-insensitively (94 ms)
    ✓ rejects a second live estimate and a second draft at the database (91 ms)
PASS src/plugins/sales/estimate/estimate.controller.spec.ts (31.177 s)
      ✓ guards EstimateController.findAll with estimate:read (64 ms)
      ✓ guards EstimateController.listNotInCatalog with item:create (11 ms)
      ✓ guards EstimateController.findOne with estimate:read (10 ms)
      ✓ guards EstimateController.create with estimate:create (11 ms)
      ✓ guards EstimateController.revise with estimate:create (13 ms)
      ✓ guards EstimateController.submit with estimate:submit (9 ms)
      ✓ guards EstimateController.addPanel with estimate:update (9 ms)
      ✓ guards EstimateController.updatePanel with estimate:update (11 ms)
      ✓ guards EstimateController.deletePanel with estimate:update (11 ms)
      ✓ guards EstimateController.addBomLine with estimate:update (9 ms)
      ✓ guards EstimateController.updateBomLine with estimate:update (9 ms)
      ✓ guards EstimateController.bulkSaveBomLines with estimate:update (7 ms)
      ✓ guards EstimateController.saveCellColors with estimate:update (15 ms)
      ✓ guards EstimateController.deleteBomLine with estimate:update (11 ms)
      ✓ guards EstimateController.verifyBomLine with estimate:update (9 ms)
      ✓ guards EstimateController.verifyAll with estimate:update (10 ms)
      ✓ guards EstimateController.setUnitCost with estimate:price (8 ms)
      ✓ guards EstimateController.completePricing with estimate:price (10 ms)
      ✓ guards EstimateController.addCostLine with estimate:price (7 ms)
      ✓ guards EstimateController.updateCostLine with estimate:price (6 ms)
      ✓ guards EstimateController.deleteCostLine with estimate:price (7 ms)
      ✓ answers the not-in-catalog list to purchasing and 403 to sales and engineers (76 ms)
      ✓ answers 403 to an actor lacking estimate:update, and changes nothing (67 ms)
      ✓ answers 403 to engineer A and the engineering lead on every pricing route, and 200 to the sales owner (79 ms)
      ✓ answers 404 to a sales user who does not own the request on the pricing routes (38 ms)
      ✓ answers 404 to the administrator on a BOM line edit, and 200 to the director and the engineering lead (36 ms)
      ✓ answers 404 to the permission-holding engineer B for every write, leaving no trace (24 ms)
      ✓ answers 403 to sales and the manager, 404 to engineer B, and 200 to engineer A, with no money in the body (51 ms)
      ✓ builds, submits, is priced by sales, refuses edits, and revises (70 ms)
      ✓ lets Sales A read their estimate (200) and Sales B not (404); lists follow the scope (70 ms)
      ✓ sends an engineer no money key and no cost line on any route (88 ms)
      ✓ sends the engineering lead no money key and no cost line on any route (61 ms)
      ✓ keeps the figures for sales, the sales manager and the director (75 ms)
      ✓ keeps the figures in the body of a draft edit by the director (18 ms)
      ✓ reaches the bulk route, not the single-line one, and saves (46 ms)
      ✓ rejects a unit cost on a created line (400) and changes nothing (22 ms)
      ✓ rejects a unit cost on an updated line (400) and changes nothing (23 ms)
      ✓ rejects an amount on an updated line (400) and changes nothing (18 ms)
      ✓ accepts a body with only deletions or only panel quantities (23 ms)
      ✓ rejects a delete entry that is not a number (400) with the field named, and changes nothing (22 ms)
      ✓ rejects a delete id below one (400) with the field named, and changes nothing (22 ms)
      ✓ rejects a panel quantity of zero (400) with the field named, and changes nothing (20 ms)
      ✓ rejects a fractional panel quantity (400) with the field named, and changes nothing (19 ms)
      ✓ rejects a huge panel quantity (400) with the field named, and changes nothing (27 ms)
      ✓ rejects more than 200 deletions (400) with the field named, and changes nothing (21 ms)
      ✓ rejects more than 200 changes spread over the arrays (400) (45 ms)
      ✓ answers 403 to a reader sending deletions and panel quantities, and changes nothing (35 ms)
      ✓ reaches the colors route, not the single-line one, and answers 403 to a reader (43 ms)
      ✓ rejects a column outside the set (400) and changes nothing (19 ms)
      ✓ rejects a color outside the palette (400) and changes nothing (19 ms)
      ✓ rejects a missing color (400) and changes nothing (21 ms)
      ✓ answers 403 to an actor lacking estimate:update, and changes nothing (30 ms)
      ✓ keeps the figures in the body for a price holder and drops them for an engineer (28 ms)
      ✓ rejects a panel with an unknown field (400) (14 ms)
      ✓ rejects a panel with a blank tag (400) (13 ms)
      ✓ rejects a panel with a missing tag (400) (24 ms)
      ✓ rejects a panel with a zero quantity (400) (14 ms)
      ✓ rejects a panel with a fractional panel quantity (400) (45 ms)
      ✓ rejects a panel with a huge panel quantity (400) (26 ms)
      ✓ rejects a BOM line with a quantity of 0 (400) (22 ms)
      ✓ rejects a BOM line with four decimals of quantity (400) (19 ms)
      ✓ rejects a BOM line with a negative unit cost (400) (18 ms)
      ✓ rejects a BOM line with three decimals of unit cost (400) (21 ms)
      ✓ rejects a BOM line with a client-sent amount (400) (19 ms)
      ✓ rejects a BOM line with a missing item (400) (18 ms)
      ✓ rejects a cost line with an unknown category (400) (23 ms)
      ✓ rejects a cost line with a negative amount (400) (22 ms)
      ✓ rejects a cost line with a fractional amount (400) (22 ms)
      ✓ rejects a cost line with a missing amount (400) (21 ms)
      ✓ rejects a unit cost with a negative unit cost (400) (20 ms)
      ✓ rejects a unit cost with three decimals (400) (19 ms)
      ✓ rejects a unit cost with a unit cost beyond the cap (400) (21 ms)
      ✓ rejects a unit cost with a missing unit cost (400) (23 ms)
      ✓ rejects a unit cost with a client-sent amount (400) (22 ms)
      ✓ rejects a unit cost on a draft BOM line (400) and prices the line at the reference price without it (40 ms)
      ✓ does not let a line change its item (22 ms)
      ✓ rejects a start without a request id (400) (17 ms)
PASS src/plugins/sales/estimate/services/estimate-bulk-bom.spec.ts (40.769 s)
    ✓ applies a valid batch (19 ms)
    ✓ saves lines across panels (4 ms)
    ✓ recalculates once (6 ms)
    ✓ rolls back on one bad line (24 ms)
    ✓ rejects foreign panel or line id (8 ms)
    ✓ rejects empty and over-200 batch (6 ms)
    ✓ 409 on submitted revision (19 ms)
    ✓ 409 on stale baseUpdatedAt (5 ms)
    ✓ note-only edit bumps updatedAt (5 ms)
      ✓ deletes lines and changes a panel quantity in one transaction and one recalculation (6 ms)
      ✓ works with only deletions, or only panel quantities (7 ms)
      ✓ lowers the unverified AI count when an unverified AI line goes (3 ms)
      ✓ lets a deletion and a new line share a panel (4 ms)
      ✓ bumps updatedAt even when a panel quantity stays as it was (2 ms)
      ✓ refuses the same line deleted twice and changes nothing (2 ms)
      ✓ refuses a line both changed and deleted and changes nothing (3 ms)
      ✓ refuses the same panel twice and changes nothing (3 ms)
      ✓ refuses a line or a panel that is not in the revision (6 ms)
      ✓ counts every kind of change towards the 200 limit (3 ms)
      ✓ puts every line back when a later part of the save fails (5 ms)
      ✓ answers 409 and deletes nothing from a stale base or a submitted revision (4 ms)
Test Suites: 3 passed, 3 total
Tests:       114 passed, 114 total
```

Ghi chú: reviewer vòng 1 FAIL (Medium: ca race flaky vì xoá dòng duy nhất làm submit có lúc thất bại; Medium: spec controller dùng pipe mặc định thay vì validationExceptionFactory của main.ts), đã sửa 1 vòng; vòng 2 PASS. Cả bốn mảng của bulk tuỳ chọn (DTO mặc định rỗng, service dùng ?? []). BulkPanelQuantityDto dùng thông báo mặc định và MAX_PANEL_QUANTITY dùng chung. Phát hiện kèm theo: ở production lỗi trường nằm ở errors[].field, còn refusedKeys của BomSaveBar đang đọc message (đã ghi vào task 03). Chỉnh kiểu nhỏ ở BomSaveBar.tsx (BomSavePayload.dto và NonNullable) ngoài Ownership để frontend vẫn biên dịch. Chưa kiểm class-validator trên DB/HTTP thật ngoài controller spec; không chạy phép thử đảo trên mã thật. Backend src/plugins/sales: 49 suite, 1002 test pass; frontend src/plugins/sales: 392 pass; tsc, eslint, prettier sạch.
