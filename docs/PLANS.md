# Plans and credits

Payments are **not enabled**. The ledger exists so usage is auditable from day one and a billing
integration can be added without a schema change.

| Plan | Credits / month | Intended use |
| --- | --- | --- |
| `free` | 60 (one-off on signup) | Evaluate the pipeline |
| `creator` | 300 | Solo channel, short-form |
| `professional` | 1,200 | Weekly long-form |
| `studio` | 5,000+ | Multiple productions, team |

Credit costs (recorded in `usage_ledger.reason`): story generation 1, narration per job 1, image per job
1, render per job 1. Media jobs are queued, so a user cannot spend credits by refreshing a page — the
enqueue path is idempotent for two minutes.

## Invariants

- `users.credit_balance` has a `CHECK (credit_balance >= 0)` constraint.
- Spend is a single `UPDATE ... WHERE credit_balance >= 1 RETURNING`, so concurrent requests cannot take
  the balance negative (integration-tested with 12 parallel decrements).
- Every change writes a `usage_ledger` row with `balance_after`, giving an auditable history.
- Admin adjustments require a role check and are audited.

## Before enabling payments

Legal entity and tax registration, a payment provider account, refund and cancellation policy, invoice
numbering, and a webhook handler with signature verification. The `feature_flags` row `billing` gates the
UI and stays `false` until all of that exists.
