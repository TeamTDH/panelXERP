# Task 03 — Nháp biên lợi nhuận có hoàn tác

Status: done

## Outcome
Biên lợi nhuận gõ ở màn Báo giá có Hoàn tác/Làm lại và Ctrl+Z/Y.

## Scope
- In: D-03; nháp biên lợi nhuận qua `useDraftHistory` (khoá `margin:<lineId>`), nút Hoàn tác/Làm lại cạnh nút Lưu (khoá khi đang lưu), `data-grid-cell` trên ô và `useUndoKeys` (Ctrl+Z/Y từ ô đang focus), reset nháp khi giá đã lưu đổi sau Lưu, i18n.
- Out: lưới chọn/dán (task 04); hoàn tác cho chiết khấu và VAT.

## Coverage
- CP-03

## Ownership
- Modify: `frontend/src/plugins/sales/quotation/components/QuotationPricingEditor.tsx`, `frontend/src/plugins/sales/quotation/tests/quotation-margin-history.test.tsx`, `frontend/src/plugins/sales/quotation/tests/quotation-editor.test.tsx`, `frontend/src/kernel/langs/vi/quotation.json`, `frontend/src/kernel/langs/en/quotation.json`
- Read: `frontend/src/plugins/sales/estimate/hooks/useDraftHistory.ts`, `frontend/src/plugins/sales/estimate/components/BomSaveBar.tsx` (`useUndoKeys`), `frontend/src/plugins/sales/quotation/utils/quotation-drafts.ts`

## Steps
1. Test đỏ: gõ biên lợi nhuận rồi Hoàn tác trả về giá đã lưu và `onDirtyChange(false)`; Làm lại khôi phục; Ctrl+Z/Y bắn từ ô biên lợi nhuận đang focus và từ thân trang hoạt động; sau Lưu thành công Hoàn tác tắt và không mang lại giá trị trước lúc Lưu, gõ cùng ô ngay sau Lưu là bước mới; Lưu gửi đúng `lines` như cũ; nút Hoàn tác khoá khi không có gì; chiết khấu/VAT không bị hoàn tác; bản chỉ đọc không có nút.
2. Thay `useState` margins bằng `useDraftHistory` (giá trị hiển thị và so sánh là `drafts[key] ?? saved.margins[id]`; `dirty` so theo số đã parse); `dirty` giữ luật cũ (khác giá trị đã lưu); `save()` ghi `sentRef` (các khoá `margin:<id>` và chuỗi đã gửi); một effect chỉ chạy khi **giá trị** `saved.margins` đổi (khoá theo `JSON.stringify(saved.margins)`) gọi `reset(sentRef.current, key => key.startsWith("margin:"))`, nên lưu điều khoản hoặc refetch không xoá nháp đang gõ và lịch sử không sống qua Lưu; ca `quotation-editor.test.tsx` "giữ nút gửi duyệt rồi mở sau khi lưu" phải vẫn xanh.
3. Nút Hoàn tác/Làm lại trong `DetailSection` action, khoá khi `saving`; `useUndoKeys` nhận hàm no-op ổn định (`useCallback`) khi `!editable` hoặc đang lưu; `data-grid-cell=""` trên `NumberInput` biên lợi nhuận.

## Acceptance
- AC-03.

## Dependencies
- none

