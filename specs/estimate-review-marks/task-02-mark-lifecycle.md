# Task 02 — Dấu "đã rà" đúng theo thời gian

Status: done

## Outcome
Dấu mất khi nội dung dòng đổi, đi theo sang bản mới.

## Scope
- In: so giá trị trước/sau trong `applyUpdate` (`itemId`, `itemName`, `itemBrand`, `itemUnit`, `quantity`); `copyTree` chép 3 trường.
- Out: đổi đơn giá, ghi chú, màu ô, số lượng tủ (giữ dấu); AI prefill (không chạm tới dòng đã rà được, xem `plan.md`); UI.

## Coverage
- CP-02

## Ownership
- Modify: `services/estimate-edit.service.ts`, `services/estimate.service.ts`, `services/estimate-review.service.spec.ts` (đều dưới `backend/src/plugins/sales/estimate/`)
- Read: `services/estimate-pricing.service.ts`, `estimate-fixture.helper-spec.ts`

## Steps
1. Thêm test: từng trường đổi thì mất dấu (cả đường sửa một dòng và lưu hàng loạt); gửi lại giá trị cũ thì giữ; đơn giá, ghi chú, màu, số lượng tủ giữ; revise giữ người và giờ → đỏ.
2. `applyUpdate`: chụp 5 giá trị trước, khác sau thì gán `null` cho 3 trường.
3. `copyTree` → xanh.

## Acceptance
- AC-03, AC-04 như `plan.md`.

## Dependencies
- task-01-review-api.md

## Verification Plan
- Command: `docker exec panelx-backend npx jest src/plugins/sales/estimate`
- Named probe: các test vòng đời dấu trong `estimate-review.service.spec.ts`
- Reachability: container `panelx-backend`
- Oracle: toàn bộ suite dự toán pass, số test > 0
- Counterexample: xoá dấu mỗi khi request có gửi `quantity` (không so giá trị) → test "gửi lại giá trị cũ" phải fail
- Artifacts: ephemeral

## Failure Protocol
Fail thì dừng; không nới phạm vi, không đổi Command, không làm yếu test; ghi observed và expected; sửa đúng nguyên nhân; sau 3 lần thì hỏi user.

## Receipt
Verification: PASS
Command: docker exec panelx-backend npx jest src/plugins/sales/estimate
Exit: 0
Base: ef312545998e22c6a096d3dc866b1baef8d80a3e
Head: bfb5b85a3f3bf74319839ed504483d476aa1917dfd46ec19717e1051d0fc89be

```
Test Suites: 19 passed, 19 total
Tests:       504 passed, 504 total
Time:        56.906 s
```

Kiểm thêm: trước khi sửa code, 7 test vòng đời mới fail (17 test, 10 pass); `npm run typecheck` sạch; eslint các file đã sửa sạch.
Review: tự review diff, không phải review độc lập.
