// Project-specific eligibility is independent of profile fit. This module never writes to GitHub.
(function(root) {
'use strict';
const RULES = {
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
const explicitStop = /\b(?:do not|don['’]t|please avoid|never)\s+(?:ask (?:for (?:an? )?(?:assignment|assign)|to be assigned)|claim|request (?:an? )?assignment|assign yourself|work on (?:this|the issue)|submit (?:a )?(?:pr|pull request)|start work)|\b(?:discussion only|not (?:open|available) for (?:assignment|contribution)|tracking issue only|no (?:pr|prs|pull requests) (?:please|wanted|accepted))\b/i;
const strip = s => String(s || '').replace(/<!--[\s\S]*?-->/g,'').replace(/\x60{3,}[\s\S]*?\x60{3,}/g,'')
  .replace(/^>.*$/gm,'').replace(/[*_\x60]/g,'').replace(/\s+/g,' ').trim();

function history(events) {
  const claims = new Map(), prs = new Map();
  let restriction = null;
  for (const e of events || []) {
    const pr = e.source?.issue;
    if (pr?.pull_request && /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/i.test(pr.html_url || '')) {
      if (pr.state==='open' || pr.pull_request.merged_at) prs.set(pr.html_url,pr);
    }
    if (e.event !== 'commented') continue;
    const body = strip(e.body);
    const author = e.user?.login?.toLowerCase();
    if (!author || !body) continue;
    if (['OWNER','MEMBER','COLLABORATOR'].includes(e.author_association) && explicitStop.test(body)) restriction = e;
    if (e.user.type==='Bot' || /\[bot\]$/.test(author)) {
      const cleared = body.match(/(?:assignment (?:expired|released) for|unassigned)\s+@([\w-]+)/i);
      if (cleared) claims.delete(cleared[1].toLowerCase());
      continue;
    }
    if (/^(?:\/unassign|@zulipbot abandon)\b|\b(?:no longer working|stepping (?:away|down)|give up (?:my|this)|can['’]t work on this)\b/i.test(body))
      claims.delete(author);
    else if (/^(?:\/assign|@zulipbot claim)\b|\b(?:assign (?:this (?:issue )?to )?me|i(?:'m| am|’m) (?:currently )?working on|i(?:'ll| will|’ll) (?:take|work on)|i(?:'d| would|’d) like to work on|can i (?:take|work on|claim))\b/i.test(body))
      claims.set(author,e);
  }
  return {claims:[...claims.values()],prs:[...prs.values()],restriction};
}

function assess(x, data) {
  const rule = RULES[x.repo.toLowerCase()];
  const demo = !!x.sample;
  const links = [];
  if (!demo) links.push({name:'Issue on GitHub',url:issueUrl(x)});
  const checked = data?.checked || 0;
  const cleanGuide = data?.guide?.url;
  if (!demo && cleanGuide) links.push({name:'Contribution guide',url:cleanGuide});
  else if (!demo && rule) links.push({name:'Project rules',url:'https://github.com/'+x.repo+'/blob/main/CONTRIBUTING.md'});
  const related = history(data?.events);
  for (const pr of related.prs.slice(0,4)) links.push({name:'Related PR #'+pr.html_url.split('/').pop(),url:pr.html_url});
  for (const e of [related.restriction,...related.claims.slice(0,2)]) {
    if (e?.html_url?.toLowerCase().startsWith(issueUrl(x).toLowerCase()+'#issuecomment-'))
      links.push({name:e===related.restriction?'Maintainer comment':'Possible claim',url:e.html_url});
  }
  const problems = [...new Set(data?.problems || [])];
  const report = (code,label,reason,next,tone='warn',stop=true,draft='') =>
    ({code,label,reason,next,tone,stop,draft,links,checked,problems,rule,guide:cleanGuide});
  const alternative = 'Choose another issue or check the latest discussion for a change.';
  if (x.state!=='open') return report('closed','Closed','GitHub lists this issue as closed.',alternative,'bad');
  if (x.assignees.length) return report('assigned','Assigned','Assigned to '+x.assignees.map(a=>'@'+a).join(', ')+'.',alternative,'bad');
  if (x.locked) return report('locked','Locked','The conversation is locked.',alternative,'bad');
  if (explicitStop.test(strip(x.title+' '+x.body)) || related.restriction)
    return report('restricted','Do not claim','The issue or a maintainer explicitly restricts assignment or work.','Read the instruction in context and look for a separate task.','bad');
  if (x.progress)
    return report('progress','In progress','This work is marked as underway despite having no listed assignee.',alternative,'bad');
  if (x.blocked) return report('blocked','On hold','A label indicates triage, duplication or a blocker.','Wait for the maintainer to clear the blocker.','bad');
  const changed = rule && data && data.guide?.sha !== rule.sha;
  if (changed) problems.push('Project rules changed or could not be verified.');
  if (rule && !changed && !x.labels.some(s=>s.toLowerCase()===rule.label)) {
    return report('approval','Awaiting approval','Missing the project’s “'+rule.label+'” label.','Wait for the required label before requesting assignment.');
  }
  if (related.prs.length)
    return report('overlap','Check for overlap','An open or merged pull request references this issue. It may cover only part of the task.','Compare the work with the related PR before deciding whether to ask about remaining scope.');
  if (related.claims.length)
    return report('claim','Possible claim','Someone has expressed interest or requested assignment in the discussion.','Check the thread for a response before asking. A request alone does not confirm ownership.');
  if (demo) return report('practice','Practice issue','Fictional data. No GitHub request was made.','Review this practice plan.','ok',false,'I’d like to help. Could we confirm the scope before I start?');
  if (!data) return report('preview','Unchecked','No assignee is listed. Discussion and PRs have not been checked.','Check the issue for recent activity.','neutral',false);
  if (problems.length || !data.guide)
    return report('partial','Verify on GitHub','Some information is missing or has changed.','Read the current rules, discussion and related pull requests on GitHub before acting.');
  if (rule?.command==='/assign' && x.author?.toLowerCase()!==x.repo.split('/')[0].toLowerCase())
    return report('author','Restricted claim','This issue was not confirmed as owner-created. Only the author or repository owner may claim it.','Verify your eligibility in the project guide.');
  if (rule) return report('request','Check eligibility','The required label is present and no conflicting activity was detected.',rule.instruction,'ok',false,
    rule.command || 'I’m considering this change. Would this approach fit the scope, and could I request assignment?');
  return report('review','Review rules','No conflict found in the checked activity. This project’s assignment rules need manual review.',
    'Read the linked contribution guide and confirm the process before asking.','neutral',false,
    'I’m interested in helping with this issue. Is this work still needed, and what scope would you recommend?');
}
const api={RULES,issueUrl,guideUrl,history,assess};
if(typeof module!=='undefined') module.exports=api; else root.ScoutRules=api;
})(typeof window!=='undefined'?window:globalThis);
