# Task 03 — List of lines not in catalog

Status: done

## Outcome
A user who may see it opens a list of estimate lines with no catalog item, to create the item by hand.

## Scope
- In: one read endpoint and one list screen; visibility: holders of `item:create` (purchasing); name, unit, brand, quantity, estimate code, request code.
- Out: any status, approval, auto-create or auto-relink.

## Coverage
- CP-03

## Ownership
- Modify: `backend/src/plugins/sales/estimate/estimate.controller.ts`, `services/estimate.service.ts`
- Create: `frontend/src/plugins/sales/estimate/components/NotInCatalogList.tsx` and its route page under `frontend/src/app/[locale]/sales/`
- Modify: `frontend/src/kernel/langs/{vi,en}/estimate.json`
- Read: `EstimateListPage.tsx`
- Wiring (reachability): `frontend/src/plugins/sales/estimate/{constants.ts,types.ts,estimate.feature.ts}`, `services/estimate.service.ts`, `hooks/api/useEstimate.ts`, `frontend/src/kernel/langs/{vi,en}/sales.json` (nav label)
- Create: `backend/src/plugins/sales/estimate/services/estimate-not-in-catalog.service.spec.ts`, `frontend/src/plugins/sales/estimate/tests/not-in-catalog-list.test.tsx`

## Steps
1. Query estimate BOM lines `item_id IS NULL` joined to panel, revision, estimate, request, within the data scope used by the module → code column blank for these lines.
2. Guard with `ITEM_CREATE`.
3. List screen with a link to the estimate; strings in both languages.

## Acceptance
- AC-04: only free lines are returned, only to the allowed permission.

## Dependencies
- task-01-free-bom-line.md

## Verification Plan
- Command: `docker compose exec backend npx jest src/plugins/sales/estimate` then `docker compose exec frontend npx vitest run src/plugins/sales/estimate`
- Named probe: new controller spec "lists only free lines, 403 without the permission"; new `not-in-catalog-list.test.tsx`
- Reachability: source level — jest and vitest in containers, `SKIP_DB_SPECS` unset
- Oracle: free lines present, catalog lines absent, 403 for a sales actor
- Counterexample: a catalog line in the response fails the spec
- Artifacts: ephemeral; none

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker compose exec backend npx jest src/plugins/sales/estimate && docker compose exec frontend npx vitest run src/plugins/sales/estimate
Exit: 0
Base: e799ddc0c9a69da4f4b328fe58237144b01a2853
Head: caec68c6d5576c72f4d3b61e97c21d17550b86ab34c2e907bc6cb5136743e433
```text
$ docker compose exec backend npx jest src/plugins/sales/estimate && docker compose exec frontend npx vitest run src/plugins/sales/estimate
PASS src/plugins/sales/estimate/services/estimate-pricing.service.spec.ts (25.084 s)
PASS src/plugins/sales/estimate/services/estimate.service.spec.ts (25.301 s)
PASS src/plugins/sales/estimate/services/estimate-read.port.spec.ts (31.687 s)
PASS src/plugins/sales/estimate/estimate.controller.spec.ts (33.403 s)
PASS src/plugins/sales/estimate/services/estimate-verify.service.spec.ts (9.01 s)
PASS src/plugins/sales/estimate/services/estimate-ai-prefill.service.spec.ts (9.472 s)
PASS src/plugins/sales/estimate/database/estimate-ai-fields.migration.spec.ts
PASS src/plugins/sales/estimate/database/allow-free-estimate-bom-line.migration.spec.ts
PASS src/plugins/sales/estimate/ai/openai-ai.client.spec.ts
PASS src/plugins/sales/estimate/database/estimate-pricing.migration.spec.ts
PASS src/plugins/sales/estimate/dto/bom-line.dto.spec.ts
PASS src/plugins/sales/estimate/services/estimate-totals.spec.ts
PASS src/plugins/sales/estimate/services/estimate-not-in-catalog.service.spec.ts
PASS src/plugins/sales/estimate/ai/extract-estimate-draft.spec.ts
PASS src/plugins/sales/estimate/database/estimate-ai-run-sql.spec.ts (6.196 s)
PASS src/plugins/sales/estimate/services/estimate-race.spec.ts (45.067 s)
Test Suites: 16 passed, 16 total
Tests:       361 passed, 361 total
Snapshots:   0 total
 ✓ src/plugins/sales/estimate/tests/not-in-catalog-list.test.tsx (4 tests) 556ms
 ✓ src/plugins/sales/estimate/tests/estimate-free-line.test.tsx (9 tests) 982ms
 ✓ src/plugins/sales/estimate/tests/request-estimate-section.test.tsx (12 tests) 432ms
 ✓ src/plugins/sales/estimate/tests/estimate-review-mode.test.tsx (8 tests) 2875ms
 ✓ src/plugins/sales/estimate/tests/estimate-pricing.test.tsx (12 tests) 2951ms
 ✓ src/plugins/sales/estimate/tests/estimate-stock-columns.test.tsx (5 tests) 506ms
 ✓ src/plugins/sales/estimate/tests/estimate-status-badge.test.tsx (5 tests) 157ms
 ✓ src/plugins/sales/estimate/tests/estimate-editor.test.tsx (23 tests) 4117ms
 ✓ src/plugins/sales/estimate/tests/estimate-totals.test.ts (4 tests) 25ms
 Test Files  9 passed (9)
      Tests  82 passed (82)
```
