# Lưới Dự toán kiểu Excel (nhóm A)
Specs-Contract: process-first-ready-v1

## Scope decision (GATE-SCOPE — 2026-12-08)
- Existing: lưới BOM [EstimateBomGrid.tsx:231-364](../../frontend/src/plugins/sales/estimate/components/EstimateBomGrid.tsx#L231-L364): mã/tên/hãng/ĐV là chữ cố định, chỉ Số lượng và Ghi chú là ô sửa; mỗi ô tự lưu khi mất focus qua [useEstimateEditor.ts:40-72](../../frontend/src/plugins/sales/estimate/hooks/useEstimateEditor.ts#L40-L72). Thêm dòng qua hộp thoại [EstimateItemPicker.tsx:23-55](../../frontend/src/plugins/sales/estimate/components/EstimateItemPicker.tsx#L23-L55) hoặc form dòng tự do. Backend chỉ có API từng dòng ([estimate.controller.ts:258-313](../../backend/src/plugins/sales/estimate/estimate.controller.ts#L258-L313)); `UpdateBomLineDto` chỉ nhận số lượng và ghi chú ([bom-line.dto.ts:98-105](../../backend/src/plugins/sales/estimate/dto/bom-line.dto.ts#L98-L105)). Frontend không có paste, clipboard, undo hay menu chuột phải (grep toàn `frontend/src`).
- Minimum change: trên lưới BOM màn Dự toán: chọn nhiều ô, copy/paste TSV, điền loạt, phím di chuyển, gõ mã có gợi ý, undo/redo, và một nút Lưu cho cả bản dự toán.
- Expansion signals: 2 thành phần mới (hook nháp có lịch sử, endpoint bulk); số file chạm tới vượt 8 nên chia 6 task. Chưa đủ ba hệ con độc lập nên giữ một packet.
- User decision: **KEEP** (gồm undo/redo). Màn áp dụng **chỉ Dự toán**. Lưu: **dán vào bản nháp rồi bấm Lưu**.

## Out of scope
- Lưới Báo giá (`QuotationPricingEditor`); dán/điền cột Đơn giá lúc sales định giá (route `unit-cost` giữ nguyên, quyết định Q-03).
- Lọc cột kiểu Excel, kéo độ rộng cột, tô màu ô, menu chuột phải, bảng phẳng xuyên các tủ, nhiều tab hồ sơ, tự lưu nháp (mức EXPAND).
- Xoá dòng hàng loạt; đổi mã/tên/hãng/ĐV của dòng đã lưu (đổi mã = xoá rồi thêm lại).
- Số lượng tủ và dòng chi phí: giữ cách lưu theo từng ô như hiện nay.

## Decisions
| ID | Chosen | Rejected | Why | Load-bearing assumption | Break signal → response |
|---|---|---|---|---|---|
| D-01 | Dán/undo chỉ đổi nháp trên màn hình; nút Lưu gửi cả bản một lần | Dán là lưu server ngay | Người dùng chọn tại GATE-SCOPE | Một transaction lưu được cả bản đủ nhanh | Lưu 200 dòng chậm hơn 3 giây → đo lại, tách lô |
| D-02 | Endpoint cấp bản dự toán `PATCH :id/bom-lines/bulk`, mỗi phần tử có `panelId`, chạy trong MỘT lần `edit()` ([estimate-edit.service.ts:195-218](../../backend/src/plugins/sales/estimate/services/estimate-edit.service.ts#L195-L218)); thân `addBomLine`/`updateBomLine` tách thành hàm dùng chung | Gọi lần lượt hai hàm public (mỗi hàm tự mở transaction) | Hoặc lưu hết hoặc không, kể cả khi sửa nhiều tủ (F1, F2) | `edit()` giữ `lockForWrite` + `recalculateRevision` đúng 1 lần | Spec hồi quy hiện có đỏ → dừng, sửa phần tách |
| D-03 | Giới hạn 200 phần tử mỗi request; payload là hai mảng `update[]` và `create[]`, không trùng `id`, `panelId` phải thuộc bản | Một mảng hợp nhất | Giữ chặn đổi mã của `UpdateBomLineDto`; số cụ thể để kiểm thử được (F8) | 200 dòng đủ cho một lần dán thực tế | Người dùng dán hơn 200 dòng → báo rõ và dán theo lô |
| D-04 | Số lượng chấp nhận "1,5"=1,5; "1.500,5"=1500,5; "1.500"=1500 (dấu chấm + đúng 3 chữ số = ngăn nghìn); tối đa 3 chữ số thập phân, ≤1.000.000 như server | Báo lỗi ô "1.500" | Người dùng chọn tại GATE-REVIEW | Dữ liệu dán chủ yếu từ Excel kiểu Việt | Có ca dán 1.500 mà muốn 1,5 → đổi sang báo lỗi ô |
| D-05 | Bulk gửi kèm `baseUpdatedAt` của bản; lệch thì 409 và hỏi tải lại, không ghi đè | Last-write-wins | Người dùng chọn tại GATE-REVIEW (F6) | Cột `updated_at` của bản ([estimate-revision.entity.ts:62](../../backend/src/plugins/sales/estimate/entities/estimate-revision.entity.ts#L62)) đổi mỗi khi dòng đổi; task 01 tự bump tường minh và có ca test sửa chỉ Ghi chú | `updated_at` không đổi khi sửa dòng → thêm cột version | 
| D-06 | Khi còn nháp chưa lưu thì khoá nút xoá dòng, verify, thêm bằng hộp thoại; nút Lưu tắt khi đang gửi; chỉ reset nháp khi bản đã gửi khớp bản hiện tại | Đồng bộ lại id theo refetch | Tránh bulk 404 vì id mất sau AI prefill và mất nháp khi refetch (F5) | Người dùng chấp nhận phải Lưu trước khi xoá/verify | Than phiền → đổi sang rebase theo id còn lại |
| D-07 | Dán chỉ vào các dòng đang có, phần thừa bỏ và báo số dòng bỏ; dán cột mã có mã ngoài danh mục thì báo lỗi ô đó, không tạo dòng | Tự thêm dòng; tạo dòng tự do | Người dùng chọn Q-02, Q-01 | — | — |

## Coverage profile
| ID | Outcome | Change kinds | Material surfaces | Ambiguity/action | Risk/evidence | Required proof |
|---|---|---|---|---|---|---|
| CP-01 | Lưu hàng loạt dòng BOM của cả bản trong một transaction, hoặc hết hoặc không; không lộ/ghi giá vốn | add, modify, integrate | API, DB, phân quyền giá | none | elevated: hợp đồng API mới + giá vốn | source (jest) |
| CP-02 | Một cấu trúc nháp duy nhất có undo/redo, nuôi cả tổng tiền, cột Thiếu, cờ chưa lưu | add, modify | UI state | none | routine | source (vitest) |
| CP-03 | Chọn nhiều ô, phím di chuyển, Ghi chú đi qua nháp | add, modify | UI | none | routine | source (vitest) |
| CP-04 | Copy/paste TSV, điền loạt theo quy tắc số D-04; copy không lộ cột giá | add | UI, phân quyền giá | none | elevated: lộ giá khi copy | source (vitest) |
| CP-05 | Nút Lưu cấp bản, xung đột 409, khoá nút khi nháp, chặn rời trang, lỗi theo dòng | add, modify | UI, API | none | elevated: ghi đè dữ liệu | source (vitest) |
| CP-06 | Gõ mã có gợi ý; dán cột mã tạo dòng mới trong nháp; mã ngoài danh mục báo lỗi ô | add, integrate | UI, API tra mã | none | routine | source (vitest) |

## Acceptance criteria
| ID | EARS criterion | Proof |
|---|---|---|
| AC-01 | When a bulk save is sent, the system shall apply every line change in one transaction and one recalculation, and reject the whole request if any line is invalid. | `npx jest src/plugins/sales/estimate/services/estimate-bulk-bom.spec.ts` (trong `backend/`) |
| AC-02 | If the revision is submitted or superseded, or `baseUpdatedAt` is stale, the system shall answer 409 and change nothing. | cùng lệnh AC-01 |
| AC-03 | The bulk route shall refuse a body that carries `unitCost`, refuse an actor without `estimate:update`, and return no price fields to an actor without price access. | `npx jest src/plugins/sales/estimate/estimate.controller.spec.ts` |
| AC-04 | While a bulk save and a submit race, the submit shall land and the bulk save shall either land before the freeze or be refused with 409, never changing the frozen revision. | `npx jest src/plugins/sales/estimate/services/estimate-race.spec.ts` |
| AC-05 | After the bulk change, the existing estimate specs shall still pass. | `npx jest src/plugins/sales/estimate/services/estimate.service.spec.ts src/plugins/sales/estimate/services/estimate-pricing.service.spec.ts` |
| AC-06 | When the reader edits cells, the grid shall keep one draft state whose Ctrl+Z and Ctrl+Y step through changes without calling the server, and totals and the Short column follow the draft. | `npx vitest run src/plugins/sales/estimate/tests/draft-history.test.ts` (trong `frontend/`) |
| AC-07 | When cells are selected, the grid shall move with Tab, Enter and arrow keys and keep note edits in the draft. | `npx vitest run src/plugins/sales/estimate/tests/bom-grid-select.test.tsx` |
| AC-08 | When TSV text is pasted onto a selected cell, the grid shall fill only existing rows by the number rules of D-04, leave invalid cells unapplied with a per-cell error, and report skipped rows. | `npx vitest run src/plugins/sales/estimate/tests/bom-grid-paste.test.tsx` |
| AC-09 | Copying a selection shall omit price columns for a reader without price access. | cùng lệnh AC-08 |
| AC-10 | While drafts are unsaved, the page shall show an indicator, block Submit and Pricing, lock delete, verify and picker-add, disable Save while sending, and warn before leaving. | `npx vitest run src/plugins/sales/estimate/tests/bom-save-bar.test.tsx` |
| AC-11 | If the server answers 409 or a per-line error, the page shall keep the draft and show the conflict or mark the failing row. | cùng lệnh AC-10 |
| AC-12 | When a code is typed, the grid shall suggest catalog items and fill name, brand and unit; pasting a code outside the catalog shall mark that cell and create no row. | `npx vitest run src/plugins/sales/estimate/tests/bom-code-cell.test.tsx` |

## Tasks
| # | Task | Priority | Criteria | Primary ownership | Dependencies | Status |
|---|---|---|---|---|---|---|
| 01 | API lưu hàng loạt cấp bản dự toán | P1 | AC-01..AC-05 | `backend/src/plugins/sales/estimate/dto/bulk-bom-lines.dto.ts`, `estimate.controller.ts`, `services/estimate-edit.service.ts`, `utils/estimate-revision.util.ts`, frontend `types.ts` | - | done |
| 02 | Nháp duy nhất có undo/redo | P1 | AC-06 | `frontend/src/plugins/sales/estimate/utils/estimate-drafts.ts`, `hooks/useEstimateEditor.ts`, `hooks/useDraftHistory.ts` | - | done |
| 03 | Chọn ô, phím di chuyển, Ghi chú qua nháp | P1 | AC-07 | `frontend/src/plugins/sales/estimate/components/EstimateBomGrid.tsx`, `components/EstimateEditor.tsx` | 02 | done |
| 04 | Copy/paste TSV và điền loạt | P1 | AC-08, AC-09 | `frontend/src/plugins/sales/estimate/utils/grid-clipboard.ts`, `components/EstimateBomGrid.tsx` | 03 | done |
| 05 | Nút Lưu, xung đột, khoá nút khi có nháp | P2 | AC-10, AC-11 | `frontend/src/plugins/sales/estimate/components/BomSaveBar.tsx`, `hooks/api/useEstimate.ts`, `services/estimate.service.ts`, `components/EstimateDetailPage.tsx`, `components/EstimateBomGrid.tsx` | 01, 02, 03, 04 | done |
| 06 | Gõ mã có gợi ý, dán cột mã | P2 | AC-12 | `frontend/src/plugins/sales/estimate/components/EstimateCodeCell.tsx`, `components/EstimateBomGrid.tsx` | 01, 02, 04, 05 | done |

## Review log
- Round 1 (2026-12-08): 13 finding từ 2 reviewer độc lập; người dùng chấp nhận F1, F3–F5, F7–F13, chọn F2 = cả bản, F6 = báo xung đột; Q-01 báo lỗi ô, Q-02 chỉ dòng đang có, Q-03 để lần sau, F7 "1.500" = 1500. Đã áp dụng.
- Round 2 (closure, reviewer mới): F1, F2, D-04, cờ unsaved PASS; D-05 FAIL vì view không có `updatedAt`. 10 lỗi: đã sửa trên giấy (updatedAt vào view/type và bump tường minh; tổng ≤200; task 05 sở hữu lưới và phụ thuộc 04, task 06 phụ thuộc 05; payload mapper; dòng nháp mới hiển thị; probe điền loạt, refetch, nbsp; cơ chế tra mã). Chưa replay lại bằng reviewer thứ ba (đã hết 2 vòng giấy).
- Sweep: đã đối chiếu plan với 6 task (ownership, dependencies, criteria, Status đơn). Chưa chạy: D-05 trên DB thật, cách mock test hiện có.
- GATE-REVIEW vòng 2: người dùng duyệt hết (2026-12-08); 6 task chuyển `pending`.
- Giới hạn đã biết khi thực thi: AC-09 đạt theo cấu trúc (cột giá chưa chọn được nên copy không thể kèm giá; task có ô giá phải thêm cổng quyền và test thật). Giữa task 03 và 05, Ghi chú chỉ nằm trong nháp, chưa có nút Lưu. Lệnh kiểm thử đổi sang chạy trong container theo quyết định của người dùng (2026-12-08).
- GATE-DONE (2026-12-08): người dùng chốt hoàn thành sau khi xem receipt 6 task và chạy luồng UI thật (sửa, dán số và mã, điền loạt, undo/redo, Lưu, 409, phân quyền giá). Phát hiện khi chạy UI: khoá i18n `bom.code` trùng khoá cột Mã, đã đổi thành `bom.codeCell`. Giới hạn còn lại: tra mã chính xác chỉ đọc 50 kết quả đầu; lỗi 400 chỉ đánh dấu ô số lượng/ghi chú; dòng nháp mới chưa có đơn giá; chưa gọi API xem gợi ý mã có lộ `referencePrice` cho người không có quyền; dòng báo mã lạ ở ô mã giữ đến khi gõ tiếp.
