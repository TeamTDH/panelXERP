# panelXERP — Development Roadmap

ERP cho doanh nghiệp thiết kế, lắp đặt tủ điện tự động hóa. Sơ đồ nghiệp vụ: [erp-module.jpg](erp-module.jpg).

Cập nhật: 2026-12-12

## Chiến lược (GATE-SCOPE 2026-10-22)

- panelXERP là repo độc lập: copy kernel + hạ tầng từ `vn0047-haiphuong-erp-develop`
  (NestJS 11 + TypeORM/Postgres + Redis, Next.js 16 + React 19 + Tailwind 4), bỏ toàn bộ
  plugin nghiệp vụ Hải Phương, viết plugin mới cho domain tủ điện.
- Mã vạch: máy quét USB/Bluetooth dạng keyboard wedge (không dùng camera).
- HĐĐT: chưa tích hợp; chỉ ghi số/ngày hóa đơn nhập tay. Tích hợp nhà cung cấp là packet riêng sau P6.
- Mỗi packet chỉ được viết chi tiết khi packet trước đã qua GATE-DONE.

## Packets

| # | Packet | Nhóm tính năng (đề bài) | Phụ thuộc | Trạng thái |
|---|---|---|---|---|
| P1 | Nền tảng + chuỗi bán hàng: KH/dự án/liên hệ, danh mục vật tư, Yêu cầu → BOM/Dự toán → Báo giá → Đơn hàng | 1, 2, 3, một phần 9 | — | Hoàn thành (GATE-DONE 2026-10-26) — [specs/p1-foundation-sales-chain](../specs/p1-foundation-sales-chain/plan.md) |
| P2 | Mua hàng & Kho: NCC, đề nghị mua, PO, mã vạch, vị trí kho, nhập/xuất/trả/kiểm kê, cảnh báo tồn, đối chiếu dự toán–thực tế, kiểm tra tồn trong dự toán | 5, một phần 2 và 9 | P1 | Hoàn thành (GATE-DONE 2026-10-31) — [specs/p2-purchasing-warehouse](../specs/p2-purchasing-warehouse/plan.md) |
| P3 | Sản xuất: lệnh sản xuất từ đơn hàng, phân công theo tủ, 6 công đoạn, ảnh/vấn đề, cảnh báo chậm/thiếu vật tư | 4 | P1, P2 | Hoàn thành (GATE-DONE 2026-11-03) — [specs/p3-production](../specs/p3-production/plan.md) |
| P4 | QC & Giao hàng: checklist xuất xưởng, lỗi/khắc phục, phiếu giao từng đợt, lắp đặt tại dự án, biên bản nghiệm thu | 6 | P3 | Hoàn thành (GATE-DONE 2026-11-22) — [specs/p4-qc-delivery](../specs/p4-qc-delivery/plan.md) |
| P5 | Kế toán: kế hoạch xuất HĐ, đợt thanh toán, thu tiền, công nợ KH/NCC, nhắc hạn | 7 | P1, P2, P4 | Chưa bắt đầu |
| P6 | Báo cáo & KPI: lãi lỗ dự kiến/thực tế theo đơn, KPI Sale/Kỹ thuật/Sản xuất theo công thức + trọng số | 8, phần còn lại của 9 | P1–P5 | Chưa bắt đầu |
| AI | Điền dự toán bằng AI + Mẫu dự toán: quản lý mẫu báo giá, chọn mẫu trên dự án, nút AI trên yêu cầu, Review Mode cho kỹ sư | 3 (mở rộng dự toán) | P1 | Hoàn thành (GATE-DONE 2026-11-26). Hạn chế còn lại: AI đọc bản quét nhiều tủ (như LSX-115) có thể lệch/thiếu dòng ở một tủ và thỉnh thoảng báo `AI_OUTPUT_INVALID` chưa rõ nguyên nhân; nút AI hiện dù chưa cấu hình; mất tiến trình khi rời trang giữa lúc chạy; lỗi tiếng Anh; độ tin cậy AI đều cao; cần kỹ sư kiểm tra; chưa kiểm live tải lại giữa lúc chạy; LocalStack dev mất file khi tạo lại container — [specs](../specs/ai-estimate-prefill/plan.md) |
| Lưới Excel | Lưới BOM màn Dự toán kiểu Excel: chọn nhiều ô, copy/paste TSV, điền loạt, undo/redo, nút Lưu một lần cho cả bản (xung đột 409), gõ mã có gợi ý và dán cột mã | 3 (mở rộng dự toán) | P1 | Hoàn thành (GATE-DONE 2026-12-08). Hạn chế còn lại: tra mã chính xác chỉ đọc 50 kết quả đầu; lỗi 400 chỉ đánh dấu ô số lượng/ghi chú; dòng nháp mới chưa có đơn giá — [specs](../specs/estimate-excel-grid/plan.md) |
| Lưới Excel B1 | Xoá hàng loạt (đánh dấu gạch ngang, hoàn tác được, áp dụng khi Lưu) và số lượng tủ đi cùng nút Lưu chung, trong một request bulk và một giao dịch (tối đa 200 thay đổi) | 3 (mở rộng dự toán) | Lưới Excel | Hoàn thành. Hạn chế còn lại: lỗi `delete`/404 chỉ hiện thông báo chung, không đánh dấu ô; quá 200 thay đổi phải lưu từng đợt — [specs](../specs/estimate-bulk-edit/plan.md) |
| Lưới Excel B2 | Đổi mã (gắn lại vật tư danh mục, tên/hãng/ĐVT và giá vốn lấy theo vật tư mới) và sửa tên/hãng/ĐVT của dòng tự do đã lưu, qua nháp và nút Lưu; dòng AI đổi mã được coi là đã xác nhận | 3 (mở rộng dự toán) | Lưới Excel B1 | Hoàn thành (GATE-DONE 2026-12-10). Hạn chế còn lại: tra mã chính xác chỉ đọc 50 kết quả đầu; lỗi 404 luôn báo "vật tư không còn trong danh mục" dù nguyên nhân có thể là tủ/dòng đã mất; bảng Gộp hiện giá trị nháp nhưng chưa đánh dấu dòng đã đổi; dán vào cột Mã vẫn bị bỏ qua; chưa kiểm trên giao diện thật dòng AI đổi mã; dòng chi phí và đơn giá (packet C) chưa làm — [specs](../specs/estimate-identity-edit/plan.md) |
| Lưới Excel C | Đơn giá của sales khi định giá bản đã gửi đi qua nháp: dán/điền nhiều ô cột Đơn giá, hoàn tác, nút Lưu một lần cho cả bản (route bulk một giao dịch, tối đa 1000 dòng), chặn Hoàn tất giá khi còn nháp | 3 (mở rộng dự toán) | Lưới Excel B2 | Hoàn thành (GATE-DONE 2026-12-10). Hạn chế còn lại: trần 1000 dòng chưa đo tải; route cũ `unit-cost` còn lỗi 500 với số dạng mũ (1e-7) và không còn nơi gọi; dấu đỏ ô giá sai còn sau khi hoàn tác; dòng chi phí (số tiền) vẫn lưu từng ô và lưới màn Báo giá chưa làm — [specs](../specs/estimate-unit-cost-grid/plan.md) |
| Lưới Excel D | Số tiền dòng chi phí đi qua nháp và nút Lưu chung với đơn giá (cùng route bulk, một giao dịch, tối đa 1000 mục gồm cả hai loại); màn Báo giá có nháp biên lợi nhuận với hoàn tác và lưới chọn, dán, điền, copy cho cột Biên lợi nhuận | 3 (mở rộng dự toán) | Lưới Excel C | Hoàn thành (GATE-DONE 2026-12-11). Hạn chế còn lại: trần 1000 mục chưa đo tải; route cũ `unit-cost` và `cost-lines/:lineId` còn nhưng không có nơi gọi, route cũ vẫn lỗi 500 với số dạng mũ; chưa thử trên trình duyệt thật việc kéo chuột qua nhiều tủ và Shift+bấm; vùng chọn không tự co khi refetch làm giảm số tủ; dấu đỏ còn lại nếu Lưu không làm đổi biên lợi nhuận đã lưu — [specs](../specs/estimate-cost-margin-grid/plan.md) |
| Lưới Excel E | Tự lưu nháp Dự toán trong trình duyệt (theo user, dự toán và số bản; hỏi Khôi phục/Bỏ khi mở lại) và thanh tab các dự toán đang mở ở màn chi tiết, nhớ qua reload, chấm vàng khi còn nháp, ✕ hỏi Lưu rồi đóng / Đóng bỏ nháp / Huỷ; đăng xuất xoá nháp và tab của user | 3 (mở rộng dự toán) | Lưới Excel D | Hoàn thành (GATE-DONE 2026-12-11, PR #26). Hạn chế còn lại: nháp chỉ nằm trong một trình duyệt, không đồng bộ giữa máy; hoàn tác không giữ qua reload hay đổi tab; "Đóng bỏ nháp" chỉ xoá nháp của bản mới nhất; chấm vàng cập nhật bằng polling mỗi giây; chưa thử trên giao diện thật nháp lỗi thời, lọc giá theo quyền và hết phiên; "đánh dấu ô đã xem" của issue #2 làm ở Lưới Excel F — [specs](../specs/estimate-multi-tab-autosave/plan.md) |
| Lưới Excel F | Dấu "Đã rà" theo dòng vật tư ở màn Dự toán, lưu ở server (ai rà, ngày rà): cột đầu lưới BOM; kỹ sư được giao, trưởng phòng kỹ thuật, giám đốc tick trên bản mới nhất (nháp hoặc đã gửi); đổi mã, tên, hãng, ĐVT, số lượng thì dấu tự mất; "Lập bản mới" giữ dấu; không chặn gửi dự toán | 3 (mở rộng dự toán) | Lưới Excel E | Hoàn thành (GATE-DONE 2026-12-12, PR #29; cần migration `1797072000000-add-estimate-line-review`). Hạn chế còn lại: không đánh dấu theo ô; chưa có "rà tất cả", bộ đếm, lọc dòng chưa rà; bảng Gộp chưa có cột; thông báo 409 khi tick vẫn ghi "trước khi lưu"; chưa thử trên giao diện thật "Lập bản mới", tài khoản giám đốc và dự toán đã báo giá — [specs](../specs/estimate-review-marks/plan.md) |

Nhóm 9 (liên kết tự động, phân quyền, audit) được thực hiện dần trong từng packet:
mỗi bước chuyển giao phát notification và ghi activity log ngay trong packet sở hữu bước đó.