## Verification Plan
- Command: `docker exec panelx-frontend npx vitest run src/plugins/sales/quotation/tests/quotation-margin-history.test.tsx src/plugins/sales/quotation/tests/quotation-editor.test.tsx`
- Named probe: "hoàn tác trả về giá đã lưu", "làm lại", "Ctrl+Z/Y từ ô focus", "hoàn tác tắt sau Lưu", "lưu điều khoản không mất biên lợi nhuận đang gõ", "gõ 1.50 khi đã lưu 1.5 không kẹt dirty", "Ctrl+Z khi đang lưu không làm gì", "Lưu gửi đúng lines", "chiết khấu và VAT ngoài lịch sử", "bản chỉ đọc không có nút".
- Reachability: source (vitest); `QuotationPricingEditor` mount trong `QuotationDetailPage`.
- Oracle: giá trị ô sau mỗi bước, `onDirtyChange`, thân `onSave`.
- Counterexample: nếu margins vẫn là `useState` thì ca "hoàn tác" phải đỏ.
- Artifacts: không có.

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker exec panelx-frontend npx vitest run src/plugins/sales/quotation/tests/quotation-margin-history.test.tsx src/plugins/sales/quotation/tests/quotation-editor.test.tsx
Exit: 0
Base: e6ff0715c532e4b09ff9a066390e5ef6f7886826
Head: 0f1440e12a7b8976070244b852cc1b925b7e28308c17d28f603dfae277ea960c
```text
$ docker exec panelx-frontend npx vitest run src/plugins/sales/quotation/tests/quotation-margin-history.test.tsx src/plugins/sales/quotation/tests/quotation-editor.test.tsx --reporter=verbose
 ✓ src/plugins/sales/quotation/tests/quotation-editor.test.tsx > quotation draft editor > shows the stored totals and each panel's materials under it 459ms
 ✓ src/plugins/sales/quotation/tests/quotation-editor.test.tsx > quotation draft editor > shows each material's unit price and amount only to a user who may read prices 462ms
 ✓ src/plugins/sales/quotation/tests/quotation-margin-history.test.tsx > the margin draft of a draft quotation > undoes and redoes a typed margin, and Save follows 1567ms
 ✓ src/plugins/sales/quotation/tests/quotation-editor.test.tsx > quotation draft editor > follows margins, discount and VAT as they are typed: the worked example totals 3.363.511 264ms
 ✓ src/plugins/sales/quotation/tests/quotation-margin-history.test.tsx > the margin draft of a draft quotation > answers Ctrl+Z and Ctrl+Y from a focused margin input and from the bare page 380ms
 ✓ src/plugins/sales/quotation/tests/quotation-editor.test.tsx > quotation draft editor > saves the typed margins, discount and VAT, and shows what the server answers 766ms
 ✓ src/plugins/sales/quotation/tests/quotation-margin-history.test.tsx > the margin draft of a draft quotation > keeps discount and VAT outside the history 223ms
 ✓ src/plugins/sales/quotation/tests/quotation-editor.test.tsx > quotation draft editor > holds the submit while a typed margin is not saved, and frees it once saved 443ms
 ✓ src/plugins/sales/quotation/tests/quotation-editor.test.tsx > quotation draft editor > offers only the VAT rates 0, 5, 8 and 10 percent 118ms
 ✓ src/plugins/sales/quotation/tests/quotation-margin-history.test.tsx > the margin draft of a draft quotation > leaves Undo off after a Save and never brings back a value from before it 442ms
 ✓ src/plugins/sales/quotation/tests/quotation-editor.test.tsx > quotation draft editor > recomputes the VAT when another rate is picked 129ms
 ✓ src/plugins/sales/quotation/tests/quotation-editor.test.tsx > quotation draft editor > flags a discount above the subtotal and keeps Save off 175ms
 ✓ src/plugins/sales/quotation/tests/quotation-margin-history.test.tsx > the margin draft of a draft quotation > keeps a typed margin when the version is read again after a Save that failed 221ms
 ✓ src/plugins/sales/quotation/tests/quotation-editor.test.tsx > quotation draft editor > flags a margin above 1000 and keeps Save off 157ms
 ✓ src/plugins/sales/quotation/tests/quotation-editor.test.tsx > quotation read-only view > a pending_approval version has no inputs, no Save and shows the stored figures 117ms
 ✓ src/plugins/sales/quotation/tests/quotation-margin-history.test.tsx > the margin draft of a draft quotation > keeps a margin whose Save failed when a later read changes another panel's margin 308ms
 ✓ src/plugins/sales/quotation/tests/quotation-editor.test.tsx > quotation read-only view > a approved version has no inputs, no Save and shows the stored figures 127ms
 ✓ src/plugins/sales/quotation/tests/quotation-editor.test.tsx > quotation read-only view > a rejected version has no inputs, no Save and shows the stored figures 139ms
 ✓ src/plugins/sales/quotation/tests/quotation-margin-history.test.tsx > the margin draft of a draft quotation > does nothing on Ctrl+Z while a Save is in flight 249ms
 ✓ src/plugins/sales/quotation/tests/quotation-editor.test.tsx > quotation read-only view > a customer_confirmed version has no inputs, no Save and shows the stored figures 103ms
 ✓ src/plugins/sales/quotation/tests/quotation-editor.test.tsx > quotation read-only view > a draft is read-only for a reader without quotation:update 92ms
 ✓ src/plugins/sales/quotation/tests/quotation-margin-history.test.tsx > the margin draft of a draft quotation > does not count 1.50 over a stored 1.5 as a change 163ms
 ✓ src/plugins/sales/quotation/tests/quotation-margin-history.test.tsx > the margin history of a version that is not a draft > has no Undo and no Redo 201ms
 ✓ src/plugins/sales/quotation/tests/quotation-editor.test.tsx > quotation read-only view > an older version is view only, with a switcher to the latest 188ms
 ✓ src/plugins/sales/quotation/tests/quotation-editor.test.tsx > quotation draft preview > shows the saved draft once when the page opens 232ms
 ✓ src/plugins/sales/quotation/tests/quotation-editor.test.tsx > quotation draft preview > fetches the draft again, once, after a successful pricing save 310ms
 ✓ src/plugins/sales/quotation/tests/quotation-editor.test.tsx > quotation draft preview > fetches the draft again after a successful terms save 195ms
 ✓ src/plugins/sales/quotation/tests/quotation-editor.test.tsx > quotation draft preview > does not fetch again when the save fails 136ms
 ✓ src/plugins/sales/quotation/tests/quotation-editor.test.tsx > quotation draft preview > offers no preview without quotation:export, nor on a version that is not a draft 68ms
 Test Files  2 passed (2)
      Tests  29 passed (29)
```

Reachability: real Chrome walkthrough as Demo Sales A on quotation 01-08122026/BG (id 34812, draft, one panel): typed 12.5 in the margin, Ctrl+Z from inside the field returned it to 0 (Undo off, Redo on, Save off), Ctrl+Y brought 12,5 back, Save sent one PATCH and Postgres held margin_percent 12.50; after the Save Undo, Redo and Save were all off, and typing 7 then Ctrl+Z returned the field to the saved 12,5 and never to 0. The 12,5 margin stays as demo data. Negative proof: Ctrl+Z does nothing while a Save is in flight; a Save that failed and a later read that changes another panel margin keeps the typed margin; discount and VAT stay outside the history; a read-only version has no Undo or Redo; 1.50 over a stored 1.5 is not a change. Mutation checks: keying the reset effect on the saved object, comparing margins as strings, and removing the clear of sentRef after a Save each turned a named test red. Review: code-auditor round 1 PASS_WITH_WARNINGS (Medium sentRef after a failed Save, fixed) and round 2 PASS. eslint and tsc clean; vitest quotation + estimate 439/439. Not covered: a multi-panel quotation (task 04); Ctrl+Z on a read-only version.
