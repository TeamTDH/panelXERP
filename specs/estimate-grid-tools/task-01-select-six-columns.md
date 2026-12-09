# Task 01 — Chọn ô trải cả 6 cột của lưới

Status: done

## Outcome
Vùng chọn của lưới trải qua `itemCode,itemName,itemBrand,itemUnit,quantity,note`. Copy lấy được cả 6 cột; dán và điền loạt bỏ qua ô định danh và báo số ô bị bỏ.

## Scope
- In: D-10; ánh xạ chỉ số cột → tên cột; ô định danh nhận `tdProps` chọn/kéo; copy 6 cột; dán/điền bỏ qua ô định danh kèm báo cáo.
- Out: sửa nội dung ô định danh (packet B); cột tồn kho/giá chọn được.

## Coverage
- CP-01

## Ownership
- Modify: `frontend/src/plugins/sales/estimate/components/EstimateBomGrid.tsx`, `frontend/src/plugins/sales/estimate/utils/grid-clipboard.ts`, `frontend/src/plugins/sales/estimate/tests/bom-grid-select.test.tsx`, `frontend/src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx`, `frontend/src/kernel/langs/vi/estimate.json`, `frontend/src/kernel/langs/en/estimate.json`
- Read: `frontend/src/plugins/sales/estimate/hooks/useDraftHistory.ts`

## Steps
1. Đọc `EDIT_COLUMNS` (dòng 67) và mọi chỗ dùng chỉ số cột (`bounds`, `valueAt`, `inputs`, `badCells`) rồi viết bảng cột đủ 6 mục có cờ `editable` → test chọn cũ đỏ vì chỉ số đổi.
2. Gắn `tdProps` chọn/kéo cho 4 td định danh; di chuyển phím qua 6 cột.
3. `onCopy` trả văn bản 6 cột; `fillSelection` và `onPaste` bỏ ô định danh, đếm số ô bỏ và đưa vào báo cáo dán (khoá `bom.paste.skippedIdentity`).
4. Cập nhật test cũ sang chỉ số mới, không nới oracle.

## Acceptance
- AC-01: chọn từ cột Mã đến Ghi chú rồi Ctrl+C ra đủ 6 giá trị mỗi hàng; dán 6 cột chỉ đổi Số lượng và Ghi chú, báo bỏ đúng số ô định danh; điền loạt không đổi ô định danh.

## Dependencies
- none

## Verification Plan
- Command: `docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-grid-select.test.tsx src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx`
- Named probe: `bom-grid-select.test.tsx` — ca "moves with Tab and arrows" (đi qua đủ 6 cột) và "selects the identity columns with the keyboard and the mouse"; `bom-grid-paste.test.tsx` — ca "copies all six columns of a block", "skips identity cells on paste and says how many", "does not fill identity cells with Ctrl+Enter".
- Reachability: source (vitest trong container `panelx-frontend`, workdir `/app`); td định danh render trong mọi hàng.
- Oracle: văn bản clipboard; `present` của nháp; nội dung báo cáo dán.
- Counterexample: nếu dán ghi vào cột định danh thì ca "bỏ ô định danh" phải đỏ.
- Artifacts: không có.

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-grid-select.test.tsx src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx
Exit: 0
Base: c627d8433e6be19f3edb6c95a6bd47893193c9af
Head: 3b30b1958a193f97c994cc53000a0da1427b86ca24f75869d597d3c75792b90e
```text
$ docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-grid-select.test.tsx src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx --reporter=verbose
 ✓ src/plugins/sales/estimate/tests/bom-grid-select.test.tsx > EstimateBomGrid cell selection > moves with Tab and arrows 343ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > pastes a TSV block 203ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > reads Vietnamese numbers 73ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-select.test.tsx > EstimateBomGrid cell selection > selects the identity columns with the keyboard and the mouse 120ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-select.test.tsx > EstimateBomGrid cell selection > extends selection with Shift+arrow 83ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > refuses bad numbers per cell 255ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > keeps quoted multi-line note 75ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-select.test.tsx > EstimateBomGrid cell selection > selects a dragged block and a shift-clicked block 93ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-select.test.tsx > EstimateBomGrid cell selection > note edit stays in draft 62ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-select.test.tsx > EstimateBomGrid cell selection > shortage follows draft quantity 71ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-select.test.tsx > EstimateBomGrid cell selection > lists unsaved new lines and counts them 49ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > ignores trailing empty row 74ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > reports skipped rows 71ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > fills selection with one value 99ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > copies the whole block after moving with the keyboard 77ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > copies a single cell whole, and only a part of its text natively 68ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > leaves a paste into the unit cost field to that field 46ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > fills a three-decimal quantity without reading it as thousands 79ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > reports rows over the paste limit and leaves a note paste to the browser 59ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > copy omits price columns without permission 52ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > copies all six columns of a block 76ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > skips identity cells on paste and says how many 93ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx > EstimateBomGrid clipboard > does not fill identity cells with Ctrl+Enter 67ms
 Test Files  2 passed (2)
      Tests  23 passed (23)
```

Ghi chú: reviewer vòng 2 (code-auditor) trả PASS; vòng 1 PASS_WITH_WARNINGS đã sửa (siết assert noteOf/stepCalls). Phép thử đảo (bỏ nhánh bỏ-qua ô định danh) chỉ được đọc-code, không chạy trên file thật. Chưa kiểm trên giao diện thật. tsc, eslint, prettier sạch; thư mục estimate 135/135 pass.
Receipt làm mới ở fixed-point Head sau khi task 08 hoàn thành (2026-12-09): lệnh được chạy lại nguyên văn trên Head hiện tại.
