// Pure domain functions. No network, DOM or account access.
(function (root) {
'use strict';
const DAY = 86400000;
const unique = items => [...new Set(items)];
const fold = str => str.toLowerCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();

function parseTarget(value) {
  let s = String(value || '').trim();
  if (/^(?:www\.)?github\.com\//i.test(s)) s = 'https://' + s;
  let number = null;
  if (/^https?:\/\//i.test(s)) {
    const u = new URL(s);
    if (!['github.com','www.github.com'].includes(u.hostname) || u.username || u.password || u.port)
      throw Error('Use a public github.com link.');
    const [owner, repo, section, id] = u.pathname.replace(/^\/+|\/+$/g,'').split('/');
    if (!owner || !repo || section === 'pull') throw Error('Paste a repository or issue, not a pull request.');
    s = owner + '/' + repo;
    if (section === 'issues' && id) {
      if (!/^[1-9]\d*$/.test(id)) throw Error('Use a numeric GitHub issue link.');
      number = Number(id);
    }
  } else if (/^[^#]+#[1-9]\d*$/.test(s)) {
    number = Number(s.slice(s.lastIndexOf('#') + 1));
    s = s.split('#')[0];
  }
  s = s.replace(/\/+$/,'').replace(/\.git$/i,'');
  if (!/^[a-z\d][a-z\d-]{0,99}\/[a-z\d_.-]{1,150}$/i.test(s) ||
      /^\.+$/.test(s.split('/')[1]) || (number !== null && !Number.isSafeInteger(number)))
    throw Error('Enter owner/repository or a full GitHub issue URL.');
  return { repo: s, number };
}
const parseRepo = s => parseTarget(s).repo;
function repoList(text) {
  const repos = unique(text.split(/[\s,;]+/).filter(Boolean).map(x => parseRepo(x).toLowerCase()));
  if (!repos.length || repos.length > 8) throw Error('Enter between 1 and 8 distinct public repositories.');
  return repos;
}
// Shared shortlists accept exact public issue IDs, never free-form links or filters.
const shortlistLimit=8;
function issueList(text) {
  if(typeof text!=='string' || text.length>2200)throw Error('Invalid issue list.');
  const keys=text.split(',');
  if(keys.length>shortlistLimit)throw Error('Too many issues.');
  const result=keys.map(key=>{
    const {repo,number}=parseTarget(key);
    if(!number || key!==repo+'#'+number)throw Error('Expected owner/repository#number.');
    return key.toLowerCase();
  });
  if(unique(result).length!==result.length)throw Error('Duplicate issue.');
  return result;
}
// A dashboard title alone could describe a real feature request. Require
// the corresponding inventory introduction before excluding its contents.
function isTrackingDashboard(title,body) {
  const name=fold(title), intro=body.slice(0,500).trim();
  return (name==='dependency dashboard' && /^This issue lists Renovate updates and detected dependencies\b/i.test(intro)) ||
    (name==='pull request dashboard' && /^(?:>\s*\[!NOTE\]\s*)?>?\s*Open non-draft PRs grouped by who is expected to act next\b/i.test(intro));
}
function normalize(raw, now = Date.now(), repo = '', includeClosed = false) {
  if (!Array.isArray(raw)) throw Error('GitHub returned an unexpected issue list.');
  return raw.filter(x => x && !x.pull_request && Number.isSafeInteger(x.number) && x.number > 0 &&
    (x.state === 'open' || (includeClosed && x.state === 'closed'))).map(x => {
    const labels = (x.labels || []).map(l => typeof l === 'string' ? l : l?.name).filter(Boolean);
    const names = labels.map(fold);
    const label = pattern => names.some(n => pattern.test(n));
    const assignees = unique([...(x.assignees || []), x.assignee].map(a => a?.login).filter(Boolean));
    const updated = Date.parse(x.updated_at) || 0;
    const age = updated ? Math.max(0, Math.floor((now - updated) / DAY)) : null;
    const starter = label(/\b(good first issue|beginner|first timers?|easy|newcomer)\b/);
    const help = label(/\b(help wanted|up for grabs|contributions? welcome|ready for contribution)\b/);
    const progress = /^\s*\[wip\]/i.test(x.title || '') || label(/\b(in progress|in review|wip|claimed|work in progress|pr pending)\b/);
    const body = String(x.body || ''), title = String(x.title || 'Untitled');
    const dashboard = isTrackingDashboard(title,body);
    const closing = names.some(n=>/^(?:s |status[: ]+)?(?:candidate for closing|pending closure|pending close|proposed for closure)$/.test(n));
    const hold = closing || !!x.locked || dashboard || names.includes('triage needed') ||
      label(/\b(blocked|duplicate|wontfix|won.t fix|needs? triage|awaiting triage|pending triage|invalid|on hold|needs? decision|not planned)\b/);
    const blocked = hold || progress;
    const docs = label(/\bdocs?\b|\bdocumentation\b/);
    const reasons = [], points = [];
    const add = (value, why) => { reasons.push(why); points.push({value, why}); };
    if (starter) add(4, 'Starter-friendly label');
    if (help) add(2, 'Help requested');
    if (docs) add(1, 'Documentation label');
    if (!assignees.length) add(2, 'No assignee shown'); else add(-5, 'Already assigned');
    if (age !== null && age <= 30) add(1, 'Updated within 30 days');
    if (age !== null && age > 90) add(-2, 'No update for over 90 days');
    if (body.trim().length < 80) add(-1, 'Limited description');
    if (blocked) add(-6, dashboard?'Tracking dashboard':'Blocked, in progress or awaiting triage');
    const score = points.reduce((s,p) => s+p.value,0);
    const item = { repo, number:x.number, key:repo.toLowerCase() + '#' + x.number, state:x.state,
      blockedBy:Number.isSafeInteger(x.issue_dependencies_summary?.blocked_by) && x.issue_dependencies_summary.blocked_by>0 ? x.issue_dependencies_summary.blocked_by : 0,
      title, labels, assignees, updated,
      hasMilestone:x.milestone===null ? false : Number.isSafeInteger(x.milestone?.number)&&x.milestone.number>0 ? true : null,
      fetched:now, age, starter, help, progress, closing, hold, blocked, dashboard, docs, score,
      reasons, points, body, comments:Number(x.comments)||0, locked:!!x.locked, author:x.user?.login || '' };
    item.evidence = evidence(item);
    item.level = issueLevel(item);
    return item;
  });
}

const LEVELS=['any','beginner','intermediate','advanced'];
const INTERESTS={frontend:['frontend','front end','ui','ux','css','html','react','vue','angular','next.js','tailwind','component library','svelte','accessibility','web interface','user interface'],backend:['backend','back end','api','database','server','postgres','mysql','mongodb','kafka','replication','authentication','rest api','graphql','postgresql','server-side','express.js','django','fastapi'],documentation:['documentation','docs','readme','tutorial','guide'],testing:['test','tests','testing','unit test','integration test','test coverage','test suite'],ai:['ai','ml','machine learning','llm','large language model','neural network','machine-learning','llms','inference','embedding','model training'],devops:['devops','ci','cd','docker','kubernetes','deployment','github actions','build pipeline','terraform'],design:['visual design','ux','ui','accessibility','layout','typography','figma']};
const SKILL_ALIASES={js:['javascript','js','.js'],javascript:['javascript','js','.js'],ts:['typescript','ts','.ts'],typescript:['typescript','ts','.ts'],python:['python','.py'],py:['python','.py'],react:['react','reactjs','react.js'],node:['node.js','nodejs','node js'], 'node.js':['node.js','nodejs','node js'],golang:['golang','.go','go language','go module','go test','go code','go driver'],go:['golang','.go','go language','go module','go test','go code','go driver'],sql:['sql','postgresql','mysql','sqlite','sql server'],postgres:['postgres','postgresql'],postgresql:['postgres','postgresql'],'c++':['c++','cpp','.cpp'],'c#':['c#','csharp','.cs'],'.net':['.net','dotnet'],rust:['rust','.rs'],java:['java','.java'],html:['html','.html'],css:['css','.css']};

// Alias pairs such as JS and JavaScript should only score once.
function skillKey(skill){
  const key=skill.trim().toLowerCase();
  return Object.hasOwn(SKILL_ALIASES,key)?SKILL_ALIASES[key][0]:key;
}
function normalizeProfile(raw = {}) {
  const experience = LEVELS.includes(raw?.experience) ? raw.experience : 'any';
  const interest = typeof raw?.interest === 'string' && Object.hasOwn(INTERESTS,raw.interest) ? raw.interest : 'any';
  const items = Array.isArray(raw?.skills) ? raw.skills : String(raw?.skills || '').split(',');
  const skills=[], seen=new Set();
  for(const item of items){
    const name=String(item).trim().toLowerCase(), key=skillKey(name);
    if(!name || name.length>50 || seen.has(key))continue;
    seen.add(key);skills.push(name);
    if(skills.length===12)break;
  }
  return {experience, interest, skills};
}
function hasProfile(p) {
  return p.experience !== 'any' || p.interest !== 'any' || !!p.skills.length;
}
// The issue cannot establish whether a future PR will count towards the programme.
function swocStatus(labels,requested=false){
  const names=new Set(labels.map(label=>label.trim().toLowerCase()));
  const tagged=names.has('swoc27');
  if(!tagged&&!requested)return '';
  const levels=['Easy','Medium','Hard'].filter(level=>names.has(level.toLowerCase()));
  if(!tagged)return 'Missing SWoC27'+(!levels.length?' and difficulty labels':levels.length>1?' · conflicting difficulties':' label');
  if(!levels.length)return 'SWoC27 · Missing difficulty (Easy, Medium or Hard)';
  if(levels.length>1)return 'SWoC27 · Conflicting difficulty labels';
  return 'SWoC27 + '+levels[0]+' on issue · verify PR labels and eligibility separately';
}
function issueLevel(issue) {
  const labels = issue.labels.map(fold).filter(s => !/\b(priority|impact|severity|size|risk)\b/.test(s));
  if (labels.some(s=>/\b(advanced|expert|hard|difficult)\b/.test(s))) return 'advanced';
  if (labels.some(s=>/\b(intermediate|medium|good second issue|moderate)\b/.test(s))) return 'intermediate';
  return labels.some(s=>/\b(good first issue|beginner|first timers?|easy|newcomer)\b/.test(s)) ? 'beginner' : 'unknown';
}

// Never treat reproduction snippets, negative scope or form boilerplate as requirements.
function evidence(issue) {
  if(issue.dashboard)return [];
  const rows = [{source:'Title', text:issue.title}, ...issue.labels.map(text=>({source:'Label',text}))];
  const ignored = /^(?:out of scope|non goals?|explicit exclusions?|not in scope|what not to do|pre submission|checklist|before submitting|submission check|pre flight|contribution guidelines?|affected ai provider|browser (?:and|&) operating system|environment|steps? to reproduce|reproduction|how to reproduce|examples?|sample (?:input|output|code)|screenshots?|logs?|additional (?:context|information)|code of conduct|project version|extension or project version)\b/;
  let fence = '', skipDepth = 0, section = 'Description';
  for (let line of issue.body.slice(0,65000).replace(/<!--[\s\S]*?(?:-->|$)/g,'').split(/\r?\n/)) {
    line = line.trim();
    if (fence) {
      if (line.startsWith(fence) && !line.replace(/[\x60~]/g,'').trim()) fence = '';
      continue;
    }
    const mark = line.match(/^(\x60{3,}|~{3,})/);
    if (mark) { fence = mark[1]; continue; }
    if (!line || line.startsWith('>')) continue;
    const heading = line.match(/^(#{1,6})\s+(.+)/);
    const bold = line.match(/^\*\*([^*]{2,65})\*\*[:\s]*(.*)$/);
    if (heading || bold || /^.{1,40}:\s*$/.test(line)) {
      const depth = heading ? heading[1].length : 6;
      const name = (heading?.[2] || bold?.[1] || line).replace(/[*_:]/g,' ').trim();
      if (skipDepth && depth > skipDepth) continue;
      skipDepth = ignored.test(fold(name)) ? depth : 0;
      section = name.slice(0,58);
      if (heading || !bold) continue;
      line = bold[2] || name;
    }
    if (skipDepth || /^(?:out of scope|non[- ]goals?|example|e\.g\.|not applicable)\b/i.test(line)) continue;
    line = clean(line);
    if (!line || /(?:removed|remove|redact|include|leak|contain).{0,30}(?:api keys|secrets|tokens|personal data)|\b(searched existing issues|read the contributing|agree to follow)\b/i.test(line)) continue;
    rows.push({source:section,text:line.slice(0,600)});
  }
  // Explicit requirements take precedence over incidental mentions.
  const weight = s => /^(Title|Label)$/.test(s) ? 0 : /skills?|acceptance|requirements?|tasks?|scope/i.test(s) ? 1 : 2;
  return rows.map(row=>({...row,text:clean(row.text)})).sort((a,b)=>weight(a.source)-weight(b.source));
}
function clean(line) {
  return line.replace(/!?\[([^\]]*)\]\([^)]*\)/g,'$1').replace(/(?:https?:\/\/|www\.)[^\s]+/gi,'')
    .replace(/^\s*[-*]\s*\[[x ]\]\s*/i,'').replace(/[*\x60]/g,'').trim();
}
const patterns = new Map();
function patternFor(terms) {
  const key = JSON.stringify(terms);
  if (!patterns.has(key)) {
    if (patterns.size > 256) patterns.clear();
    const parts = terms.map(t => (t.startsWith('.') ? '' : '(?<![a-z0-9])') +
      t.replace(/[.*+?^$()|[\]{}\\]/g,'\\$&').replace(/ /g,'[ _-]'));
    patterns.set(key,new RegExp('(?:'+parts.join('|')+')(?![a-z0-9])','i'));
  }
  return patterns.get(key);
}
function findSignal(rows, terms, exact) {
  const re = patternFor(terms);
  for (const row of rows) {
    if (exact && row.source==='Label' && row.text.toLowerCase()===exact) return row;
    if (exact?.length===1) continue;
    const match = re.exec(row.text);
    if (!match) continue;
    const start = match.index;
    if (/\b(?:without|no|exclude|excluding|out of scope|don't|not|avoid|do not)\b[^.;!?]{0,40}$/i.test(row.text.slice(0,start)) ||
        /^\s+(?:is|are)\s+(?:out of scope|not required|excluded)/i.test(row.text.slice(start+match[0].length))) continue;
    return {...row, term:match[0], text:(start>58?'…':'')+row.text.slice(Math.max(0,start-58),start+94)};
  }
  return null;
}
function profileFit(issue, rawProfile) {
  const p = normalizeProfile(rawProfile), base = issue.baseScore ?? issue.score;
  let adjustment = 0;
  const level = issue.level || issueLevel(issue), rows = issue.evidence || evidence(issue);
  const profileReasons = [], proofs = [];
  if (p.experience !== 'any') {
    if (level === p.experience) {
      adjustment += 5;
      profileReasons.push('Experience match: '+level+' (+5)');
    } else if (level !== 'unknown') {
      const penalty = p.experience==='beginner' && level==='advanced' ? -6 : -3;
      adjustment += penalty;
      profileReasons.push('Different difficulty label: '+level+' ('+penalty+')');
    } else profileReasons.push('No explicit difficulty label');
  }
  const matched = [];
  for (const skill of p.skills) {
    const hit = findSignal(rows, Object.hasOwn(SKILL_ALIASES,skill) ? SKILL_ALIASES[skill] : [skill],skill);
    if (hit) { matched.push(skill); proofs.push({...hit,kind:skill}); }
  }
  if (matched.length) {
    const bonus = Math.min(9,matched.length*3);
    adjustment += bonus;
    profileReasons.push('Skill mentions: '+matched.join(', ')+' (+'+bonus+')');
  } else if (p.skills.length) profileReasons.push('No matching skill mentions');
  // An exact interest label is evidence even if the word is ambiguous in
  // prose, for example "design" versus "design a database".
  const interestHit = p.interest !== 'any' ? findSignal(rows, INTERESTS[p.interest],p.interest) : null;
  if (p.interest !== 'any') {
    if (interestHit) {
      adjustment += 4;
      profileReasons.push('Interest match: '+p.interest+' (+4)');
      proofs.push({...interestHit,kind:p.interest});
    } else profileReasons.push('No '+p.interest+' interest signal');
  }
  const categoryMatch = (!p.skills.length || matched.length>0) && (p.interest==='any' || !!interestHit);
  const exactMatch = categoryMatch && (p.experience==='any' || level===p.experience);
  return {...issue,level,baseScore:base,profileScore:adjustment,score:base+adjustment,profileReasons,
    proofs,matched,categoryMatch,exactMatch};
}
function filterIssues(issues, options={}) {
  const {query='',unassigned=true,starter=false,hideBlocked=true,sort='fit',profile={},exact=false,unknown=false} = options;
  const q = query.trim().toLowerCase();
  return issues.filter(x => (!unassigned || (x.state==='open' && !x.assignees.length)) && (!hideBlocked || !x.blocked) &&
      (!starter || x.starter || x.help) &&
      (!q || [x.repo,'#'+x.number,x.title,...x.labels,x.body].join(' ').toLowerCase().includes(q)))
    .map(x=>profileFit(x,profile))
    .filter(x=>!exact || x.exactMatch || (unknown && x.level==='unknown' && x.categoryMatch))
    .sort((a,b)=>(sort==='recent'?0:b.score-a.score) || b.updated-a.updated || b.number-a.number);
}
function issueChanges(before,after) {
  const changes=[];
  const key=items=>JSON.stringify(items.map(x=>x.toLowerCase()).sort());
  if(before.state!==after.state)changes.push(after.state==='closed'?'Closed':'Reopened');
  if(key(before.assignees)!==key(after.assignees)){
    changes.push(!after.assignees.length?'Assignment removed':before.assignees.length?'Assignee changed':'Assigned');
  }
  if(before.locked!==after.locked)changes.push(after.locked?'Locked':'Unlocked');
  if(before.blockedBy!==after.blockedBy)changes.push('Dependencies changed');
  if(key(before.labels)!==key(after.labels))changes.push('Labels changed');
  if(before.comments!==after.comments)changes.push('Comments '+before.comments+' → '+after.comments);
  if(before.title!==after.title || before.body!==after.body)changes.push('Issue text changed');
  return changes;
}
function checklist(issue, repo, decision) {
  const quote = s => String(s).replace(/[\r\n]+/g,' ').replace(/[\\\[\]<>\x60*_]/g,'\\$&');
  const lines = [(decision?.stop ? '# Issue check — ' : '# Contribution checklist — ')+repo+' #'+issue.number, '', quote(issue.title),''];
  if (issue.sample) lines.push('Fictional issue for practice.','');
  else if (issue.replay) lines.push('Training replay from 30 December 2026. Check the original issue for current information.','');
  else lines.push('https://github.com/'+repo+'/issues/'+issue.number,'');
  if (decision) {
    lines.push('## '+decision.label,decision.reason,decision.next,'');
    if(decision.programme)lines.push(decision.programme,'');
    for (const problem of decision.problems || []) lines.push('- '+quote(problem));
    for (const link of decision.links || []) lines.push('- '+quote(link.name)+' — '+link.url);
    if (decision.checked) lines.push('','Checked '+new Date(decision.checked).toISOString()+'. Recheck on GitHub before acting.');
    lines.push('');
  }
  if (issue.profileReasons?.length) lines.push('## Profile match',...issue.profileReasons.map(x=>'- '+quote(x)),'');
  for (const hit of issue.proofs || []) lines.push('> '+quote(hit.source)+' — '+quote(hit.text),'');
  if (decision?.stop) return lines.concat('Pause here. Review the evidence before taking further action.').join('\n');
  const step=decision?.rule?.workflow||decision?.code==='command'||decision?.code==='mine' ? decision.next :
    'Confirm with maintainers that the issue is available and clarify the scope.';
  const ready=['direct','comment','mine'].includes(decision?.code);
  lines.push('## Before starting','- [ ] Read the README and contribution guide.',
    '- [ ] Check the latest discussion and related pull requests.', '- [ ] '+step, '',
    ready?'## Implementation':'## After approval', '- [ ] Reproduce the problem or document the requested change.');
  if (issue.docs) lines.push('- [ ] Check commands, links and examples in the documentation.');
  if (issue.proofs?.some(p=>p.kind==='frontend')) lines.push('- [ ] Check keyboard navigation and mobile layout. Capture the result.');
  lines.push('- [ ] Make a focused change on a branch.','- [ ] Run the relevant tests and record the results.',
    '- [ ] Follow the repository’s pull request instructions.');
  if (decision?.draft) lines.push('','## Suggested comment · review before posting',decision.draft);
  return lines.join('\n');
}

const api={parseTarget,parseRepo,repoList,issueList,shortlistLimit,normalize,filterIssues,normalizeProfile,hasProfile,profileFit,issueLevel,checklist,skillKey,issueChanges,swocStatus};
if(typeof module!=='undefined') module.exports=api; else root.RepoScout=api;
})(typeof window!=='undefined'?window:globalThis);
