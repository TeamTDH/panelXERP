# Task 01 — Kho nháp, ghi/flush an toàn, lọc giá, dọn 14 ngày

Status: done

## Outcome
Có module đọc/ghi/xoá nháp Dự toán trong `localStorage` theo khoá user + dự toán + số bản; hook ghi không bao giờ xoá nháp chưa kịp chọn, không ghi lại sau Save, và `useDraftHistory` nhận nháp khôi phục không tạo bước hoàn tác.

## Scope
- In: `draft-storage.ts` (khoá `panelx.estimate-draft.<userId>.<estimateId>.<revision>`, `{v:1, savedAt, baseUpdatedAt, drafts}`; đọc/ghi/xoá/`hasStoredDraft`; `clearStoredDraftsOf(userId)` theo tiền tố có dấu chấm; cờ `disableDraftWrites()`; lọc khoá giá theo quyền; dọn nháp quá 14 ngày; nuốt lỗi quota và JSON hỏng); `useDraftPersistence` (500 ms, flush khi unmount/đổi khoá/`pagehide`/ẩn tab, ghi từ `present` mới nhất vào khoá đã chụp, cờ `touched`, tham số `pending`; trả `touch()` và `clear()`); `hydrate(drafts)` trong `useDraftHistory`; `setup.ts` xoá `localStorage` trước mỗi test.
- Out: thanh khôi phục, wiring trang, đăng xuất, tab.

## Coverage
- CP-01
- CP-03

## Ownership
- Create: `frontend/src/plugins/sales/estimate/utils/draft-storage.ts`, `frontend/src/plugins/sales/estimate/hooks/useDraftPersistence.ts`, `frontend/src/plugins/sales/estimate/tests/draft-storage.test.ts`, `frontend/src/plugins/sales/estimate/tests/draft-persistence.test.tsx`
- Modify: `frontend/src/plugins/sales/estimate/hooks/useDraftHistory.ts`, `frontend/src/plugins/sales/estimate/tests/draft-history.test.ts`, `frontend/src/test/setup.ts`
- Read: `frontend/src/kernel/core/lib/list-view-state.ts`, `frontend/src/kernel/core/components/layout/use-sidebar-collapsed.ts`, `frontend/src/plugins/sales/estimate/utils/estimate-drafts.ts`

## Steps
1. `draft-storage.ts`: hàm khoá, đọc/ghi/xoá, `hasStoredDraft`, `clearStoredDraftsOf`, `purgeExpired(now)`, `filterPriceKeys(drafts, canSeePrices)`; mọi hàm không ném khi `localStorage` lỗi; `userId` không phải số nguyên dương thì không làm gì.
2. `useDraftHistory`: thêm `hydrate(drafts)` (đặt `present`, `past/future` rỗng).
3. `useDraftPersistence({userId, estimateId, revision, baseUpdatedAt, canSeePrices, present, pending})`: `touched` đặt true bởi `touch()` (do set/setMany/undo/redo gọi, `hydrate` thì không); không ghi/xoá khi `!touched` hoặc `pending`; xoá khoá khi rỗng sau `touched`; `clear()` (Save/reset/Bỏ) luôn xoá khoá, huỷ timer, đặt `touched=false`, kể cả khi `touched` đang false; cleanup flush đồng bộ; timer huỷ khi đổi khoá; cờ `disableDraftWrites` chặn mọi ghi.
4. `setup.ts`: `localStorage.clear()` cạnh `sessionStorage.clear()`.
5. Test đơn vị theo Acceptance.

## Acceptance
- AC-01: ghi sau 500 ms; flush khi unmount, đổi khoá, `pagehide`; không ghi/xoá trước `touched` hay khi `pending` (gõ khi `pending` cũng không ghi); không ghi `:lookup`; `clear()` xoá khoá dù `touched=false` (Khôi phục rồi Lưu) và không bị ghi lại; `userId` null → không làm gì rồi có số thì chạy; `setItem` ném quota không văng; JSON hỏng đọc ra `null`; `hydrate` không thêm bước hoàn tác.
- AC-03 (phần kho): khoá giá bị bỏ khi không có quyền (ghi và đọc); nháp quá 14 ngày bị dọn; `clearStoredDraftsOf(3)` không xoá khoá của user 30.

## Dependencies
- none

## Verification Plan
- Command: `docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/draft-storage.test.ts src/plugins/sales/estimate/tests/draft-persistence.test.tsx src/plugins/sales/estimate/tests/draft-history.test.ts`
- Named probe: "writes after the debounce", "flushes on unmount", "flushes on pagehide", "does not delete the stored draft before a change", "holds writes while restore is pending", "typing while pending writes nothing", "clear removes the key even when untouched", "no write after Save cleared", "skips lookup keys", "ignores a null user id", "survives a full storage", "reads corrupt JSON as null", "hydrate adds no undo step", "drops price keys without permission", "purges drafts older than 14 days", "clearing user 3 keeps user 30"
- Reachability: source — vitest chạy trong container `panelx-frontend` (khởi động lại container trước khi chạy, xem memory docker-watch)
- Oracle: assert trên nội dung `localStorage` giả, `canUndo` và số lần `setItem`/`removeItem`
- Counterexample: xoá khoá khi `present` rỗng ở lần mount đầu phải làm "does not delete the stored draft before a change" fail; ghi mỗi phím phải làm "writes after the debounce" fail; tiền tố không dấu chấm phải làm "clearing user 3 keeps user 30" fail
- Artifacts: không (kết quả lệnh)

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/draft-storage.test.ts src/plugins/sales/estimate/tests/draft-persistence.test.tsx src/plugins/sales/estimate/tests/draft-history.test.ts
Exit: 0
Base: 74e6c666b37f8f599d7e079976e1410af6070f7e
Head: 561c983ef94150971c0bf0f341952eff494c058c23d7014c916b1e8a29c2473f
```text

 RUN  v4.1.10 /app

 ✓ src/plugins/sales/estimate/tests/draft-storage.test.ts (12 tests) 50ms
 ✓ src/plugins/sales/estimate/tests/draft-persistence.test.tsx (13 tests) 118ms
 ✓ src/plugins/sales/estimate/tests/draft-history.test.ts (21 tests) 130ms

 Test Files  3 passed (3)
      Tests  46 passed (46)
   Start at  15:32:58
   Duration  5.01s (transform 3.90s, setup 1.07s, import 4.11s, tests 299ms, environment 4.34s)
```
