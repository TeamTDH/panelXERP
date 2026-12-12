# Task 02 — Màn hình hiện mã bản sửa -R

Status: done

## Outcome
Người dùng thấy cùng một mã (`…/BG-R1`) trên màn hình và trên file gửi khách.

## Scope
- In: tiêu đề, breadcrumb, tab version và tag ở trang chi tiết (bỏ tag `vN`); bảng danh sách; mục báo giá trong yêu cầu; tiêu đề hộp thoại duyệt; tên file tải (export, preview); `OrderChain`; bỏ "(phiên bản {ver})" trong câu `sales_quotation_submitted`.
- Out: thông báo đã lưu; backend.

## Coverage
- CP-02

## Ownership
- Create: `frontend/src/plugins/sales/_shared/utils/revision-code.ts`
- Create: `frontend/src/plugins/sales/quotation/tests/revision-code.test.tsx`
- Modify: `frontend/src/plugins/sales/quotation/components/{QuotationDetailPage,QuotationTable,RequestQuotationSection}.tsx`
- Modify: `frontend/src/plugins/sales/quotation/components/approval/QuotationApprovalPanel.tsx`
- Modify: `frontend/src/plugins/sales/order/components/OrderChain.tsx`
- Modify: `frontend/src/kernel/langs/{vi,en}/common.json`
- Modify: `frontend/src/plugins/sales/quotation/tests/{quotation-editor,request-quotation-section}.test.tsx`
- Modify: `frontend/src/plugins/sales/order/tests/order-detail.test.tsx`
- Modify: `frontend/src/kernel/core/tests/sales-quotation-notification.test.ts`

## Steps
1. Test: helper (ver 1, ver 3) và `QuotationTable` hiện `-R1` khi `latestVer = 2` → đỏ trước.
2. Thêm `formatRevisionCode` và dùng ở các component trên; component xem version cũ dùng `version.ver`, chỗ còn lại dùng `latestVer`.
3. Sửa assertion cũ đang chờ `vN` (`quotation-editor.test.tsx:424`, `request-quotation-section.test.tsx:146`, `order-detail.test.tsx:174`).
4. Trong `quotation-editor.test.tsx`: trang xem version cũ (ver 1 của báo giá `latestVer = 2`) có tiêu đề, breadcrumb và ô "Mã" không có `-R1`; tab của version 2 vẫn hiện `-R1`.
5. Trong `sales-quotation-notification.test.ts`: câu `sales.quotation.submitted` không còn chữ "phiên bản"/"version" (sửa expected `"2"` ở dòng 37).

## Acceptance
- AC-05 trong `plan.md`.

## Dependencies
- none

