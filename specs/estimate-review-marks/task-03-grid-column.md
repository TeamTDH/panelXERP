# Task 03 — Cột "Đã rà" trên lưới BOM

Status: done

## Outcome
Người xem thấy ai rà và lúc nào; người được ghi tick/bỏ tick ngay trên dòng.

## Scope
- In: cột đứng đầu lưới (user đổi 2026-12-12 sau khi xem UI: ở cuối lưới phải cuộn ngang mới thấy), luôn hiện trong lưới BOM (kể cả bản chỉ đọc và chế độ nhập giá); checkbox có `aria-label`; tên và giờ cạnh checkbox; `canReview` = `estimate:update`, bản mới nhất, draft hoặc submitted, người được ghi, yêu cầu `estimating`/`estimated`; khoá khi `editor.dirty` như nút xác nhận dòng AI; dòng mới chưa lưu không có checkbox; 409 thì `onError` của mutation invalidate query detail để lấy `updatedAt` mới; lưới chỉ đọc mutation mới khi `canReview` (mặc định `false`, test cũ dùng `edits` giả không có nó); 3 field mới trong `types.ts` là optional; i18n vi/en.
- Out: bảng phẳng, đếm, lọc.

## Coverage
- CP-03

## Ownership
- Create: `frontend/src/plugins/sales/estimate/tests/bom-line-review.test.tsx`
- Modify (dưới `frontend/src/plugins/sales/estimate/`): `tests/bom-grid-resize.test.tsx` (số cột cơ sở 6 → 7 vì thêm cột, không nới assert nào khác), `components/EstimateBomGrid.tsx`, `components/EstimateEditor.tsx`, `components/EstimateDetailPage.tsx`, `hooks/api/useEstimate.ts`, `services/estimate.service.ts`, `constants.ts`, `types.ts`; và `frontend/src/kernel/langs/{vi,en}/estimate.json`
- Read: `utils/estimate-writer.ts`

## Steps
1. Viết test: hiện tên và giờ; tick gọi API kèm `baseUpdatedAt`; submitted vẫn tick được; người không được ghi thấy checkbox khoá; dirty thì khoá; 409 thì tải lại dự toán → đỏ.
2. Types, route, service, mutation.
3. `canReview` từ `EstimateDetailPage` xuống lưới; thêm cột, chỉnh `colSpan`; không đưa cột vào điều hướng ô (`GRID_COLUMNS`) → xanh.
4. `docker compose restart backend frontend`, đợi log backend báo đã chạy, rồi đi thử UI thật: kỹ sư tick, trưởng phòng thấy, sửa số lượng thì dấu mất, gửi dự toán rồi vẫn tick được.

## Acceptance
- AC-05 như `plan.md`.

## Dependencies
- task-01-review-api.md
- task-02-mark-lifecycle.md

## Verification Plan
- Command: `docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-line-review.test.tsx && docker exec panelx-frontend npx vitest run src/plugins/sales/estimate && docker exec panelx-frontend npx tsc --noEmit`
- Named probe: `bom-line-review.test.tsx`, `estimate-i18n-keys.test.ts`
- Reachability: container `panelx-frontend`; UI thật tại máy dev
- Oracle: test pass, số test > 0, tsc sạch; đi thử UI đúng 4 bước ở Step 4
- Counterexample: cột chỉ hiện khi `editable` → test bản submitted phải fail
- Artifacts: ephemeral

## Failure Protocol
Fail thì dừng; không nới phạm vi, không đổi Command, không làm yếu test; ghi observed và expected; sửa đúng nguyên nhân; sau 3 lần thì hỏi user.

## Receipt
Verification: PASS
Command: docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-line-review.test.tsx && docker exec panelx-frontend npx vitest run src/plugins/sales/estimate && docker exec panelx-frontend npx tsc --noEmit
Exit: 0
Base: ef312545998e22c6a096d3dc866b1baef8d80a3e
Head: bfb5b85a3f3bf74319839ed504483d476aa1917dfd46ec19717e1051d0fc89be

```
Test Files  1 passed (1)
     Tests  6 passed (6)
Test Files  34 passed (34)
     Tests  390 passed (390)
TSC-OK
```

Đi thử UI thật (container đã restart, đối chiếu Postgres):
- `engineer_a` tick 2 dòng của DT_2026_0008: lưu đúng tên và giờ, `updated_at` không đổi; `eng_lead` nhìn thấy.
- Gõ số lượng chưa lưu: các ô tick bị khoá. Lưu 7: dấu của dòng đó mất, dòng kia còn. Đã trả về 4.
- `eng_lead` tick trên trang cũ: bị từ chối, hiện toast, trang tự tải lại; tick lần hai thành công.
- DT_2026_0009 (đã gửi): tick được, `updated_at` không đổi.
- Sau khi user yêu cầu dời cột lên đầu lưới: chạy lại Command, restart frontend, `eng_lead` mở DT_2026_0008: cột "Đã rà" đứng đầu, thấy được mà không cần cuộn ngang (khung nhìn 1440px).
Trước khi sửa code, 6 test mới đều fail. Review: tự review diff, không phải review độc lập.
