# Task 01 — Free-hand BOM line (backend)

Status: done

## Outcome
An engineer can add a material that is not in the catalog to an estimate panel; it is stored with no catalog item and an empty code, copied into the quotation snapshot, and breaks no reader.

## Scope
- In: `item_id` nullable on `sales_estimate_bom_lines`; `CreateBomLineDto` takes `itemId` or `itemName` + `itemUnit` (+ optional `itemBrand`); `addBomLine` saves a free line with cost 0 and `item_code` `''`; `estimatedCostByItem` skips `item_id IS NULL`; the "no cost for" message names a free line by its name.
- Out: UI (task 02); list (task 03); any approval status; any cost input on the DTO.

## Coverage
- CP-01

## Ownership
- Modify: `backend/src/plugins/sales/estimate/entities/estimate-bom-line.entity.ts`, `dto/bom-line.dto.ts`, `services/estimate-edit.service.ts`, `services/estimate-pricing.service.ts`, `utils/estimate-revision.util.ts`
- Modify: `backend/src/plugins/sales/_shared/ports/order-material-read.port.ts`
- Create: `backend/src/plugins/sales/estimate/database/migrations/<timestamp>-allow-free-estimate-bom-line.ts`
- Read: `estimate.service.ts` (`copyTree` passes null through), `quotation-version.util.ts` (snapshot copies `itemId`), `inventory/material/services/estimate-vs-actual.service.ts`

## Steps
1. Migration drops NOT NULL on `item_id` only; entity and view types become `number | null` → typecheck lists every reader.
2. DTO: `itemId` optional; without it `itemName` and `itemUnit` are required and length-capped like the entity → 400 on a half-filled line.
3. `addBomLine` without `itemId`: save name, brand, unit, `itemCode: ''`, `unitCost: 0` → row stored.
4. `estimatedCostByItem`: add `AND b.item_id IS NOT NULL` → no key 0.
5. `complete()` error text uses the name when the code is empty.
6. Fix any other reader the typecheck flags without widening the change; confirm the snapshot of a free line saves.

## Acceptance
- AC-01: a free line saves, appears in the estimate view, and is present in a new quotation version with `item_id` NULL and empty code.
- AC-02: `estimatedCostByItem` omits free lines and keeps catalog totals.

## Dependencies
- none

## Verification Plan
- Command: `docker compose exec backend npx jest src/plugins/sales/estimate src/plugins/sales/_shared src/plugins/inventory/material src/plugins/sales/quotation/services/quotation-version.service.spec.ts`
- Named probe: new `estimate.service.spec.ts` "stores a free-hand line…" and `quotation-version.service.spec.ts` "copies a free-hand estimate line…"; new spec "estimatedCostByItem skips free lines"; one fixture row with `item_id` NULL added to `estimate-vs-actual.service.spec.ts`
- Reachability: source level — apply the new migration first (restart the backend container so it runs), because the DB specs use the live Postgres and run no migration; then jest in the backend container; `SKIP_DB_SPECS` unset
- Oracle: the new specs pass and executed-test count is above zero; the stored row has `item_id` NULL, `item_code` `''`; the cost map has no key `0`
- Counterexample: a DTO with neither `itemId` nor `itemName` must return 400; removing the `IS NOT NULL` filter must fail the cost spec
- Artifacts: ephemeral; none

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker compose exec backend npx jest src/plugins/sales/estimate src/plugins/sales/_shared src/plugins/inventory/material src/plugins/sales/quotation/services/quotation-version.service.spec.ts
Exit: 0
Base: e799ddc0c9a69da4f4b328fe58237144b01a2853
Head: caec68c6d5576c72f4d3b61e97c21d17550b86ab34c2e907bc6cb5136743e433
```text
$ docker compose exec backend npx jest src/plugins/sales/estimate src/plugins/sales/_shared src/plugins/inventory/material src/plugins/sales/quotation/services/quotation-version.service.spec.ts
PASS src/plugins/sales/estimate/services/estimate-read.port.spec.ts (26.466 s)
PASS src/plugins/sales/estimate/services/estimate-pricing.service.spec.ts (26.734 s)
PASS src/plugins/sales/estimate/services/estimate.service.spec.ts (26.829 s)
PASS src/plugins/sales/estimate/estimate.controller.spec.ts (28.221 s)
PASS src/plugins/sales/estimate/services/estimate-race.spec.ts (29.068 s)
PASS src/plugins/inventory/material/services/shortage-notice-audience.spec.ts (8.674 s)
PASS src/plugins/inventory/material/material.controller.spec.ts (9.371 s)
PASS src/plugins/inventory/material/services/estimate-vs-actual.service.spec.ts (11.802 s)
PASS src/plugins/sales/estimate/services/estimate-verify.service.spec.ts (9.673 s)
PASS src/plugins/sales/quotation/services/quotation-version.service.spec.ts (12.42 s)
PASS src/plugins/sales/estimate/ai/openai-ai.client.spec.ts
PASS src/plugins/sales/estimate/database/estimate-ai-run-sql.spec.ts (6.291 s)
PASS src/plugins/sales/_shared/ports/order-finance.port.spec.ts
PASS src/plugins/sales/_shared/ports/request-status.port.spec.ts
PASS src/plugins/inventory/material/services/reservation.service.spec.ts
PASS src/plugins/sales/estimate/services/estimate-ai-prefill.service.spec.ts (8.825 s)
PASS src/plugins/inventory/material/services/reservation-race.spec.ts (5.699 s)
PASS src/plugins/inventory/material/services/material.service.spec.ts
PASS src/plugins/sales/estimate/services/estimate-not-in-catalog.service.spec.ts
PASS src/plugins/sales/_shared/ports/order-production.port.spec.ts
PASS src/plugins/inventory/material/services/shortage-alert.service.spec.ts
PASS src/plugins/sales/_shared/ports/order-material-read.port.spec.ts
PASS src/plugins/sales/_shared/utils/request-scope.util.spec.ts
PASS src/plugins/sales/estimate/ai/extract-estimate-draft.spec.ts
PASS src/plugins/sales/_shared/utils/sales-document-code.util.spec.ts
PASS src/plugins/sales/estimate/database/estimate-ai-fields.migration.spec.ts
PASS src/plugins/sales/estimate/database/allow-free-estimate-bom-line.migration.spec.ts
PASS src/plugins/sales/_shared/ports/order-lifecycle-registry.spec.ts
PASS src/plugins/sales/estimate/services/estimate-totals.spec.ts
PASS src/plugins/sales/_shared/ports/request-close-registry.spec.ts
PASS src/plugins/sales/estimate/dto/bom-line.dto.spec.ts
PASS src/plugins/sales/estimate/database/estimate-pricing.migration.spec.ts
Test Suites: 32 passed, 32 total
Tests:       542 passed, 542 total
Snapshots:   0 total
```
