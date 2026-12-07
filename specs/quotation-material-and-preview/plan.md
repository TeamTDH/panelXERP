# Free-hand materials on estimates and draft quotation preview
Specs-Contract: process-first-ready-v1

## Scope decision (GATE-SCOPE — 2026-12-07)
- Existing:
  - A BOM line must reference a catalog item: `itemId @Min(1)` at `backend/src/plugins/sales/estimate/dto/bom-line.dto.ts:25-28`; `estimate_bom_lines.item_id` and `item_code` are NOT NULL (`estimate-bom-line.entity.ts:17,20-21`, `1792856909735-init-estimate.ts:99`). The quotation snapshot already allows `item_id` null (`quotation-bom-line.entity.ts:23-24`) but `item_code` is NOT NULL (`init-quotation.ts:111`).
  - Catalog reference price is copied as unit cost on add, 0 when none: `estimate-edit.service.ts:153`; Sales prices lines later and `complete()` refuses any cost 0 (`estimate-pricing.service.ts:134-143`).
  - Export is refused unless the newest version is approved/confirmed (`quotation-pdf.service.ts:101`) and needs `quotation:export` (`quotation.controller.ts:386,408`).
  - Renderers: `quotation-pdf.render.ts`, `quotation-xlsx.render.ts`, `quotation-document.util.ts`.
  - Order demand is already null-safe (`order-material-read.port.ts:245,283`); the per-item cost query is not (`:202-211`).
- Minimum change: (1) an engineer adds a free-hand material, not in the catalog, on an estimate panel; it is labelled and listed for purchasing. (2) A draft quotation previews as a watermarked PDF/XLSX on its page, refreshed after each save.
- Expansion signals: more than eight files across backend and frontend; the two outcomes are independent, so they ship separately (tasks 01-03 and 04-05).
- User decision: CUT — quick estimate creation was dropped by the user (2026-12-07); label + list kept for free lines; preview in PDF and XLSX.

## Out of scope
- Quick quotation / creating an estimate together with a quotation.
- A catalog proposal workflow (status, approve/reject, auto-create the item, auto-relink): label and list only.
- Previewing unsaved input; the preview shows the saved draft and refreshes after each save.
- Any change to price computation, approval, confirmation, or who may write estimates.
- Cost of free lines in the estimate-vs-actual "estimated" total: they are excluded and listed as a known limitation at GATE-DONE (`estimate-vs-actual.service.ts:169-172,201-219`).

## Decisions
| ID | Chosen | Rejected | Why | Load-bearing assumption | Break signal → response |
|---|---|---|---|---|---|
| D-01 | Free line = `item_id` NULL and `item_code` `''`, shown as "—"; no new column or status | New `item_code` nullability on three tables; generated placeholder codes | User choice; no migration for the code | Every reader tolerates an empty code string | A reader throws on `''` → fix that reader inside task 01 |
| D-02 | Free line cost starts 0; Sales prices it with the existing unit-cost endpoint | Engineer types cost | Engineers lack `estimate:price`; same path as a catalog item with no reference price | `setUnitCost` works on any line id | Pricing refuses a free line → fix in task 01 |
| D-03 | Preview reads the saved newest version through the existing renderers, behind `quotation:export`, marked as draft | HTML re-implementation; `quotation:read` | One layout source; the export boundary is kept | A `draft` flag changes no approved output | Approved export changes → remove the flag path |

## Coverage profile
| ID | Outcome | Change kinds | Material surfaces | Ambiguity/action | Risk/evidence | Required proof |
|---|---|---|---|---|---|---|
| CP-01 | A free-hand line saves on an estimate and survives into the quotation snapshot | modify, migrate | Data/schema, API | none | elevated: shared contract, three tables | source |
| CP-02 | A free line shows a "not in catalog" label and stock reads do not break | modify | Interaction/UI | none | routine | source |
| CP-03 | Purchasing can list lines not in catalog | add | API, Interaction/UI | none (user: purchasing, 2026-12-07) | routine | source |
| CP-04 | A draft quotation previews as watermarked PDF/XLSX; approved/confirmed output is unchanged | add, modify | API, security | none | elevated: customer-facing document | source |
| CP-05 | The draft page shows the preview and refreshes after each save | add | Interaction/UI | none (user confirmed, 2026-12-07) | routine | source + live |

