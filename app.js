(function() {
'use strict';
const core=window.RepoScout, rules=window.ScoutRules, api=window.ScoutGitHub.client();
const $=id=>document.getElementById(id);
const PROFILE='reposcout.contributor-profile.v1', SAVED='reposcout.saved.v2';
const interestNames={ai:'AI / ML',devops:'DevOps',design:'Design / UX'};
const nice=s=>Object.hasOwn(interestNames,s)?interestNames[s]:s[0].toUpperCase()+s.slice(1);
const time=ms=>new Date(ms).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
const repoUrl=repo=>'https://github.com/'+repo;
const unique=xs=>[...new Set(xs)];
const modal=$('modal');
let tourTimer;
function el(tag,cls,text) {
  const n=document.createElement(tag);
  if(cls) n.className=cls;
  if(text!==undefined) n.textContent=text;
  return n;
}
function button(text,fn,cls='soft') {
  const n=el('button',cls,text);
  n.type='button'; n.onclick=fn;
  return n;
}
function link(text,url,cls='') {
  const n=el('a',cls,text);
  n.href=url;n.target='_blank';n.rel='noopener noreferrer';
  return n;
}
function message(id,text,error=false) {
  const n=$(id); n.textContent=text; n.hidden=!text;
  n.classList.toggle('error',error);
}
let toastTimer;
function toast(text) {
  const n=$('toast');
  (modal.open?modal:document.body).append(n);
  message('toast',text);clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>message('toast',''),3400);
}
function read(key,def){
  try{return JSON.parse(window.localStorage.getItem(key)??'null')??def;}catch{return def;}
}
function save(key,value) {
  try{
    if(value===null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key,JSON.stringify(value));
  }catch{toast('Browser storage is unavailable. Changes will last until reload.');}
}
function bookmarks() {
  const items=read(SAVED,[]);
  if(!Array.isArray(items))return [];
  return items.slice(0,60).filter(x=>{
    try{
      const target=core.parseTarget(x.key);
      return target.number && x.key===target.repo+'#'+target.number && typeof x.title==='string';
    }catch{return false;}
  });
}
if(window.matchMedia) {
  const compact=window.matchMedia('(max-width: 480px)');
  const resize=()=>{ $('repo').placeholder=compact.matches?'GitHub link':'GitHub repo or issue URL'; };
  resize(); compact.addEventListener?.('change',resize);
}
let saved=bookmarks(), profile=core.normalizeProfile(read(PROFILE,{}));
let mode='home', targets=[], issues=[], pages=[], failures=[], examined=0, exact=false, language='';
let listNotice='', hiddenCheck=null;
let epoch=0, busy=false, controller=null, inspection=null, selected=null, dialogMode='', typing, visible=[];
const decisions=new Map(), repositoryStops=new Map(), rechecks=new Map();
let dependencyHints=new Map();
let pendingPage=null,shownCheck=null;
const expandedRepos=new Set();
const initialStates=new WeakMap();
let wantExact=false;
const savedPageSize=6;
let skillRequest=null;
function clearSuggestions(close=false) {
  skillRequest?.abort();skillRequest=null;
  $('suggestSkills').disabled=false;
  $('skillChoices').replaceChildren();$('skillChoices').hidden=true;
  message('skillStatus','');
  if(close){$('githubLogin').value='';$('skillLookup').open=false;}
}
function updateSkillChoices(){
  const savedKeys=new Set(profile.skills.map(core.skillKey));
  for(const row of $('skillChoices').children){
    const add=row.children[0], language=add.dataset.language;
    const present=savedKeys.has(core.skillKey(language));
    add.textContent=(present?'Added · ':'Add ')+language;
    add.disabled=present;
  }
}
function addLanguage(language){
  const input=$('skills'), value=input.value.trim().replace(/[,\s]+$/,'');
  const next=[value,language].filter(Boolean).join(', ');
  if(next.length>600||!core.normalizeProfile({skills:next}).skills.includes(language.toLowerCase())){
    message('skillStatus','Make room in your skills first. You can keep up to 12 skills.',true);return;
  }
  input.value=next;applyProfile();
  message('skillStatus',language+' added. Edit the Skills field to remove it.');
}
$('suggestSkills').onclick=async()=>{
  clearSuggestions();
  const task=skillRequest=new AbortController();
  $('suggestSkills').disabled=true;
  message('skillStatus','Looking up public repository languages…');
  try{
    const languages=await api.suggestSkills($('githubLogin').value,task.signal);
    if(task.signal.aborted)return;
    const list=$('skillChoices');
    for(const {language,count,example} of languages){
      const row=el('li'), add=button('',()=>addLanguage(language));
      add.dataset.language=language;
      const evidence=el('span','sub',count+(count===1?' project · ':' projects · '));
      evidence.append(link(example,repoUrl(example)));
      row.append(add,evidence);list.append(row);
    }
    list.hidden=!languages.length;updateSkillChoices();
    message('skillStatus',languages.length?'Choose languages you know. A repository language alone cannot establish experience.':'No languages found in recent original public projects. You can enter skills yourself.');
  }catch(err){
    if(!task.signal.aborted)message('skillStatus',err.message,true);
  }finally{
    if(skillRequest===task){skillRequest=null;$('suggestSkills').disabled=false;}
  }
};
$('githubLogin').oninput=()=>clearSuggestions();
$('githubLogin').onkeydown=e=>{
  if(e.key==='Enter'){e.preventDefault();e.stopPropagation();$('suggestSkills').click();}
};
$('skillLookup').ontoggle=()=>{if(!$('skillLookup').open)clearSuggestions(true);};
function updateSavedCount() {
  $('savedCount').hidden=!saved.length;
  $('savedCount').textContent=saved.length;
}
function setProfileFields() {
  $('interest').value=profile.interest;$('experience').value=profile.experience;
  $('skills').value=profile.skills.join(', ');updateHeader();
}
function updateHeader() {
  $('profileBtn').classList.toggle('active',core.hasProfile(profile));
  $('profileBtn').title=profileLabel() || 'Set a contributor profile';
}
function profileLabel(p=profile){
  return [p.experience!=='any' && nice(p.experience),p.interest!=='any' && nice(p.interest),...p.skills].filter(Boolean).join(' + ');
}
function applyProfile(reset=false) {
  clearTimeout(typing);
  profile=reset ? core.normalizeProfile() : core.normalizeProfile({
    experience:$('experience').value,interest:$('interest').value,skills:$('skills').value
  });
  if(reset){
    setProfileFields();clearSuggestions(true);
    $('myLogin').value='';$('swoc').checked=false;message('ownerError','');
  }
  const tooMany=$('skills').value.split(',').filter(s=>s.trim()).length>12 || $('skills').value.split(',').some(s=>s.trim().length>50);
  $('profileHint').textContent=tooMany?'Using up to 12 skills, each at most 50 characters.':'';
  save(PROFILE,core.hasProfile(profile)?profile:null);updateSkillChoices();
  updateHeader();
  if(!core.hasProfile(profile))exact=false;
  if(profile.experience==='any')$('unknown').checked=false;
  if(mode!=='home')render();
}
// A specific issue can become unavailable after it was saved or shared.
function specificIssues(){return mode==='saved'||mode==='shared';}
function resetFilters() {
  $('query').value=''; $('sort').value='fit'; $('unassigned').checked=!specificIssues();
  $('starter').checked=false;$('hideBlocked').checked=!specificIssues(); $('unknown').checked=false;exact=false;
}
function openModal(kind,title) {
  shownCheck=null;
  clearSuggestions(true);
  clearTimeout(tourTimer);
  dialogMode=kind;wantExact=false;
  const info=kind==='issue'||kind==='how';
  $('formBody').hidden=info;$('plan').hidden=!info;
  $('plan').replaceChildren();$('dialogTitle').textContent=title;
  modal.classList.toggle('wide',info);
  message('formError','');message('toast','');
  if(!info){
    $('formBody').prepend($('profileFields'));
    $('profileFields').hidden=kind==='compare';
    $('compareFields').hidden=kind!=='compare'; $('discoverFields').hidden=kind!=='discover';
    $('submitForm').textContent={profile:'Done',discover:'Find issues',compare:'Compare repositories'}[kind];
    $('formBlurb').textContent={
      profile:'Optional. Saved on this browser. Matching looks at task text, skills and difficulty labels.',
      discover:'GitHub receives the language and a public issue search. Your profile ranks the results locally. Leave all fields empty to browse.',
      compare:'Up to 8 public repos. Share the list with your team after loading. Only repository names appear in the link.'
    }[kind];
  }
  if(!modal.open)modal.showModal();
  else $('close').focus();
  modal.scrollTop=0;
}
function restoreFields(){
  if(mode!=='home'){
    $('profileHost').append($('profileFields'));
    $('profileFields').hidden=false;
  }
}
function closeModal(){
  if(!modal.open)return;
  modal.close();restoreFields();
}
modal.addEventListener('close',()=>{
  if(modal.open)return;
  clearSuggestions(true);
  clearTimeout(tourTimer);
  // Updating a check replaces its card, so the browser's old focus target
  // may have been removed. Match the new control by repository and number.
  const issueKey=dialogMode==='issue'?selected:null;
  inspection?.abort();inspection=null;selected=null;
  if(dialogMode==='profile'||dialogMode==='discover')applyProfile();
  restoreFields();dialogMode='';message('toast','');
  if(issueKey && mode!=='home'){
    const action=[...document.querySelectorAll('[data-issue-key]')].find(node=>node.dataset.issueKey===issueKey);
    (action||$('workTitle')).focus();
  }
});
$('close').onclick=closeModal;
modal.addEventListener('click',e=>{
  if(e.target===modal && (e.clientX<modal.getBoundingClientRect().left || e.clientX>modal.getBoundingClientRect().right))closeModal();
});
$('profileBtn').onclick=()=>openModal('profile','My profile');
$('discover').onclick=()=>openModal('discover','Find a project');
$('compare').onclick=()=>openModal('compare','Compare repos');
$('experience').onchange=$('interest').onchange=()=>applyProfile();
$('skills').oninput=()=>{clearTimeout(typing);typing=setTimeout(()=>applyProfile(),220);};
$('skills').onchange=()=>applyProfile();
$('myLogin').oninput=$('myLogin').onchange=()=>{
  const login=$('myLogin').value.trim(), invalid=login&&!rules.viewerLogin(login);
  message('ownerError',invalid?'Enter just your GitHub username, with or without @.':'',true);
  if(mode!=='home')render();
};
$('swoc').onchange=()=>{if(mode!=='home')render();};
$('resetProfile').onclick=()=>applyProfile(true);
$('resetFilters').onclick=()=>{resetFilters();render();};
$('toggleFilters').onclick=()=>{
  const show=$('rail').classList.toggle('expanded');
  $('toggleFilters').textContent=show?'Hide filters':'Show filters';
  $('toggleFilters').setAttribute('aria-expanded',String(show));
};
$('submitForm').onclick=()=>{
  const kind=dialogMode;
  if(kind!=='compare') applyProfile();
  if(kind==='profile'){
    if(wantExact){
      if(!core.hasProfile(profile)){message('formError','Choose a level, interest or skill to filter by.',true);return;}
      exact=true;render();
    }
    closeModal();return;
  }
  if(kind==='compare'){
    try{const names=core.repoList($('repos').value);closeModal();return start('compare',names);}
    catch(e){message('formError',e.message,true);return;}
  }
  const lang=$('language').value.trim();
  if(lang&&!/^[\w.+#-]{1,40}$/.test(lang)){message('formError','Enter one language, for example Python.',true);return;}
  closeModal();return start('discover',[],lang);
};
$('formBody').addEventListener('keydown',e=>{
  if(e.key==='Enter' && e.target.tagName==='INPUT'){e.preventDefault();$('submitForm').click();}
});
$('how').onclick=()=>{
  openModal('how','How RepoScout works');
  const plan=$('plan');
  for(const [title,copy] of [
    ['Explore or discover','Paste a public GitHub link, compare up to eight repositories, or search for unassigned issues with contribution labels. The demo works offline.'],
    ['Rank all or match only','Rank all scores every issue left by your filters. Matching only requires evidence for each selected field, including at least one listed skill. Unknown difficulty is optional. Best fit orders by score.'],
    ['Check before starting','Open an issue to check repository status, assignment, recent discussion, related pull requests and project rules. A fit score estimates relevance. It cannot confirm availability, difficulty or eligibility.'],
    ['Share issues','Save public issues across projects. In Saved, choose Share issues and select up to eight. Recipients review the list and check current status with their own preferences.'],
    ['Privacy and limits','This browser stores your profile and saved issue titles. Public lookups go to GitHub. List links contain repository names and, for issue lists, issue numbers. No account, tokens, tracking or automated comments. GitHub limits requests and some histories may be incomplete.']
  ])plan.append(el('h3','',title),el('p','',copy));
  plan.append(button('30-second tour',tour,'primary'),el('p'),link('Source code and scoring details',repoUrl('V-Vekaria/RepoScout')));
};
function tour(){
  openModal('how','Should I take this issue?');
  const url=repoUrl('open-telemetry/opentelemetry-ecosystem-explorer')+'/issues/636';
  const slides=[
    ['An issue that looks available','Unassigned · Help wanted','OpenTelemetry’s Explorer project had an open issue about making information accessible to agents. A contributor could find it even with linked PRs filtered out.'],
    ['Check beyond the labels','Read the issue text','A helpful label can also be an invitation to discuss ideas. Check the description for explicit instructions before asking for work.'],
    ['Read the maintainer’s instruction','Do not claim','“Please do not ask to be assigned.” This issue was kept open for ongoing discussion. The instruction takes priority over its help wanted label.'],
    ['Choose a separate task','Look for “contribution welcome”','Review the project guide and check for a separate implementation issue. Open the four-issue replay to try the filters and see how an existing pull request affects a match.']
  ];
  let index=0,playing=!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const panel=el('div','tour'),count=el('p','sub'),heading=el('h3'),tag=el('span','tag'),body=el('p');
  panel.setAttribute('aria-live','polite');
  panel.append(count,heading,tag,body);
  const actions=el('div','actions');
  function pause(){clearTimeout(tourTimer);playing=false;}
  const back=button('Previous',()=>{pause();index--;draw();});
  const toggle=button('Pause',()=>{playing=!playing;if(index===3&&playing)index=0;draw();});
  const next=button('Next',()=>{pause();index++;draw();});
  const go=button('Try the replay',()=>{pause();closeModal();start('replay');},'primary');
  actions.append(back,toggle,next,go);
  const links=el('div','actions');
  links.append(link('Source issue #636',url),link('Project guide',repoUrl('open-telemetry/opentelemetry-ecosystem-explorer')+'/blob/6f751aa438cf42f2991e8542ad8494dacfd9c39d/CONTRIBUTING.md#L39-L45'));
  $('plan').append(panel,actions,el('p','sub','Historical example · 30 Dec 2026 · 30 seconds'),links);
  function draw(){
    clearTimeout(tourTimer);
    count.textContent='Step '+(index+1)+' of 4 · OpenTelemetry Explorer #636';
    const slide=slides[index];heading.textContent=slide[0];tag.textContent=slide[1];body.textContent=slide[2];
    tag.className='tag '+['neutral','warn','bad','ok'][index];
    back.disabled=index===0;next.hidden=index===3;go.hidden=index!==3;
    toggle.textContent=playing?'Pause':index===3?'Replay':'Play';
    if(playing)tourTimer=setTimeout(()=>{
      if(!modal.open||dialogMode!=='how')return;
      if(index===3)pause();else index++;
      draw();
    },7500);
  }
  draw();
}
function demoItems() {
  const sample=(number,title,labels,days,body,who=[])=>({number,title,labels,body,
    updated_at:new Date(Date.now()-days*86400000).toISOString(),assignees:who.map(login=>({login})),state:'open',comments:2});
  return core.normalize([
    sample(12,'Clarify local setup steps',['documentation','good first issue'],4,
      'Write a short Python setup tutorial in the README. Cover installing dependencies and starting the example.'),
    sample(18,'Add validation for empty config',['help wanted','bug','intermediate'],7,
      'Update the Python backend to reject empty configuration and return a useful validation error.'),
    sample(21,'Improve error message when connection fails',['bug','frontend','advanced'],18,
      'The React and TypeScript user interface should display a helpful message when a connection fails.'),
    sample(24,'Add integration tests for retry logic',['help wanted','testing'],3,
      'Cover the retry logic with a suite of integration tests that use a mock response.', ['maintainer']),
    sample(29,'Investigate intermittent sync failure',['bug','needs-triage'],112,'Investigate failure.'),
    sample(31,'Document output file format',['documentation'],45,
      'Update the documentation and README with a Python example that explains each field in the output file format.')
  ],Date.now(),'demo/sample-project').map(item=>({...item,sample:true}));
}
function replayItems(){
  const examples=[
    [25,'Improve keyboard navigation in the extension popup',['help wanted','ready-for-contribution'],'Improve accessibility using React, HTML and CSS. Review the tab order and focus indicators.'],
    [192,'Keep nested code examples intact in local summaries',['good first issue','Medium','ready-for-contribution'],'Fix nested Markdown blocks in the local scraper.\\n### Steps to reproduce\\nUse an HTML example.\\n### Out of Scope\\nUI changes'],
    [191,'Preserve file status when merging handoffs',['good first issue','Medium','ready-for-contribution'],'Preserve the other files and add a regression test.\\n### Pre-Submission Checks\\nI removed all API keys.'],
    [11,'List supported browsers on the website',[],'']
  ];
  return core.normalize(examples.map(([number,title,labels,body])=>({number,title,labels,body:body.replaceAll('\\n','\n'),state:'open',
    updated_at:'2026-12-30T16:00:00Z'})), Date.parse('2026-12-30T16:35:00Z'),'vib3withsimran/AI-Context-Companion').map(item=>({...item,replay:true}));
}
// Historical evidence is isolated from live checks. The four cards keep their
// original shortlist state so changes in availability can be seen on inspection.
function replayCheck(item) {
  const rule=rules.RULES[item.repo.toLowerCase()];
  const snapshot={...item,...(item.number===192?{assignees:['VenomousVoid']}: {})};
  const guide={sha:rule.sha,url:repoUrl(item.repo)+'/blob/65108e903a534883e5363afadb76f1b81691f041/CONTRIBUTING.md'};
  const events=item.number===25?[{event:'cross-referenced',source:{issue:{
    html_url:repoUrl(item.repo)+'/pull/30',pull_request:{},state:'open'}}}]:[];
  return rules.assess(snapshot,{events,guide});
}
function navigateHome(){
  stopAlerts();
  clearSuggestions(true);
  closeModal();epoch++;controller?.abort();inspection?.abort();busy=false;mode='home';
  targets=[];issues=[];visible=[];pages=[];decisions.clear();rechecks.clear();failures=[];resetFilters();
  $('workspace').hidden=true;$('welcome').hidden=false;$('repo').value='';$('load').disabled=false;
  $('homeNote').hidden=false;message('status','');$('issues').replaceChildren();
  if(location.hash)history.replaceState(null,'',location.pathname+location.search);
  window.scrollTo(0,0);$('repo').focus({preventScroll:true});
}
$('home').onclick=$('startOver').onclick=navigateHome;
$('demo').onclick=()=>start('demo');
$('saved').onclick=()=>start('saved');
$('repoForm').onsubmit=e=>{
  e.preventDefault();
  try{
    const {repo,number}=core.parseTarget($('repo').value);
    return start('repo',[repo],'',number);
  }catch(err){$('homeNote').hidden=true;message('status',err.message,true);}
};
async function pool(jobs,fn){
  const result=[];let index=0;
  async function work(){
    while(index<jobs.length) {
      const i=index++;
      try{result[i]={ok:true,value:await fn(jobs[i])};}
      catch(error){result[i]={ok:false,error};}
    }
  }
  await Promise.all(Array.from({length:Math.min(jobs.length,3)},work));
  return result;
}
function merge(items) {
  const map=new Map(issues.map(x=>[x.key,x]));
  for (const x of items) if(!decisions.has(x.key))map.set(x.key,x);
  issues=[...map.values()];
}
function start(kind,repos=[],lang='',focus=null,refresh=false) {
  stopAlerts();
  clearSuggestions(true);
  const id=++epoch; controller?.abort();controller=new AbortController();inspection?.abort();
  mode=kind;targets=repos;language=lang;issues=[];pages=[];failures=[];examined=0;decisions.clear();repositoryStops.clear();rechecks.clear();
  if(!refresh){resetFilters();expandedRepos.clear();}
  busy=false;listNotice='';hiddenCheck=null;$('workTitle').textContent={
    demo:'Sample project',replay:'Four-issue replay',saved:'Saved issues',repo:repos[0],compare:'Compare repos',
    discover:lang?'Discover · '+lang:'Discover issues',shared:'Shared issues'
  }[mode];
  if(mode==='shared')listNotice='This list can include closed or assigned issues. Check each issue for claims and project rules before starting.';
  $('welcome').hidden=true;$('workspace').hidden=false;
  $('rail').classList.remove('expanded');$('toggleFilters').textContent='Show filters';$('toggleFilters').setAttribute('aria-expanded','false');
  restoreFields();$('workTitle').focus({preventScroll:true});window.scrollTo(0,0);
  if(kind==='demo'||kind==='replay'){
    issues=kind==='demo'?demoItems():replayItems();examined=issues.length;
    listNotice=kind==='demo'?'Fictional issues for practice. The demo works offline.':'Replay · 30 Dec 2026. Simplified issues from the original shortlist. Try Advanced + Frontend, then Matching only. Open a snapshot to see what changed.';
    render();return;
  }
  const jobs=kind==='saved'?saved.map(s=>({...core.parseTarget(s.key),saved:s})):
    kind==='shared'?repos.map(key=>({...core.parseTarget(key),shared:key})):
    kind==='discover'?[{discover:true,page:1}]:repos.map(repo=>({repo,page:1}));
  if(kind==='saved')pages=jobs.splice(savedPageSize);
  const loading=loadBatch(jobs,id);
  if(focus) {
    // Fetch concurrently, then include hidden peers even when the list finishes last.
    const ref={repo:repos[0],number:focus,key:repos[0].toLowerCase()+'#'+focus};
    inspect(ref,false,loading);
  }
  return loading;
}
function loadBatch(jobs,id=epoch) {
  if(busy || id!==epoch)return;
  pendingPage=readBatch(jobs,id);
  return pendingPage;
}
async function readBatch(jobs,id){
  busy=true;render();
  const signal=controller.signal;
  const result=await pool(jobs,async job=>{
    if(signal.aborted) throw Error('Cancelled.');
    if(job.saved||job.shared)return {items:[await api.one(job.repo,job.number,signal)],total:1};
    if(job.starters)return api.starters(job.repo,signal);
    if(job.discover)return api.discover(language,job.page,signal);
    return api.list(job.repo,job.page,signal);
  });
  if(id!==epoch)return;
  for(const [i,r] of result.entries()){
    const job=jobs[i];
    if(!r.ok){
      failures.push({job,reason:r.error.message});continue;
    }
    const v=r.value;
    if(job.saved && !saved.some(s=>s.key===job.saved.key))continue;
    examined+=v.total;merge(v.items);
    if(job.starters){
      listNotice='Starter search checked '+v.total+' results across this repository. Current filters still apply.'+
        (v.partial?' GitHub returned partial results.':'')+(v.next?' Only the first 100 matches were checked.':'');
      continue;
    }
    if(v.next)pages.push({...job,page:job.page+1});
    if(v.partial || v.capped)listNotice=v.partial?'GitHub returned a partial search. Narrow by language or retry.':'GitHub’s search limit was reached. Try a narrower language.';
    if(job.saved) {
      const item=v.items[0], state=rules.assess(item);
      if(job.saved.state!==state.code) item.changed='Changed since saving: '+state.label;
    }
  }
  busy=false;render();
}


async function copyText(text,done) {
  try{await navigator.clipboard.writeText(text);toast(done);}
  catch{window.prompt('Copy this text',text);}
}
// A downloaded page can contain a private directory name. Its address
// would also be useless to recipients. Keep self-hosted web paths intact.
function sharePage(){
  const page=new URL(location.href);
  if(!['https:','http:'].includes(page.protocol))return null;
  page.username='';page.password='';page.search='';page.hash='';
  return page.href;
}
function shareIssues(){
  openModal('how','Share saved issues');
  const list=el('div','shortlist'),count=el('div','sub'),actions=el('div','actions');
  count.setAttribute('role','status');
  const picked=new Set(), choices=new Map(), page=sharePage();
  function copy(markdown){
    // A canonical order keeps the sender's ranking and bookmark order private.
    const keys=core.issueList([...picked].sort().join(','));
    const url=page && page+'#issues='+encodeURIComponent(keys.join(','));
    const links=keys.map(key=>rules.issueUrl(core.parseTarget(key)));
    if(!markdown)return url?copyText(url,'Shortlist link copied.'):copyText(links.join('\n'),'GitHub links copied.');
    const lines=['## Issue shortlist','Check availability and project rules before starting.','',
      ...links.map(link=>'- <'+link+'>')];
    if(url)lines.push('','[Review in RepoScout]('+url+')');
    return copyText(lines.join('\n'),'Shortlist copied as Markdown.');
  }
  const copyLink=button(page?'Copy shortlist link':'Copy GitHub links',()=>copy(false),'primary');
  const copyMarkdown=button('Copy Markdown',()=>copy(true));
  function update(){
    count.textContent=picked.size+' of '+core.shortlistLimit+' selected';
    copyLink.disabled=copyMarkdown.disabled=!picked.size;
    for(const box of choices.values())box.disabled=!box.checked && picked.size>=core.shortlistLimit;
  }
  for(const item of saved){
    const key=item.key.toLowerCase();
    if(choices.has(key))continue;
    const row=el('label'),box=el('input'),text=el('span');
    box.type='checkbox';choices.set(key,box);
    box.onchange=()=>{
      if(box.checked)picked.add(key);else picked.delete(key);
      update();
    };
    const current=issues.find(x=>x.key===key);
    text.append(el('strong','',key),el('span','sub',current?.title||item.title));
    row.append(box,text);list.append(row);
  }
  update();actions.append(copyLink,copyMarkdown);
  $('plan').append(el('p','','Choose up to eight bookmarks. Only the selected repository names and issue numbers are shared. Recipients check current status on GitHub.'),
    list,count,actions);
}
function reviewIssues(){
  let keys;
  try{
    if(location.hash.length>4096)throw Error('Link too long.');
    keys=core.issueList(decodeURIComponent(location.hash.slice(8)));
  }catch{
    const error='Invalid shortlist link. Use one to eight distinct public issues.';
    if(mode==='home'&&!modal.open){$('homeNote').hidden=true;message('status',error,true);}
    else toast(error);
    return;
  }
  openModal('how','Review shared issues');
  const list=el('ul');
  for(const key of keys)list.append(el('li','',key));
  $('plan').append(el('p','','Loading sends these issue numbers and repository names to GitHub. Your profile and saved issues stay on this device.'),
    list,el('p','sub','A shared issue can already be taken. Check the discussion and project rules before starting.'),
    button('Load shared issues',()=>{closeModal();return start('shared',keys);},'primary'));
}
// Session only. Each selected issue costs one public request per interval.
const watching=new Map();
const watchLimit=3, watchInterval=15*60*1000;
let watchTimer, watchRequest;
function scheduleAlerts(){
  clearTimeout(watchTimer);
  if(watching.size && !watchRequest)watchTimer=setTimeout(checkChanges,watchInterval);
}
function stopAlerts(reason=''){
  clearTimeout(watchTimer);watchRequest?.controller.abort();watchRequest=null;
  watching.clear();updateAlerts(reason);
}
function watchLabel(node){
  const active=watching.has(node.dataset.watch);
  node.setAttribute('aria-pressed',String(active));
  node.textContent=active?'Stop watching':'Watch';
  node.disabled=!active && watching.size>=watchLimit;
}
function updateAlerts(message=''){
  $('alertControls').hidden=!watching.size;
  $('checkChanges').disabled=!!watchRequest;
  $('alertSummary').textContent=message;
  const rows=$('alertItems');rows.replaceChildren();
  for(const [key,change] of watching){
    const x=issues.find(i=>i.key===key);
    if(!x)continue;
    const row=el('div','row');
    row.append(button(x.repo+' #'+x.number,()=>inspect(x,true),'link'));
    if(change)row.append(el('span','',change));
    rows.append(row);
  }
  for(const node of document.querySelectorAll('[data-watch]'))watchLabel(node);
}
function toggleWatch(key){
  if(watching.has(key))watching.delete(key);
  else if(watching.size<watchLimit)watching.set(key,'');
  if(!watching.size){stopAlerts();return;}
  updateAlerts('Watching '+watching.size+' of '+watchLimit+'. Open an issue to check the discussion.');
  scheduleAlerts();
}
async function checkChanges(){
  if(!watching.size || watchRequest || mode!=='saved')return;
  clearTimeout(watchTimer);
  if(document.hidden || modal.open || busy){scheduleAlerts();return;}
  const batch=issues.filter(i=>watching.has(i.key));
  const task=new AbortController();
  $('checkChanges').disabled=true;
  const pending=pool(batch,x=>api.one(x.repo,x.number,task.signal));
  watchRequest={controller:task,batch,pending};
  const results=await pending;
  if(task.signal.aborted)return;
  watchRequest=null;
  $('checkChanges').disabled=false;
  // A dialog can open after the requests start. Keep the response for
  // each still-watched issue unless a newer check has replaced it.
  let failure='',count=0;
  for(const [i,result] of results.entries()){
    const before=batch[i], index=issues.indexOf(before);
    if(index<0 || !watching.has(before.key))continue;
    if(!result.ok){retireCheck(before.key);failure=result.error.message;continue;}
    const now=result.value,changes=core.issueChanges(before,now);
    if(!changes.length && now.updated===before.updated)continue;
    // Timeline evidence may have changed even when just the timestamp moved.
    const change=changes.join(' · ')||'Updated on GitHub';
    now.changed='Change at '+time(Date.now())+' · '+change;
    watching.set(before.key,now.changed);
    retireCheck(before.key);issues[index]=now;count++;
  }
  if(count||failure)render();
  const summary='Checked at '+time(Date.now())+' · '+count+(count===1?' issue changed':' issues changed')+'.';
  if(failure){stopAlerts('Alerts stopped. '+failure);return;}
  updateAlerts(summary+' Open an issue for the latest discussion.');
  scheduleAlerts();
}
$('checkChanges').onclick=checkChanges;
$('stopWatching').onclick=()=>stopAlerts();
function removeSaved(key) {
  if(watching.has(key))toggleWatch(key);
  saved=saved.filter(x=>x.key!==key);save(SAVED,saved);updateSavedCount();
  if(mode==='saved'){
    issues=issues.filter(x=>x.key!==key);
    pages=pages.filter(x=>x.saved?.key!==key);
    failures=failures.filter(x=>x.job.saved?.key!==key);
  }
  toast('Removed from saved issues.');render();
}
function toggleSave(x) {
  if(saved.some(y=>y.key===x.key))return removeSaved(x.key);
  if(saved.length>=60){toast('You have 60 saved issues. Remove one before saving more.');return;}
  saved.unshift({key:x.key,title:x.title.slice(0,200),state:rules.assess(x).code});
  save(SAVED,saved);updateSavedCount();toast('Saved in this browser.');render();
}
function options(extra={}) {
  return {query:$('query').value,unassigned:$('unassigned').checked,starter:$('starter').checked,
    hideBlocked:$('hideBlocked').checked,sort:$('sort').value,profile,exact,unknown:$('unknown').checked,...extra};
}
function explain(item,decision) {
  const box=el('details'), summary=el('summary','','Why this score?');
  const list=el('ul');
  for(const {value,why} of item.points)list.append(el('li','',(value>0?'+':'')+value+' · '+why));
  for(const reason of item.profileReasons)list.append(el('li','',reason));
  box.append(summary,list);
  for(const proof of item.proofs)box.append(el('blockquote','',nice(proof.kind)+' · '+proof.source+' — '+proof.text));
  if(!item.sample) box.append(link('View source issue',rules.issueUrl(item)));
  return box;
}
// An issue-only refresh cannot tell us whether a claim or PR was resolved.
// Invalidate the checklist without promoting the card back into suggestions.
function retireCheck(key) {
  const previous=decisions.get(key);
  decisions.delete(key);
  if(rechecks.has(key))return;
  const context=['claim','overlap','dependency'].includes(previous?.code)?
    'The last check showed “'+previous.label+'”. ':'';
  rechecks.set(key,{code:'stale',label:'Recheck needed',tone:'warn',stop:true,
    reason:context+'Check the issue again for the latest discussion and project rules.'});
}
function rememberCheck(item,decision) {
  const id=item.repo.toLowerCase(), state=decision.repository?.state;
  // Do not reopen another issue's cached checklist after the project changes.
  for(const [key,prior] of decisions) {
    if(key.startsWith(id+'#') && prior.repository?.state!==state)retireCheck(key);
  }
  if(state && state!=='open'){
    // Share the repository warning only. Other issues have their own timelines,
    // source links and check times.
    const {code,label,reason,tone,stop}=decision;
    repositoryStops.set(id,{code,label,reason,tone,stop});
  }else if(state)repositoryStops.delete(id);
  rechecks.delete(item.key);decisions.set(item.key,decision);
}
function publicState(item) {
  if(decisions.has(item.key))return decisions.get(item.key);
  const paused=repositoryStops.get(item.repo.toLowerCase());
  if(paused)return paused;
  const hints=dependencyHints.get(item.key);
  if(hints)return rules.assess(item,undefined,hints);
  if(!initialStates.has(item.evidence))initialStates.set(item.evidence,rules.assess(item));
  const initial=initialStates.get(item.evidence);
  return initial.stop?initial:rechecks.get(item.key)||initial;
}
function stateFor(item){
  return rules.forViewer(publicState(item),$('myLogin').value);
}
function programmeFor(item){
  return item.sample||item.replay?'':core.swocStatus(item.labels,$('swoc').checked);
}
function tagsFor(item,d) {
  const tags=el('div','tags');
  tags.append(el('span','tag '+d.tone,d.label),el('span','tag fit','Fit '+item.score),
    el('span','tag level',item.level==='unknown'?'Difficulty unknown':nice(item.level)));
  if(core.hasProfile(profile)&&item.exactMatch)tags.append(el('span','tag ok','Profile match'));
  return tags;
}
function card(x,group=false) {
  const d=stateFor(x),n=el('article','issue');
  const offline=x.sample||x.replay;
  const marked=saved.some(s=>s.key===x.key);
  if(!offline) {
    const mark=button('',()=>{
      toggleSave(x);
      const next=[...document.querySelectorAll('.bookmark')].find(b=>b.dataset.key===x.key);
      if(next) next.focus({preventScroll:true});
    },'bookmark');
    mark.dataset.key=x.key;
    mark.setAttribute('aria-label',(marked?'Unsave ':'Save ')+x.repo+' #'+x.number);
    mark.setAttribute('aria-pressed',String(marked));
    mark.title=marked?'Remove saved issue':'Save issue';
    mark.append(window.scoutIcon(marked?'filled':'bookmark'));n.append(mark);
    n.dataset.saved=String(marked);
  }
  const name=(!group&&specificIssues()?x.repo+' ':'')+'#'+x.number;
  const age=x.age===null?'':x.age===0?'Updated today':'Updated '+x.age+'d ago';
  n.append(el('div','eyebrow',[name, !offline&&age, !x.assignees.length&&x.state!=='closed'&&'Unassigned'].filter(Boolean).join(' · ')),
    el('h3','',x.title),tagsFor(x,d));
  const programme=programmeFor(x);
  if(programme)n.append(el('p','sub',programme));
  if(x.tieCount){
    const updated=x.updated?new Date(x.updated).toISOString().slice(0,16).replace('T',' ')+' UTC':'no update date';
    n.append(el('p','sub','Tied with '+x.tieCount+' on fit · '+updated+' · '+x.comments+(x.comments===1?' comment':' comments')));
  }
  if(x.changed)n.append(el('p','error',x.changed));
  if(d.code!=='preview' && d.code!=='practice'){
    n.append(el('p','',d.reason));
    if(!offline)n.append(link('Source issue',rules.issueUrl(x),'sub'));
  }
  const evidence=x.proofs.map(s=>nice(s.kind)+' in '+s.source.toLowerCase());
  if(evidence.length)n.append(el('p','',unique(evidence).join(' · ')));
  else if(core.hasProfile(profile)&&!x.exactMatch)n.append(el('p','','No exact profile match. See the scoring details.'));
  if(x.labels.length) n.append(el('p','sub',x.labels.slice(0,6).join(' · ')+(x.labels.length>6?' …':'')));
  n.append(explain(x,d));
  const foot=el('div','row issuefoot');
  const action=button(x.replay?'View snapshot':offline?'Build checklist':d.checked?'Review check':'Check issue',()=>inspect(x));
  action.dataset.issueKey=x.key;
  foot.append(el('span','sub',offline?'Sample data':d.checked?'Checked '+time(d.checked):'Loaded '+time(x.fetched)+' · '+x.comments+(x.comments===1?' comment':' comments')),action);
  if(mode==='saved'){
    const watch=button('',()=>toggleWatch(x.key));
    watch.dataset.watch=x.key;watchLabel(watch);foot.append(watch);
  }
  n.append(foot);return n;
}
function publishTools() {
  const tools=$('tools');tools.replaceChildren();
  if(mode==='demo'||mode==='replay'){
    tools.append(button('30-second tour',tour),button(mode==='demo'?'Replay four issues':'Back to demo',()=>start(mode==='demo'?'replay':'demo')));
    return;
  }
  if(mode==='compare'){
    const page=sharePage();
    tools.append(button('Edit list',()=>{$('repos').value=targets.join('\n');openModal('compare','Compare repos');}),
      button(page?'Copy list link':'Copy GitHub links',()=>{
        if(!page)return copyText(targets.map(repoUrl).join('\n'),'GitHub links copied.');
        return copyText(page+'#repos='+encodeURIComponent(targets.join(',')),'List link copied. Your profile stays private.');
      }));
  }
  if(mode==='discover')tools.append(button('Edit search',()=>openModal('discover','Find a project')));
  if(mode==='repo')tools.append(link('View repository',repoUrl(targets[0]),'soft'));
  if(mode==='saved'&&!saved.length)return;
  if(mode==='saved')tools.append(button('Share issues',shareIssues));
  const refresh=button('Refresh',()=>start(mode,targets,language,null,true));refresh.disabled=busy;
  tools.append(refresh);
}
function recovery(pool, count) {
  const wrap=el('div','empty');
  wrap.append(el('h2','',exact&&pool.length?'No matching issues':'No issues to show'));
  let reason=pool.length&&exact?'No issue in your filtered list matches '+profileLabel()+'.':
    'The current filters exclude all loaded issues.';
  if(pool.length&&exact&&profile.experience!=='any'){
    const counts={};
    for(const i of pool)counts[i.level]=(counts[i.level]||0)+1;
    reason+=' '+Object.entries(counts).map(([k,n])=>n+' '+k).join(' · ')+'.';
  }
  if(!issues.length) reason=failures.length?'Some public data could not be loaded. See the error above.':
    (mode==='saved'?'Use the bookmark on a live issue to save it here.':'No open issues in the pages loaded. Try another repository or search.');
  wrap.append(el('p','',reason));
  const actions=el('div','actions');
  if(exact && pool.length) {
    const more=pool.filter(x=>x.level==='unknown' && x.categoryMatch).length;
    if(more&&profile.experience!=='any'&&!$('unknown').checked)
      actions.append(button('Include unknown difficulty ('+more+')',()=>{$('unknown').checked=true;render();},'primary'));
    for(const key of ['experience','interest','skills']){
      if(key==='skills'?!profile.skills.length:profile[key]==='any') continue;
      const p={...profile,[key]:key==='skills'?[]:'any'};
      const n=core.filterIssues(issues,options({profile:p})).length;
      if(n)actions.append(button('Clear '+key+' ('+n+')',()=>{profile=p;setProfileFields();applyProfile();}));
    }
    actions.append(button('Rank all '+pool.length,()=>{exact=false;render();}));
  } else if(issues.length){
    actions.append(button('Clear filters',()=>{resetFilters();render();}));
  }
  actions.append(button('Find another project',()=>openModal('discover','Find a project')));
  wrap.append(actions);return wrap;
}
function render(){
  if(mode==='home')return;
  const demo=mode==='demo'||mode==='replay';
  const active=core.hasProfile(profile);
  dependencyHints=window.ScoutDependencies.scan(issues);
  for(const [key,hints] of dependencyHints){
    const d=decisions.get(key);
    if(!d || (d.stop&&!d.owners) || !hints.some(h=>!d.examined?.includes(h.number)))continue;
    retireCheck(key);
    // New evidence can also arrive from a watch already in flight. Remove
    // stale copy and download actions along with the cached report.
    if(shownCheck===d && selected===key && dialogMode==='issue' && modal.open){
      inspection?.abort();shownCheck=null;
      const item=issues.find(x=>x.key===key);
      const retry=button('Recheck now',()=>inspect(item,true),'primary');
      $('plan').replaceChildren(el('p','warning','Possible dependency found. Recheck before continuing.'),retry);
      retry.focus();
    }
  }
  const all=core.filterIssues(issues,options({exact:false}));
  visible=exact?all.filter(i=>i.exactMatch || ($('unknown').checked && i.level==='unknown' && i.categoryMatch)):all;
  if(hiddenCheck && (!decisions.has(hiddenCheck.key) || visible.some(i=>i.key===hiddenCheck.key) ||
      (mode==='saved' && !saved.some(s=>s.key===hiddenCheck.key))))hiddenCheck=null;
  const notice=[listNotice,hiddenCheck?.text].filter(Boolean).join(' ');
  if($('notice').textContent!==notice)message('notice',notice);
  // Keep an explicit blocker below viable suggestions. It remains inspectable.
  if($('sort').value==='fit'){
    // Resolve a warning once per card, not on every comparison. Profile matches
    // are fresh copies, so tie counts cannot survive a filter change.
    const stops=new Map(), counts=new Map();
    const group=x=>(mode==='compare'||mode==='discover'?x.repo:'')+'#'+x.score;
    for(const x of visible){
      stops.set(x.key,Number(stateFor(x).stop));
      counts.set(group(x),(counts.get(group(x))||0)+1);
    }
    visible.sort((a,b)=>stops.get(a.key)-stops.get(b.key));
    for(const x of visible)x.tieCount=counts.get(group(x))-1;
  }
  const left=issues.filter(x=>x.state==='open'&&!x.assignees.length).length;
  const info=[issues.length+(specificIssues()?' loaded':issues.length===1?' open issue':' open issues'),left+' unassigned',issues.filter(i=>i.starter||i.help).length+' starter / help'];
  if(!demo && !specificIssues())info.push(examined+(examined===1?' item examined':' items examined'));
  if(mode==='saved')info.unshift(saved.length+' saved');
  if(mode==='shared')info.unshift(targets.length+' shared');
  if(mode==='compare')info.unshift(targets.length+(targets.length===1?' repository':' repositories'));
  $('summary').textContent=info.join(' · ');
  $('alertPanel').hidden=mode!=='saved'||!issues.length;
  publishTools();
  $('errors').replaceChildren();
  for(const fail of failures){
    const warn=el('div','warning', (fail.job.saved?.title || fail.job.shared || fail.job.repo || 'Search')+' · '+fail.reason+' ');
    const retry=button('Retry',()=>{failures=failures.filter(f=>f!==fail);return loadBatch([fail.job]);},'link');
    retry.disabled=busy;warn.append(retry);
    if(fail.job.saved)warn.append(button('Remove saved issue',()=>removeSaved(fail.job.saved.key),'link'));
    $('errors').append(warn);
  }
  $('strict').setAttribute('aria-pressed',String(exact));$('ranked').setAttribute('aria-pressed',String(!exact));
  $('unknownRow').hidden=!exact||profile.experience==='any';
  const matches=exact?visible.length:all.filter(i=>i.exactMatch).length;
  $('strict').textContent='Matching only'+(active?' ('+matches+')':'');
  $('results').textContent=busy?'Checking GitHub…':exact?'Profile matches · '+visible.length+' of '+all.length:visible.length+' of '+issues.length+(issues.length===1?' issue':' issues');
  const hint=exact?'Matching '+profileLabel()+(profile.skills.length>1?' · any one listed skill':'')+
      ($('unknown').checked?' · unknown difficulty included':''):active?($('sort').value==='recent'?'Sorted by update date. Showing fit for ':'Ranking by ')+profileLabel()+'. Choose Matching only to hide mismatches.':'';
  const tieHint=visible.some(x=>x.tieCount)?'Equal fit? Issues on hold appear last. Otherwise the latest update comes first, then the higher issue number.':'';
  message('filterHint',[hint,tieHint].filter(Boolean).join(' '));
  const root=$('issues');root.replaceChildren();
  if(!visible.length){
    if(busy)root.append(el('p','empty','Loading public issues…'));
    else root.append(recovery(all));
  }else if(mode==='compare'||mode==='discover'){
    const groups=new Map();
    for(const i of visible){if(!groups.has(i.repo)) groups.set(i.repo,[]);groups.get(i.repo).push(i);}
    for(const [repo,items] of groups){
      const section=el('section','project'),head=el('div','row');
      head.append(el('h2','',repo),button('Explore repo',()=>start('repo',[repo]),'link'));
      section.append(head);
      const show=list=>list.forEach(i=>section.append(card(i,true)));
      show(expandedRepos.has(repo)?items:items.slice(0,3));
      if(items.length>3&&!expandedRepos.has(repo)){
        const more=button('Show '+(items.length-3)+' more from this repo',()=>{
          expandedRepos.add(repo);more.remove();show(items.slice(3));
          section.querySelectorAll?.('[data-issue-key]')[3]?.focus();
        },'link');
        section.append(more);
      }
      root.append(section);
    }
    if(mode==='compare'){
      const missing=targets.filter(r=>!groups.has(r)&&!failures.some(f=>f.job.repo===r));
      if(missing.length)root.append(el('p','sub','No visible issues in '+missing.join(', ')+'.'));
    }
  }else visible.forEach(i=>root.append(card(i)));
  $('more').replaceChildren();
  if(mode==='repo' && !busy && pages.length && !visible.some(x=>x.starter||x.help) && !failures.some(f=>f.job.starters)){
    $('more').append(button('Search repository for starter issues',()=>loadBatch([{repo:targets[0],starters:true}])),
      el('span','sub','One GitHub search request for up to 100 unassigned issues with common starter or help labels. Keeps your filters.'));
  }
  if(pages.length&&!busy){
    $('more').append(button(mode==='saved'?'Load more saved issues ('+pages.length+' left)':'Load more issues',
      ()=>loadBatch(pages.splice(0,mode==='saved'?savedPageSize:pages.length))));
    $('more').append(el('span','sub','Filters apply to loaded pages only.'));
  }
}
$('ranked').onclick=()=>{exact=false;$('unknown').checked=false;render();};
$('strict').onclick=()=>{
  if(!core.hasProfile(profile)){openModal('profile','Choose a profile to match');wantExact=true;$('submitForm').textContent='Show matches';message('formBlurb','Choose at least one preference. Matching only will keep issues that meet your choices.');return;}
  exact=true;render();
};
for(const id of ['sort','unassigned','starter','hideBlocked','unknown'])$(id).onchange=render;
$('query').oninput=render;


function pendingAlertIndex(key){
  return watchRequest?.batch.findIndex(x=>x.key===key)??-1;
}
function alternative(item) {
  const next=visible.find(x=>x.key!==item.key && !x.assignees.length && pendingAlertIndex(x.key)<0 && !stateFor(x).stop && x.state==='open');
  return next ? button('Check another · '+(next.repo===item.repo?'':next.repo+' ')+'#'+next.number,()=>inspect(next)) :
    button('Find another project',()=>openModal('discover','Find a project'));
}
async function inspect(item, force=false,loading) {
  inspection?.abort();
  const task=inspection=new AbortController();
  selected=item.key;
  openModal('issue',item.repo+' #'+item.number);
  if(item.replay){
    showPlan(core.profileFit(item,profile),replayCheck(item));return;
  }
  if(item.sample){
    showPlan(core.profileFit(item,profile),rules.assess(item));return;
  }
  const plan=$('plan');
  try{
    // A later page or retry may reveal a prerequisite even for a cached claim.
    // The initial deep link already waits for its list inside the live check.
    if(busy&&!loading){
      plan.append(el('p','tip','Checking the incoming issues for dependencies…'));
      await pendingPage;
      if(task.signal.aborted||selected!==item.key||dialogMode!=='issue')return;
    }
    const index=pendingAlertIndex(item.key);
    if(index>=0){
      plan.append(el('p','tip','Checking for changes to this saved issue…'));
      const result=(await watchRequest.pending)[index];
      if(task.signal.aborted||selected!==item.key||dialogMode!=='issue')return;
      if(!result.ok)throw result.error;
    }
    if(!force && decisions.has(item.key) && Date.now()-decisions.get(item.key).checked<30000){
      const current=issues.find(i=>i.key===item.key);
      if(current){showPlan(core.profileFit(current,profile),decisions.get(item.key));return;}
    }
    plan.replaceChildren(el('p','tip','Checking the issue, discussion, pull requests, repository status and project guide…'));
    const {item:latest,decision}=await api.check(item.repo,item.number,task.signal,force||rechecks.has(item.key),
      async()=>{await loading;return issues;});
    if(task.signal.aborted||selected!==item.key||dialogMode!=='issue')return;
    const previous=issues.find(x=>x.key===latest.key);
    if(previous && stateFor(previous).code!==decision.code && decision.stop && decision.code!==decision.repository?.state)
      latest.changed='New check: '+decision.label;
    issues=issues.filter(i=>i.key!==latest.key);
    if(latest.state==='open'||specificIssues())issues.push(latest);
    rememberCheck(latest,decision);
    if(watching.has(latest.key)){
      watching.set(latest.key,'');
      updateAlerts('Watching '+watching.size+' of '+watchLimit+'.');
    }
    const why=latest.state==='closed' && !specificIssues()?'This issue is outside the open issue list.':'This issue is outside your current filters.';
    hiddenCheck={key:latest.key,text:latest.repo+' #'+latest.number+' · '+why};
    render();
    if(decisions.get(latest.key)===decision)showPlan(core.profileFit(latest,profile),decision);
    else plan.replaceChildren(el('p','warning','New evidence found. Recheck before continuing.'),
      button('Recheck now',()=>inspect(latest,true),'primary'));
  }catch(err){
    if(task.signal.aborted||selected!==item.key||dialogMode!=='issue')return;
    retireCheck(item.key);render();
    plan.replaceChildren(el('h3','','Check incomplete'),el('p','warning',err.message),
      el('p','','Open the original issue to verify its current status. No availability decision was made.'));
    const actions=el('div','actions');
    actions.append(button('Retry',()=>inspect(item,true)),link('Verify on GitHub',rules.issueUrl(item),'soft'),alternative(item));
    plan.append(actions);
  }
}
function sourcePanel(x,addSources,overlap){
  const panel=el('section','repoSources'), body=el('div');
  const signal=inspection.signal;
  const load=button('Find files and setup',async()=>{
    load.disabled=true;load.textContent='Checking files…';
    try{
      const info=await api.sources(x,signal);
      if(signal.aborted||dialogMode!=='issue'||selected!==x.key)return;
      const summary=el('div','row');
      summary.append(el('h3','','Repository sources'),link('Commit '+info.sha.slice(0,7),info.url));
      body.replaceChildren(summary);
      if(info.date)body.append(el('p','sub','Default branch commit · '+info.date+' UTC'));
      if(info.files.length){
        body.append(el('strong','','Files mentioned in this issue'));
        const files=el('ul');
        for(const f of info.files){const li=el('li');li.append(link(f.path,f.url));files.append(li);}
        body.append(files,el('p','sub','These files exist at this revision. Read them to confirm which ones need changes.'));
      }else body.append(el('p','sub','No unambiguous file mentioned in the issue could be verified.'));
      if(info.docs.length){
        body.append(el('strong','','Setup and testing'));
        const list=el('ul');
        for(const doc of info.docs){
          const li=el('li');li.append(link(doc.path,doc.url));
          for(const entry of doc.sections)li.append(link(entry.kind+' · '+entry.name,entry.url));
          list.append(li);
        }
        body.append(list);
        if(!info.docs.some(doc=>doc.sections.length))body.append(el('p','sub','Read the linked guides directly. No setup or test headings were detected.'));
      }else body.append(el('p','sub','No supported README or contribution guide was found in the checked files.'));
      for(const problem of info.problems)body.append(el('p','warning',problem));
      addSources(info);body.append(el('p','sub','These links are included in your Markdown '+(overlap?'report.':'checklist.')));
      load.hidden=!info.problems.length;load.disabled=false;load.textContent='Retry sources';
      body.focus();
    }catch(err){
      if(signal.aborted||dialogMode!=='issue'||selected!==x.key)return;
      load.disabled=false;load.textContent='Retry sources';
      body.replaceChildren(el('p','warning',err.message),link('Browse repository on GitHub',repoUrl(x.repo)));
    }
  });
  body.tabIndex=-1;
  body.setAttribute('aria-live','polite');
  body.append(el('p','sub',overlap?'Compare verified filenames with the PR before deciding what is left. This lookup uses up to four public GitHub requests.':'Look up filenames from this issue and jump to setup or testing instructions. Uses up to four public GitHub requests.'));
  panel.append(body,load);
  return panel;
}
function showPlan(x,d) {
  const plan=$('plan'), demo=x.sample||x.replay;
  shownCheck=d;
  d=rules.forViewer(d,$('myLogin').value);
  const programme=programmeFor(x);
  if(programme)d={...d,programme,links:[...d.links,{name:'SWoC PR validator',url:'https://www.swoc.in/tools'}]};
  plan.replaceChildren(el('h3','',x.title),tagsFor(x,d));
  if(x.replay)plan.append(el('p','sub','Snapshot from 30 Dec 2026. Follow the source links for current status.'));
  if(!demo)plan.append(el('p','sub','Checked '+new Date(d.checked).toLocaleString()+' · '+x.comments+(x.comments===1?' comment':' comments')));
  const note=el('div','callout '+d.tone);note.append(el('strong','',d.reason),el('p','',d.next));
  plan.append(note);
  if(programme)plan.append(el('p','sub',programme+'. Issue labels alone cannot confirm points.'));
  if(d.problems.length)plan.append(el('p','warning',d.problems.join(' ')));
  const evidence=el('div','actions');
  for(const l of d.links)evidence.append(link(l.name,l.url));
  plan.append(evidence,explain(x,d));
  const actions=el('div','actions');
  if(!demo) {
    actions.append(button('Recheck now',()=>inspect(x,true),'primary'));
    if(!saved.some(s=>s.key===x.key)){
      const saveBtn=button('Save issue',()=>{
        toggleSave(x);
        if(saved.some(s=>s.key===x.key)){saveBtn.textContent='Saved';saveBtn.disabled=true;}
      });
      actions.append(saveBtn);
    }
    if(!d.own)actions.append(alternative(x));
  }
  plan.append(actions);
  const checklist=core.checklist(x,x.repo,d),details=el('details');
  let md=checklist;
  const preview=el('pre','',md);
  if(!demo&&(!d.stop||d.code==='overlap'))plan.append(sourcePanel(x,info=>{
    md=checklist+'\n'+window.ScoutSources.markdown(info);
    preview.textContent=md;
  },d.code==='overlap'));
  details.open=demo;
  details.append(el('summary','',d.stop?'View check report':'Contribution checklist'),preview);
  plan.append(details);
  const downloads=el('div','actions');
  downloads.append(button(d.stop?'Download report':'Download checklist',()=>{
    const url=URL.createObjectURL(new Blob([md],{type:'text/markdown;charset=utf-8'}));
    const a=el('a');a.href=url;a.download=x.repo.replace('/','-')+'-'+x.number+'.md';
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
  }));
  downloads.append(button('Copy Markdown',()=>copyText(md,'Copied Markdown.')));
  plan.append(downloads);
}
setProfileFields();updateSavedCount();
if(location.hash.startsWith('#repos=')) {
  try{
    $('repos').value=core.repoList(decodeURIComponent(location.hash.slice(7))).join('\n');
    openModal('compare','Review shared repositories');
  }catch{
    $('homeNote').hidden=true;message('status','This list link is invalid. Enter up to eight public repositories.',true);
  }
} else if(location.hash.startsWith('#issues='))reviewIssues();
else if(location.hash==='#tour')tour();
else if(location.hash==='#demo'||location.hash==='#replay')start(location.hash.slice(1));
window.addEventListener?.('hashchange',()=>{if(location.hash.startsWith('#issues='))reviewIssues();});
})();
