# Task 04 — Nút "Nhân bản" trên trang yêu cầu

Status: done

## Outcome
Sales nhân bản hồ sơ cho khách khác ngay trên trang yêu cầu rồi được đưa sang yêu cầu mới.

## Scope
- In: nút khi có `request:create`; hộp thoại chọn khách (`RequestCustomerPicker`) và tiêu đề điền sẵn; loading, lỗi, toast; i18n vi/en.
- Out: nhân bản từ danh sách; chọn công trình/liên hệ trong hộp thoại.

## Coverage
- CP-04

## Ownership
- Create: `frontend/src/plugins/sales/request/components/CloneRequestDialog.tsx`
- Create: `frontend/src/plugins/sales/request/tests/clone-request.test.tsx`
- Modify: `request/components/RequestDetailPage.tsx`, `request/services/request.service.ts`, `request/hooks/api/useRequest.ts`
- Modify: `frontend/src/kernel/langs/{vi,en}/request.json`

## Steps
1. Test: có quyền → thấy nút, gửi đúng `{customerId, title}`, điều hướng sang id mới; không quyền → không thấy nút → đỏ.
2. Thêm service, hook (invalidate `requestQueryKeys.all`), dialog dùng component modal sẵn có, nút.
3. Thiếu khách hoặc tiêu đề → không gửi, hiện lỗi tại ô.

## Acceptance
- AC-09 trong `plan.md`.

## Dependencies
- task-03-clone-api.md

## Verification Plan
- Command: `docker exec panelx-frontend npx vitest run src/plugins/sales/request`
- Named probe: `clone-request.test.tsx`
- Reachability: source, container `panelx-frontend`
- Oracle: exit 0; request gửi đúng body, router nhận id mới; thiếu khách hoặc tiêu đề → không gửi, lỗi hiện tại ô
- Counterexample: nút hiện với người không có `request:create` thì test phải fail
- Artifacts: none

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker exec panelx-frontend npx vitest run src/plugins/sales/request
Exit: 0
Base: b55cb7d7e493ec71544b4a3c5989fde25b54ecd5
Head: a9b157ad2c85fc0d4646334cd2da12ae6088825ad25b6bf7991f706034305991
```text
$ docker exec panelx-frontend npx vitest run src/plugins/sales/request
 RUN  v4.1.10 /app
 ✓ src/plugins/sales/request/tests/ai-prefill-panel.test.tsx (12 tests) 950ms
     ✓ warns about the external service, then runs to the estimate link  504ms
 ✓ src/plugins/sales/request/tests/request-attachments.test.tsx (20 tests) 697ms
 ✓ src/plugins/sales/request/tests/map-request-api-errors.test.ts (2 tests) 41ms
 ✓ src/plugins/sales/request/tests/request-form.test.tsx (8 tests) 1511ms
     ✓ searches every visible project before a customer is chosen, and picking one fills its customer  759ms
 ✓ src/plugins/sales/request/tests/request-draft-handoff.test.ts (2 tests) 19ms
 ✓ src/plugins/sales/request/tests/request-list.test.tsx (5 tests) 751ms
 ✓ src/plugins/sales/request/tests/clone-request.test.tsx (3 tests) 893ms
     ✓ sends the chosen customer and the prefilled title, then opens the copy  586ms
 ✓ src/plugins/sales/request/tests/request-detail.test.tsx (5 tests) 1091ms
     ✓ names every step the estimate, quotation and order write to the timeline, never a raw key  356ms
     ✓ requires a reason before a request can be cancelled, then sends it trimmed  401ms
 Test Files  8 passed (8)
      Tests  57 passed (57)
   Duration  39.08s (transform 124.74s, setup 3.08s, import 149.33s, tests 5.95s, environment 13.22s)
```
