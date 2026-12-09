# Task 03 — Kéo độ rộng cột và nhớ theo người dùng

Status: done

## Outcome
Người dùng kéo mép tiêu đề hoặc bấm mũi tên trên tay kéo để đổi độ rộng cột; độ rộng được nhớ trên trình duyệt theo người dùng, áp cho mọi tủ.

## Scope
- In: D-07; hook `useColumnWidths`; `table-layout: fixed` với `colgroup`; độ rộng mặc định cố định theo cột; tay kéo chuột + phím; nhấp đúp về mặc định; bỏ qua localStorage hỏng; không ghi khi chưa có user.
- Out: ẩn/hiện, đổi thứ tự cột, độ rộng theo từng bản.

## Coverage
- CP-03

## Ownership
- Create: `frontend/src/plugins/sales/estimate/hooks/useColumnWidths.ts`, `frontend/src/plugins/sales/estimate/tests/bom-grid-resize.test.tsx`
- Modify: `frontend/src/plugins/sales/estimate/components/EstimateBomGrid.tsx`, `frontend/src/kernel/langs/vi/estimate.json`, `frontend/src/kernel/langs/en/estimate.json`
- Read: `frontend/src/kernel/core/components/ui/line-table-styles.ts`

## Steps
1. Hook: `DEFAULT_WIDTHS` cố định theo cột; đọc/ghi `estimate-grid-widths:<userId>`; kẹp 60–600; `JSON.parse` lỗi hoặc giá trị không phải số → mặc định; `userId` rỗng → không đọc/ghi → test thuần.
2. Bảng dùng `table-layout: fixed` và `colgroup` có độ rộng từ hook, bỏ `w-full min-w-[820px]` cũ, bảng rộng đúng tổng độ rộng cột (cuộn ngang nhờ khung cuộn sẵn có).
3. Tay kéo (`role="separator"`, `aria-orientation="vertical"`, `aria-valuenow`, `tabIndex=0`): pointer kéo; mũi tên trái/phải đổi 10px; nhấp đúp xoá độ rộng cột đó.
4. Khoá i18n `bom.resize.*`.

## Acceptance
- AC-05: kéo +40px từ mặc định đổi đúng cột và ghi localStorage; 5 và 9999 bị kẹp 60 và 600; mũi tên đổi 10px; chuỗi hỏng → mặc định, không ném lỗi; không user thì không ghi; nhấp đúp về mặc định.

## Dependencies
- task-02-column-filter.md

## Verification Plan
- Command: `docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-grid-resize.test.tsx`
- Named probe: `bom-grid-resize.test.tsx` — ca "kéo và lưu", "kẹp", "phím mũi tên", "localStorage hỏng", "không user không ghi", "nhấp đúp".
- Reachability: source (vitest trong container); tay kéo render trong mọi `th` của lưới. `table-layout: fixed` kiểm bằng class/style trên `table`; hiệu ứng thật trên màn hình kiểm ở GATE-DONE.
- Oracle: giá trị `col.style.width`, nội dung localStorage.
- Counterexample: bỏ nhánh kẹp thì ca 9999 phải đỏ.
- Artifacts: không có.

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-grid-resize.test.tsx
Exit: 0
Base: c627d8433e6be19f3edb6c95a6bd47893193c9af
Head: 3b30b1958a193f97c994cc53000a0da1427b86ca24f75869d597d3c75792b90e
```text
$ docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-grid-resize.test.tsx --reporter=verbose
 ✓ src/plugins/sales/estimate/tests/bom-grid-resize.test.tsx > readStoredWidths > drops corrupt storage and out-of-range values 16ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-resize.test.tsx > EstimateBomGrid column resize > lays the table out with fixed default widths 118ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-resize.test.tsx > EstimateBomGrid column resize > resizes the dragged column and remembers it for the user 312ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-resize.test.tsx > EstimateBomGrid column resize > keeps a width inside 60 to 600 px 85ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-resize.test.tsx > EstimateBomGrid column resize > resizes with the arrow keys when the handle has the focus 72ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-resize.test.tsx > EstimateBomGrid column resize > goes back to the default on a double click 72ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-resize.test.tsx > EstimateBomGrid column resize > starts from the widths stored for this user and ignores corrupt ones 40ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-resize.test.tsx > EstimateBomGrid column resize > ignores a right click and lets go of a drag left behind on unmount 42ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-resize.test.tsx > EstimateBomGrid column resize > keeps one <col> for every header cell in every permission combination 150ms
 ✓ src/plugins/sales/estimate/tests/bom-grid-resize.test.tsx > EstimateBomGrid column resize > stores nothing without a signed-in user 51ms
 Test Files  1 passed (1)
      Tests  10 passed (10)
```

Ghi chú: reviewer vòng 1 PASS_WITH_WARNINGS (1 Medium: chuột phải bắt đầu kéo, listener không gỡ khi unmount), đã sửa 1 vòng; vòng 2 PASS. Bỏ `w-full min-w-[820px]` (bảng rộng đúng tổng cột) và thêm `overflow-hidden` ở tiêu đề: cần nhìn ở GATE-DONE (bảng không trải đầy màn rộng; cột 60px có thể che một phần nút lọc). Chưa kiểm hiển thị thật; không chạy phép thử đảo trên mã thật; không hỗ trợ kéo bằng cảm ứng. src/plugins/sales: 348/348 pass; tsc, eslint, prettier sạch.
Receipt làm mới ở fixed-point Head sau khi task 08 hoàn thành (2026-12-09): lệnh được chạy lại nguyên văn trên Head hiện tại.
