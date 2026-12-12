# Task 01 — File xuất, tìm kiếm và thông báo dùng mã bản sửa -R

Status: done

## Outcome
Khách nhận PDF/XLSX có `-R1`, `-R2`; gõ mã đó vào ô tìm kiếm vẫn ra báo giá.

## Scope
- In: helper định dạng mã; `code` và tên file của document; strip đuôi ở điều kiện `quotation.code` của filter `code` và `search`; mọi note timeline của báo giá (`quotation-approval.service.ts:136,187,362,397`, `quotation-feedback.service.ts:84`, revise, refresh); `message` và `payload.code` của thông báo duyệt; `quotationCode` của thông báo tạo đơn.
- Out: đổi `quotations.code`; note đã lưu; text lỗi `Version N is …`.

## Coverage
- CP-01

## Ownership
- Create: `backend/src/plugins/sales/_shared/utils/revision-code.util.ts`, `revision-code.util.spec.ts`
- Modify: `backend/src/plugins/sales/quotation/services/{quotation-pdf,quotation,quotation-version,quotation-approval,quotation-feedback}.service.ts`
- Modify: `backend/src/plugins/sales/order/services/order-convert.service.ts`
- Modify: các spec tương ứng của những service trên
- Read: `quotation/utils/quotation-document.util.ts`

## Steps
1. Viết `formatRevisionCode(code, ver)` và `stripRevisionSuffix(text)` kèm spec → đỏ trước, xanh sau.
2. Dùng helper ở PDF service (một chỗ gán `code`, mọi render và tên file theo đó).
3. `stripRevisionSuffix`: thay `/(BG)-R\d+$/i` bằng `$1`; chỉ áp cho tham số so với `quotation.code`, `request.code` và `request.title` dùng keyword gốc.
4. Thay note, `message`, `payload.code`, `quotationCode`; cập nhật assertion cũ.
5. Test ở version 2: note duyệt và phản hồi, `payload.code` và `message` (approval spec), `quotationCode` (order-convert spec), note revise và refresh (version spec), note close (approval spec); tìm tiêu đề chứa `-R2` và input `-R1` không trả tất cả.

## Acceptance
- AC-01, AC-02, AC-03, AC-04 trong `plan.md`.

## Dependencies
- none

## Verification Plan
- Command: `docker exec panelx-backend npm test -- src/plugins/sales/_shared/utils/revision-code src/plugins/sales/quotation src/plugins/sales/order`
- Named probe: `revision-code.util.spec.ts`; test mới có chữ `revision suffix` trong `quotation-pdf.service.spec.ts`, `quotation-version.service.spec.ts`, `quotation-approval.service.spec.ts`, `quotation-feedback.service.spec.ts`, `order-convert.service.spec.ts`
- Reachability: source, container `panelx-backend`
- Oracle: exit 0; version 2 xuất ra `…/BG-R1`, tìm `…/BG-R1` trả đúng 1 báo giá
- Counterexample: version 1 có hậu tố `-R0`; còn note hoặc `payload.code` thiếu `-R1` ở version 2; tìm tiêu đề "MSB-R2" ra báo giá có "MSB" khác — test phải fail
- Artifacts: none

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker exec panelx-backend npm test -- src/plugins/sales/_shared/utils/revision-code src/plugins/sales/quotation src/plugins/sales/order
Exit: 0
Base: b55cb7d7e493ec71544b4a3c5989fde25b54ecd5
Head: a9b157ad2c85fc0d4646334cd2da12ae6088825ad25b6bf7991f706034305991
```text
$ docker exec panelx-backend npm test -- src/plugins/sales/_shared/utils/revision-code src/plugins/sales/quotation src/plugins/sales/order
PASS src/plugins/sales/quotation/services/quotation-feedback.service.spec.ts (23.036 s)
PASS src/plugins/sales/quotation/services/quotation-version.service.spec.ts (28.693 s)
PASS src/plugins/sales/quotation/services/quotation-pdf.service.spec.ts (38.616 s)
PASS src/plugins/sales/order/order.controller.spec.ts (40.845 s)
PASS src/plugins/sales/quotation/quotation.controller.spec.ts (42.275 s)
PASS src/plugins/sales/quotation/services/quotation-pricing.spec.ts
PASS src/plugins/sales/quotation/config/quotation-letterhead.config.spec.ts
PASS src/plugins/sales/quotation/utils/quotation-document.util.spec.ts
PASS src/plugins/sales/_shared/utils/revision-code.util.spec.ts
PASS src/plugins/sales/quotation/services/quotation-approval.service.spec.ts (22.647 s)
PASS src/plugins/sales/order/services/order-edit.service.spec.ts (6.537 s)
PASS src/plugins/sales/quotation/utils/quotation-pdf.render.spec.ts (10.553 s)
PASS src/plugins/sales/order/services/order-convert.service.spec.ts (24.13 s)
Test Suites: 13 passed, 13 total
Tests:       241 passed, 241 total
Time:        54.619 s
Ran all test suites matching src/plugins/sales/_shared/utils/revision-code|src/plugins/sales/quotation|src/plugins/sales/order.
PASS src/plugins/sales/quotation/services/quotation-code.spec.ts (20.445 s)
PASS src/plugins/sales/order/database/bom-item-link.migration.spec.ts
Test Suites: 2 passed, 2 total
Tests:       9 passed, 9 total
Time:        23.391 s
Ran all test suites matching ^/app/src/plugins/sales/order/database/bom-item-link\.migration\.spec\.ts$|^/app/src/plugins/sales/quotation/services/quotation-code\.spec\.ts$.
```
