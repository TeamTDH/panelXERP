# Task 01 — Không tạo trùng hoặc mất dòng quanh lúc lưu

Status: done

## Outcome
Lưu xong thì dòng đã tạo trên server không thể quay lại nháp bằng undo/redo, và dòng thêm trong lúc đang lưu vẫn còn.

## Scope
- In: `reset()` của lịch sử nháp; cách cấp id tạm cho dòng mới; nháp còn lại sau khi lưu vẫn nằm trong `localStorage`.
- In (thêm 2026-12-12, người dùng chọn A): màn Báo giá không mất biên lợi nhuận đã gõ khi Lưu thất bại.
- Out: khoá phím/nút khi đang lưu; sửa ô của dòng mới trong lúc đang lưu.

## Coverage
- CP-01

## Ownership
- Modify: `frontend/src/plugins/sales/estimate/hooks/useDraftHistory.ts`
- Modify: `frontend/src/plugins/sales/estimate/components/EstimateCodeCell.tsx`
- Modify: `frontend/src/plugins/sales/estimate/tests/draft-history.test.ts`, `tests/bom-code-cell.test.tsx`, `tests/draft-persistence.test.tsx`
- Modify: `frontend/src/plugins/sales/quotation/components/QuotationPricingEditor.tsx`, `components/QuotationDetailPage.tsx`, `tests/quotation-margin-history.test.tsx` (trong `sales/quotation`)
- Read: `hooks/useDraftPersistence.ts`, `components/EstimateTabBar.tsx`, `components/BomSaveBar.tsx`, `components/PricingSaveBar.tsx`, `hooks/useEstimateEditor.ts`

## Steps
1. Thêm test hook: gửi nháp có `new:-1:*`, `undo`, `reset(sent)`, `redo` → không còn khoá `new:-1:`. Chạy, thấy đỏ.
2. Trong `reset()`: xác định dòng mới đã tạo từ `sent` (khoá `new:<id>:panelId` mà `owns` nhận), không phụ thuộc `present`; xoá `new:<id>:*` ở `past`, `present`, `future`. Giữ nguyên quy tắc hiện có cho khoá không phải dòng mới.
3. Thêm test ghép `useDraftHistory` + `EstimateCodeCell`: chọn vật tư A, giữ `sent`, undo, chọn B, `reset(sent)` → B còn. Chạy, thấy đỏ trên bản hiện tại.
4. Cấp id tạm bằng bộ đếm cấp module, bắt đầu từ `-Date.now()` và giảm dần, nên không trùng giữa các lần tải trang (kể cả nháp đang chờ Khôi phục); thứ tự của `newLineIds` không đổi. Thêm ca: nháp lưu có một dòng mới, chưa Khôi phục, thêm dòng khác, Khôi phục → đủ hai dòng.
5. Các assert id cố định trong `bom-code-cell.test.tsx` (ví dụ `["-5","-6"]`, `new:-2:*`) đổi thành "các id khác nhau và nhỏ hơn id đang có". Đây không phải làm yếu test.
6. Test trong `draft-persistence.test.tsx`: trong lúc lưu, sửa một ô đã gửi của dòng đã lưu và thêm một dòng (`sent` không chứa dòng mới); lưu xong thì `localStorage` vẫn giữ cả hai. Sửa `reset()` để khi không xoá khoá nào vẫn trả `present` mới, cho nháp được ghi lại.
7. Báo giá: test editor với Lưu thất bại trước khi kịp thấy `saving`, rồi dữ liệu đọc lại → số đã gõ còn nguyên. Chạy, thấy đỏ. Sửa: trang cha truyền lỗi xuống qua `onError` của `onSave`. Test cũ phải chờ màn hình cập nhật rồi mới assert.

## Acceptance
- AC-01, AC-02, AC-06, AC-07 (xem plan).

## Dependencies
- none

## Verification Plan
- Command: `docker exec panelx-frontend npx vitest run src/plugins/sales/estimate src/plugins/sales/quotation`
- Named probe: ca mới trong `draft-history.test.ts`, `bom-code-cell.test.tsx`, `draft-persistence.test.tsx`
- Reachability: container `panelx-frontend` đang chạy
- Oracle: mọi test xanh, số test > 0
- Counterexample: code hiện tại phải làm ca ở bước 1, 3, 4 và 6 đỏ
- Artifacts: ephemeral

## Failure Protocol
Dừng; không mở rộng phạm vi, không đổi Command hay làm yếu test; ghi kỳ vọng so với thực tế; sau 3 vòng thất bại thì hỏi người dùng.

## Receipt

Verification: PASS
Command: docker exec panelx-frontend npx vitest run src/plugins/sales/estimate src/plugins/sales/quotation
Exit: 0
Base: 0439e081a83720bbc3eee6096231239222c8e368
Head: 5a29dc0ca6f6d73285b7c3490242c19247c48fb33a0238f1a7b09ce95819a9d7
```text
$ docker exec panelx-frontend npx vitest run src/plugins/sales/estimate src/plugins/sales/quotation
 RUN  v4.1.10 /app
 ✓ src/plugins/sales/estimate/tests/bom-save-bar.test.tsx (41 tests) 5439ms
 ✓ src/plugins/sales/quotation/tests/quotation-margin-history.test.tsx (10 tests) 4054ms
 ✓ src/plugins/sales/estimate/tests/bom-code-cell.test.tsx (14 tests) 3033ms
 ✓ src/plugins/sales/estimate/tests/bom-identity-edit.test.tsx (11 tests) 2627ms
 ✓ src/plugins/sales/estimate/tests/unit-cost-grid.test.tsx (17 tests) 1426ms
 ✓ src/plugins/sales/estimate/tests/draft-persistence.test.tsx (14 tests) 167ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts (22 tests) 278ms
 Test Files  45 passed (45)
      Tests  529 passed (529)
```