## Acceptance criteria
| ID | EARS criterion | Proof |
|---|---|---|
| AC-01 | When an engineer adds a BOM line with a name and unit but no `itemId`, the system shall store it with `item_id` NULL and `item_code` empty, and copy it to the quotation snapshot. | `docker compose exec backend npx jest src/plugins/sales/estimate` |
| AC-02 | While free lines exist, `estimatedCostByItem` shall omit them and keep every catalog total. | `docker compose exec backend npx jest src/plugins/sales/_shared src/plugins/inventory/material` |
| AC-03 | While a line has no catalog item, the editor shall label it and the stock read shall omit its id. | `docker compose exec frontend npx vitest run src/plugins/sales/estimate` |
| AC-04 | When a holder of `item:create` requests the list, the system shall return only free lines. | `docker compose exec backend npx jest src/plugins/sales/estimate` |
| AC-05 | When an actor without `quotation:export` requests a preview, the system shall answer 403. | `docker compose exec backend npx jest src/plugins/sales/quotation` |
| AC-06 | When a draft is previewed, the system shall return a PDF whose draft-mark count (opacity graphics-state operators, none exist today) equals its page count, and an XLSX with the mark. | same as AC-05 |
| AC-07 | When a version is approved or confirmed, the exported PDF/XLSX content shall equal a golden captured from the unchanged renderer, after dropping the PDF `(D:…Z)` date and `/ID` lines. | `docker compose exec backend npx jest src/plugins/sales/quotation/utils` |
| AC-08 | When the pricing or terms save succeeds, the preview shall refetch once and ignore an older response. | `docker compose exec frontend npx vitest run src/plugins/sales/quotation` |

Every proof runs without `SKIP_DB_SPECS` and a run that executes zero tests is not a pass (`quotation-db.helper-spec.ts:44-45`).

## Tasks
| # | Task | Priority | Criteria | Primary ownership | Dependencies | Status |
|---|---|---|---|---|---|---|
| 01 | Free-hand BOM line (backend) | P1 | AC-01, AC-02 | `estimate-bom-line.entity.ts`, `bom-line.dto.ts`, `estimate-edit.service.ts`, `estimate-pricing.service.ts`, `estimate-revision.util.ts`, `order-material-read.port.ts`, new migration | - | done |
| 02 | Free line input, label, stock-read fix (frontend) | P1 | AC-03 | `EstimateBomGrid.tsx`, `EstimateItemPicker.tsx`, estimate `types.ts`, `useStockAvailability.ts`, `langs/{vi,en}/estimate.json` | task-01-free-bom-line.md | done |
| 03 | List of lines not in catalog | P3 | AC-04 | estimate controller and service, new list component and route | task-01-free-bom-line.md | done |
| 04 | Draft preview PDF/XLSX (backend) | P1 | AC-05, AC-06, AC-07 | `quotation-pdf.service.ts`, `quotation.controller.ts`, `quotation.controller.spec.ts`, the two renderers, `quotation-document.util.ts` | - | done |
| 05 | Preview panel on the draft page | P1 | AC-08 | `QuotationDetailPage.tsx`, new `QuotationPreviewPanel.tsx`, quotation `constants.ts`, `services/quotation.service.ts`, `langs/{vi,en}/quotation.json` | task-04-draft-preview-backend.md | done |

## Review log
- Round 1 (3 fresh reviewers, 15 findings): accepted F3 (empty code), F6-F9, F11-F15 and the citation fixes; F1, F2, F4, F5, F10 void because quick creation was cut. Sweep: packet rewritten after the user removed the old one.
- Round 2 closure (fresh reviewer, read-only): F3, F6, F8, F9, F11, F12, F14, F15 PASS. F7 and F13 were UNKNOWN; settled by a throwaway render probe (deleted): two renders of one document differ only in the `(D:…Z)` date line and the `/ID [<hex> <hex>]` line, and the PDF has no ExtGState today. New findings N1-N4 (task 05 and 04 ownership, 403 probe location, migration step in task 01, terms-save refresh) applied. Sweep: 6 files reread / 6 deltas / 0 stale references / 0 conflicts left.

## Decisions from the user (2026-12-07)
- The not-in-catalog list is for purchasing: the holder of `item:create` (`seed-roles.panel.spec.ts:155`; sales does not, `:158`).
- "Preview when creating the quotation" means the draft page, refreshed after each save.
