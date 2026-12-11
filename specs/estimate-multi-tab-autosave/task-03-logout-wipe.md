# Task 03 — Xoá nháp và tab của user khi đăng xuất

Status: done

## Outcome
Đăng xuất chủ động dừng ghi, huỷ timer và xoá nháp cùng danh sách tab của đúng user đó; hết phiên thì giữ.

## Scope
- In: `logout` lấy `userId` từ state trước `clearTokens()`, gọi `disableDraftWrites()`, `clearStoredDraftsOf(userId)` và xoá khoá tab đúng của user, cạnh `clearAllListViewState()`.
- Out: `clearTokens` ở các đường hết phiên; đăng xuất từ tab trình duyệt khác.

## Coverage
- CP-03

## Ownership
- Modify: `frontend/src/kernel/core/auth/AuthContext.tsx`, `frontend/src/kernel/core/auth/tests/auth-query-cache.test.tsx`
- Read: `frontend/src/plugins/sales/estimate/utils/draft-storage.ts`, `frontend/src/kernel/core/auth/tokens.ts`

## Steps
1. Giữ `user.id` ở ref hoặc đọc từ state ngay đầu `logout`; gọi các hàm xoá trước `clearTokens()`.
2. Test: user 30 có nháp và tab, đăng xuất → khoá của 30 mất, khoá của 3 còn; `pagehide` sau đăng xuất không ghi lại; mô phỏng hết phiên → khoá còn.

## Acceptance
- AC-03 (phần đăng xuất): theo criterion trong plan.

## Dependencies
- task-01-draft-storage.md

## Verification Plan
- Command: `docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/draft-storage.test.ts src/kernel/core/auth/tests/auth-query-cache.test.tsx`
- Named probe: "logout removes this user's estimate keys", "logout keeps another user's keys", "no draft write after logout", "expiry keeps the keys"
- Reachability: source — vitest trong `panelx-frontend`; cách kích đường hết phiên (:115/:142/:258) trong test hiện có `[UNVERIFIED: đọc auth-query-cache.test.tsx]`
- Oracle: assert trên `localStorage` sau `logout()` và sau `pagehide`
- Counterexample: xoá theo tiền tố `panelx.estimate-tabs.3` phải làm "logout keeps another user's keys" fail; ghi ở `pagehide` sau đăng xuất phải làm "no draft write after logout" fail
- Artifacts: không

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker exec panelx-frontend npx vitest run src/plugins/sales/estimate/tests/draft-storage.test.ts src/kernel/core/auth/tests/auth-query-cache.test.tsx
Exit: 0
Base: 74e6c666b37f8f599d7e079976e1410af6070f7e
Head: 561c983ef94150971c0bf0f341952eff494c058c23d7014c916b1e8a29c2473f
```text

 RUN  v4.1.10 /app

 ✓ src/plugins/sales/estimate/tests/draft-storage.test.ts (12 tests) 40ms
 ✓ src/kernel/core/auth/tests/auth-query-cache.test.tsx (7 tests) 184ms

 Test Files  2 passed (2)
      Tests  19 passed (19)
   Start at  15:33:05
   Duration  2.99s (transform 1.72s, setup 754ms, import 1.77s, tests 224ms, environment 1.94s)
```
