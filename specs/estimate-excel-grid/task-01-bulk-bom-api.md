# Task 01 — API lưu hàng loạt dòng BOM cấp bản dự toán

Status: done

## Outcome
Một request lưu cùng lúc nhiều thay đổi dòng BOM của mọi tủ trong bản nháp (đổi số lượng/ghi chú dòng có sẵn, thêm dòng mới), trong một transaction và một lần tính lại tổng.

## Scope
- In: `PATCH :id/bom-lines/bulk` (khai báo TRƯỚC `:id/bom-lines/:lineId` để `ParseIntPipe` không bắt "bulk"); body `{ baseUpdatedAt, update[], create[] }`; dùng `@RequirePermission(ESTIMATE_UPDATE)`; tách thân `addBomLine`/`updateBomLine` thành `applyAdd`/`applyUpdate` dùng chung; 409 khi bản đã nộp/bị thay hoặc `baseUpdatedAt` lệch.
- Out: xoá dòng hàng loạt, đơn giá (`unit-cost`), tủ, dòng chi phí.

## Coverage
- CP-01

## Ownership
- Create: `backend/src/plugins/sales/estimate/dto/bulk-bom-lines.dto.ts`, `backend/src/plugins/sales/estimate/services/estimate-bulk-bom.spec.ts`
- Modify: `backend/src/plugins/sales/estimate/utils/estimate-revision.util.ts` (thêm `updatedAt` vào `EstimateRevisionView`), `frontend/src/plugins/sales/estimate/types.ts` (thêm `updatedAt` vào type bản dự toán), `backend/src/plugins/sales/estimate/estimate.controller.ts`, `backend/src/plugins/sales/estimate/services/estimate-edit.service.ts`, `backend/src/plugins/sales/estimate/estimate.controller.spec.ts`, `backend/src/plugins/sales/estimate/services/estimate-race.spec.ts`
- Read: `backend/src/plugins/sales/estimate/dto/bom-line.dto.ts`, `backend/src/plugins/sales/estimate/entities/estimate-revision.entity.ts`

## Steps
1. DTO: `update[]` (tái dùng `UpdateBomLineDto` + `id` + `panelId`) và `create[]` (`CreateBomLineDto` + `panelId`), `@ValidateNested({ each: true }) @Type`, `@ArrayMaxSize(200)` cho từng mảng, và service kiểm `update.length + create.length ≤ 200` → quá thì 400; `id` trùng trong lô trả 400; lô rỗng trả 400.
2. Service: tách thân `addBomLine`/`updateBomLine` (estimate-edit.service.ts:106-180) thành `applyAdd(manager, revision, panelId, dto)` và `applyUpdate(...)`; `bulkSaveBomLines` gọi chúng trong MỘT `edit()` → chỉ một transaction, một lần `recalculateRevision`. Dòng sửa phải thuộc `panelId` được ghi → lỗi nếu id thuộc tủ khác.
3. Trả `updatedAt` trong view bản dự toán (backend `estimate-revision.util.ts:53`, frontend `types.ts:79-94`) để client có `baseUpdatedAt` để gửi. Kiểm `baseUpdatedAt` với `revision.updatedAt` trước khi ghi → lệch thì 409, không ghi gì. Sau mỗi lần ghi bulk phải bump `updatedAt` (kể cả khi tổng không đổi, ví dụ chỉ sửa Ghi chú): nếu `recalculateRevision` không làm đổi thì cập nhật tường minh trong `edit()`.
4. Controller: route + Swagger; phản hồi đi qua `edit()` nên đã qua `presentRevision` (không lộ giá cho người không có quyền).
5. Spec mới: thành công, một dòng sai làm rollback, 409 bản đã nộp, 409 `baseUpdatedAt` lệch, đúng một lần recalc (mock `recalculateRevision` để đếm), lô nhiều tủ thành công, `panelId` hoặc `id` dòng thuộc tủ khác bị rollback, lô rỗng và 150+150 bị 400, sửa chỉ Ghi chú vẫn đổi `updatedAt`, và `baseUpdatedAt` cũ sau khi người khác sửa → 409. Controller spec dùng ValidationPipe thật: `unitCost` trong body → 400, thiếu quyền → 403, phản hồi người không quyền giá không có `unitCost`/`amount`/`total`. Race spec thêm ca `Promise.all([bulk, submit])`.

