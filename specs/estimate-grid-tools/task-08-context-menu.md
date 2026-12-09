# Task 08 — Menu chuột phải trên lưới

Status: done

## Outcome
Nhấp chuột phải vào ô mở menu: Copy, Điền xuống, Tô màu (6 màu + Bỏ màu), Xoá dòng. Mỗi mục dùng đúng luồng và khoá đã có; thao tác được bằng bàn phím.

## Scope
- In: D-09; `EstimateCellMenu`; hàm chung `requestRemove(line)` cho nút xoá và menu; mở bằng `contextmenu` và Shift+F10/phím Menu; trả focus về ô khi đóng.
- Out: Dán, Chèn dòng, menu ở bảng gộp.

## Coverage
- CP-08

## Ownership
- Create: `frontend/src/plugins/sales/estimate/components/EstimateCellMenu.tsx`, `frontend/src/plugins/sales/estimate/tests/bom-context-menu.test.tsx`
- Modify: `frontend/src/plugins/sales/estimate/components/EstimateBomGrid.tsx`, `frontend/src/kernel/langs/vi/estimate.json`, `frontend/src/kernel/langs/en/estimate.json`
- Read: `frontend/src/plugins/sales/estimate/utils/grid-clipboard.ts`, `frontend/src/plugins/sales/estimate/utils/cell-colors.ts`

## Steps
1. Rút `requestRemove(line)` có guard `lockedByDraft` và bỏ qua dòng `isNew`, dùng cho nút xoá hiện có → test xoá cũ vẫn xanh.
2. `EstimateCellMenu`: `role="menu"`, mũi tên, Escape; mục khoá dùng `aria-disabled` + `aria-describedby` lý do; `disabled` tính lại theo state mới nhất lúc bấm.
3. Lưới: `onContextMenu` chặn menu mặc định chỉ trên ô lưới, chọn ô bấm nếu chưa nằm trong vùng chọn.
4. Nối Copy → luồng copy (bỏ cột giá khi không có quyền); Điền xuống → điền loạt (mờ khi tủ đang lọc); Tô màu → hook task 06 (mờ cho dòng nháp); Xoá dòng → `requestRemove`.
5. Khoá i18n `bom.menu.*`.

## Acceptance
- AC-12: chuột phải mở menu đủ 4 mục; Copy ra đúng TSV; Điền xuống đổi nháp như điền loạt; Tô màu gọi route; Xoá dòng bị khoá khi có nháp, kể cả khi nháp phát sinh sau lúc menu mở; dòng `new:*` không gọi API xoá; Escape đóng và focus về ô; mục khoá đọc được lý do.

## Dependencies
- task-07-cell-colors-ui.md

## Verification Plan
- Command: `docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-context-menu.test.tsx src/plugins/sales/estimate/tests/estimate-editor.test.tsx`
- Named probe: `bom-context-menu.test.tsx` — ca "mở menu", "copy", "điền xuống", "tô màu", "xoá khoá khi nháp", "nháp phát sinh sau khi mở", "dòng mới không gọi API", "mờ khi lọc", "Escape trả focus"; `estimate-editor.test.tsx` — hồi quy luồng xoá.
- Reachability: source (vitest trong container); menu mở từ `onContextMenu` của ô trong `EstimateBomGrid`.
- Oracle: nội dung clipboard giả, `present` của nháp, lời gọi route, `aria-disabled` từng mục.
- Counterexample: nếu menu gọi thẳng `setLineToRemove` thì ca "xoá khoá khi nháp" phải đỏ.
- Artifacts: không có.

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-context-menu.test.tsx src/plugins/sales/estimate/tests/estimate-editor.test.tsx
Exit: 0
Base: c627d8433e6be19f3edb6c95a6bd47893193c9af
Head: 3b30b1958a193f97c994cc53000a0da1427b86ca24f75869d597d3c75792b90e
```text
$ docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-context-menu.test.tsx src/plugins/sales/estimate/tests/estimate-editor.test.tsx --reporter=verbose
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > opens on a right click with copy, fill down, colors and delete 444ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > copies the selected block as tab-separated text and closes 147ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > fills the selected rows down from the top one in one undo step 124ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > colors the selected cell through the color request 112ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > opens the delete confirmation for the line under the cursor 85ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > keeps delete locked while a draft exists, also when it appears after the menu opened 109ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > does not delete a line that is not saved yet 86ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > turns fill down off for one row and while a filter hides rows 127ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > opens from the keyboard, moves with the arrows and returns the focus on Escape 76ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > opens nothing for a reader who cannot edit 13ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > deletes the line under the cursor, not the first line of the selection 89ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > gives the focus back to the cell after a choice 75ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > keeps a refused item open and does nothing for it 43ms
 ✓ src/plugins/sales/estimate/tests/bom-context-menu.test.tsx > context menu > keeps the menu inside the window when it opens low 36ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > estimate editor totals > shows the totals the server stored for the fixture 334ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > estimate editor totals > follows a quantity as it is typed, and saves it with the grid's Save 423ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > estimate editor totals > does not send an entry the server would refuse, and puts the saved value back 125ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > deleting lines > asks before removing a BOM line, then removes exactly that line 138ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > deleting lines > leaves the line alone when the removal is cancelled 176ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > submit gating > offers no submit button without estimate:submit 100ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > submit gating > disables submit while a panel has no BOM line 102ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > submit gating > disables submit while an entry is typed and not saved 167ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > submit gating > asks for confirmation, then submits the estimate once 246ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > who may write > lets the director edit and submit a draft 99ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > who may write > shows a draft read-only to an administrator holding every estimate permission 67ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > who may write > gives a draft row no unit cost input, only the stored figure 66ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > who may write > lets the engineering lead edit and submit someone else's draft 94ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > who may write > shows an engineer who is not the assigned one a read-only draft 49ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > who may write > stops editing once the request is quoted or closed 59ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > who may write > shows a draft's cost lines to the director without an edit control 110ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > read-only revisions > shows a submitted revision without a single input or edit control 92ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > read-only revisions > offers no revision once the request is quoted 62ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > read-only revisions > treats a draft as read-only for a reader without estimate:update 48ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > read-only revisions > shows an older revision for viewing only, with no revise or submit 58ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > without prices > shows the assigned engineer the panels and quantities with no money 96ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > without prices > keeps the engineering lead writing without any price 76ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > without prices > shows a submitted revision to an engineer with no money 60ms
 Test Files  2 passed (2)
      Tests  37 passed (37)
```

Ghi chú: reviewer vòng 1 FAIL (High: menu mở thấp bị tràn khỏi màn hình; Medium: test không chạm guard của requestRemove vì mục khoá không bao giờ gọi hành động), đã sửa 1 vòng (kẹp vị trí theo cửa sổ; mục khoá vẫn gọi hành động tự giữ guard và menu không đóng; thêm ca xoá đúng dòng dưới con trỏ, trả focus sau khi chọn, mục khoá giữ menu mở; Tab trả focus; chuột giữa không đổi vùng chọn); vòng 2 PASS. Menu mở bằng chuột phải và Shift+F10/phím Menu; không có mục Dán và Chèn dòng (ngoài phạm vi). Chưa kiểm giao diện thật; không chạy phép thử đảo trên mã thật. Low còn lại: test kẹp viewport chưa khôi phục innerHeight/innerWidth; chưa có test riêng cho Tab trả focus và chuột giữa.
Receipt làm mới ở fixed-point Head sau khi task 08 hoàn thành (2026-12-09): lệnh được chạy lại nguyên văn trên Head hiện tại.
