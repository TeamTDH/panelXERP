# Task 04 — Ô số lượng tủ đi qua nháp

Status: done

## Outcome
Gõ số lượng tủ ở màn Dự toán chỉ đổi nháp (tổng tiền theo nháp), không lưu khi rời ô; số sai chặn Lưu và đánh dấu ô; nút Lưu lưu cùng các thay đổi khác.

## Scope
- In: D-03 (phần xoá khoá nháp của tủ), D-06; ô số lượng tủ trong `EstimateEditor` gỡ hẳn `onBlur` lưu, hiện dấu lỗi từ `failedKeys` và từ giá trị sai; lưu hộp thoại sửa tủ hoặc xoá tủ thì bỏ các khoá nháp của tủ đó.
- Out: hộp thoại sửa tủ (vẫn lưu ngay).

## Coverage
- CP-04

## Ownership
- Modify: `frontend/src/plugins/sales/estimate/components/EstimateEditor.tsx`
- Create: `frontend/src/plugins/sales/estimate/tests/estimate-panel-quantity.test.tsx`
- Read: `frontend/src/plugins/sales/estimate/hooks/useEstimateEditor.ts`, `frontend/src/plugins/sales/estimate/components/BomSaveBar.tsx`

## Steps
1. Test đỏ: gõ "3" vào ô số lượng tủ → tổng tủ theo nháp, không gọi `updatePanel`; rời ô vẫn không gọi.
2. `EstimateEditor`: ô dùng `setDraft` và `aria-invalid` theo `failedKeys` và giá trị không hợp lệ; **bỏ hẳn `onBlur`** gọi `commit`.
3. Khi hộp thoại sửa tủ lưu thành công hoặc tủ bị xoá: `removeDrafts` các khoá `panel:<id>:quantity` và khoá của dòng thuộc tủ.
4. Test: gõ "0", trống, "1.5" rồi `blur` rồi bấm Lưu → `aria-invalid`, ô giữ nháp sai và Lưu bị chặn; số hợp lệ + blur + Lưu → request bulk có `panels`; lưu hộp thoại sửa tủ khi đang có nháp tủ → nháp đó bị bỏ.

## Acceptance
- AC-06: số lượng tủ nằm trong nháp tới khi Lưu, kể cả sau khi rời ô; số sai chặn Lưu và đánh dấu ô; Lưu gửi `panels`; lưu hộp thoại tủ hoặc xoá tủ bỏ nháp của tủ.

## Dependencies
- task-02-draft-model.md
- task-03-save-bar.md

## Verification Plan
- Command: `docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/estimate-panel-quantity.test.tsx src/plugins/sales/estimate/tests/estimate-editor.test.tsx`
- Named probe: `estimate-panel-quantity.test.tsx` — ca "không lưu khi rời ô", "số sai giữ nháp sau blur và chặn Lưu", "Lưu gửi panels", "hộp thoại tủ bỏ nháp tủ"; `estimate-editor.test.tsx` — hồi quy tổng.
- Reachability: source (vitest trong container); ô nằm trong `EstimateEditor` khi có tủ.
- Oracle: số lần gọi `updatePanel`, `aria-invalid`, thân request bulk.
- Counterexample: nếu `onBlur` còn gọi `commit` lưu tủ thì ca "không lưu khi rời ô" phải đỏ.
- Artifacts: không có.

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/estimate-panel-quantity.test.tsx src/plugins/sales/estimate/tests/estimate-editor.test.tsx
Exit: 0
Base: d1dd6c36ed34ce634661f243a5ad0ccfadaf7c5f
Head: 8911d0d101cea391132e87bab802c348d8164d8d3c334d0ce4c5ef3ecf74fe92
```text
$ docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/estimate-panel-quantity.test.tsx src/plugins/sales/estimate/tests/estimate-editor.test.tsx --reporter=verbose
 ✓ src/plugins/sales/estimate/tests/estimate-panel-quantity.test.tsx > panel quantity in the draft > follows the typed quantity without saving, also after leaving the field 283ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > estimate editor totals > shows the totals the server stored for the fixture 235ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > estimate editor totals > follows a quantity as it is typed, and saves it with the grid's Save 515ms
 ✓ src/plugins/sales/estimate/tests/estimate-panel-quantity.test.tsx > panel quantity in the draft > keeps a wrong quantity in the draft after blur, marks it and blocks Save 616ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > estimate editor totals > does not send an entry the server would refuse, and puts the saved value back 227ms
 ✓ src/plugins/sales/estimate/tests/estimate-panel-quantity.test.tsx > panel quantity in the draft > sends the quantity with Save in the bulk body 248ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > deleting lines > marks a BOM line for deletion without asking, and Save sends exactly that id 218ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > deleting lines > brings the line back when the mark is undone 189ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > submit gating > offers no submit button without estimate:submit 126ms
 ✓ src/plugins/sales/estimate/tests/estimate-panel-quantity.test.tsx > panel quantity in the draft > drops the draft of a panel when the panel dialog saves it 337ms
 ✓ src/plugins/sales/estimate/tests/estimate-panel-quantity.test.tsx > panel quantity in the draft > drops the drafts of a panel that is deleted 196ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > submit gating > disables submit while a panel has no BOM line 106ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > submit gating > disables submit while an entry is typed and not saved 168ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > submit gating > asks for confirmation, then submits the estimate once 233ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > who may write > lets the director edit and submit a draft 105ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > who may write > shows a draft read-only to an administrator holding every estimate permission 65ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > who may write > gives a draft row no unit cost input, only the stored figure 52ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > who may write > lets the engineering lead edit and submit someone else's draft 83ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > who may write > shows an engineer who is not the assigned one a read-only draft 46ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > who may write > stops editing once the request is quoted or closed 50ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > who may write > shows a draft's cost lines to the director without an edit control 97ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > read-only revisions > shows a submitted revision without a single input or edit control 81ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > read-only revisions > offers no revision once the request is quoted 54ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > read-only revisions > treats a draft as read-only for a reader without estimate:update 42ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > read-only revisions > shows an older revision for viewing only, with no revise or submit 59ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > without prices > shows the assigned engineer the panels and quantities with no money 86ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > without prices > keeps the engineering lead writing without any price 72ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx > without prices > shows a submitted revision to an engineer with no money 68ms
 Test Files  2 passed (2)
      Tests  28 passed (28)
```

Reviewer: PASS_WITH_WARNINGS (2 Medium đã sửa: failedKeys được dọn và dùng discardDrafts để Hoàn tác không đem nháp cũ về; thêm ca xoá tủ có nháp dòng và ca Hoàn tác sau khi hộp thoại lưu). Ngoài Ownership: hooks/useEstimateEditor.ts (thêm discardDrafts). Hạn chế: 'onBlur→commit phải đỏ' không dựng được vì commit đã bỏ qua kiểu panel từ task 02; ca '1.5' dựa vào parseDraft đã có test riêng.
