# ZENT Billing

`/billing` is a private route outside the public site layout. A signed-out visitor is sent to `/admin/login`; the existing Google sign-in flow returns to `/billing`. Both the UI and Firestore authorize `admins/{uid}` only when `role` is `admin`. Add each partner's UID document from Firebase Console; clients cannot provision admin roles.

## Collections used

All collections whose top-level name begins with `billing` are covered by the private Firestore rule in `firestore.rules`.

| Collection | Purpose |
| --- | --- |
| `billingOrders` | Print orders, order line snapshots, totals, costs, profit shares, status, and paid balance |
| `billingCounters/sales` | Transactional sequence for human-readable order folios |
| `billingQuotes` | Print quote input and calculated snapshot |
| `billingPayments` | Real order receipts; written with the order balance in a transaction |
| `billingExpenses` | Material purchases, direct expenses, and operating expenses, with payer |
| `billingPartnerMovements` | Partner profit payments, cost reimbursements, and common fund movements |
| `billingFundMovements` | Actual common-fund inflows and outflows; balance is computed from these records |
| `billingIncidents` | Warranty, replacement, reprint, refund, defect, and unexpected cost records linked to sales |
| `billingAuditLogs` | Field-level before/after snapshots for sale edits and payout changes |
| `billingPrintProfiles/{productId}` | Pointer to the latest explicitly verified print run |
| `billingPrintRuns` | Historical verified production measurements |
| `billingSettings/prints` | Shared print calculator defaults and split settings |
| `billingItServices` | Editable ZENT IT catalog; initialized from the supplied HTML catalog if empty |
| `billingItPackages` | Four original quick configurations |
| `billingItQuotes` | IT quote snapshots, isolated from print finances |

Billing reads published `products` documents and has no product write calls. Estimates and quote edits do not write to print history. Explicitly saving a verified run creates the history record and updates its profile pointer atomically.

## Deploy and initialize

Deploy the updated rules with `firebase deploy --only firestore:rules --project zent-3d-print`. No additional composite indexes are introduced by Billing. The two partner identities must each have an `admins/{uid}` document with `role: "admin"`, created in Firebase Console. Google Authentication must be enabled for the existing project.

The print calculator starts with the values in `PRINT_DEFAULTS`. Adjust and save its shared values from **Cotizador 3D → Configurar costos, multiplicadores y reparto**. The IT catalog seeds when the authorized admin opens Billing and the collection is empty.

## Current scope

The central screen is a one-row-per-order sales register. It supports direct multi-line sales, paged catalog search, custom lines, folios, initial/partial receipts, separate payment/delivery/payout states, order detail and edits, field-level audit records, CSV export, and calculator copy/paste without automatically creating a sale. The common fund balance uses actual movement records; fund-paid expenses and incidents create linked outflows. Partner/fund payout entries update paid shares and the payout status transactionally. Print and IT calculators remain independent.

Mixed cost financing still uses a single payer choice or a shared label; per-funder cost splits and reconciliation of reimbursements against individual cost sources remain follow-up work. Refund payments, detailed period/product reports, full IT package editing, and WhatsApp copy also remain follow-up work.

The Firestore Emulator suite is updated for role-based admins and private Billing collections, but could not start in the current environment. The available Java launcher did not return a version and the emulator exited during startup with code 1. `npm run build` passes.
