# Dashboard contribution reversal correction — December 23, 2026

## Install

1. In the existing Apps Script project, replace the complete contents of `MW_Dashboard_Actions.gs` and `MW_Dashboard_PaymentReview.gs` with the supplied files. Do not add duplicate copies of these functions.
2. Save. Go to Deploy → Manage deployments → edit the existing web app → New version → Deploy. Keep its existing URL.
3. Reload the dashboard. Use its normal Dry run / Preview before Confirm this task.

No website HTML/JavaScript changes or new triggers are needed. This does not enable the paused operations assistant.

## Corrected behavior

The Guided Administration REVERSE_PAYMENT contribution path previously subtracted the selected receipt from TRACK paid, added its amount to the recorded pending balance, and appended a negative fund-log entry. That could create false arrears when another payment still covered the fund.

The replacement archives the original PAYMENTS and matching FUND entry, clears only those exact live entries, preserves other payments and already-applied credit, and recalculates TRACK paid, outstanding, payment date and status from the remaining confirmed fund-specific receipts. It recomputes a stored FUNDS collected total; existing total formulas are preserved. Cleared rows remain empty so other dashboard row references do not shift. There is no new negative fund entry. Existing registration and unspent-credit reversal behavior is unchanged.

The shared balance reader no longer infers a late fee merely from excess payment. A remaining timely payment covering the base contribution stays paid. Existing deadline rules and explicit late-fee waivers still apply to genuine outstanding amounts; this fix does not grant a general fee waiver. Available member credit is not changed or silently spent.

Existing safeguards remain: dry-run confirmation, archive-before-change, exact matching, source-change detection, financial write checkpoints, duplicate-request protection, the existing re-import guard, and the existing member correction notice after confirmation. Ambiguous matches and negative legacy fund entries stop for review.

## Existing incorrect reversals

Installing this patch does not rewrite past transactions. In the supplied MW0063 example, inspect the original PAYMENTS row 4729, the linked negative FUND entry and the remaining valid receipts before repairing the past action. Do not submit another reversal of a different valid payment to offset it. A legacy repair must remove the original reversed allocation and its negative adjustment together, retain the valid payment, and rebuild TRACK from verified remaining receipts. The screenshots alone do not establish every remaining receipt, so no live repair was run.

## Validation

`node tests/test-reversal-removal.cjs` and `node tests/test-actions.cjs` pass, including their existing payment-review and admin suites. Scenarios cover duplicate cash with capped/stale TRACK values, no false pending after retaining timely payment, row clearing without shifting, permanent original snapshots, partial balances, credit coverage, genuine fees and waivers, stale previews, ambiguous matches, legacy-negative holds, repeated confirmation and interrupted financial-write resume. Tests use synthetic records. No production records, emails, deployments or triggers were changed.

Source baseline: draft PR #2, commit d19c302023704957a47c957327f43fad428e5b35. Replace these files only if they match the installed addon generation; retain a copy of any newer local modifications.
