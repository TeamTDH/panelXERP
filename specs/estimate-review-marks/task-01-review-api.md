# Task 01 — API đánh dấu và bỏ dấu "đã rà"

Status: done

## Outcome
`PATCH /sales/estimates/:id/bom-lines/:lineId/review` với `{ reviewed: boolean, baseUpdatedAt }` ghi hoặc xoá dấu, trả về revision; mỗi dòng có `reviewedBy`, `reviewedByName`, `reviewedAt`.

## Scope
- In: migration 3 cột nullable (có `down`); entity; view; endpoint quyền `estimate:update`; kiểm theo D-03, D-04.
- Out: tự xoá dấu, chép bản (task 02); UI (task 03).

## Coverage
- CP-01

## Ownership
- Create: `backend/src/plugins/sales/estimate/database/migrations/<timestamp>-add-estimate-line-review.ts`, `services/estimate-review.service.ts`, `services/estimate-review.service.spec.ts`, `dto/line-review.dto.ts`
- Modify: `entities/estimate-bom-line.entity.ts`, `utils/estimate-revision.util.ts`, `estimate.controller.ts`, `estimate.controller.spec.ts`, `estimate.module.ts`, `estimate-fixture.helper-spec.ts` (đều dưới `backend/src/plugins/sales/estimate/`)
- Read: `services/estimate-verify.service.ts`, `dto/bulk-bom-lines.dto.ts`, `_shared/services/sales-user-lookup.service.ts`, `_shared/ports/estimate-read.port.ts`

## Steps
1. Viết spec trước: đánh dấu, đánh dấu lại, bỏ dấu, từng trường hợp từ chối, `updatedAt` và tổng tiền giữ nguyên, người không có quyền xem giá không nhận khoá giá → đỏ.
2. Migration và entity → cột có trên bảng.
3. Service theo khuôn `estimate-verify.service.ts`: `lockForWrite`, `latestRevisionOf`, chấp nhận draft và submitted, `assertRequestEstimatable`, so `baseUpdatedAt` (lệch thì 409 có cụm `changed since you opened`, frontend map cụm này sang thông báo dữ liệu đã cũ), `lineOfRevision`; tên lấy qua `SalesUserLookup.namesOf` lúc ghi.
4. DTO, route, đăng ký provider, thêm vào bảng quyền trong `estimate.controller.spec.ts` → spec xanh.
5. Chạy `docker exec panelx-backend npm run migration:run` trên DB dev.
6. `docker compose restart backend`, gọi route mới không kèm token → 401 (404 nghĩa là chưa nối route, không kết nối được nghĩa là app không khởi động).

## Acceptance
- AC-01, AC-02 như `plan.md`.

## Dependencies
- none

## Verification Plan
- Command: `docker exec panelx-backend npx jest src/plugins/sales/estimate/services/estimate-review.service.spec.ts src/plugins/sales/estimate/estimate.controller.spec.ts && docker exec panelx-backend npm run migration:run && docker compose exec -T postgres psql -U erp_user -d panelxerp -c "\d sales_estimate_bom_lines" && docker compose restart backend && curl -s -o /dev/null -w "%{http_code}" --retry 120 --retry-delay 5 --retry-all-errors -X PATCH http://localhost:8080/api/v1/sales/estimates/1/bom-lines/1/review | grep -x 401`
- Named probe: `estimate-review.service.spec.ts`; bảng quyền trong `estimate.controller.spec.ts`; `\d` trên bảng thật; gọi route thật không token
- Reachability: container `panelx-backend`, `panelx-postgres` đang chạy; backend khởi động lại mất 3–6 phút trên máy này, nên chạy Command ở chế độ nền (cả chuỗi có thể quá 10 phút)
- Oracle: test pass, số test > 0; `\d` liệt kê `reviewed_by`, `reviewed_by_name`, `reviewed_at`; route thật trả 401
- Counterexample: service đi qua `edit()` làm đổi `updatedAt` → test giữ mốc phải fail; bỏ so `baseUpdatedAt` → test mốc cũ phải fail; quên đăng ký service trong module → app không khởi động, bước gọi route phải fail
- Artifacts: ephemeral

## Failure Protocol
Fail thì dừng; không nới phạm vi, không đổi Command, không làm yếu test; ghi observed và expected; sửa đúng nguyên nhân; sau 3 lần thì hỏi user.

## Receipt
Verification: PASS
Command: docker exec panelx-backend npx jest src/plugins/sales/estimate/services/estimate-review.service.spec.ts src/plugins/sales/estimate/estimate.controller.spec.ts && docker exec panelx-backend npm run migration:run && docker compose exec -T postgres psql -U erp_user -d panelxerp -c "\d sales_estimate_bom_lines" && docker compose restart backend && curl -s -o /dev/null -w "%{http_code}" --retry 120 --retry-delay 5 --retry-all-errors -X PATCH http://localhost:8080/api/v1/sales/estimates/1/bom-lines/1/review | grep -x 401
Exit: 0
Base: ef312545998e22c6a096d3dc866b1baef8d80a3e
Head: bfb5b85a3f3bf74319839ed504483d476aa1917dfd46ec19717e1051d0fc89be

```
PASS src/plugins/sales/estimate/services/estimate-review.service.spec.ts (26.106 s)
PASS src/plugins/sales/estimate/estimate.controller.spec.ts (28.597 s)
Test Suites: 2 passed, 2 total
Tests:       137 passed, 137 total
No migrations are pending
 reviewed_by      | integer                  |           |          |
 reviewed_by_name | character varying(255)   |           |          |
 reviewed_at      | timestamp with time zone |           |          |
 Container panelx-backend  Restarting
 Container panelx-backend  Started
401
```

Kiểm thêm (ngoài Command): `jest src/plugins/sales/estimate` 19 suite, 495 test pass, gồm `estimate-race.spec.ts` trên Postgres; `npm run typecheck` sạch; eslint các file mới sạch. `estimate-race.spec.ts` fail trước khi chạy migration (`column reviewed_by does not exist`). `extract-estimate-draft.ts` có lỗi `import/order` có sẵn, không sửa.
Review: tự review diff, không phải review độc lập.
