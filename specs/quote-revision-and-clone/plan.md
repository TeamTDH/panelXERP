# Mã bản sửa -R và nhân bản hồ sơ (issue #4)
Specs-Contract: process-first-ready-v1

## Scope decision (GATE-SCOPE — 2026-12-12)
- Existing: báo giá đã có nhiều version (`backend/src/plugins/sales/quotation/services/quotation-version.service.ts:113`) và "cập nhật theo dự toán" (`quotation-version.service.ts:180`); copy cây dự toán (`estimate/services/estimate.service.ts:541`); draft request được phép có sẵn draft estimate (`request/services/request.service.ts:482`).
- Minimum change: hiển thị bản sửa dạng `<mã>-R<ver-1>`; nhân bản một yêu cầu (kèm dự toán) sang khách hàng được chọn.
- Expansion signals: nhiều dự toán/báo giá trong một hồ sơ phải bỏ `uq_sales_estimates_request_id` và quy tắc một báo giá mỗi yêu cầu.
- User decision: KEEP. Mã: bản đầu không hậu tố. Nhân bản: "Chép yêu cầu, tủ, vật tư, số lượng, chi phí. Đơn giá lấy theo danh mục hiện tại; không chép biên lợi nhuận."

## Out of scope
- Nhiều dự toán/báo giá (nhiều sheet) trong một hồ sơ: spec riêng.
- Bước duyệt dự toán.
- Đổi mã đã lưu trong database, migration, sửa note/thông báo đã lưu từ trước, text lỗi và log.
- Chép file đính kèm, công trình, người liên hệ, hạn báo giá, ngày giao, màu ô, dấu review.

## Decisions
| ID | Chosen | Rejected | Why | Load-bearing assumption | Break signal → response |
|---|---|---|---|---|---|
| D-01 | Hậu tố được tính khi hiển thị; `sales_quotations.code` giữ nguyên | Lưu mã có `-R` | Mã duy nhất theo ngày dựa trên `code` (`sales-document-code.util.ts:68-91`) | `ver` tăng liên tục từ 1 | có version bị xoá → dừng, hỏi lại |
| D-02 | Nhân bản tạo request `draft` chưa phân công + estimate revision 1 `draft` | Tạo ở trạng thái `estimating` | Khi phân công, request tự sang `estimating` (`request.service.ts:484`) | - | assign không chuyển trạng thái → sửa trong task 03 |
| D-03 | Nguồn là revision mới nhất của dự toán (kể cả draft) | Chỉ bản đã submit | Đó là bản người dùng đang thấy | Người dùng chấp nhận chép cả draft | người dùng muốn bản đã submit → đổi ở GATE-REVIEW |
| D-04 | Ai có `request:create` và thấy được hồ sơ nguồn lẫn khách đích thì nhân bản được | Thêm permission mới | Nhân bản là một cách tạo yêu cầu | Sales được phép khởi tạo dự toán bằng cách chép | không chấp nhận → thêm permission |
| D-05 | Panel bản chép đặt `isAiGenerated=false`; dòng giữ cờ AI và `isVerified` | Chép nguyên cờ panel | AI prefill được ghi đè draft toàn AI chưa verify (`estimate-ai-writer.service.ts:91`) | - | - |
| D-06 | Chỉ lấy `reference_price` khi `items.unit` trùng `itemUnit` của dòng, ngược lại đơn giá 0 | Làm mới cả tên và đơn vị | Đơn vị sửa tự do trong danh mục (`catalog/item/services/item.service.ts:175`); giá theo đơn vị mới nhân với số lượng cũ ra sai tiền | Sales điền giá còn thiếu trước khi hoàn tất định giá (`estimate-pricing.service.ts:214`) | - |
| D-07 | Nguồn không có `technicalRequirements` thì bản chép ghi "Nhân bản từ <mã nguồn>" | Chép file đính kèm | Phân công cần yêu cầu kỹ thuật hoặc file (`request.service.ts:464`) | - | - |

## Coverage profile
| ID | Outcome | Change kinds | Material surfaces | Ambiguity/action | Risk/evidence | Required proof |
|---|---|---|---|---|---|---|
| CP-01 | File xuất, tìm kiếm, thông báo mang mã có `-R` | modify | API, PDF/XLSX | none | elevated: tài liệu gửi khách | source |
| CP-02 | Màn hình hiện mã có `-R` | modify | UI | none | routine | source |
| CP-03 | API nhân bản hồ sơ | add | API, data | none | elevated: ghi nhiều bảng, data scope | source |
| CP-04 | Nút và hộp thoại nhân bản | add | UI | none | routine | source |

