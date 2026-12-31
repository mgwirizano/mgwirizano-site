const fs=require('fs'),vm=require('vm'),assert=require('assert'),{env}=require('./test-admin.cjs');
function fixture(){
 const e=env();vm.runInContext(fs.readFileSync(__dirname+'/../MW_Dashboard_Actions.gs','utf8'),e.c);
 const first=e.data.PAYMENTS[11];first[3]=15;
 const second=first.slice();second[0]=new Date('2026-11-05T12:00:00Z');e.data.PAYMENTS.push(second);
 e.data['FUND-009'].push([first[0],'MW0083','Test',15,0,'','First valid payment'],[second[0],'MW0083','Test',15,0,'','Duplicate']);
 e.data.FUNDS[1][7]=30;
 // Reproduce capped TRACK paid cash and the erroneous late/pending result.
 const tr=e.data['TRACK-009'][7];tr[4]=15;tr[5]=10;tr[7]='LATE — $15.00';
 const input={task:'REVERSE_PAYMENT',paymentRow:14,reason:'Remove verified duplicate allocation',requestId:'remove-duplicate-123456789'};
 return {...e,input};
}
function apply(e){const p=e.c._mwAdminPlan_(e.input);assert.equal(e.writes(),0);assert.equal(e.emails(),0);const result=e.c._mwAdminApply_({...e.input,previewToken:p.token,confirmed:'YES'});return {p,result};}
{
 const e=fixture(),{p}=apply(e),t=e.data['TRACK-009'][7];
 assert(e.data.PAYMENTS[13].every(v=>v===''));assert(e.data['FUND-009'][9].every(v=>v===''));
 assert.equal(e.data.PAYMENTS[11][3],15);assert.equal(e.data['FUND-009'][8][3],15);
 assert.equal(t[5],15);assert.equal(t[4],0);assert.equal(t[7],'PAID');assert.equal(e.data.FUNDS[1][7],15);
 assert.equal(e.data.MEMBERS[1][18],25);assert.equal(e.deleted(),0);
 const archive=JSON.parse(e.data.REVERSAL_AUDIT[1][11]);assert.equal(archive.payment[3],15);assert.equal(archive.fundValues[3],15);
 assert(!e.data['FUND-009'].some(r=>typeof r[3]==='number'&&r[3]<0));
 e.c.MWPR_READ_CACHE={};const o=e.c._mwPrObligation_('MW0083','FUND-009',e.c._mwPrLedger_());assert.equal(o.status,'PAID');assert.equal(o.balance,0);assert.equal(o.lateFee,0);
 const writes=e.writes(),emails=e.emails();assert(e.c._mwAdminApply_({...e.input,previewToken:p.token,confirmed:'YES'}).alreadyRecorded);assert.equal(e.writes(),writes);assert.equal(e.emails(),emails);
}
{
 const e=fixture();e.data.FUNDS[1][9]=new Date('2030-01-01');e.data['TRACK-009'][7][7]='PAID';
 e.data.PAYMENTS[11][3]=4;e.data['FUND-009'][8][3]=4;e.data.FUNDS[1][7]=19;
 apply(e);assert.equal(e.data['TRACK-009'][7][5],4);assert.equal(e.data['TRACK-009'][7][4],6);assert(/^PARTIAL/.test(e.data['TRACK-009'][7][7]));
}
{
 const e=fixture();e.data['TRACK-009'][7][3]=10;e.data['TRACK-009'][7][4]=0;e.data['TRACK-009'][7][7]='PAID';
 // Reverse the only cash entry, retaining already-applied credit.
 e.input.paymentRow=12;e.data.PAYMENTS.pop();e.data['FUND-009'].pop();e.data.FUNDS[1][7]=15;
 apply(e);assert.equal(e.data['TRACK-009'][7][3],10);assert.equal(e.data['TRACK-009'][7][5],0);assert.equal(e.data['TRACK-009'][7][4],0);assert.equal(e.data['TRACK-009'][7][7],'COVERED BY CREDIT');assert.equal(e.data.MEMBERS[1][18],25);
}
{
 const e=fixture(),p=e.c._mwAdminPlan_(e.input);e.data.PAYMENTS[11][3]=16;
 assert.throws(()=>e.c._mwAdminApply_({...e.input,previewToken:p.token,confirmed:'YES'}));assert.equal(e.writes(),0);
}
{
 const e=fixture();e.data['FUND-009'].push(e.data['FUND-009'][9].slice());assert.throws(()=>e.c._mwAdminPlan_(e.input),/Exactly one/);assert.equal(e.writes(),0);
 const n=fixture();n.data['FUND-009'].push([new Date(),'MW0083','Test',-15,0,'','Old reversal']);assert.throws(()=>n.c._mwAdminPlan_(n.input),/legacy negative/);assert.equal(n.writes(),0);
}
{
 const e=fixture(),p=e.c._mwAdminPlan_(e.input);e.fail();assert.throws(()=>e.c._mwAdminApply_({...e.input,previewToken:p.token,confirmed:'YES'}),/SIMULATED/);
 assert(e.props.MWPR_PENDING);e.c._mwPrExecute_(e.c._mwPrLoad_());assert(!e.props.MWPR_PENDING);assert.equal(e.data['TRACK-009'][7][4],0);assert.equal(e.data.FUNDS[1][7],15);assert.equal(e.data.PAYMENTS.filter(r=>String(r[1]).includes('[GUARD]')).length,1);
}
{
 const e=fixture();e.data.PAYMENTS[11][3]=4;e.data['FUND-009'][8][3]=4;e.data.FUNDS[1][7]=19;
 apply(e);assert.equal(e.data['TRACK-009'][7][4],11);assert(/^LATE/.test(e.data['TRACK-009'][7][7]));
 const w=fixture();w.data.PAYMENTS[11][3]=4;w.data['FUND-009'][8][3]=4;w.data.FUNDS[1][7]=19;w.data['TRACK-009'][7][8]='LATE_FEE_REVERSED';
 apply(w);assert.equal(w.data['TRACK-009'][7][4],6);
}
console.log('PASS: duplicate removal retains covering cash; no false pending or inferred late fee; exact fund/PAYMENTS rows cleared without shifting; original snapshots archived; partial and credit balances; stale/ambiguous/legacy holds; repeated clicks and interrupted-write resume.');
