# Task 02 — Mô hình nháp: dấu xoá, bỏ dòng mới, số lượng tủ

Status: done

## Outcome
Nháp giữ được dấu xoá dòng đã lưu (`del:<id>`), bỏ được một dòng chưa lưu bằng một bước undo, số lượng tủ nằm trong nháp mà không bị lưu theo ô, và `reset` sau Lưu xoá từng khoá còn bằng giá trị đã gửi; tổng tiền bỏ qua dòng bị đánh dấu xoá.

## Scope
- In: D-03, D-04 (phần tổng tiền), D-06 (phần hook); `removeMany` và `reset` theo từng khoá trong `useDraftHistory`; hàm trợ giúp khoá xoá; `panelFigures` bỏ dòng xoá; `commit` kiểu `panel` trả sớm trước nhánh bỏ nháp sai.
- Out: giao diện (task 04, 05); nút Lưu (task 03); cột Thiếu và `requiredByItem` (task 05, vì nằm trong `EstimateBomGrid.tsx`).

## Coverage
- CP-02

## Ownership
- Modify: `frontend/src/plugins/sales/estimate/utils/estimate-drafts.ts`, `frontend/src/plugins/sales/estimate/hooks/useDraftHistory.ts`, `frontend/src/plugins/sales/estimate/hooks/useEstimateEditor.ts`, `frontend/src/plugins/sales/estimate/tests/draft-history.test.ts`, `frontend/src/plugins/sales/estimate/tests/estimate-totals.test.ts`
- Read: `frontend/src/plugins/sales/estimate/utils/estimate-totals.ts`

## Steps
1. Test đỏ: `setMany` rồi `removeMany` rồi `undo` trả lại đúng khoá đã bỏ; `redo` bỏ lại; `reset(sent, owns)` với nháp gõ thêm trong lúc gửi chỉ xoá các khoá còn bằng giá trị đã gửi và giữ khoá đã đổi.
2. `useDraftHistory.removeMany(keys)`: một bước lịch sử xoá nhiều khoá, không gộp với gõ ô (`lastKey` bị xoá như `push` hiện có).
3. `useDraftHistory.reset`: xoá từng khoá do mình sở hữu mà giá trị hiện tại bằng giá trị đã gửi; viết lại test nguyên khối hiện có ở `draft-history.test.ts` cho đúng hành vi mới, không nới oracle.
4. `estimate-drafts.ts`: `deleteKey(lineId)` = `del:<id>`, `deletedLineIds(drafts)`; `panelFigures` bỏ dòng có dấu xoá.
5. `useEstimateEditor.commit`: kiểu `panel` trả sớm **trước** nhánh `drop` của giá trị sai hoặc bằng giá trị lưu (không gọi `updatePanel`); lộ `removeDrafts`.
6. Test tổng: một dòng đánh dấu xoá không vào `computePanelTotals`.

## Acceptance
- AC-04: đánh dấu và bỏ dòng mới đều là một bước undo; tổng tủ và tổng bản không tính dòng xoá; gõ và rời ô số lượng tủ không gọi `updatePanel` và giữ nháp sai; `reset` chỉ xoá khoá còn bằng giá trị đã gửi.

## Dependencies
- none

