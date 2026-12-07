# Task 04 — Draft preview PDF/XLSX (backend)

Status: done

## Outcome
`GET /quotations/:id/preview.pdf` and `/preview.xlsx` return the newest saved version in the customer layout, marked as a draft, only to holders of `quotation:export`; the existing export routes behave exactly as before.

## Scope
- In: two preview routes; a `draft` flag on the render input; a draft mark on every PDF page and in the XLSX; a consistent read; "—" for an empty item code.
- Out: preview of unsaved input; any change to approved/confirmed output, except that an empty item code prints "—" there too (user decision D-01: the same free-hand code reads the same everywhere).

## Coverage
- CP-04

## Ownership
- Modify: `backend/src/plugins/sales/quotation/services/quotation-pdf.service.ts`, `quotation.controller.ts`, `quotation.controller.spec.ts`
- Modify: `backend/src/plugins/sales/quotation/utils/quotation-pdf.render.ts`, `quotation-xlsx.render.ts`, `quotation-document.util.ts`
- Modify (tests): `quotation-pdf.render.spec.ts`, `quotation-pdf.service.spec.ts`, `quotation-db.helper-spec.ts` (free-hand panel option, from task 01), `services/quotation-version.service.spec.ts` (task 01 test)
- Create: `utils/fixtures/quotation-approved.golden.{pdf.txt,sheet1.xml,sharedStrings.xml}` (generated from the renderers at HEAD, before any edit)

## Steps
0. Before any edit, render the spec's long fixture with the unchanged renderer (`compress: false`), drop the `(D:…Z)` date line and the `/ID [...]` line, and commit that text as the golden fixture; do the same for the XLSX sheet XML (`xl/worksheets/sheet1.xml`) → a baseline that exists before the change.
1. `QuotationDocument.draft?: boolean`, default false → existing callers untouched.
2. PDF: stamp the mark with the registered bold font (BeVietnamPro, `quotation-pdf.render.ts:52-53`) at fill opacity < 1 on the first page and on every `pageAdded`; XLSX: a header cell → no other layout change.
3. Service `previewPdf`/`previewXlsx` share `load()` with the status gate skipped, and read the quotation, version and tree inside one `REPEATABLE READ` transaction → total always matches the lines.
4. Routes use `QUOTATION_EXPORT` (not read) and send no-store headers.
5. Map an empty `itemCode` to "—" in the document.

## Acceptance
- AC-05: an actor with `quotation:read` but not `quotation:export` gets 403 on both routes; data scope still answers 404.
- AC-06: a draft yields a PDF whose count of opacity graphics-state operators (`/ExtGState` entries; none exist in today's output) equals its page count, and an XLSX with the mark.
- AC-07: for an approved or confirmed version, the normalised PDF text and the XLSX sheet XML equal the golden from Step 0.

## Dependencies
- none

## Verification Plan
- Command: `docker compose exec backend npx jest src/plugins/sales/quotation`
- Named probe: new render spec cases "mark on every page" and "approved output unchanged (normalised)"; `quotation.controller.spec.ts` rows for the two preview routes (permission `quotation:export`, a read-only actor gets 403); service spec "previews a draft"
- Reachability: source level — jest in the backend container; `SKIP_DB_SPECS` unset
- Oracle: mark count equals page count; the normalised approved output equals the golden committed in Step 0
- Counterexample: an approved render carrying the mark must fail; the old export route must still answer 409 for a draft
- Artifacts: ephemeral; none

## Failure Protocol
On a failed Step or Verification Plan run: stop; do not widen scope, change the Command, or weaken a test; record observed versus expected; repair only the cited cause; after three failed rounds, stop and ask the user.

## Receipt

Verification: PASS
Command: docker compose exec backend npx jest src/plugins/sales/quotation
Exit: 0
Base: e799ddc0c9a69da4f4b328fe58237144b01a2853
Head: caec68c6d5576c72f4d3b61e97c21d17550b86ab34c2e907bc6cb5136743e433
```text
$ docker compose exec backend npx jest src/plugins/sales/quotation
PASS src/plugins/sales/quotation/services/quotation-feedback.service.spec.ts (14.449 s)
PASS src/plugins/sales/quotation/utils/quotation-pdf.render.spec.ts (5.234 s)
PASS src/plugins/sales/quotation/services/quotation-code.spec.ts
PASS src/plugins/sales/quotation/services/quotation-pricing.spec.ts
PASS src/plugins/sales/quotation/utils/quotation-document.util.spec.ts
PASS src/plugins/sales/quotation/config/quotation-letterhead.config.spec.ts
PASS src/plugins/sales/quotation/services/quotation-version.service.spec.ts (23.724 s)
PASS src/plugins/sales/quotation/services/quotation-approval.service.spec.ts (26.598 s)
PASS src/plugins/sales/quotation/services/quotation-pdf.service.spec.ts (26.76 s)
PASS src/plugins/sales/quotation/quotation.controller.spec.ts (42.186 s)
Test Suites: 10 passed, 10 total
Tests:       183 passed, 183 total
Snapshots:   0 total
```
