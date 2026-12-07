# Task 02 — Free line input, label, stock-read fix (frontend)

Status: done

## Outcome
In the estimate editor an engineer adds a free-hand material beside the catalog picker; a line without a catalog item shows a "not in catalog" label and a "—" code, and the stock availability read keeps working.

## Scope
- In: free-line entry (name, unit, brand; quantity 1 on add); label on `itemId == null`; null ids filtered from the stock read; an empty code shown as the project's empty value in the estimate grid, the quotation BOM table and the order lines (D-01); vi and en strings.
- Out: the purchasing list; any cost input.

## Coverage
- CP-02

## Ownership
- Modify: `frontend/src/plugins/sales/estimate/components/EstimateBomGrid.tsx`, `EstimateItemPicker.tsx`, `frontend/src/plugins/sales/estimate/types.ts`
- Create: `frontend/src/plugins/sales/estimate/components/EstimateFreeLineForm.tsx`, `frontend/src/plugins/sales/estimate/tests/estimate-free-line.test.tsx`
- Modify: `frontend/src/plugins/sales/quotation/components/QuotationPanelBom.tsx`, `frontend/src/plugins/sales/order/components/OrderLines.tsx` (empty code only)
- Create: `frontend/src/plugins/sales/quotation/tests/quotation-panel-bom-free-code.test.tsx`, `frontend/src/plugins/sales/order/tests/order-lines-free-code.test.tsx`
- Read: `useStockAvailability.ts` (left unchanged; the grid filters null ids before calling it)
- Modify: `frontend/src/kernel/langs/vi/estimate.json`, `frontend/src/kernel/langs/en/estimate.json`

## Steps
1. Type `itemId` as `number | null`; the add call sends the free fields → matches task 01.
2. Free-line control and label; empty code shows "—".
3. Filter null from `revisionItemIds` and the required-quantity map → one free line no longer sends `itemIds=1,2,null` (400 today by `stock-filter.dto.ts:31,76`).
4. Strings in both languages; run the i18n script.

## Acceptance
- AC-03: a free line adds and shows the label; a catalog line shows none; the stock request contains only numeric ids.

## Dependencies
- task-01-free-bom-line.md

## Verification Plan
- Command: `docker compose exec frontend npx vitest run src/plugins/sales/estimate src/plugins/sales/quotation src/plugins/sales/order` then `docker compose exec frontend npm run lint:i18n`
- Named probe: new `estimate-free-line.test.tsx` "labels a free line" and "stock read omits null ids"
- Reachability: source level — vitest in the frontend container
- Oracle: label only on the null row; request ids equal the catalog ids
- Counterexample: a revision of only free lines must send no stock request with `null`
- Artifacts: ephemeral; none

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker compose exec frontend npx vitest run src/plugins/sales/estimate src/plugins/sales/quotation src/plugins/sales/order && docker compose exec frontend npm run lint:i18n
Exit: 0
Base: e799ddc0c9a69da4f4b328fe58237144b01a2853
Head: caec68c6d5576c72f4d3b61e97c21d17550b86ab34c2e907bc6cb5136743e433
```text
$ docker compose exec frontend npx vitest run src/plugins/sales/estimate src/plugins/sales/quotation src/plugins/sales/order && docker compose exec frontend npm run lint:i18n
 ✓ src/plugins/sales/order/tests/order-detail.test.tsx (11 tests) 2774ms
 ✓ src/plugins/sales/quotation/tests/approval-panel.test.tsx (38 tests) 1989ms
 ✓ src/plugins/sales/quotation/tests/quotation-editor.test.tsx (20 tests) 5134ms
 ✓ src/plugins/sales/estimate/tests/estimate-review-mode.test.tsx (8 tests) 3228ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx (12 tests) 3416ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx (23 tests) 4956ms
 ✓ src/plugins/sales/quotation/tests/quotation-terms-editor.test.tsx (5 tests) 967ms
 ✓ src/plugins/sales/estimate/tests/estimate-free-line.test.tsx (9 tests) 1189ms
 ✓ src/plugins/sales/quotation/tests/quotation-preview-panel.test.tsx (9 tests) 928ms
 ✓ src/plugins/sales/order/tests/quotation-order-section.test.tsx (7 tests) 785ms
 ✓ src/plugins/sales/quotation/tests/request-quotation-section.test.tsx (5 tests) 745ms
 ✓ src/plugins/sales/estimate/tests/request-estimate-section.test.tsx (12 tests) 653ms
 ✓ src/plugins/sales/quotation/tests/quotation-feedback-log.test.tsx (4 tests) 1027ms
 ✓ src/plugins/sales/estimate/tests/not-in-catalog-list.test.tsx (4 tests) 833ms
 ✓ src/plugins/sales/quotation/tests/quotation-panel-bom-free-code.test.tsx (2 tests) 237ms
 ✓ src/plugins/sales/order/tests/order-lines-free-code.test.tsx (2 tests) 302ms
 ✓ src/plugins/sales/order/tests/order-notification.test.ts (3 tests) 117ms
 ✓ src/plugins/sales/estimate/tests/estimate-status-badge.test.tsx (5 tests) 216ms
 ✓ src/plugins/sales/quotation/tests/quotation-pricing.test.ts (16 tests) 62ms
 ✓ src/plugins/sales/quotation/tests/map-quotation-api-errors.test.ts (2 tests) 49ms
 ✓ src/plugins/sales/estimate/tests/estimate-stock-columns.test.tsx (5 tests) 267ms
 ✓ src/plugins/sales/order/tests/map-order-api-errors.test.ts (2 tests) 30ms
 ✓ src/plugins/sales/estimate/tests/estimate-totals.test.ts (4 tests) 25ms
 Test Files  23 passed (23)
      Tests  208 passed (208)
> panelxerp-frontend@0.1.0 lint:i18n
 ✓ src/kernel/core/tests/i18n-enum-conformance.test.ts (7 tests) 7912ms
 Test Files  1 passed (1)
      Tests  7 passed (7)
```