## Verification Plan
- Command: `docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/draft-history.test.ts src/plugins/sales/estimate/tests/estimate-totals.test.ts`
- Named probe: `draft-history.test.ts` — ca "removeMany một bước undo/redo", "reset giữ khoá gõ thêm lúc đang gửi", "commit tủ giữ nháp sai"; `estimate-totals.test.ts` — ca "dòng xoá không vào tổng".
- Reachability: source (vitest trong container `panelx-frontend`); `removeMany` và `deletedLineIds` được task 03 và 05 dùng.
- Oracle: `present` của nháp trước và sau undo/redo; số tổng.
- Counterexample: nếu `removeMany` ghi hai bước thì ca undo phải đỏ; nếu `reset` vẫn tất cả hoặc không thì ca "giữ khoá gõ thêm" phải đỏ.
- Artifacts: không có.

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/draft-history.test.ts src/plugins/sales/estimate/tests/estimate-totals.test.ts
Exit: 0
Base: d1dd6c36ed34ce634661f243a5ad0ccfadaf7c5f
Head: 8911d0d101cea391132e87bab802c348d8164d8d3c334d0ce4c5ef3ecf74fe92
```text
$ docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/draft-history.test.ts src/plugins/sales/estimate/tests/estimate-totals.test.ts --reporter=verbose
 ✓ src/plugins/sales/estimate/tests/estimate-totals.test.ts > estimate display totals > equal the server's figures for the two-panel fixture 19ms
 ✓ src/plugins/sales/estimate/tests/estimate-totals.test.ts > estimate display totals > round half-up where a binary float would round down 1ms
 ✓ src/plugins/sales/estimate/tests/estimate-totals.test.ts > estimate display totals > read half-typed or blank entries as zero rather than throwing 2ms
 ✓ src/plugins/sales/estimate/tests/estimate-totals.test.ts > estimate display totals > multiply the cost lines by the panel quantity too 1ms
 ✓ src/plugins/sales/estimate/tests/estimate-totals.test.ts > a line marked for deletion > does not count towards the panel or the revision total 1ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useDraftHistory > undo reverts a multi-cell set in one step 27ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useDraftHistory > typing into one cell is one undo step 4ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useDraftHistory > reset ignores entries the save did not carry 3ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useDraftHistory > reset clears each key still equal to what was sent and keeps the rest 3ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useDraftHistory > reset leaves no trail to undo back over what was saved 5ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useDraftHistory > reset keeps the redo trail of what was not saved and drops the saved keys from it 3ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useDraftHistory > reset drops what is left of a new line the save created 2ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useDraftHistory > reset clears everything when nothing changed after the send 2ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useDraftHistory > discard is not an undo step 2ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useDraftHistory edge cases > does not bring a saved value back through undo 2ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useDraftHistory edge cases > makes no step for the same value and keeps at most 100 19ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useDraftHistory edge cases > ignores undo and redo with nothing to step to 2ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > removeMany and deletion marks > removes keys and sets entries in the same undo step 1ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > removeMany and deletion marks > removes several keys as one undo step and redo removes them again 1ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > removeMany and deletion marks > does not merge a removal into the typing that came before it 1ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > removeMany and deletion marks > marks lines for deletion with one key each 0ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > panelFigures > panelFigures follows draft rows 3ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > panelFigures > leaves a line marked for deletion out of the figures 1ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useEstimateEditor panel quantity > keeps a typed panel quantity after the field is left, even a wrong one, and never saves it by itself 19ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts > useEstimateEditor panel quantity > removes drafts through removeDrafts 4ms
 Test Files  2 passed (2)
      Tests  25 passed (25)
```

Ghi chú: reviewer vòng 1 PASS_WITH_WARNINGS (Medium: test reset xanh dù bỏ compact), đã sửa; vòng 2 PASS. Low còn mở: chưa có ca khoá hướng duyệt nearestFirst của compact bằng chuỗi từ hai trạng thái phân biệt trở lên; nhánh reset rỗng trả EMPTY bỏ cả lịch sử còn nhánh không rỗng giữ lịch sử (theo thiết kế). Lưu ý trạng thái trung gian: từ task này số lượng tủ gõ ở màn Dự toán chỉ nằm trong nháp, chưa có đường lưu cho tới khi xong task 03 và 04, nên packet không được phát hành giữa chừng. Test file .ts dùng createElement với ép kiểu Loose cho provider (đuôi .ts do Verification Plan cố định). Chưa kiểm giao diện thật; không chạy phép thử đảo trên mã thật. src/plugins/sales: 403 test pass; tsc, eslint, prettier sạch.
