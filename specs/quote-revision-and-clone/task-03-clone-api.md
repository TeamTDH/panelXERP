# Task 03 — API nhân bản hồ sơ sang khách khác

Status: done

## Outcome
`POST /sales/requests/:id/clone {customerId, title}` trả về yêu cầu mới kèm bản sao dự toán, đơn giá theo danh mục hiện tại.

## Scope
- In: AC-06..08; activity `created` của yêu cầu mới có note = mã yêu cầu nguồn; `codeUniqueIndex` nhận nhiều index để retry cả mã `YC_` và `DT_`.
- Out: báo giá, file đính kèm, công trình, liên hệ, ngày hạn, thông báo.

## Coverage
- CP-03

## Ownership
- Create: `backend/src/plugins/sales/request/services/request-clone.service.ts`, `request-clone.service.spec.ts`
- Create: `backend/src/plugins/sales/request/dto/clone-request.dto.ts`
- Modify: `request/request.controller.ts`, `request/request.module.ts`
- Modify: `_shared/utils/sales-document-code.util.ts`
- Read: `request/services/request-owner-race.spec.ts` (mẫu spec chạy DB), `request/services/request.service.ts` (create), `estimate/services/estimate.service.ts` (copyTree), `estimate/services/estimate-ai-writer.service.ts` (`LIVE_ITEMS_SQL`), `estimate/utils/estimate-revision.util.ts`

## Steps
1. Viết spec cho AC-06..08 → đỏ.
2. Service, trong một transaction, khoá đúng thứ tự: (a) khách đích `lockCustomerOwner` và kiểm scope như `RequestService.create`; (b) dự toán nguồn `pessimistic_read`, nếu có; (c) request nguồn `pessimistic_read`, `assertVisible` trên row đã khoá (404). Đọc `latestRevision` từ dự toán đã khoá.
   Sau đó tạo request (D-07), chép cây, đặt đơn giá (D-06), `recalculateRevision`. Không có dự toán → chỉ tạo request. Mã `DT_` sinh bằng `yearlyDocumentCode` trong `txWork`; `codeUniqueIndex` nhận `string | string[]`.
3. Route với `@RequirePermission(REQUEST_CREATE)`, DTO validate `customerId` int > 0 và `title` bắt buộc, cùng giới hạn độ dài như `CreateRequestDto`.

## Acceptance
- AC-06, AC-07, AC-08 trong `plan.md`.
- Bản chép: panel `isAiGenerated=false`; dòng giữ `isAiGenerated`, `aiConfidence`, `aiNote`, `isVerified`; `cellColors` rỗng; review rỗng.
- Hồ sơ nguồn không đổi một byte nào.
- Dòng có mã đổi đơn vị trong danh mục → đơn giá 0.
- Nguồn chỉ có file đính kèm → bản chép phân công được.

## Dependencies
- none

## Verification Plan
- Command: `docker exec panelx-backend npm test -- src/plugins/sales/request src/plugins/sales/_shared`
- Named probe: `request-clone.service.spec.ts`
- Reachability: source, container `panelx-backend`; spec chạy trên DB dev như `request-owner-race.spec.ts`, tự tạo và tự dọn dữ liệu
- Oracle: exit 0; đơn giá bản chép = `reference_price` hiện tại dù nguồn có giá khác; dòng tự nhập = 0; khách hoặc nguồn ngoài scope → 404 và số request không đổi; lỗi giữa lúc chép cây → không còn request mới; trùng mã `DT_` thì retry thành công; panel bản chép `isAiGenerated=false`; nguồn không đổi; đơn vị lệch → 0; nguồn chỉ có file đính kèm → `technicalRequirements` ghi "Nhân bản từ <mã nguồn>"
- Counterexample: chép nguyên `unit_cost` của nguồn thì test phải fail
- Artifacts: none

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker exec panelx-backend npm test -- src/plugins/sales/request src/plugins/sales/_shared
Exit: 0
Base: b55cb7d7e493ec71544b4a3c5989fde25b54ecd5
Head: a9b157ad2c85fc0d4646334cd2da12ae6088825ad25b6bf7991f706034305991
```text
$ docker exec panelx-backend npm test -- src/plugins/sales/request src/plugins/sales/_shared
PASS src/plugins/sales/request/services/request-owner-race.spec.ts (14.363 s)
PASS src/plugins/sales/request/services/request.service.spec.ts (15.516 s)
PASS src/plugins/sales/_shared/ports/order-finance.port.spec.ts
PASS src/plugins/sales/_shared/ports/request-status.port.spec.ts
PASS src/plugins/sales/request/services/request-attachment.service.spec.ts (18.716 s)
PASS src/plugins/sales/_shared/ports/order-production.port.spec.ts
PASS src/plugins/sales/_shared/ports/order-lifecycle-registry.spec.ts
PASS src/plugins/sales/_shared/ports/request-close-registry.spec.ts
PASS src/plugins/sales/_shared/utils/revision-code.util.spec.ts
PASS src/plugins/sales/_shared/utils/request-scope.util.spec.ts
PASS src/plugins/sales/_shared/ports/order-material-read.port.spec.ts
PASS src/plugins/sales/request/services/request-clone.service.spec.ts (23.742 s)
PASS src/plugins/sales/request/request.controller.spec.ts (55.712 s)
Test Suites: 13 passed, 13 total
Tests:       279 passed, 279 total
Time:        56.662 s
Ran all test suites matching src/plugins/sales/request|src/plugins/sales/_shared.
PASS src/plugins/sales/_shared/utils/sales-document-code.util.spec.ts (7.418 s)
    ✓ takes the year in Asia/Ho_Chi_Minh: 17:30 UTC on 31 December is already the next year (3 ms)
    ✓ stays in the old year until midnight in Ho Chi Minh (1 ms)
    ✓ numbers the first document of a year 0001, in the year at the shop (clock 2026-12-31T17:30:00Z → 2027) (3 ms)
    ✓ reads the year from the system clock when none is injected (4 ms)
    ✓ retries the whole transaction on a lost race for the code, with a fresh read each time (3 ms)
    ✓ does not retry a collision on some other unique index (2 ms)
    ✓ answers 409 once every attempt lost the race (2 ms)
    ✓ builds the number through the format it is given, so another numbering fits without a rewrite (1 ms)
    ✓ counts deleted rows as taken, so an issued number is never reused (1 ms)
    ✓ gives concurrent creates distinct, consecutive codes (45 ms)
    ✓ would hand two creates the same code without the retry (one attempt fails with 409) (10 ms)
Test Suites: 1 passed, 1 total
Tests:       11 passed, 11 total
Time:        7.723 s, estimated 8 s
Ran all test suites matching ^/app/src/plugins/sales/_shared/utils/sales-document-code\.util\.spec\.ts$.
```
