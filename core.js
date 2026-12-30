(function(root){
'use strict';
const DAY=86400000;
function parseRepo(input){
 let s=String(input||'').trim();
 if(/^(?:www\.)?github\.com\//i.test(s))s='https://'+s;
 if(/^https?:\/\//i.test(s)){
  const u=new URL(s);
  if(!['github.com','www.github.com'].includes(u.hostname.toLowerCase())||u.username||u.password||u.port)throw Error('Enter a github.com repository URL.');
  const parts=u.pathname.replace(/^\/+|\/+$/g,'').split('/');
  s=parts.slice(0,2).join('/');
 }
 s=s.replace(/\/+$/,'').replace(/\.git$/i,'');
 if(!/^[a-zA-Z0-9][a-zA-Z0-9-]*\/[a-zA-Z0-9_.-]+$/.test(s)||['.','..'].includes(s.split('/')[1]))throw Error('Use owner/repository or a GitHub repository URL.');
 return s;
}
function normalize(raw,now=Date.now()){
 if(!Array.isArray(raw))throw Error('Expected a list of GitHub issues.');
 return raw.filter(x=>x&&x.state==='open'&&!x.pull_request&&Number.isInteger(x.number)).map(x=>{
 const labels=(x.labels||[]).map(l=>typeof l==='string'?l:l.name).filter(Boolean);
 const names=labels.map(s=>s.toLowerCase());
 const assignees=(x.assignees||[]).map(a=>a.login).filter(Boolean);if(x.assignee?.login&&!assignees.includes(x.assignee.login))assignees.push(x.assignee.login);
 const age=Number.isFinite(Date.parse(x.updated_at))?Math.max(0,Math.floor((now-Date.parse(x.updated_at))/DAY)):null;
 const starter=names.some(l=>/good first issue|beginner|first[- ]timer|easy/.test(l));
 const help=names.some(l=>/help wanted|up for grabs|contributions welcome/.test(l));
 const blocked=names.some(l=>/blocked|duplicate|wontfix|won.t fix|needs triage|invalid/.test(l));
 const docs=names.some(l=>/doc(s|umentation)?\b/.test(l));
 const body=String(x.body||'');const reasons=[];let score=0;
 if(starter){score+=4;reasons.push('Starter-friendly label');} if(help){score+=2;reasons.push('Help requested');} if(docs){score+=1;reasons.push('Documentation label');}
 if(!assignees.length){score+=2;reasons.push('No assignee shown');}else{score-=5;reasons.push('Already assigned');}
 if(age!==null&&age<=30){score++;reasons.push('Updated within 30 days');}if(age!==null&&age>90){score-=2;reasons.push('No update for over 90 days');}
 if(body.trim().length<80){score--;reasons.push('Limited issue description');}if(blocked){score-=6;reasons.push('May be blocked or need triage');}
 return {number:x.number,title:String(x.title||'Untitled'),labels,assignees,age,starter,help,blocked,docs,score,reasons,body,comments:Number(x.comments)||0};
 });
}
const LEVELS=['any','beginner','intermediate','advanced'];
const INTERESTS={frontend:['frontend','front end','ui','ux','css','html','react','vue','angular','svelte','accessibility','web interface','user interface'],backend:['backend','back end','api','database','server','postgres','mysql','mongodb','kafka','replication','authentication','rest','graphql'],documentation:['documentation','docs','readme','tutorial','guide','examples'],testing:['test','tests','testing','unit test','integration test','regression','coverage','test suite'],ai:['ai','ml','machine learning','llm','agent','agents','inference','embedding','model training'],devops:['devops','ci','cd','docker','kubernetes','deployment','github actions','build pipeline','terraform'],design:['design','ux','ui','accessibility','layout','typography','figma','visual design']};
const SKILL_ALIASES={js:['javascript','js','.js'],javascript:['javascript','js','.js'],ts:['typescript','ts','.ts'],typescript:['typescript','ts','.ts'],python:['python','.py'],py:['python','.py'],react:['react','reactjs','react.js'],node:['node.js','nodejs','node js','node'], 'node.js':['node.js','nodejs','node js'],golang:['golang','.go','go language','go module','go test','go code','go driver'],go:['golang','.go','go language','go module','go test','go code','go driver'],sql:['sql','postgresql','mysql','sqlite','sql server'],postgres:['postgres','postgresql'],postgresql:['postgres','postgresql'],'c++':['c++','cpp','.cpp'],'c#':['c#','csharp','.cs'],'.net':['.net','dotnet'],rust:['rust','.rs'],java:['java','.java'],html:['html','.html'],css:['css','.css']};
function normalizeProfile(raw={}){
 const experience=LEVELS.includes(raw?.experience)?raw.experience:'any';
 const interest=Object.hasOwn(INTERESTS,raw?.interest)?raw.interest:'any';
 const items=Array.isArray(raw?.skills)?raw.skills:String(raw?.skills||'').split(',');
 const skills=[...new Set(items.map(s=>String(s).trim().toLowerCase()).filter(s=>s&&s.length<=50))].slice(0,12);
 return {experience,interest,skills};
}
function hasProfile(profile){return profile.experience!=='any'||profile.interest!=='any'||profile.skills.length>0;}
function hasTerm(text,term){const escaped=term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');return new RegExp((term.startsWith('.')?'':'(^|[^a-z0-9])')+escaped+'(?=$|[^a-z0-9])','i').test(text);}
function issueLevel(issue){const labels=issue.labels.join(' ').toLowerCase();if(/\b(advanced|expert|hard)\b/.test(labels))return 'advanced';if(/\b(intermediate|medium|good second issue)\b/.test(labels))return 'intermediate';if(issue.starter)return 'beginner';return 'unknown';}
function profileFit(issue,rawProfile){
 const profile=normalizeProfile(rawProfile);const base=issue.score;let adjustment=0;const profileReasons=[];const text=[issue.title,...issue.labels,issue.body].join(' ').toLowerCase();const labelNames=issue.labels.map(x=>x.toLowerCase());
 if(profile.experience!=='any'){
  const level=issueLevel(issue);
  if(level===profile.experience){adjustment+=5;profileReasons.push('Experience match: '+level+' (+5)');}
  else if(level!=='unknown'){const penalty=profile.experience==='beginner'&&level==='advanced'?-6:-3;adjustment+=penalty;profileReasons.push('Different difficulty label: '+level+' ('+penalty+')');}
  else profileReasons.push('No explicit difficulty label');
 }
 const matched=profile.skills.filter(skill=>labelNames.includes(skill)||(skill.length>1&&(Object.hasOwn(SKILL_ALIASES,skill)?SKILL_ALIASES[skill]:[skill]).some(term=>hasTerm(text,term))));
 if(matched.length){const points=Math.min(matched.length*3,9);adjustment+=points;profileReasons.push('Skill mentions: '+matched.join(', ')+' (+'+points+')');}
 else if(profile.skills.length)profileReasons.push('No matching skill mentions');
 if(profile.interest!=='any'){
  const match=INTERESTS[profile.interest].some(term=>hasTerm(text,term));
  if(match){adjustment+=4;profileReasons.push('Interest match: '+profile.interest+' (+4)');}else profileReasons.push('No '+profile.interest+' interest signal');
 }
 return {...issue,baseScore:base,profileScore:adjustment,score:base+adjustment,profileReasons};
}
function filterIssues(issues,{query='',unassigned=true,starter=false,hideBlocked=true,sort='fit',profile={}}={}){const q=query.trim().toLowerCase();return issues.filter(x=>(!unassigned||!x.assignees.length)&&(!hideBlocked||!x.blocked)&&(!starter||x.starter||x.help)&&(!q||[x.title,...x.labels,x.body].join(' ').toLowerCase().includes(q))).map(x=>profileFit(x,profile)).sort((a,b)=>sort==='recent'?(a.age??Infinity)-(b.age??Infinity)||b.number-a.number:b.score-a.score||(a.age??Infinity)-(b.age??Infinity)||b.number-a.number);}
function checklist(issue,repo){return `# Contribution checklist — ${repo} #${issue.number}\n\n${issue.title}\n\n- [ ] Read the README and contribution guide.\n- [ ] Read the issue and latest discussion; check linked PRs.\n- [ ] Confirm with maintainers that the issue is available and clarify the scope.\n- [ ] Reproduce the issue or verify the requested change.\n- [ ] Make the smallest relevant change on a branch.\n- [ ] Run the relevant tests and document the results.\n- [ ] Open a PR following the project’s instructions.\n\nSuggested comment (edit before posting):\nHi! I’m interested in working on this issue. Is it still available, and is there anything I should clarify before starting?\n`;}
const api={parseRepo,normalize,filterIssues,checklist,normalizeProfile,hasProfile,profileFit,issueLevel};if(typeof module!=='undefined')module.exports=api;else root.RepoScout=api;
})(typeof window!=='undefined'?window:globalThis);
