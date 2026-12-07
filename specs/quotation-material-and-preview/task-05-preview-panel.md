# Task 05 — Preview panel on the draft page

Status: done

## Outcome
On the draft quotation page a user sees the PDF preview beside the pricing editor, refreshed once after each save, with an XLSX preview download.

## Scope
- In: preview panel (PDF from a blob URL), refresh after a successful save, loading and error states, XLSX download, vi and en strings.
- Out: preview of unsaved input; editor changes beyond triggering the refresh.

## Coverage
- CP-05

## Ownership
- Modify: `frontend/src/plugins/sales/quotation/components/QuotationDetailPage.tsx`
- Create: `frontend/src/plugins/sales/quotation/components/QuotationPreviewPanel.tsx`
- Modify: `frontend/src/kernel/langs/vi/quotation.json`, `frontend/src/kernel/langs/en/quotation.json`
- Modify: `frontend/src/plugins/sales/quotation/constants.ts` (preview route), `frontend/src/plugins/sales/quotation/services/quotation.service.ts` (a preview fetch that takes an abort signal; the current export fetch takes none)
- Read: `QuotationPricingEditor.tsx`

## Steps
1. Fetch the preview with the app's authenticated axios path (a bare `<iframe src>` would answer 401) and show a blob URL → revoked on refresh and unmount.
2. Use `useQuery` keyed by a refresh key so a new key aborts the old request; bump the key only on a successful pricing or terms save → one refetch per save, an older response ignored.
3. States: loading, error with retry, hidden for a user without `quotation:export`.
4. Strings in both languages; run the i18n script.

## Acceptance
- AC-08: opening a draft shows the preview; a successful pricing or terms save refetches once; a stale response is ignored.

## Dependencies
- task-04-draft-preview-backend.md

## Verification Plan
- Command: `docker compose exec frontend npx vitest run src/plugins/sales/quotation` then `docker compose exec frontend npm run lint:i18n`
- Named probe: new `quotation-preview-panel.test.tsx` "refetches once after save, ignores stale, revokes the old URL"
- Reachability: source level — vitest in the frontend container; live level — UI walkthrough on a real draft with the demo data kept
- Oracle: one fetch on mount, one after a save, the previous URL revoked
- Counterexample: a failed fetch renders the error state with retry, not a blank frame
- Artifacts: ephemeral; none

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker compose exec frontend npx vitest run src/plugins/sales/quotation && docker compose exec frontend npm run lint:i18n
Exit: 0
Base: e799ddc0c9a69da4f4b328fe58237144b01a2853
Head: caec68c6d5576c72f4d3b61e97c21d17550b86ab34c2e907bc6cb5136743e433
```text
$ docker compose exec frontend npx vitest run src/plugins/sales/quotation && docker compose exec frontend npm run lint:i18n
 ✓ src/plugins/sales/quotation/tests/quotation-terms-editor.test.tsx (5 tests) 936ms
 ✓ src/plugins/sales/quotation/tests/quotation-preview-panel.test.tsx (9 tests) 769ms
 ✓ src/plugins/sales/quotation/tests/approval-panel.test.tsx (38 tests) 2240ms
 ✓ src/plugins/sales/quotation/tests/request-quotation-section.test.tsx (5 tests) 696ms
 ✓ src/plugins/sales/quotation/tests/quotation-feedback-log.test.tsx (4 tests) 899ms
 ✓ src/plugins/sales/quotation/tests/quotation-panel-bom-free-code.test.tsx (2 tests) 106ms
 ✓ src/plugins/sales/quotation/tests/map-quotation-api-errors.test.ts (2 tests) 23ms
 ✓ src/plugins/sales/quotation/tests/quotation-pricing.test.ts (16 tests) 47ms
 ✓ src/plugins/sales/quotation/tests/quotation-editor.test.tsx (20 tests) 2842ms
 Test Files  9 passed (9)
      Tests  101 passed (101)
> panelxerp-frontend@0.1.0 lint:i18n
 ✓ src/kernel/core/tests/i18n-enum-conformance.test.ts (7 tests) 7846ms
 Test Files  1 passed (1)
      Tests  7 passed (7)
```

Live level (real stack, containers restarted first): engineer_a added a free-hand line in the UI (stored with item_id NULL, empty code, cost 0) and submitted; purchasing opened `/sales/estimates/not-in-catalog` and saw it; sales_a opened draft quotation 01-07122026/BG: the preview showed the customer layout with the draft mark and a "—" code; the backend logged one `preview.pdf` request on open and two after one pricing save; `export.pdf` of the draft still answered 409. Demo data kept: request YC_2026_0044, estimate DT_2026_0036, quotation 01-07122026/BG.
