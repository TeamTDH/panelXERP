# Task 06 — Service và hook màu ở client

Status: done

## Outcome
Client gọi được route màu, chỉ patch cache `cellColors` của dòng khi thành công và không refetch đè nháp; thất bại giữ màu cũ.

## Scope
- In: D-03; bảng khoá màu → class; `saveCellColors` trong service và hook.
- Out: giao diện chọn màu (task 07).

## Coverage
- CP-06

## Ownership
- Create: `frontend/src/plugins/sales/estimate/utils/cell-colors.ts`, `frontend/src/plugins/sales/estimate/tests/bom-cell-color-state.test.tsx`
- Modify: `frontend/src/plugins/sales/estimate/hooks/api/useEstimate.ts`, `frontend/src/plugins/sales/estimate/services/estimate.service.ts`, `frontend/src/plugins/sales/estimate/constants.ts` (một dòng route `cellColors`, cần cho service)
- Read: `frontend/src/plugins/sales/estimate/types.ts`, `frontend/src/plugins/sales/estimate/components/BomSaveBar.tsx`

## Steps
1. `cell-colors.ts`: 6 khoá → class nền có nhãn chữ cho a11y; hàm gộp thay đổi vào `cellColors` → test thuần.
2. `saveCellColors` trong service gọi `PATCH :id/bom-lines/colors`.
3. Hook dùng `setQueryData` patch đúng dòng khi thành công; không `invalidateQueries` revision; lỗi giữ cache cũ và trả lỗi cho UI.

## Acceptance
- AC-10: sau thành công, cache có màu mới và `present` của nháp không đổi, không có lời gọi refetch revision; sau lỗi, màu cũ còn.

## Dependencies
- task-05-cell-colors-api.md

## Verification Plan
- Command: `docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-cell-color-state.test.tsx`
- Named probe: `bom-cell-color-state.test.tsx` — ca "patch cache, giữ nháp", "không refetch", "lỗi giữ màu cũ".
- Reachability: source (vitest trong container); hook export từ `useEstimate.ts` và được task 07 dùng.
- Oracle: dữ liệu cache, số lần gọi API revision, `present` của nháp.
- Counterexample: nếu hook gọi `invalidateQueries` revision thì ca "không refetch" phải đỏ.
- Artifacts: không có.

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-cell-color-state.test.tsx
Exit: 0
Base: c627d8433e6be19f3edb6c95a6bd47893193c9af
Head: 3b30b1958a193f97c994cc53000a0da1427b86ca24f75869d597d3c75792b90e
```text
$ docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/bom-cell-color-state.test.tsx --reporter=verbose
 ✓ src/plugins/sales/estimate/tests/bom-cell-color-state.test.tsx > cell color palette > names a class and a label for every color 18ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color-state.test.tsx > patchCellColors > copies only the colors of the lines the cache already has 1ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color-state.test.tsx > useEstimateEdits.saveCellColors > patches the colors in the cache and nothing else, and refetches nothing 34ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color-state.test.tsx > useEstimateEdits.saveCellColors > keeps the old color when the server refuses 12ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color-state.test.tsx > useEstimateEdits.saveCellColors > patches the revision the page shows when it is not the latest 4ms
 ✓ src/plugins/sales/estimate/tests/bom-cell-color-state.test.tsx > useEstimateEdits.saveCellColors > clears the colors of a line the answer carries none for 4ms
 Test Files  1 passed (1)
      Tests  6 passed (6)
```

Ghi chú: reviewer vòng 1 PASS_WITH_WARNINGS (Medium: ca lỗi chưa kiểm toast; Low: revisionKey, cellColors thiếu) đã sửa; vòng 2 PASS. Ca toast chỉ chứng minh lỗi không bị nuốt (một toast lỗi), không chứng minh câu chữ riêng của estimate vì lỗi dự phòng systemError cũng tạo toast. Ownership thêm constants.ts (một dòng route cellColors). Nhãn màu là khoá bom.color.* do task 07 thêm vào json. src/plugins/sales: 359/359 pass trước vòng sửa test; tsc, eslint, prettier sạch. Không chạy phép thử đảo trên mã thật.
Receipt làm mới ở fixed-point Head sau khi task 08 hoàn thành (2026-12-09): lệnh được chạy lại nguyên văn trên Head hiện tại.