## Acceptance
- AC-01: lô hợp lệ ghi đủ; một dòng sai thì không đổi dòng nào; recalc đúng 1 lần.
- AC-02: bản đã nộp hoặc `baseUpdatedAt` lệch → 409 và không thay đổi.
- AC-03: `unitCost` bị từ chối; thiếu `estimate:update` bị 403; phản hồi không lộ giá cho người không có quyền giá.
- AC-04: bulk và submit chạy đua: submit luôn thành công, bulk hoặc ghi xong trước khi đóng băng hoặc bị 409, không bao giờ sửa bản đã nộp.
- AC-05: `estimate.service.spec.ts` và `estimate-pricing.service.spec.ts` vẫn pass sau khi tách hàm.

## Dependencies
- none

## Verification Plan
- Command: `docker exec panelx-backend npx jest src/plugins/sales/estimate/services/estimate-bulk-bom.spec.ts src/plugins/sales/estimate/estimate.controller.spec.ts src/plugins/sales/estimate/services/estimate-race.spec.ts src/plugins/sales/estimate/services/estimate.service.spec.ts src/plugins/sales/estimate/services/estimate-pricing.service.spec.ts` (trong container `panelx-backend`, workdir `/app`; thay cho chạy trên host vì host không có `ts-jest`; người dùng chốt 2026-12-08)
- Named probe: "applies a valid batch", "rolls back on one bad line", "recalculates once", "saves lines across panels", "rejects foreign panel or line id", "rejects empty and over-200 batch", "409 on submitted revision", "409 on stale baseUpdatedAt", "note-only edit bumps updatedAt" trong `estimate-bulk-bom.spec.ts`; ca race trong `estimate-race.spec.ts`; ca 400/403/ẩn giá trong `estimate.controller.spec.ts`
- Reachability: jest, `rootDir: src`, `testRegex: .*\.spec\.ts$` ([backend/package.json](../../backend/package.json)); cách dựng DB test lấy theo `estimate-race.spec.ts` `[UNVERIFIED: cần chạy được DB test trên máy]`
- Oracle: mọi test pass; mỗi tên probe ở trên có mặt trong kết quả; không có test `skip`/`todo`
- Counterexample: gọi lần lượt hai hàm public thay vì một `edit()` thì ca "đúng 1 lần recalc" phải đỏ; bỏ kiểm `baseUpdatedAt` thì ca 409 phải đỏ
- Artifacts: không

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker exec panelx-backend npx jest src/plugins/sales/estimate/services/estimate-bulk-bom.spec.ts src/plugins/sales/estimate/estimate.controller.spec.ts src/plugins/sales/estimate/services/estimate-race.spec.ts src/plugins/sales/estimate/services/estimate.service.spec.ts src/plugins/sales/estimate/services/estimate-pricing.service.spec.ts
Exit: 0
Base: 5756a9e76920abd7b6ced7e368d1d06fa4d0db0d
Head: 2c91413dbfcec5c42a14002e56c1147476760c6b83068c214942096078aa8299
```text
$ docker exec panelx-backend npx jest src/plugins/sales/estimate/services/estimate-bulk-bom.spec.ts src/plugins/sales/estimate/estimate.controller.spec.ts src/plugins/sales/estimate/services/estimate-race.spec.ts src/plugins/sales/estimate/services/estimate.service.spec.ts src/plugins/sales/estimate/services/estimate-pricing.service.spec.ts
PASS src/plugins/sales/estimate/services/estimate-bulk-bom.spec.ts (24.48 s)
PASS src/plugins/sales/estimate/services/estimate.service.spec.ts (24.741 s)
PASS src/plugins/sales/estimate/estimate.controller.spec.ts (39.972 s)
PASS src/plugins/sales/estimate/services/estimate-race.spec.ts (40.942 s)
PASS src/plugins/sales/estimate/services/estimate-pricing.service.spec.ts (46.394 s)
Test Suites: 5 passed, 5 total
Tests:       150 passed, 150 total
Snapshots:   0 total
```
