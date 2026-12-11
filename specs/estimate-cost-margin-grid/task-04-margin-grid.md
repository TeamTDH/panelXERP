# Task 04 — Lưới Biên lợi nhuận: chọn, dán, điền

Status: done

## Outcome
Chọn nhiều tủ ở cột Biên lợi nhuận rồi dán TSV hoặc điền một giá trị vào cả khối; hoàn tác được.

## Scope
- In: D-04; chọn (click, Shift+click, kéo, Shift+mũi tên), dán TSV, điền khối, Ctrl+Enter, copy dấu phẩy, ô sai đỏ kèm thông báo "n ô bị bỏ qua" (Lưu vẫn bật), dấu đỏ xoá khi gõ/hoàn tác/làm lại, mỗi lần dán/điền một bước hoàn tác, chỉ khi `editable`; bộ chuẩn hoá `parseMarginInput`; logic trong `hooks/useMarginGrid.ts`.
- Out: lưới nhiều cột; đổi `parseMargin`.

## Coverage
- CP-04

## Ownership
- Modify: `frontend/src/plugins/sales/quotation/components/QuotationPricingEditor.tsx`, `frontend/src/plugins/sales/quotation/hooks/useMarginGrid.ts` (mới), `frontend/src/plugins/sales/quotation/utils/quotation-drafts.ts`, `frontend/src/kernel/langs/vi/quotation.json`, `frontend/src/kernel/langs/en/quotation.json`, `frontend/src/plugins/sales/quotation/tests/quotation-margin-grid.test.tsx`
- Read: `frontend/src/plugins/sales/estimate/utils/grid-clipboard.ts`, `frontend/src/plugins/sales/quotation/utils/quotation-drafts.ts`

## Steps
1. Test đỏ: dán 3 giá trị vào 3 tủ → ba khoá trong một bước hoàn tác; một giá trị dán vào khối chọn bằng Shift+mũi tên điền cả khối; Ctrl+Enter điền giá trị ô đang chọn; `0` được nhận, âm/chữ/quá trần/quá số lẻ đánh dấu ô và không vào nháp; `1,5`, `1.5`, `10%` đọc là biên lợi nhuận và `1.000` là 1; dán có ô sai hiện thông báo số ô bị bỏ qua, Lưu vẫn bật, dấu đỏ xoá khi hoàn tác; copy ra dấu phẩy; dán nhiều cột chỉ lấy cột đầu; bản chỉ đọc không nhận dán.
2. `hooks/useMarginGrid.ts`: selection, kéo, Shift+mũi tên, dán, điền, copy, tập ô bị bỏ qua, map `inputs` chung theo chỉ số hàng; handler dán/copy đặt ở wrapper trên mọi `<section>`; tái dùng `parseTsv`, `toTsv`. `quotation-drafts.ts`: thêm `parseMarginInput` (bỏ khoảng trắng bằng `\s` và `%`; chỉ nhận `^\d+([.,]\d*)?$` hoặc `^[.,]\d+$` với tối đa một dấu phân cách; dấu phẩy hoặc dấu chấm đơn là thập phân) rồi gọi `parseMargin`; không sửa `parseBounded`. Giá trị đã dán/điền lưu vào nháp là chuỗi chuẩn `String(value)`, không phải chuỗi thô. Handler dán/copy/phím chỉ xử lý khi đích có `data-grid-cell`.
3. Ô đỏ qua `aria-invalid` và tập ô bị từ chối cục bộ; thông báo số ô bị bỏ qua; gõ, hoàn tác, làm lại và Lưu thành công (cùng trigger với effect reset của task 03) xoá dấu đỏ và thông báo.

## Acceptance
- AC-04.

## Dependencies
- task-03-margin-history.md

