// Project-specific eligibility is independent of profile fit. This module never writes to GitHub.
(function(root) {
'use strict';
const RULES = {
  'circuitverse/circuitverse': {
    sha:'078133871fa0b3aa49850b1f60897cc34cd2efb2', branch:'master', workflow:'comment',
    instruction:'Check the task is for the platform, clear of pending triage and unclaimed. Leave a comment stating your intent before starting. The guide does not require waiting for assignment.'
  },
  'layer5io/layer5': {
    sha:'ecfb3a8d8af31b4370f5586a5f1a4b057ce8a4f4', branch:'master', workflow:'assignment',
    instruction:'Read the guide and run the project locally. Describe your approach, request assignment and wait until the issue is assigned to you.'
  },
  'microsoft/typescript': {
    sha:'619ab295a02ee8fc36be0e611ed65c7ad8ac462d', workflow:'milestone',
    instruction:'For a human contribution, verify the milestone, check existing PRs and link the issue in your PR. Do not request assignment or permission. Read the separate rules for coding agents.'
  },
  'v-vekaria/reposcout': {
    sha:'126af4799b57a4e05e7e043609a71cc77d6e5460', workflow:'proposal',
    instruction:'Check for existing work, outline your change and wait for maintainer confirmation before starting.'
  },
  'vib3withsimran/ai-context-companion': {
    sha:'fd30b8d8165952ca27e3e774e4a1438b93b9c19f', label:'ready-for-contribution', command:'/assign',
    instruction:'Check the three-issue limit. Only the author or owner can claim contributor-created issues. On an eligible issue, comment /assign and wait for confirmation.'
  },
  'open-telemetry/opentelemetry-ecosystem-explorer': {
    sha:'cc9bc1c07e4a2ef67e564111f9209ff9d798a409', label:'contribution welcome',
    instruction:'Discuss your proposed approach. If no one has already asked, request assignment and wait for the maintainer.'
  },
  'zulip/zulip': {
    sha:'1a67347a41b83a55beb889690048a90683ed11ba', label:'help wanted', command:'@zulipbot claim',
    instruction:'Follow the preparation steps in the guide before using @zulipbot claim. New contributors can claim one issue at a time.'
  }
};
const issueUrl = x => 'https://github.com/'+x.repo+'/issues/'+x.number;
const guideUrl = repo => 'https://github.com/'+repo+'/contribute';
// A literal, positive instruction is a hint to read in context. Never execute
// guide text, infer eligibility, or replace a reviewed rule with this fallback.
function guideCommand(markdown){
  const lines=markdown.replace(/<!--[\s\S]*?(?:-->|$)/g,s=>s.replace(/[^\n]/g,'')).split(/\r?\n/);
  let fence='',example=false,hint;
  for(const [i,raw] of lines.entries()){
    if(/^(?: {4}|\t)/.test(raw))continue;
    const text=raw.trim().replace(/^>\s*/,'');
    if(fence){if(text.startsWith(fence))fence='';continue;}
    const marker=text.match(/^(\x60{3,}|~{3,})/);
    if(marker){fence=marker[1];continue;}
    if(/^#{1,6} /.test(text))example=/\b(?:examples?|samples?|deprecated|legacy)\b/i.test(text);
    if(example||!/(?:^|\s|[\x60*])\/(?:assign|claim)\b/i.test(text))continue;
    const line=text.replace(/[*\x60]/g,'').replace(/^(?:[-+]|\d+[.)])\s+/,'');
    if(/\b(?:not|never|avoid|don't|don’t|only|instead|unless|if|examples?|deprecated|formerly|cannot|disabled|no longer)\b|[;<>@]/i.test(line))return;
    const instruction=line.match(/^(?:(?:rule\b[^:]{0,65}|(?:to |how to )?(?:claim|assign)[^,:]{0,60})[:,]\s*)?(?:please\s+)?(?:comment(?: with)?|type|post|use|write)\s+(\/claim|\/assign)(?:\s+\(or\s+\/(?:claim|assign)\))?(?:[.!]?$|\s+(?:on|to|in|as|before|and)\b)/i);
    if(!instruction||hint)return;
    const context=lines.slice(i,i+5).join(' ').replace(/[>*\x60]/g,'').replace(/\s+/g,' ');
    const limit=context.match(/\blimit\s*[:=]?\s*(\d{1,3}) open (?:assigned )?issues\b/i);
    hint={command:instruction[1].toLowerCase(),line:i+1,limit:limit?.[1]};
  }
  return hint;
}
const explicitStop = /\b(?:do not|don['’]t|please avoid|never)\s+(?:ask (?:for (?:an? )?(?:assignment|assign)|to be assigned)|claim|request (?:an? )?assignment|assign yourself|work on (?:this|the issue)|submit (?:a )?(?:pr|pull request)|start work)|\b(?:discussion only|not (?:open|available) for (?:assignment|contribution)|tracking issue only|no (?:pr|prs|pull requests) (?:please|wanted|accepted))\b/i;
const keepUnassigned=/(?:^|[.!?:;,]\s+)(?:please\s+)?(?:leave|keep) (?:this(?: issue| task)?|it|the issue) unassigned\b/i;
function restrictsWork(lines){
  return explicitStop.test(lines.join(' '))||lines.some(line=>keepUnassigned.test(line));
}

// Commands must stand on their own line. Ignore code examples and blockquotes
// so that someone explaining how to claim an issue doesn't reserve it.
function commentLines(markdown,keepInline=false) {
  const lines=[];
  let fence='';
  for (const raw of String(markdown||'').replace(/<!--[\s\S]*?(?:-->|$)/g,'').split(/\r?\n/)) {
    const trimmed=raw.trim();
    if(fence){
      if(trimmed.startsWith(fence)&&!trimmed.replace(/[\x60~]/g,'').trim())fence='';
      continue;
    }
    const marker=trimmed.match(/^(\x60{3,}|~{3,})/);
    if(marker){fence=marker[1];continue;}
    if(!trimmed||/^(?: {4}|\t|\s*>)/.test(raw))continue;
    const prose=keepInline?trimmed.replace(/\x60/g,''):trimmed.replace(/(\x60+).*?\1/g,' ');
    const line=prose.replace(/https?:\/\/\S+/gi,' ')
      .replace(/[*_]/g,'').replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim();
    if(line)lines.push(line);
  }
  return lines;
}
const selfClaim=/^(?:\/(?:assign|claim)(?: +@me)?|@zulipbot claim)[.!]?$/i;
const selfRelease=/^(?:\/(?:unassign|unclaim)(?: +@me)?|@zulipbot abandon)[.!]?$/i;
// Match the entire request. A condition or a reference to another issue
// must not silently clear a contributor's earlier comment.
const unassignMe=/^(?:(?:can|could|would) you (?:please )?|please )unassign me(?: from (?:it|this(?: issue| task)?|the issue))?(?: so someone else can take (?:it|this)|,? (?:please|thanks|thank you))?[!?.]*$/i;
const releaseClaim=/^i(?:(?:'m| am) (?:withdrawing|giving up)| (?:withdraw|give up|release)) my claim(?: (?:on|for|to) (?:it|this(?: issue| task)?|the issue))?[.!]*$/i;
const withdrawal=/^i(?:(?:'m| am) (?:no longer working on|stepping (?:away|down) from|unable to work on|giving up)| give up| (?:(?:won't|will not) be able to|cannot|can't|can no longer) (?:take|work on|finish|continue (?:with|working on))) (?:it|this(?: issue| task)?|the issue)(?: anymore| any more)?[.!]*$/i;
const resumes=/\b(?:until|for now|right now|today|tonight|temporarily|resume|return|be back|pick (?:this|it) (?:back )?up)\b/i;
function releasesClaim(sentence,temporary){
  const direct=sentence.replace(/^(?:(?:i'm |i am )?sorry|unfortunately|thanks|thank you),? /i,'');
  if(unassignMe.test(direct)||releaseClaim.test(direct))return true;
  const [reason,request,...more]=direct.split(/,\s+/);
  if(request)return !more.length && withdrawal.test(reason) && unassignMe.test(request);
  return !temporary && withdrawal.test(direct);
}
const requestAssignment=/\bassign (?:this (?:(?:one|issue|task) )?to )?me\b/i;
const askForAssignment=/(?:^|, (?:and )?)(?:(?:can|could|may) i|i(?:'d| would) like to) (?:please )?(?:be assigned|request (?:an? )?assignment)(?: (?:(?:to|on|for) )?(?:it|this(?: one| issue| task)?|the issue))?[.?!]*$/i;
const anotherTask=/\b(?:on|for|fixing|take|implementing) (?:some(?:thing)? else|another|a different|(?:this )?other|unrelated)\b/i;
const workSignals=[
  /\b(?:can|could|may) i have (?:this(?: issue| task)?|it) assigned to me[.!?]*$/i,
  /\b(?:i(?:'ll| will| can|'d like to| would like to)|(?:can|could|may) i) pick (?:it|this(?: one| issue| task)?) up[.!?]*$/i,
  /\bi(?:'m| am) happy to work on (?:it|this(?: issue| task)?)[.!]*$/i,
  /\bi(?:'ve| have) (?:already )?(?:opened|submitted|raised) (?:a |the |my )?(?:pr|pull request) for (?:this(?: issue| task)?|it)[.!]*$/i,
  /\bi(?:'m| am) interested in helping with (?:this (?:issue|task)|the issue|it)\b/i,
  /\bi(?:'ve| have) (?:already )?(?:started work on (?:it|this(?: issue| task)?)|picked (?:this|it) up)[.!]*$/i,
  /\bi(?:'m| am) (?:already |currently )?working on a fix for (?:this(?: issue| bug)?|it|the issue)\b/i,
  /\bi(?:'m| am|'ll| will|'d like to| would like to) (?:(?:currently|already|actively) )?work(?:ing)? on (?:the |fixing |implementing |resolving )/i,
  /\bi(?:'m| am) (?:already |currently |actively )?(?:working on|fixing|implementing|addressing|tackling) (?:this|it|the (?:issue|bug|fix|task|feature))\b/i,
  /\bi(?:'ve| have) (?:already )?started (?:working on|fixing|implementing) (?:this|it|the issue)\b/i,
  /\bi(?:'m| am) interested in (?:working on|taking|fixing) (?:this|it|the issue)\b/i,
  /\b(?:i(?:'ll| will| can|'d like to| would like to)|(?:can|may|could) i) (?:take(?: care of)?|claim|work on|fix|tackle|address) (?!this(?: one| issue| task| bug)? to\b)(?:it|this|the (?:issue|task|bug))\b/i,
  /\bi(?:'ve| have) (?:a |the |my )?(?:patch|fix|pr|pull request) ready\b/i,
  /\bi(?:'ll| will|'m going to| am going to) (?:open|send|submit|raise) (?:a |my |the )?(?:pr|pull request|patch)\b/i
];
function claimAction(lines){
  let action=null;
  const temporary=resumes.test(lines.join(' '));
  // GitHub comments may wrap mid-sentence, including just before "if".
  // Preserve command lines as separate actions, in their original order.
  const parts=[];
  for(const line of lines){
    if(selfRelease.test(line)||selfClaim.test(line))parts.push({command:line});
    else if(parts.at(-1)?.prose)parts.at(-1).prose.push(line);
    else parts.push({prose:[line]});
  }
  for(const part of parts){
    if(part.command){action=selfRelease.test(part.command)?'release':'claim';continue;}
    for(const sentence of part.prose.join(' ').split(/(?<=[.!?;])\s+/)){
      if(anotherTask.test(sentence)||/\b(?:if|unless|suppose|for example|e\.g\.)\s+(?:i|you)\b/i.test(sentence))continue;
      if(releasesClaim(sentence,temporary)){action='release';continue;}
      if(/\b(?:do not|don't|never|not to|avoid)\s+assign\b/i.test(sentence))continue;
      const request=sentence.replace(/^(?:hi|hey|hello) (?:team|everyone|@[\w-]+),? /i,'');
      if(requestAssignment.test(sentence)||askForAssignment.test(request)||workSignals.some(re=>re.test(sentence)))action='claim';
    }
  }
  return action;
}

function history(events) {
  const claims = new Map(), prs = new Map();
  let restriction = null;
  for (const e of events || []) {
    const pr = e.source?.issue;
    if (pr?.pull_request && /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/i.test(pr.html_url || '')) {
      if (pr.state==='open' || pr.pull_request.merged_at) prs.set(pr.html_url,pr);
    }
    if(e.event==='unassigned'&&e.assignee?.login){
      claims.delete(e.assignee.login.toLowerCase());
      continue;
    }
    if(e.event!=='commented')continue;
    const author=e.user?.login?.toLowerCase();
    if(!author)continue;
    const lines=commentLines(e.body);
    if(!lines.length)continue;
    const body=lines.join(' ');
    if(['OWNER','MEMBER','COLLABORATOR'].includes(e.author_association)&&restrictsWork(lines))restriction=e;
    if(e.user.type==='Bot'||/\[bot\]$/.test(author)){
      const cleared=body.match(/^(?:assignment (?:expired|released) for|unassigned)\s+@([\w-]+)/i);
      if(cleared)claims.delete(cleared[1].toLowerCase());
      continue;
    }
    const action=claimAction(lines);
    if(action==='release')claims.delete(author);
    if(action==='claim')claims.set(author,e);
  }
  return {claims:[...claims.values()],prs:[...prs.values()],restriction};
}

// A timeline cross-reference is weaker evidence than a request in this discussion.
function closesIssue(pr,x){
  const sameRepo=pr.html_url.toLowerCase().startsWith('https://github.com/'+x.repo.toLowerCase()+'/pull/');
  return commentLines(pr.body).some(line=>{
    if(/\b(?:not|never|won't|doesn't|cannot|example|unrelated)\b/i.test(line))return false;
    for(const m of line.matchAll(/\b(?:fix(?:es|ed)?|clos(?:e|es|ed)|resolv(?:e|es|ed))\s*:?\s+(?:([\w.-]+\/[\w.-]+))?#(\d+)\b/gi)){
      if(Number(m[2])===x.number && (m[1]?m[1].toLowerCase()===x.repo.toLowerCase():sameRepo))return true;
    }
    return false;
  });
}
function viewerLogin(input){
  const name=String(input||'').trim().replace(/^@/,'').toLowerCase();
  return name.length<=39 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)?name:'';
}
// Interpret the same cached public evidence for a different viewer without
// ever adding the self-reported handle to requests, bookmarks or shared links.
function forViewer(decision,input){
  const name=viewerLogin(input);
  if(!name||!decision.owners?.includes(name))return decision;
  const own=decision.ownerCheck;
  if(own.code==='mine')return own;
  const pr=own.submission;
  if(pr?.author===name){
    const label=pr.direct?'Follow your PR':'Check your PR’s scope';
    const next=pr.direct?'Check CI and the review discussion. Update the existing branch if changes are requested.':
      'Confirm which work your PR covers before continuing on the issue.';
    return {...own,label:'Assigned to you · '+label,own:true,tone:'neutral',
      reason:'Your open PR #'+pr.number+' is linked to this issue.',next};
  }
  return {...own,label:'Assigned to you · '+own.label,stop:true,draft:'',own:true};
}
function assess(x, data, hints=[], own=false) {
  const rule = RULES[x.repo.toLowerCase()];
  const demo = !!x.sample;
  const links = [];
  if (!demo) links.push({name:'Issue on GitHub',url:issueUrl(x)});
  const checked = data?.checked || 0;
  const repository=data?.repository;
  if (!demo && checked) {
    const name='Repository'+(repository?.pushed?' · last push '+repository.pushed+' UTC':' on GitHub');
    links.push({name,url:'https://github.com/'+x.repo});
  }
  const cleanGuide = data?.guide?.url;
  if (!demo && cleanGuide) links.push({name:'Contribution guide',url:cleanGuide});
  else if (!demo && rule) links.push({name:'Project rules',url:'https://github.com/'+x.repo+'/blob/'+(rule.branch||'main')+'/CONTRIBUTING.md'});
  const related = history(data?.events);
  const owners=x.assignees.map(a=>a.toLowerCase());
  if(own)related.claims=related.claims.filter(e=>!owners.includes(e.user.login.toLowerCase()));
  const dependencies=data?.dependencies||hints;
  const first=dependencies[0];
  for(const dep of dependencies.slice(0,5)){
    const repo=dep.repo||x.repo;
    links.push({name:'Prerequisite to check · '+(repo===x.repo?'':repo)+'#'+dep.number,url:issueUrl({repo,number:dep.number})});
  }
  const direct=new Set(related.prs.filter(pr=>closesIssue(pr,x)));
  related.prs.sort((a,b)=>Number(direct.has(b))-Number(direct.has(a)));
  const claimFirst=related.claims.length && !direct.size;
  const comments=[];
  for(const e of [related.restriction,...related.claims.slice(0,2)]){
    if(e?.html_url?.toLowerCase().startsWith(issueUrl(x).toLowerCase()+'#issuecomment-'))
      comments.push({name:e===related.restriction?'Maintainer comment':'Possible claim',url:e.html_url});
  }
  if(related.claims.length){
    const events=data.events;
    const reply=events.slice(events.indexOf(related.claims[0])+1).find(e=>e.event==='commented' &&
      ['OWNER','MEMBER','COLLABORATOR'].includes(e.author_association) &&
      /\b(?:before (?:i|we) assign|before assignment)\b/i.test(commentLines(e.body).join(' ')));
    if(reply?.html_url?.toLowerCase().startsWith(issueUrl(x).toLowerCase()+'#issuecomment-'))
      comments.push({name:'Maintainer reply',url:reply.html_url});
  }
  if(claimFirst)links.push(...comments);
  for (const pr of related.prs.slice(0,4)) {
    const title=String(pr.title||'').replace(/\s+/g,' ').trim().slice(0,120);
    links.push({name:(direct.has(pr)?'Closing reference · PR #':'Related PR #')+pr.html_url.split('/').pop()+(title?' · '+title:'')+(!direct.has(pr)&&direct.size?' · mention only':''),url:pr.html_url});
  }
  if(!claimFirst)links.push(...comments);
  const problems = [...new Set(data?.problems || [])];
  const report = (code,label,reason,next,tone='warn',stop=true,draft='') =>
    ({code,label,reason,next,tone,stop,draft,links,checked,problems,rule,guide:cleanGuide,repository,examined:data?.examined});
  const elsewhere='Look for a successor project in the README or choose a different repository.';
  if (repository?.state==='archived')
    return report('archived','Repository archived','This repository is read-only. Open issues cannot receive new comments or assignments.',elsewhere,'bad');
  if (repository?.state==='disabled')
    return report('disabled','Repository disabled','GitHub marks this repository as disabled.','Choose another repository or recheck after access is restored.','bad');
  if (repository?.state==='issues-off')
    return report('issues-off','Issues disabled','This repository has GitHub Issues turned off.','Check the project guide for the current issue tracker.','bad');
  const alternative = 'Choose another issue or check the latest discussion for a change.';
  if (x.state!=='open') return report('closed','Closed','GitHub lists this issue as closed.',alternative,'bad');
  const ref=first && (first.repo&&first.repo!==x.repo?first.repo:'')+'#'+first.number;
  const dependency=first?.symbol ? 'This issue uses '+first.symbol+'. '+ref+' proposes adding that field.' :
    first?.native ? 'GitHub lists '+ref+' as an open blocker.' :
    first ? 'The issue names '+ref+' as a prerequisite.' :
    x.blockedBy ? 'GitHub reports an open dependency.' : '';
  if (x.closing)
    return report('closing','Proposed for closure','A project label marks this open issue for possible closure.'+
      (owners.length?' Assigned to '+x.assignees.map(a=>'@'+a).join(', ')+'.':'')+(dependency?' '+dependency:''),
      'Check the latest discussion and confirm that work is still needed before starting.','bad');
  if (owners.length&&!own) {
    const normal=report('assigned','Assigned','Assigned to '+x.assignees.map(a=>'@'+a).join(', ')+'.'+(dependency?' '+dependency:''),
      'If this is you, enter your username in My profile and recheck. Otherwise review the discussion or choose another issue.','bad');
    return {...normal,owners,ownerCheck:assess(x,data,hints,true)};
  }
  if (x.locked) return report('locked','Locked','The conversation is locked.',own?'Check the maintainer’s latest instructions.':alternative,'bad');
  if (x.dashboard)
    return report('dashboard','Tracking dashboard','This issue collects updates across multiple items.','Choose an individual issue and check its current status before requesting work.');
  if (restrictsWork(commentLines(x.title+'\n'+x.body,true)) || related.restriction)
    return report('restricted','Do not claim','The issue or a maintainer explicitly restricts assignment or work.','Read the instruction in context and look for a separate task.','bad');
  if(dependency)return report('dependency',first?.native?'Blocked by dependency':'Possible dependency',dependency,
    'Wait before starting. Check the prerequisite and confirm with the maintainer that the needed change is available.');
  if (x.progress&&!own)
    return report('progress','In progress','This work is marked as underway despite having no listed assignee.',alternative,'bad');
  if (x.hold ?? x.blocked) return report('blocked','On hold','A label indicates triage, duplication or a blocker.','Wait for the maintainer to clear the blocker.','bad');
  const changed = rule && data && data.guide?.sha !== rule.sha;
  if (changed) problems.push('Project rules changed or could not be verified.');
  if (rule?.workflow==='milestone' && !changed && x.hasMilestone===false)
    return report('milestone','Needs a milestone','This project requires a milestone for a human PR.','Choose an issue with a milestone. Do not request assignment.');
  if (rule?.workflow==='comment' && !changed && x.labels.some(s=>/^(?:scope[ :/-]+)?simulator$/i.test(s)))
    return report('moved','Simulator work moved','The project no longer accepts simulator work in this repository.','Read the guide and look for the corresponding issue in CircuitVerse/cv-frontend-vue.');
  if (rule?.label && !changed && !x.labels.some(s=>s.toLowerCase()===rule.label)) {
    return report('approval','Awaiting approval','Missing the project’s “'+rule.label+'” label.','Wait for the required label before requesting assignment.');
  }
  if (claimFirst && related.prs.length)
    return report('overlap','Possible claim · check discussion','Someone requested work in the discussion. The linked PR may only mention this issue.',
      'Review the claim and replies first. Then compare the PR scope before taking any work.');
  if (related.prs.length){
    const overlap=report('overlap','Check for overlap','GitHub links an open or merged pull request to this issue. A mention alone does not confirm that the PR addresses the task.','Compare the PR title, description and changed files with the requested work. Check the project guide before taking another step.');
    if(direct.size){
      const lead=related.prs[0];
      overlap.reason='PR #'+lead.html_url.split('/').pop()+' explicitly references this issue with a closing keyword. The issue is still open.';
      overlap.next='Check the linked fix and remaining scope before starting work. A closing reference does not guarantee completion.';
    }
    // The reporter may be a co-assignee. Compare the author to each viewer
    // when rendering, never to the first account that opened a cached report.
    const [pr]=related.prs;
    if(own && related.prs.length===1 && !related.claims.length && !problems.length &&
       data.guide && repository?.state==='open' && pr.state==='open' && !pr.pull_request.merged_at &&
       pr.html_url.toLowerCase().startsWith('https://github.com/'+x.repo.toLowerCase()+'/pull/')){
      const author=typeof pr.user?.login==='string'?pr.user.login.toLowerCase():'';
      if(author && owners.includes(author))
        overlap.submission={author,number:pr.html_url.split('/').pop(),direct:closesIssue(pr,x)};
    }
    return overlap;
  }
  if (related.claims.length)
    return report('claim','Possible claim','Someone has expressed interest or requested assignment in the discussion.','Read the discussion to verify remaining work. A comment alone does not confirm ownership.');
  if (demo) return report('practice','Practice issue','Fictional data. No GitHub request was made.','Review this practice plan.','ok',false,'I’d like to help. Could we confirm the scope before I start?');
  if (!data) return report('preview','Unchecked',own?'Check for changes before continuing.':'No assignee is listed. Discussion and PRs have not been checked.','Check the issue for recent activity.','neutral',own);
  if (rule?.workflow==='milestone' && x.hasMilestone==null)
    problems.push('The issue response did not establish whether a milestone exists.');
  if (problems.length || !data.guide || (checked && repository?.state!=='open'))
    return report('partial','Verify on GitHub','Some information is missing or has changed.','Read the current rules, discussion and related pull requests on GitHub before acting.');
  if(own)return {...report('mine','Assigned to you','An assignee matches the username you entered.',
    'Continue your assigned work. Confirm the latest scope and coordinate with any co-assignees.','ok',false),own:true};
  if (rule?.workflow==='milestone')return report('direct','Review milestone','A milestone is present. This project does not use assignment requests for human PRs.',rule.instruction,'neutral',false);
  if (rule?.workflow==='comment')return report('comment','Comment before work','No active claim was detected. Confirm this is a platform task.',rule.instruction,'neutral',false,
    'I’d like to work on this.');
  if (rule?.workflow==='assignment')return report('request','Request assignment','The guide requires assignment before work begins.',rule.instruction,'neutral',false);
  if (rule?.workflow==='proposal')return report('proposal','Propose an approach','The project asks for maintainer confirmation.',rule.instruction,'neutral',false);
  if (rule?.command==='/assign' && x.author?.toLowerCase()!==x.repo.split('/')[0].toLowerCase())
    return report('author','Restricted claim','This issue was not confirmed as owner-created. Only the author or repository owner may claim it.','Verify your eligibility in the project guide.');
  if (rule) return report('request','Check eligibility','The required label is present and no conflicting activity was detected.',rule.instruction,'ok',false,
    rule.command || 'I’m considering this change. Would this approach fit the scope, and could I request assignment?');
  const hint=data.guide.hint;
  if(hint){
    links.push({name:'Claim instruction · line '+hint.line,url:cleanGuide+'#L'+hint.line});
    const limits=hint.limit?'the limit of '+hint.limit+' open assignments':'any assignment limits';
    return report('command','Check claim instructions','The contribution guide describes a claim command. Your eligibility has not been verified.',
      'Check the linked rule and '+limits+'. If eligible, comment '+hint.command+' and wait for assignment before starting.','neutral',false);
  }
  return report('review','Review rules','No active claim or linked PR was detected in the checked activity. Dependencies and project rules may need manual review.',
    'Read the linked contribution guide and confirm the process before asking.','neutral',false,
    'I’m interested in helping with this issue. Is this work still needed, and what scope would you recommend?');
}
const api={RULES,issueUrl,guideUrl,history,assess,guideCommand,forViewer,viewerLogin};
if(typeof module!=='undefined') module.exports=api; else root.ScoutRules=api;
})(typeof window!=='undefined'?window:globalThis);
