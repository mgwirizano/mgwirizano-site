// Mgwirizano Watsopano — voluntary withdrawals, all numbered funds.
// Add as a NEW Apps Script file. No triggers and no emails are installed/sent.
// Existing request tab A:I: Decision, Member ID, Member Name, Request Received At,
// Request Evidence, Status, Completed At, Notes, Request ID.
// Run mwPreviewVoluntaryRemovalV2(), then mwApplyVoluntaryRemovalV2().
// Paid/covered TRACK rows and every financial FUND/PAYMENTS entry are retained.
// Pending TRACK rows (including partial balances) are archived before removal;
// partial-payment cash history stays in FUND/PAYMENTS and the cleanup archive.
// Clearing pending rows avoids shifting references to historical payment rows.

function mwPreviewVoluntaryRemovalV2() { return _mwvrRun_(false); }
function mwApplyVoluntaryRemovalV2() { return _mwvrRun_(true); }

function _mwvrId_(v) { return String(v==null?'':v).trim().toUpperCase(); }
function _mwvrNum_(v) {
  if(v===''||v==null)return 0;
  if(typeof v==='number')return isFinite(v)?v:NaN;
  var s=String(v).replace(/[$,\s]/g,'');
  return /^-?\d+(\.\d+)?$/.test(s)?Number(s):NaN;
}
function _mwvrSame_(a,b) { return JSON.stringify(a)===JSON.stringify(b); }
function _mwvrBook_() {
  if(typeof getSpreadsheet==='function')return getSpreadsheet();
  var id=PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  var ss=id?SpreadsheetApp.openById(id):SpreadsheetApp.getActiveSpreadsheet();
  if(!ss)throw Error('Set SPREADSHEET_ID or run from the workbook-bound project.');
  return ss;
}
function _mwvrHeaders_() {
  return {
    requests:['Decision','Member ID','Member Name','Request Received At','Request Evidence','Status','Completed At','Notes','Request ID'],
    log:['Request ID','Archived At','Member ID','Track','Original Row','Values JSON','Formulas JSON','Notes JSON','Action'],
    archive:['Member ID','Member Name','Email','Notice Deadline','Outstanding At Removal','Original MEMBERS Row JSON','Email Status','Removed At','Notice Sent At','Removal Type','Request Evidence','Request ID']
  };
}
function _mwvrCheckHeaders_(sh,headers,allowOldArchive) {
  if(!sh||sh.getLastRow()===0)return;
  var got=sh.getRange(1,1,1,headers.length).getValues()[0];
  for(var i=0;i<headers.length;i++) {
    if(allowOldArchive&&i>=9&&String(got[i]||'')==='')continue;
    if(String(got[i]||'').trim()!==headers[i])throw Error(sh.getName()+': unexpected header in column '+(i+1)+'; no cleanup started.');
  }
}
function _mwvrArchiveSheet_(ss,name,headers,allowOldArchive) {
  var sh=ss.getSheetByName(name);
  _mwvrCheckHeaders_(sh,headers,allowOldArchive);
  if(!sh)sh=ss.insertSheet(name);
  if(sh.getLastRow()===0)sh.getRange(1,1,1,headers.length).setValues([headers]);
  else if(allowOldArchive)for(var i=9;i<headers.length;i++)if(!sh.getRange(1,i+1).getValue())sh.getRange(1,i+1).setValue(headers[i]);
  return sh;
}
function _mwvrSnapshot_(sh,row) {
  var range=sh.getRange(row,1,1,sh.getLastColumn());
  var snap={sheet:sh.getName(),row:row,values:range.getValues(),formulas:range.getFormulas(),notes:range.getNotes()};
  [snap.values,snap.formulas,snap.notes].forEach(function(x){if(JSON.stringify(x).length>45000)throw Error(sh.getName()+' row '+row+': archive too large; source retained.');});
  return snap;
}
function _mwvrPendingTrack_(r) {
  var status=_mwvrId_(r[7]),balance=_mwvrNum_(r[4]);
  return balance>0 && /^(PENDING|UNPAID|NOT PAID|LATE|OVERDUE|OUTSTANDING|PARTIAL)\b/.test(status);
}
function _mwvrFundPlaceholder_(r) {
  // Only an unpaid, zero-cash, zero-credit placeholder is removable.
  // Positive/negative receipts, credit entries and reversal history are kept.
  var cash=_mwvrNum_(r[3]),credit=_mwvrNum_(r[5]),balance=_mwvrNum_(r[4]);
  return cash===0&&credit===0&&balance>0&&!/\b(credit|revers(?:al|ed)|refund)\b/i.test(String(r[6]||''));
}
function _mwvrPlan_(ss,request,requestRow) {
  var id=_mwvrId_(request[1]);
  if(!/^MW\d{4}$/.test(id))throw Error('Use an exact MW + four-digit Member ID.');
  if(!request[3]||isNaN(new Date(request[3]).getTime())||!String(request[4]||'').trim())throw Error(id+': request date and request evidence are required.');
  var members=ss.getSheetByName('MEMBERS');
  if(!members||members.getLastColumn()<17)throw Error('MEMBERS with Member ID in column Q is required.');
  var md=members.getDataRange().getValues(),found=[];
  for(var i=1;i<md.length;i++)if(_mwvrId_(md[i][16])===id)found.push(i+1);
  if(found.length>1)throw Error(id+': duplicate MEMBERS ID; no removal.');
  var requestId=String(request[8]||'').trim(),archive=ss.getSheetByName('REMOVED MEMBERS ARCHIVE');
  var ad=archive?archive.getDataRange().getValues():[],prior=[];
  for(var a=1;a<ad.length;a++)if(requestId&&String(ad[a][11]||'')===requestId){
    if(_mwvrId_(ad[a][0])!==id)throw Error('Request ID belongs to a different archived member.');
    prior.push(a+1);
  }
  if(prior.length>1)throw Error('Duplicate withdrawal archives for this request.');
  if(!found.length&&!prior.length)throw Error(id+': not found in MEMBERS and no archive matches this request.');
  var original=found.length?md[found[0]-1]:JSON.parse(ad[prior[0]-1][5]);
  if(_mwvrId_(original[16])!==id)throw Error('Archived member identity differs.');
  var name=String(original[2]||id).trim();
  if(request[2]&&_mwvrId_(request[2])!==_mwvrId_(name))throw Error(id+': request name differs from MEMBERS.');
  if(prior.length&&found.length&&!_mwvrSame_(original,JSON.parse(ad[prior[0]-1][5])))throw Error(id+': member changed since this withdrawal started.');
  var ops=[],retainedTracks=0,retainedFundRows=0,pendingAmount=0,trackCount=0,fundCount=0;
  ss.getSheets().forEach(function(sh){
    var n=sh.getName(),track=/^TRACK-\d{3,}$/.test(n),fund=/^FUND-\d{3,}$/.test(n);
    if(!track&&!fund)return;
    var data=sh.getDataRange().getValues(),start=track?7:8,col=track?0:1;
    for(var r=start;r<data.length;r++)if(_mwvrId_(data[r][col])===id){
      if(track?_mwvrPendingTrack_(data[r]):_mwvrFundPlaceholder_(data[r])){
        var snap=_mwvrSnapshot_(sh,r+1);snap.kind=track?'PENDING TRACK':'UNPAID FUND PLACEHOLDER';ops.push(snap);
        if(track){pendingAmount+=Math.round(_mwvrNum_(data[r][4])*100);trackCount++;}else fundCount++;
      }else if(track)retainedTracks++;else retainedFundRows++;
    }
  });
  var memberSnapshot=found.length?_mwvrSnapshot_(members,found[0]):null;
  return {id:id,name:name,requestRow:requestRow,request:request.slice(0,9),requestId:requestId,archiveRow:prior[0]||0,
    original:original,memberSnapshot:memberSnapshot,ops:ops,trackCount:trackCount,fundCount:fundCount,
    retainedTracks:retainedTracks,retainedFundRows:retainedFundRows,pendingAmount:pendingAmount/100};
}
function _mwvrLogBackup_(log,plan,snap) {
  var payload=[JSON.stringify(snap.values),JSON.stringify(snap.formulas),JSON.stringify(snap.notes)];
  var rows=log.getDataRange().getValues();
  for(var i=1;i<rows.length;i++)if(String(rows[i][0])===plan.requestId&&String(rows[i][3])===snap.sheet&&Number(rows[i][4])===snap.row&&String(rows[i][5])===payload[0]&&String(rows[i][6])===payload[1]&&String(rows[i][7])===payload[2])return i+1;
  var row=log.getLastRow()+1;
  log.getRange(row,1,1,9).setValues([[plan.requestId,new Date(),plan.id,snap.sheet,snap.row,payload[0],payload[1],payload[2],'ARCHIVED — '+snap.kind]]);
  SpreadsheetApp.flush();
  var check=log.getRange(row,1,1,9).getValues()[0];
  if(String(check[0])!==plan.requestId||String(check[2])!==plan.id||String(check[5])!==payload[0]||String(check[6])!==payload[1]||String(check[7])!==payload[2])throw Error('Cleanup archive verification failed; source retained.');
  return row;
}
function _mwvrVerifySnapshot_(ss,snap) {
  var sh=ss.getSheetByName(snap.sheet),fresh=_mwvrSnapshot_(sh,snap.row);
  if(!_mwvrSame_(fresh.values,snap.values)||!_mwvrSame_(fresh.formulas,snap.formulas)||!_mwvrSame_(fresh.notes,snap.notes))throw Error(snap.sheet+' row '+snap.row+' changed; stopped before clearing it.');
}
function _mwvrApplyPlan_(ss,requests,plan) {
  var headers=_mwvrHeaders_(),current=requests.getRange(plan.requestRow,1,1,9).getValues()[0];
  if(!_mwvrSame_(current,plan.request))throw Error('Withdrawal request changed; run again.');
  // All targets are checked before the first destructive operation.
  plan.ops.forEach(function(s){_mwvrVerifySnapshot_(ss,s);});
  if(plan.memberSnapshot)_mwvrVerifySnapshot_(ss,plan.memberSnapshot);
  if(!plan.requestId){plan.requestId=Utilities.getUuid();requests.getRange(plan.requestRow,9).setValue(plan.requestId);}
  var archive=_mwvrArchiveSheet_(ss,'REMOVED MEMBERS ARCHIVE',headers.archive,true);
  var log=_mwvrArchiveSheet_(ss,'VOLUNTARY TRACK CLEANUP LOG',headers.log,false);
  if(!plan.archiveRow){
    plan.archiveRow=archive.getLastRow()+1;
    archive.getRange(plan.archiveRow,1,1,12).setValues([[plan.id,plan.name,String(plan.original[1]||''),
      'VOLUNTARY — member requested withdrawal',plan.pendingAmount,JSON.stringify(plan.original),
      'NOT REQUESTED — NO EMAIL SENT','',new Date(plan.request[3]),'VOLUNTARY WITHDRAWAL',String(plan.request[4]),plan.requestId]]);
    SpreadsheetApp.flush();
  }
  var ar=archive.getRange(plan.archiveRow,1,1,12).getValues()[0];
  if(String(ar[11])!==plan.requestId||String(ar[0])!==plan.id||!_mwvrSame_(JSON.parse(ar[5]),JSON.parse(JSON.stringify(plan.original))))throw Error('Member archive verification failed; nothing removed.');
  requests.getRange(plan.requestRow,6).setValue('REMOVAL IN PROGRESS');
  SpreadsheetApp.flush();
  // Archive every target first, including the original MEMBERS formatting data.
  var memberLogRow=plan.memberSnapshot?_mwvrLogBackup_(log,plan,Object.assign({},plan.memberSnapshot,{kind:'MEMBERS BACKUP'})):0;
  var logRows=plan.ops.map(function(s){return _mwvrLogBackup_(log,plan,s);});
  plan.ops.forEach(function(s,i){
    _mwvrVerifySnapshot_(ss,s);
    var range=ss.getSheetByName(s.sheet).getRange(s.row,1,1,s.values[0].length);
    range.clearContent();range.clearNote();SpreadsheetApp.flush();
    if(range.getValues()[0].some(function(v){return v!=='';}))throw Error(s.sheet+' row '+s.row+': clear could not be verified; retry same request.');
    log.getRange(logRows[i],9).setValue('REMOVED FROM PENDING — ROW CLEARED; '+s.kind);
  });
  // Remove MEMBERS last, so an interrupted cleanup can resume with the same ID.
  var members=ss.getSheetByName('MEMBERS'),md=members.getDataRange().getValues(),positions=[];
  for(var i=1;i<md.length;i++)if(_mwvrId_(md[i][16])===plan.id)positions.push(i+1);
  if(positions.length>1)throw Error('Duplicate member appeared during cleanup.');
  if(positions.length===1){
    if(!_mwvrSame_(md[positions[0]-1],plan.original))throw Error('Member changed during cleanup; member row retained.');
    members.deleteRow(positions[0]);SpreadsheetApp.flush();
  }
  if(members.getDataRange().getValues().slice(1).some(function(r){return _mwvrId_(r[16])===plan.id;}))throw Error('Member removal could not be verified.');
  if(memberLogRow)log.getRange(memberLogRow,9).setValue('REMOVED FROM MEMBERS — ORIGINAL ROW ARCHIVED');
  // Finish audit statuses too when an earlier run stopped just after clearing.
  var cleanupRows=log.getDataRange().getValues();
  for(var li=1;li<cleanupRows.length;li++){
    var lr=cleanupRows[li];
    if(String(lr[0])!==plan.requestId||_mwvrId_(lr[2])!==plan.id||!/^ARCHIVED/.test(String(lr[8])))continue;
    if(String(lr[3])==='MEMBERS'){
      log.getRange(li+1,9).setValue('REMOVED FROM MEMBERS — ORIGINAL ROW ARCHIVED');
    }else if(/^(?:TRACK|FUND)-\d{3,}$/.test(String(lr[3]))){
      var src=ss.getSheetByName(String(lr[3])),oldValues=JSON.parse(lr[5]);
      if(src){
        var cleared=src.getRange(Number(lr[4]),1,1,oldValues[0].length);
        if(cleared.getValues()[0].every(function(v){return v==='';})){
          cleared.clearNote();
          log.getRange(li+1,9).setValue('REMOVED FROM PENDING — ROW CLEARED; RESUME VERIFIED');
        }
      }
    }
  }
  var completed=new Date();archive.getRange(plan.archiveRow,8).setValue(completed);
  var note='Voluntary withdrawal completed. Pending TRACK rows cleared: '+plan.trackCount+'; unpaid FUND placeholders cleared: '+plan.fundCount+'. Paid/covered TRACK and all financial fund/PAYMENTS history retained. WhatsApp removal is manual. No email sent.';
  var oldNotes=String(plan.request[7]||'').trim();
  requests.getRange(plan.requestRow,3).setValue(plan.name);
  requests.getRange(plan.requestRow,6,1,3).setValues([['COMPLETED',completed,(oldNotes?oldNotes+'\n':'')+note]]);
  SpreadsheetApp.flush();return note;
}
function _mwvrRun_(apply) {
  var lock=LockService.getScriptLock();if(!lock.tryLock(30000))throw Error('Another membership/payment operation is running. Try again.');
  try{
    var ss=_mwvrBook_(),requests=ss.getSheetByName('VOLUNTARY REMOVAL REQUESTS'),h=_mwvrHeaders_();
    if(!requests)throw Error('VOLUNTARY REMOVAL REQUESTS tab not found.');
    _mwvrCheckHeaders_(requests,h.requests,false);
    _mwvrCheckHeaders_(ss.getSheetByName('REMOVED MEMBERS ARCHIVE'),h.archive,true);
    _mwvrCheckHeaders_(ss.getSheetByName('VOLUNTARY TRACK CLEANUP LOG'),h.log,false);
    var rows=requests.getDataRange().getValues(),candidates=[],seen={},results=[],start=Date.now();
    for(var i=1;i<rows.length;i++)if(_mwvrId_(rows[i][0])==='PROCEED'&&_mwvrId_(rows[i][5])!=='COMPLETED'){
      var id=_mwvrId_(rows[i][1]);if(seen[id])throw Error('More than one active PROCEED request for '+id+'. Nothing processed.');
      seen[id]=true;candidates.push({row:i+1,values:rows[i]});
    }
    Logger.log('VOLUNTARY REMOVAL — '+(apply?'APPLY':'PREVIEW ONLY')+' | '+candidates.length+' approved, unfinished request(s).');
    candidates.forEach(function(c){
      if(Date.now()-start>200000){Logger.log('Time limit approaching; run the same function again for remaining requests.');return;}
      try{
        var p=_mwvrPlan_(ss,c.values,c.row);
        Logger.log(p.id+' — '+p.name+' | pending TRACK rows: '+p.trackCount+' | unpaid FUND placeholders: '+p.fundCount+' | pending amount excluded: $'+p.pendingAmount.toFixed(2)+' | retained TRACK rows: '+p.retainedTracks+' | retained financial/history fund rows: '+p.retainedFundRows);
        p.ops.forEach(function(s){Logger.log('  '+(apply?'REMOVE':'WOULD REMOVE')+' '+s.sheet+' row '+s.row+' — '+s.kind);});
        var message=apply?_mwvrApplyPlan_(ss,requests,p):'WOULD REMOVE from MEMBERS; archive pending rows; retain paid history. No changes.';
        results.push({memberId:p.id,name:p.name,status:apply?'COMPLETED':'PREVIEW',message:message});Logger.log(message);
      }catch(err){
        var message=String(err.message||err);results.push({memberId:_mwvrId_(c.values[1]),status:'ERROR',message:message});Logger.log('ERROR — '+_mwvrId_(c.values[1])+': '+message);
        if(apply){requests.getRange(c.row,6).setValue('ERROR — RETRY SAME REQUEST');requests.getRange(c.row,8).setValue(String(c.values[7]||'')+'\nCleanup stopped: '+message);}
      }
    });
    Logger.log(apply?'Finished. Existing request and cleanup-log tabs updated. No emails sent.':'PREVIEW ONLY — no sheets, records or emails changed.');
    return {mode:apply?'APPLY':'PREVIEW',results:results};
  }finally{lock.releaseLock();}
}

