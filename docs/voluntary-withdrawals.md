# Voluntary membership withdrawal in Admin Tools

Adds a distinct “Voluntary membership withdrawal” task to Guided administration in the existing Admin Tools workspace. This task processes members' own withdrawal requests, separately from final-notice removal for nonpayment.

## Behavior

- Enter the member ID and a short reference to their own withdrawal request. Name and request date are filled automatically. Preview creates no request; confirmation records and completes it in VOLUNTARY REMOVAL REQUESTS. No manual spreadsheet entry is needed.
- With member IDs and reference blank, processes existing unfinished PROCEED requests (maximum 20). Completed requests are skipped.
- Preview shows the affected members, exact pending TRACK/FUND rows and retained history counts. Preview performs no writes.
- Explicit confirmation uses the existing authenticated `fp_admin_preview` / `fp_admin_apply` flow, source-data hash and repeat-protected action audit.
- Archives MEMBERS before removing a member. Pending TRACK rows are archived and cleared. Partial-payment cash remains in FUND/PAYMENTS; its pending TRACK record is retained in the cleanup archive.
- Retains paid, credit-covered and exempt TRACK rows and all financial FUND/PAYMENTS history. Removes only zero-cash, zero-credit unpaid FUND placeholders. Clearing pending rows preserves historical row references.
- Updates the existing VOLUNTARY TRACK CLEANUP LOG and VOLUNTARY REMOVAL REQUESTS tabs. Creates the archive/log only if missing; no new review tab.
- Does not send email, install triggers, change FUNDS totals or available credit, or remove people from WhatsApp.

## Apps Script installation

Deploying the JavaScript alone does not install the backend.

1. Install or replace `MW_Voluntary_Removal_V2.gs` with `apps-script/MW_Voluntary_Removal_V2.gs` from this branch. Keep the existing membership-notice functions.
2. Add these two delegates to the existing `MW_Dashboard_Actions.gs` (a complete replacement file is supplied separately with the handoff).

At the beginning of `_mwActPlan_(input)`:

```js
if(input.task==='VOLUNTARY_REMOVE'){
  if(typeof _mwvrDashboardPlan_!=='function')
    throw Error('Install the updated MW_Voluntary_Removal_V2 addon before using voluntary withdrawals.');
  return _mwvrDashboardPlan_(input);
}
```

At the beginning of `_mwActApply_(plan)`:

```js
if(plan.input.task==='VOLUNTARY_REMOVE')return _mwvrDashboardApply_(plan);
```

3. Save and deploy a new version of the existing Apps Script web app. Preserve the current dashboard URL and authentication settings.
4. Publish the reviewed frontend change. Open Admin Tools, choose Voluntary membership withdrawal, preview, then confirm.

No existing request becomes PROCEED automatically. Do not create duplicate function definitions. The Admin handler already owns the script lock; the dashboard delegates call the internal plan/apply helpers rather than the standalone lock-owning entry points.

## Validation

- JavaScript syntax check.
- Mock workbook tests: exact member matching; preview has zero writes; all numbered funds including 014; member archive; pending/partial tracker and unpaid placeholder cleanup; paid/credit/exempt/negative history retained; PAYMENTS and FUNDS unchanged; existing request/log updates; completed/HOLD skip; repeated apply; interrupted-run resume.
- Integration with existing Admin/Actions modules: explicit confirmation, stale preview rejection before writes, duplicate confirmation receipt, and dashboard delegation.
- Frontend: direct member-ID/reference input mapping, escaped names and exact target rows in the preview.
- New request creation: zero-write preview; automatic name/date/status/reference; confirmation records and completes the existing-tab request; financial history retained.

No production workbook was changed by these tests. This branch does not deploy itself to Apps Script.