## Verification Plan
- Command: `docker exec panelx-frontend npx vitest run src/plugins/sales/quotation/tests/quotation-margin-grid.test.tsx`
- Named probe: "dán nhiều tủ một bước hoàn tác", "điền khối bằng một giá trị", "Ctrl+Enter", "1e2 và 0x10 và .5 bị bác", "dán vào ô chiết khấu không chạm biên lợi nhuận", "dấu đỏ xoá sau Lưu thành công", "thông báo ô bị bỏ qua, Lưu vẫn bật", "0 được nhận", "giá trị sai đánh dấu ô", "dấu phẩy thập phân", "copy dấu phẩy", "chỉ cột đầu", "bản chỉ đọc không nhận dán".
- Reachability: source (vitest); sau khi xong chạy walkthrough UI thật trên bản báo giá nháp có nhiều tủ.
- Oracle: khoá nháp sau dán, tập ô lỗi, kết quả hoàn tác, văn bản copy.
- Counterexample: nếu dán dùng `parseQuantity` thì ca "0 được nhận" phải đỏ.
- Artifacts: không có.

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker exec panelx-frontend npx vitest run src/plugins/sales/quotation/tests/quotation-margin-grid.test.tsx
Exit: 0
Base: e6ff0715c532e4b09ff9a066390e5ef6f7886826
Head: 0f1440e12a7b8976070244b852cc1b925b7e28308c17d28f603dfae277ea960c
```text
$ docker exec panelx-frontend npx vitest run src/plugins/sales/quotation/tests/quotation-margin-grid.test.tsx --reporter=verbose
 ✓ src/plugins/sales/quotation/tests/quotation-margin-grid.test.tsx > the margin column as a grid > dán nhiều tủ một bước hoàn tác 545ms
 ✓ src/plugins/sales/quotation/tests/quotation-margin-grid.test.tsx > the margin column as a grid > điền khối bằng một giá trị 280ms
 ✓ src/plugins/sales/quotation/tests/quotation-margin-grid.test.tsx > the margin column as a grid > Ctrl+Enter điền giá trị ô đang chọn vào cả khối 169ms
 ✓ src/plugins/sales/quotation/tests/quotation-margin-grid.test.tsx > the margin column as a grid > chọn bằng kéo chuột và bằng Shift+click 190ms
 ✓ src/plugins/sales/quotation/tests/quotation-margin-grid.test.tsx > the margin column as a grid > không kéo tiếp khi nút chuột đã nhả mà mouseup không tới 103ms
 ✓ src/plugins/sales/quotation/tests/quotation-margin-grid.test.tsx > the margin column as a grid > Enter và mũi tên xuống chuyển sang tủ kế 90ms
 ✓ src/plugins/sales/quotation/tests/quotation-margin-grid.test.tsx > the margin column as a grid > 1e2 và 0x10 bị bác, .5 đọc là 0,5 115ms
 ✓ src/plugins/sales/quotation/tests/quotation-margin-grid.test.tsx > the margin column as a grid > 0 được nhận 125ms
 ✓ src/plugins/sales/quotation/tests/quotation-margin-grid.test.tsx > the margin column as a grid > giá trị sai đánh dấu ô và không vào nháp 143ms
 ✓ src/plugins/sales/quotation/tests/quotation-margin-grid.test.tsx > the margin column as a grid > dấu phẩy thập phân, phần trăm và dấu chấm hàng nghìn 98ms
 ✓ src/plugins/sales/quotation/tests/quotation-margin-grid.test.tsx > the margin column as a grid > chỉ lấy cột đầu của dữ liệu nhiều cột 82ms
 ✓ src/plugins/sales/quotation/tests/quotation-margin-grid.test.tsx > the margin column as a grid > thông báo ô bị bỏ qua, Lưu vẫn bật 109ms
 ✓ src/plugins/sales/quotation/tests/quotation-margin-grid.test.tsx > the margin column as a grid > dấu đỏ và thông báo xoá khi gõ, hoàn tác và làm lại 237ms
 ✓ src/plugins/sales/quotation/tests/quotation-margin-grid.test.tsx > the margin column as a grid > dấu đỏ xoá sau Lưu thành công 160ms
 ✓ src/plugins/sales/quotation/tests/quotation-margin-grid.test.tsx > the margin column as a grid > copy ra dấu phẩy 112ms
 ✓ src/plugins/sales/quotation/tests/quotation-margin-grid.test.tsx > the margin column as a grid > dán vào ô chiết khấu không chạm biên lợi nhuận 86ms
 ✓ src/plugins/sales/quotation/tests/quotation-margin-grid.test.tsx > the margin column as a grid > bản chỉ đọc không nhận dán 38ms
 Test Files  1 passed (1)
      Tests  17 passed (17)
```

Review: code-auditor PASS_WITH_WARNINGS (0 critical, 0 high, 1 medium fixed: drag flag now ends when no button is held; modifier arrows no longer taken; one test renamed). Real Chrome walkthrough on quotation 35789 (7 panels, from YC_2026_0042 estimate DT_2026_0035) as Demo Sales A: real click plus Shift+ArrowDown selected 3 panels and a pasted 15 filled them; one real Ctrl+Z undid the whole block; a 7-row paste (10, 20,5, abc, 30%, 1e2, 5 tab 99, 7.5) drafted 5 cells (first column only, 30% read as 30), marked abc and 1e2 red, showed "2 ô bị bỏ qua", Save stayed enabled; typing in a red cell cleared marks and notice; real Ctrl+Enter filled 3 panels; copy gave 10 newline 10 newline 10; Save wrote 10/10/10/30/0/5/7.5 to sales_quotation_lines; after a second paste with one refused cell the Save cleared the red mark and notice. Paste and copy events were synthetic (the browser denies clipboard writes); keyboard and mouse were real. Not run on a real browser: drag across panels, Shift+click. Test data: the walkthrough moved YC_2026_0042 through assign, submit, price and quotation 35789; one BOM unit cost that was 0 was set by SQL so pricing could finish. Probe name in this task says .5 is refused but step 2 and D-04 accept it as 0,5; the code and test follow step 2. Known limits: selection is not clamped when a refetch drops panels (a paste then does nothing); red marks stay if a Save changes no stored margin; Ctrl+Enter from an invalid source cell counts that cell as skipped; one earlier full-suite run had one task-03 test fail under load and passed on two reruns.