// Dashboard delegates through the existing authenticated Admin preview/apply
// route. _mwAdminApply_ already owns the script lock: do not acquire it again.
function _mwvrDashboardPlans_(input) {
  var ss=_mwvrBook_(),requests=ss.getSheetByName('VOLUNTARY REMOVAL REQUESTS'),h=_mwvrHeaders_();
  if(!requests)throw Error('VOLUNTARY REMOVAL REQUESTS tab not found.');
  _mwvrCheckHeaders_(requests,h.requests,false);
  _mwvrCheckHeaders_(ss.getSheetByName('REMOVED MEMBERS ARCHIVE'),h.archive,true);
  _mwvrCheckHeaders_(ss.getSheetByName('VOLUNTARY TRACK CLEANUP LOG'),h.log,false);
  var selected=input.memberRows||[];
  if(!Array.isArray(selected)||selected.length>20||selected.some(function(r,i){return typeof r!=='number'||!isFinite(r)||Math.floor(r)!==r||r<2||selected.indexOf(r)!==i;}))throw Error('Choose up to 20 distinct withdrawal request row numbers, starting at row 2.');
  var ids=input.memberIds||[],evidence=String(input.evidence||'').trim();
  if(!Array.isArray(ids)||ids.length>20)throw Error('Enter up to 20 exact member IDs.');
  ids=ids.map(_mwvrId_);
  if(ids.some(function(id,i){return !/^MW\d{4}$/.test(id)||ids.indexOf(id)!==i;}))throw Error('Enter distinct member IDs in MW + four-digit format.');
  if(ids.length&&selected.length)throw Error('Use member IDs or request row numbers, not both.');
  if(evidence&&!ids.length)throw Error('Enter the member ID for this withdrawal request.');
  var rows=requests.getDataRange().getValues(),plans=[],seen={},visited={},foundIds={};
  for(var i=1;i<rows.length;i++){
    if(_mwvrId_(rows[i][0])!=='PROCEED'||_mwvrId_(rows[i][5])==='COMPLETED')continue;
    var id=_mwvrId_(rows[i][1]);
    if(seen[id])throw Error('More than one unfinished PROCEED request for '+id+'.');
    seen[id]=true;
    if(selected.length&&selected.indexOf(i+1)<0)continue;
    if(ids.length&&ids.indexOf(id)<0)continue;
    visited[i+1]=true;foundIds[id]=true;plans.push(_mwvrPlan_(ss,rows[i],i+1));
  }
  selected.forEach(function(r){if(!visited[r])throw Error('Request row '+r+' is not an unfinished PROCEED request. Preview only approved, unfinished withdrawals.');});
  ids.forEach(function(id){
    if(foundIds[id])return;
    if(!evidence)throw Error(id+': enter a short reference to the member’s withdrawal request.');
    var dateText=String(input.start||'');
    if(!/^\d{4}-\d{2}-\d{2}$/.test(dateText))throw Error('Request date is missing. Re-select Voluntary membership withdrawal.');
    var received=new Date(dateText+'T12:00:00Z');
    if(isNaN(received.getTime())||received.toISOString().slice(0,10)!==dateText)throw Error('Invalid withdrawal request date.');
    var virtual=['PROCEED',id,'',received,evidence,'NEW','','Entered through Admin Tools',''];
    var newPlan=_mwvrPlan_(ss,virtual,0);newPlan.createRequest=true;plans.push(newPlan);
  });
  if(!plans.length)throw Error('No unfinished PROCEED withdrawals to process. Completed requests are skipped.');
  if(plans.length>20)throw Error('More than 20 approved withdrawals; enter up to 20 request row numbers for this batch.');
  return plans;
}
function _mwvrDashboardPlan_(input) {
  var plans=_mwvrDashboardPlans_(input);
  var members=plans.map(function(p){return {
    requestRow:p.requestRow,newRequest:!!p.createRequest,memberId:p.id,name:p.name,trackCount:p.trackCount,fundCount:p.fundCount,
    retainedTracks:p.retainedTracks,retainedFundRows:p.retainedFundRows,pendingAmount:p.pendingAmount,
    targets:p.ops.map(function(o){return {sheet:o.sheet,row:o.row,kind:o.kind};})
  };});
  return {details:{voluntaryRequests:members},snapshot:{plans:plans},
    summary:'Process '+plans.length+' member-requested voluntary withdrawal(s): archive and remove from MEMBERS, archive and clear only pending entries, retain paid history, and update VOLUNTARY REMOVAL REQUESTS and VOLUNTARY TRACK CLEANUP LOG. No emails or WhatsApp changes.'};
}
function _mwvrDashboardApply_(plan) {
  var ss=_mwvrBook_(),requests=ss.getSheetByName('VOLUNTARY REMOVAL REQUESTS');
  var shown=plan.details.voluntaryRequests;
  var plans=_mwvrDashboardPlans_(plan.input||{memberRows:shown.map(function(p){return p.requestRow;})}),results=[],start=Date.now();
  if(!_mwvrSame_(plans.map(function(p){return p.id;}),shown.map(function(p){return p.memberId;})))throw Error('Selected withdrawal identities changed; preview again.');
  plans.forEach(function(p){
    if(Date.now()-start>180000){results.push({memberId:p.id,name:p.name,status:'NOT STARTED',message:'Time limit approaching. Preview the remaining unfinished requests.'});return;}
    try{
      // Earlier member deletions can shift MEMBERS row numbers. Re-plan this
      // same request by exact ID immediately before applying its cleanup.
      if(p.createRequest){
        p.requestRow=requests.getLastRow()+1;
        var created=p.request.slice();created[2]=p.name;
        requests.getRange(p.requestRow,1,1,9).setValues([created]);SpreadsheetApp.flush();
      }
      var fresh=requests.getRange(p.requestRow,1,1,9).getValues()[0];
      var current=_mwvrPlan_(ss,fresh,p.requestRow);
      var note=_mwvrApplyPlan_(ss,requests,current);
      results.push({memberId:p.id,name:p.name,status:'COMPLETED',message:note});
    }catch(err){
      var message=String(err.message||err);
      if(p.requestRow>0){requests.getRange(p.requestRow,6).setValue('ERROR — RETRY SAME REQUEST');
      requests.getRange(p.requestRow,8).setValue(String(p.request[7]||'')+'\nCleanup stopped: '+message);}
      results.push({memberId:p.id,name:p.name,status:'ERROR',message:message+' After resolving the cause, preview this unfinished request again.'});
    }
  });
  var completed=results.filter(function(r){return r.status==='COMPLETED';}).length;
  return {voluntaryResults:results,message:completed+' of '+results.length+' voluntary withdrawal(s) completed. Existing request and cleanup-log tabs updated. Paid history retained. No emails sent. WhatsApp removal is manual.'};
}