## Acceptance criteria
| ID | EARS criterion | Proof |
|---|---|---|
| AC-01 | The system shall tạo mã hiển thị: version 1 = `code`; version n > 1 = `code-R(n-1)`. | jest `revision-code` |
| AC-02 | When xuất PDF/XLSX của version n > 1, the system shall in mã có `-R` trong tài liệu và tên file. | jest `quotation-pdf.service` |
| AC-03 | When ô lọc mã hoặc tìm kiếm kết thúc bằng `BG-R<số>` (không phân biệt hoa thường), the system shall so mã báo giá với phần đến `BG`; điều kiện theo mã và tiêu đề yêu cầu giữ nguyên chuỗi gõ. | jest `quotation-version.service` |
| AC-04 | When tạo note timeline (gồm gửi duyệt, duyệt, chuyển quoted, revise, refresh, close, phản hồi khách) hoặc thông báo mới (payload và câu dự phòng), the system shall dùng mã hiển thị của version đó. | jest quotation services |
| AC-05 | The UI shall hiện mã có `-R` ở trang chi tiết, tab version, danh sách, mục báo giá của yêu cầu, hộp thoại duyệt, tên file tải và chuỗi đơn hàng; câu thông báo chờ duyệt không còn "(phiên bản {ver})". | vitest |
| AC-06 | When nhân bản với khách đích và tiêu đề, the system shall tạo trong một transaction: request mới `draft` (mã mới, chủ sở hữu theo khách đích, chép `technicalRequirements`, rỗng thì theo D-07) và, nếu nguồn có dự toán, dự toán mới revision 1 `draft` gồm tủ, dòng vật tư, số lượng, dòng chi phí. | jest `request-clone` |
| AC-07 | When chép dòng vật tư, the system shall đặt đơn giá = `reference_price` của mã còn sống và cùng đơn vị, ngược lại 0, rồi tính lại mọi tổng. | jest `request-clone` |
| AC-08 | If hồ sơ nguồn hoặc khách đích nằm ngoài data scope, the system shall trả 404 và không ghi gì. | jest `request-clone` |
| AC-09 | When người có `request:create` bấm "Nhân bản" và chọn khách, the UI shall tạo bản sao rồi mở yêu cầu mới; người không có quyền không thấy nút. | vitest |

## Tasks
| # | Task | Priority | Criteria | Primary ownership | Dependencies | Status |
|---|---|---|---|---|---|---|
| 01 | Backend mã `-R` | P1 | AC-01..04 | `backend/.../quotation` | - | done |
| 02 | Frontend mã `-R` | P1 | AC-05 | `frontend/.../quotation`, `order` | - | done |
| 03 | API nhân bản hồ sơ | P1 | AC-06..08 | `backend/.../request` | - | done |
| 04 | UI nhân bản hồ sơ | P2 | AC-09 | `frontend/.../request` | task-03-clone-api.md | done |

## Review log
- Round 1 (2026-12-12, 2 reviewer context mới): 9 finding gộp (5 High, 4 Medium), người dùng nhận cả 9.
- Closure replay (2026-12-12, cùng 2 reviewer, chỉ đọc, không chạy test). Lượt đầu: finding 9 FAIL ở proof version cũ của task-02 (đòi trang không có `-R1` trong khi tab version 2 phải có); đã sửa và replay lại PASS.

| ID | Decision | Original counterexample | Repaired at | Proved at | Replay | Closure |
|---|---|---|---|---|---|---|
| 1 | Nhận | Đơn vị danh mục đổi, giá mới nhân số lượng cũ | plan.md:24 | task-03-clone-api.md:32, :42 | đơn giá 0 | PASS |
| 2 | Nhận | Sót note timeline, mã lẫn lộn | task-01-revision-code-backend.md:9 | task-01-revision-code-backend.md:27, :40 | mọi chỗ ghi note đã liệt kê | PASS |
| 3 | Nhận | Strip `-R<n>` làm tìm kiếm ra quá rộng | task-01-revision-code-backend.md:25 | plan.md:40; task-01-revision-code-backend.md:40 | "MSB-R2" không bị cắt | PASS |
| 4 | Nhận | Test cũ chờ `vN` không ai sở hữu | task-02-revision-code-frontend.md:22-23 | frontend/.../request-quotation-section.test.tsx:48; task-02-revision-code-frontend.md:40 | lệnh test chạy tới | PASS |
| 5 | Nhận | Lệnh test chạy spec DDL song song | task-01-revision-code-backend.md:36 | backend/scripts/run-tests.js:8-12 | DDL chạy tuần tự | PASS |
| 6 | Nhận | Nguồn chỉ có file đính kèm, bản chép không phân công được | plan.md:25 | task-03-clone-api.md:33; request.service.ts:464 | đủ điều kiện assign | PASS |
| 7 | Nhận | Đổi chủ chen giữa, deadlock | task-03-clone-api.md:24 | crm customer.service.ts:211-216; estimate.service.ts:477-485 | đọc code không thấy vòng khoá; chưa có test race | PASS |
| 8 | Nhận | Thông báo còn "(phiên bản {ver})" | task-02-revision-code-frontend.md:9, :21 | task-02-revision-code-frontend.md:31, :44 | test đọc thẳng common.json | PASS |
| 9 | Nhận | Proof yếu hoặc sai, citation D-01 sai | task-01-revision-code-backend.md:27; task-02-revision-code-frontend.md:30; task-03-clone-api.md:42; task-04-clone-ui.md:36; plan.md:19 | task-02-revision-code-frontend.md:44; task-03-clone-api.md:41; sales-document-code.util.ts:68-91 | counterexample làm test fail | PASS |

- Consistency sweep: đọc lại plan.md và 4 task. Delta: AC-04 bỏ note "từ chối" (không chứa mã), AC-06 thêm D-07, thêm test note close/revise/refresh, thêm test câu thông báo. Stale reference đã sửa: citation D-01. Mâu thuẫn còn lại: không.
- Giới hạn đã biết: thông báo chờ duyệt đã lưu của version > 1 sẽ hiện mã gốc và mất số phiên bản (client dựng câu từ payload cũ; nằm trong Out of scope).
- GATE-DONE (2026-12-12): người dùng chốt hoàn thành sau khi 4 task có Receipt cùng Head và đã chạy thử trên UI (YC_2026_0045, DT_2026_0038, 01-12122026/BG-R1).
