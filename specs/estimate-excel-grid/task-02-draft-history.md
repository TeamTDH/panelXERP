# Task 02 — Nháp duy nhất có undo/redo

Status: done

## Outcome
`Drafts` hiện có trở thành cấu trúc nháp duy nhất của màn Dự toán, có lịch sử lùi/tiến, nuôi tổng tiền, cột Thiếu và cờ chưa lưu; nháp có thêm Ghi chú và dòng mới.

## Scope
- In: mở rộng `DraftField` (thêm `note` của dòng BOM, và dòng mới với id tạm âm); hook `useDraftHistory` bọc `setDrafts` với `set`, `setMany` (một bước lịch sử), `undo`, `redo`, `reset`; cờ `dirty`; giới hạn độ dài lịch sử.
- Out: nối vào lưới (task 03/04), gọi API (task 05).

## Coverage
- CP-02

## Ownership
- Create: `frontend/src/plugins/sales/estimate/hooks/useDraftHistory.ts`, `frontend/src/plugins/sales/estimate/tests/draft-history.test.ts`
- Modify: `frontend/src/plugins/sales/estimate/utils/estimate-drafts.ts`, `frontend/src/plugins/sales/estimate/hooks/useEstimateEditor.ts`
- Read: `frontend/src/plugins/sales/estimate/components/EstimateEditor.tsx`

## Steps
1. `DraftField` thêm `note`; `panelFigures` đọc thêm nháp dòng mới (số lượng) để tổng nhận cả dòng mới.
2. `useDraftHistory`: `setMany` gộp một lần dán thành một bước; `undo`/`redo`; sửa mới sau undo xoá nhánh redo; `reset` chỉ chạy khi bản đã gửi khớp bản nháp hiện tại.
3. `useEstimateEditor` dùng `useDraftHistory` thay `useState<Drafts>`; `commit` hiện có cho số lượng tủ và dòng chi phí giữ nguyên hành vi; `unsaved` vẫn gồm `drafts` + `busy` cộng thêm `dirty`.
4. Test đơn vị: undo một lần trả đúng 20 ô vừa dán; redo; nhánh redo bị xoá; `reset` không chạy khi nháp đã đổi sau lúc gửi; `panelFigures` đổi sau `setMany`.

## Acceptance
- AC-06: dán 20 ô rồi undo một lần trả lại đúng 20 ô; tổng và số cần theo nháp đổi theo từng bước.

## Dependencies
- none

## Verification Plan
- Command: `docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/draft-history.test.ts` (trong container `panelx-frontend`, workdir `/app`; host không có dependency; người dùng chốt cách chạy trong container 2026-12-08)
- Named probe: "undo reverts a multi-cell set in one step", "reset only when sent snapshot matches", "panelFigures follows draft rows"
- Reachability: vitest jsdom theo `frontend/vitest.config.ts`
- Oracle: pass; ba tên probe trên có mặt; không có `skip`/`todo`
- Counterexample: nếu `setMany` tạo nhiều bước lịch sử thì test undo-một-lần phải đỏ
- Artifacts: không

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/draft-history.test.ts
Exit: 0
Base: 5756a9e76920abd7b6ced7e368d1d06fa4d0db0d
Head: 74b6e234900353c5bc17464eac2998bdb120d7901a77fec5ca2b05c4475e7470
```text
$ docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/draft-history.test.ts
 RUN  v4.1.10 /app
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts (7 tests) 60ms
 Test Files  1 passed (1)
      Tests  7 passed (7)
   Start at  14:02:20
   Duration  2.02s (transform 717ms, setup 327ms, import 639ms, tests 60ms, environment 761ms)
```