## Verification Plan
- Command: `docker exec panelx-frontend npx vitest run src/plugins/sales/quotation src/plugins/sales/order src/kernel/core/tests/sales-quotation-notification`
- Named probe: `revision-code.test.tsx`; test version cũ trong `quotation-editor.test.tsx`
- Reachability: source, container `panelx-frontend`
- Oracle: exit 0; bảng hiện `…/BG-R1` cho `latestVer = 2`, không có hậu tố khi `latestVer = 1`
- Counterexample: trang đang xem version 1 của báo giá có `latestVer = 2` mà tiêu đề, breadcrumb hoặc ô "Mã" hiện `-R1` thì test phải fail; câu chờ duyệt còn "(phiên bản" thì test phải fail
- Artifacts: none

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker exec panelx-frontend npx vitest run src/plugins/sales/quotation src/plugins/sales/order src/kernel/core/tests/sales-quotation-notification
Exit: 0
Base: b55cb7d7e493ec71544b4a3c5989fde25b54ecd5
Head: a9b157ad2c85fc0d4646334cd2da12ae6088825ad25b6bf7991f706034305991
```text
$ docker exec panelx-frontend npx vitest run src/plugins/sales/quotation src/plugins/sales/order src/kernel/core/tests/sales-quotation-notification
 RUN  v4.1.10 /app
 ✓ src/plugins/sales/quotation/tests/approval-panel.test.tsx (38 tests) 1880ms
     ✓ submits the draft for approval only after the confirmation  415ms
 ✓ src/plugins/sales/quotation/tests/quotation-feedback-log.test.tsx (4 tests) 711ms
     ✓ lists the entries as the server orders them, with date, channel, author and text  416ms
 ✓ src/plugins/sales/order/tests/order-detail.test.tsx (11 tests) 2322ms
     ✓ shows the chain from request to order, each earlier step a link  582ms
     ✓ links to the order's materials only for a holder of material:read  377ms
     ✓ links sales to the production of the order only for a holder of production_order:read  346ms
 ✓ src/plugins/sales/quotation/tests/quotation-preview-panel.test.tsx (9 tests) 622ms
 ✓ src/plugins/sales/quotation/tests/quotation-terms-editor.test.tsx (5 tests) 1264ms
     ✓ lists the terms of a version that is not editable, with no inputs  553ms
 ✓ src/plugins/sales/quotation/tests/quotation-margin-history.test.tsx (10 tests) 5684ms
     ✓ undoes and redoes a typed margin, and Save follows  1877ms
     ✓ answers Ctrl+Z and Ctrl+Y from a focused margin input and from the bare page  454ms
     ✓ keeps discount and VAT outside the history  394ms
     ✓ leaves Undo off after a Save and never brings back a value from before it  924ms
     ✓ keeps a typed margin when the version is read again after a Save that failed  395ms
     ✓ keeps a margin whose Save failed when a later read changes another panel's margin  482ms
     ✓ does nothing on Ctrl+Z while a Save is in flight  420ms
     ✓ does not count 1.50 over a stored 1.5 as a change  466ms
 ✓ src/plugins/sales/quotation/tests/quotation-margin-grid.test.tsx (17 tests) 6700ms
     ✓ dán nhiều tủ một bước hoàn tác  1445ms
     ✓ điền khối bằng một giá trị  478ms
     ✓ Ctrl+Enter điền giá trị ô đang chọn vào cả khối  311ms
     ✓ chọn bằng kéo chuột và bằng Shift+click  309ms
     ✓ 1e2 và 0x10 bị bác, .5 đọc là 0,5  405ms
     ✓ 0 được nhận  373ms
     ✓ giá trị sai đánh dấu ô và không vào nháp  332ms
     ✓ thông báo ô bị bỏ qua, Lưu vẫn bật  432ms
     ✓ dấu đỏ và thông báo xoá khi gõ, hoàn tác và làm lại  822ms
 ✓ src/plugins/sales/quotation/tests/quotation-editor.test.tsx (21 tests) 6976ms
     ✓ shows the stored totals and each panel's materials under it  486ms
     ✓ shows each material's unit price and amount only to a user who may read prices  325ms
     ✓ follows margins, discount and VAT as they are typed: the worked example totals 3.363.511  326ms
     ✓ saves the typed margins, discount and VAT, and shows what the server answers  797ms
     ✓ holds the submit while a typed margin is not saved, and frees it once saved  791ms
     ✓ recomputes the VAT when another rate is picked  383ms
     ✓ flags a discount above the subtotal and keeps Save off  453ms
     ✓ names the revision in the title of a later version  302ms
     ✓ shows the saved draft once when the page opens  486ms
     ✓ fetches the draft again, once, after a successful pricing save  404ms
     ✓ fetches the draft again after a successful terms save  307ms
     ✓ does not fetch again when the save fails  380ms
 ✓ src/plugins/sales/order/tests/quotation-order-section.test.tsx (7 tests) 887ms
     ✓ converts a confirmed version with the optional contract fields and opens the order  546ms
 ✓ src/plugins/sales/quotation/tests/request-quotation-section.test.tsx (5 tests) 415ms
     ✓ offers the create button on an estimated request with no quotation, and opens the new one  303ms
 ✓ src/plugins/sales/order/tests/order-lines-free-code.test.tsx (2 tests) 152ms
 ✓ src/plugins/sales/quotation/tests/quotation-panel-bom-free-code.test.tsx (2 tests) 142ms
 ✓ src/kernel/core/tests/sales-quotation-notification.test.ts (5 tests) 66ms
 ✓ src/plugins/sales/order/tests/order-notification.test.ts (3 tests) 59ms
 ✓ src/plugins/sales/quotation/tests/quotation-pricing.test.ts (16 tests) 50ms
 ✓ src/plugins/sales/order/tests/map-order-api-errors.test.ts (2 tests) 40ms
 ✓ src/plugins/sales/quotation/tests/map-quotation-api-errors.test.ts (2 tests) 45ms
 ✓ src/plugins/sales/quotation/tests/revision-code.test.tsx (2 tests) 87ms
 Test Files  18 passed (18)
      Tests  161 passed (161)
   Duration  54.27s (transform 125.66s, setup 8.31s, import 187.47s, tests 28.10s, environment 26.35s)
```
