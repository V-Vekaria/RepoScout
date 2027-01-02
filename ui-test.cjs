// Run the packaged scripts against small DOM and network doubles. These tests
// catch wiring regressions, but rendering, focus and downloads need a browser.
const {test}=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'), fs=require('node:fs');
const html=fs.readFileSync(__dirname+'/index.html','utf8');
class Element {
  constructor(tag='div'){
    this.tagName=tag.toUpperCase();this.textContent='';this.children=[];this.attributes={};this.dataset={};
    this.listeners={};this.value='';this.checked=false;this.open=false;this.hidden=false;
    const names=new Set();
    this.classList={toggle(n,force=!names.has(n)){if(force)names.add(n);else names.delete(n);return force;},remove:n=>names.delete(n)};
  }
  setAttribute(k,v){this.attributes[k]=v;}
  addEventListener(k,f){this.listeners[k]=f;}
  getContext(){const gradient=()=>({addColorStop(){}});return {fillRect(){},createLinearGradient:gradient,createRadialGradient:gradient};}
  toDataURL(){return 'data:,';}
  focus(){this.focused=true;}
  showModal(){this.open=true;}
  close(){this.open=false;this.listeners.close?.();}
  click(){if(!this.disabled)return this.onclick?.();}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);}
  append(...items){for(const x of items){x.remove();x.parent=this;this.children.push(x);}}
  prepend(x){x.remove();x.parent=this;this.children.unshift(x);}
  replaceChildren(...items){this.children=[];this.textContent='';this.append(...items);}
  get flat(){return [this,...this.children.flatMap(n=>n.flat)];}
  get text(){return this.flat.map(n=>n.textContent).join(' ');}
  button(pattern){const b=this.flat.find(n=>n.tagName==='BUTTON'&&pattern.test(n.textContent));
    assert(b,'Missing button '+pattern+' in '+this.text.slice(0,250));return b;}
}
function setup(request=async()=>{throw Error('unexpected network request');},store=new Map(),hash=''){
  const e={requests:[],store};
  for(const m of html.matchAll(/<([a-z0-9]+)\b([^<>]*\sid="([^"]+)"[^<>]*)>/gi)){
    const n=e[m[3]]=new Element(m[1]);n.hidden=/\bhidden\b/.test(m[2]);n.checked=/\bchecked\b/.test(m[2]);
  }
  e.sort.value='fit';
  const document={body:new Element('body'),getElementById:id=>e[id],querySelector:()=>new Element(),querySelectorAll:selector=>selector==='[data-issue-key]'?e.issues.flat.filter(n=>n.dataset.issueKey):selector==='[data-watch]'?e.issues.flat.filter(n=>n.dataset.watch):[],createElement:tag=>new Element(tag)};
  e.document=document;
  e.timers=new Set();
  const ctx={document,URL,Date,Blob,AbortController,AbortSignal,clearTimeout,atob,TextDecoder,
    setTimeout:(f,n)=>{
      if(n!==900000)return setTimeout(f,n).unref();
      const timer=()=>{e.timers.delete(timer);return f();};
      e.timers.add(timer);return timer;
    },scrollTo(){},history:{replaceState(){}},
    localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},
    location:{hash,href:'https://example.org/RepoScout/?other=x'+hash,pathname:'/RepoScout/',search:''},
    navigator:{clipboard:{writeText:async txt=>{e.copied=txt;}}},
    fetch:async(url,opts)=>{e.requests.push(url);return request(url,opts);}
  };
  e.location=ctx.location;
  ctx.clearTimeout=t=>{if(!e.timers.delete(t))clearTimeout(t);};
  ctx.window=ctx;vm.createContext(ctx);
  for(const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g))vm.runInContext(m[1],ctx);
  e.submit=value=>{e.repo.value=value;return e.repoForm.onsubmit({preventDefault(){}});};
  e.set=(id,value)=>{e[id].value=value;e[id].onchange();};
  return e;
}
const raw=(n=1,patch={})=>({number:n,title:'Fix bug '+n,labels:[],body:'Update the React interface.',state:'open',assignees:[],...patch});
const reply=(data,status=200,link='')=>({ok:status===200,status,json:async()=>data,headers:{get:k=>k==='link'?link:''}});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const repoReply=(full_name='a/b',other={})=>reply({full_name,archived:false,disabled:false,has_issues:true,...other});

test('source links are opt-in and reach the visible plan and copied checklist',async()=>{
  const sha='a'.repeat(40),treeId='b'.repeat(40),fileId='c'.repeat(40);
  const data=raw(1,{body:'Update the popup in app.js.'});
  const e=setup(url=>{
    if(url.endsWith('/repos/a/b'))return repoReply();
    if(url.includes('/timeline'))return reply([]);
    if(url.includes('/community'))return reply({files:{contributing:{html_url:'https://github.com/a/b/blob/main/CONTRIBUTING.md'}}});
    if(url.endsWith('/commits?per_page=1'))return reply([{sha,commit:{tree:{sha:treeId}}}]);
    if(url.includes('/git/trees/'))return reply({sha:treeId,tree:['src/app.js','README.md'].map(path=>({type:'blob',mode:'100644',path,sha:fileId})),truncated:false});
    if(url.includes('/git/blobs/'))return reply({sha:fileId,encoding:'base64',content:Buffer.from('## Quickstart').toString('base64')});
    return reply(url.endsWith('/1')?data:[data]);
  });
  await e.submit('a/b#1');await tick();
  assert(!e.requests.some(url=>url.includes('/commits')));
  await e.plan.button(/Find files and setup/).click();
  const pin='https://github.com/a/b/blob/'+sha+'/';
  assert(e.plan.flat.some(n=>n.href===pin+'src/app.js'));assert.match(e.plan.text,/Quickstart/);
  await e.plan.button(/Copy Markdown/).click();assert(e.copied.includes(pin+'README.md#L1'));
});
test('PR references permit source comparison without a claim or starting checklist',async()=>{
  const source={issue:{pull_request:{},state:'open',html_url:'https://github.com/a/b/pull/5',title:'Example usage'}};
  const e=setup(url=>url.endsWith('/repos/a/b')?repoReply():url.includes('/timeline')?reply([{event:'cross-referenced',source}]):url.includes('/community')?reply({}):
    url.endsWith('/1')?reply(raw()):reply([raw()]));
  await e.submit('a/b#1');await tick();assert.match(e.plan.text,/Find files and setup/);
  assert.match(e.plan.text,/Download report/);assert.doesNotMatch(e.plan.text,/After approval|Suggested comment/);
});
test('closed and demo issues do not offer source requests',async()=>{
  const e=setup(url=>url.endsWith('/repos/a/b')?repoReply():url.includes('/timeline')?reply([]):url.includes('/community')?reply({}):
    url.endsWith('/1')?reply(raw(1,{state:'closed'})):reply([]));
  await e.submit('a/b#1');await tick();assert.doesNotMatch(e.plan.text,/Find files and setup/);
  e.close.click();e.demo.click();await e.issues.button(/Build checklist/).click();
  assert.doesNotMatch(e.plan.text,/Find files and setup/);
});
test('clean landing, no preload, invalid input stays local',async()=>{
  const e=setup();assert.equal(e.repo.value,'');assert(e.workspace.hidden);assert(!e.welcome.hidden);
  await e.submit('https://github.com.example.com/a/b');assert(!e.status.hidden);assert.equal(e.requests.length,0);
});
test('demo works offline with filters and a downloadable plan',async()=>{
  const e=setup();e.demo.click();assert.equal(e.results.textContent,'4 of 6 issues');
  assert.match(e.issues.text,/Clarify local setup/);assert.doesNotMatch(e.issues.text,/intermittent sync/);
  e.hideBlocked.checked=false;e.hideBlocked.onchange();assert.equal(e.results.textContent,'5 of 6 issues');
  await e.issues.button(/Build checklist/).click();assert.match(e.plan.text,/Before starting/);
  await e.plan.button(/Copy Markdown/).click();assert.match(e.copied,/Fictional issue/);
  assert.equal(e.requests.length,0);
});
test('preferences change rank, persist on this device and can be reset',()=>{
  const store=new Map(),e=setup(undefined,store);e.demo.click();
  e.set('skills','React, TypeScript');e.set('experience','advanced');e.set('interest','frontend');
  assert.match(e.issues.children[0].text,/Improve error message/);
  assert.match(e.issues.children[0].text,/Experience match/);
  const other=setup(undefined,store);assert.equal(other.experience.value,'advanced');
  assert.equal(setup().experience.value,'any');
  other.resetProfile.click();assert.equal(store.size,0);
});
const languages=['TypeScript','Python'].map((language,i)=>({language,full_name:'SampleUser/project'+i,private:false,disabled:false,fork:false,archived:false}));
test('profile suggestions are opt-in, evidence linked and never store a handle or change a level',async()=>{
  const e=setup(()=>reply(languages));
  e.profileBtn.click();e.set('skills','TS, React');e.set('experience','advanced');e.set('interest','frontend');
  e.skillLookup.open=true;e.githubLogin.value='@SampleUser';e.githubLogin.oninput();
  assert.equal(e.requests.length,0);
  await e.suggestSkills.click();
  assert.equal(e.requests.length,1);assert.doesNotMatch(e.requests[0],/frontend|advanced|react/i);
  assert(e.skillChoices.flat.some(x=>x.href==='https://github.com/SampleUser/project1'));
  assert(e.skillChoices.button(/Added · TypeScript/).disabled);
  assert.equal(e.skills.value,'TS, React');
  e.skillChoices.button(/Add Python/).click();assert.equal(e.skills.value,'TS, React, Python');
  assert(e.skillChoices.button(/Added · Python/).disabled);
  e.submitForm.click();assert.equal(e.githubLogin.value,'');assert(e.skillChoices.hidden);
  assert.doesNotMatch(JSON.stringify([...e.store]),/sampleuser|project1/i);
  const reopened=setup(undefined,e.store);
  assert.equal(reopened.experience.value,'advanced');assert.equal(reopened.interest.value,'frontend');
  assert.equal(reopened.skills.value,'ts, react, python');
});
test('editing a handle or resetting a profile cancels delayed public results',async()=>{
  for(const cancel of [e=>e.githubLogin.oninput(),e=>e.close.click(),e=>e.resetProfile.click()]){
    let finish;
    const e=setup(()=>new Promise(resolve=>{finish=resolve;}));
    e.profileBtn.click();e.githubLogin.value='SampleUser';
    const pending=e.suggestSkills.click();cancel(e);
    finish(reply(languages));await pending;
    assert(e.skillChoices.hidden);assert.equal(e.skillChoices.children.length,0);
    assert.equal(e.suggestSkills.disabled,false);assert.equal(e.store.size,0);
  }
});
test('public lookup failure and the skill limit preserve manual entries and matching controls',async()=>{
  let limit=true;
  const e=setup(()=>limit?reply({},429):reply(languages));
  e.demo.click();const current=Array.from({length:12},(_,i)=>'skill'+i).join(', ');
  e.set('skills',current);e.githubLogin.value='SampleUser';await e.suggestSkills.click();
  assert.match(e.skillStatus.textContent,/rate-limited/);
  limit=false;await e.suggestSkills.click();e.skillChoices.button(/Add Python/).click();
  assert.equal(e.skills.value,current);assert.match(e.skillStatus.textContent,/12 skills/);
  e.set('skills','');e.skillChoices.button(/Add Python/).click();e.strict.click();
  assert.match(e.issues.text,/Clarify local setup/);assert.doesNotMatch(e.issues.text,/Improve error message/);
  assert.equal(e.requests.length,2);
});
test('four-case replay switches from ranking to zero to one match without changing the level',async()=>{
  const e=setup(undefined,new Map(),'#replay');e.set('experience','advanced');e.set('interest','frontend');
  assert.equal(e.results.textContent,'4 of 4 issues');assert.match(e.issues.children[0].text,/#25/);
  e.strict.click();assert.match(e.issues.text,/No matching issues/);
  assert.match(e.issues.text,/2 unknown/);assert.match(e.issues.text,/2 intermediate/);
  e.issues.button(/Include unknown/).click();assert.equal(e.results.textContent,'Profile matches · 1 of 4');
  assert.equal(e.strict.textContent,'Matching only (1)');assert.equal(e.experience.value,'advanced');
  e.set('sort','recent');assert.equal(e.issues.children.length,1);assert.match(e.issues.text,/#25/);
  await e.issues.button(/View snapshot/).click();assert.match(e.plan.text,/Related PR #30/);
  assert.doesNotMatch(e.plan.text,/After approval/);assert.equal(e.requests.length,0);
  e.close.click();e.set('interest','ai');assert.equal(e.results.textContent,'Profile matches · 0 of 4');
});
test('choosing matching mode without a profile prompts once and applies it on confirmation',()=>{
  const e=setup();e.demo.click();e.strict.click();assert(e.modal.open);
  e.submitForm.click();assert(!e.formError.hidden);
  e.set('interest','frontend');e.submitForm.click();assert(!e.modal.open);
  assert.equal(e.strict.attributes['aria-pressed'],'true');assert.equal(e.results.textContent,'Profile matches · 1 of 4');
  e.resetProfile.click();assert.equal(e.results.textContent,'4 of 6 issues');
});
test('tour controls navigate to a source-linked restriction and offline replay',()=>{
  const e=setup(undefined,new Map(),'#tour');assert(e.modal.open);
  e.plan.button(/Pause/).click();e.plan.button(/Next/).click();e.plan.button(/Next/).click();
  assert.match(e.plan.text,/Do not claim/);assert(e.plan.flat.some(x=>x.href?.endsWith('/issues/636')));
  e.plan.button(/Next/).click();e.plan.button(/Try the replay/).click();
  assert.equal(e.workTitle.textContent,'Four-issue replay');assert.equal(e.requests.length,0);
});
test('issue-list URL loads real repository path and no PRs, appends more pages without duplicates',async()=>{
  const e=setup(async url=>url.includes('&page=2')?reply([raw(1),raw(2)]):reply([raw(),raw(13,{pull_request:{}})],200,'<next>; rel="next"'));
  await e.submit('https://github.com/quoppagames/escape.quoppa.xyz/issues');
  assert.match(e.requests[0],/quoppagames\/escape\.quoppa\.xyz\/issues\?/);
  assert.match(e.summary.textContent,/1 open issue.*2 items examined/);
  await e.more.button(/Load more/).click();assert.equal(e.issues.children.length,2);
  assert(!e.more.children.length);assert(e.issues.flat.some(n=>n.href?.endsWith('/issues/2')));
});
test('pasted issue URL checks the specific number even when excluded by default filters',async()=>{
  const e=setup(async url=>url.endsWith('/repos/a/b')?repoReply():url.includes('/timeline')?reply([]):url.endsWith('/issues/42')?
    reply(raw(42,{assignee:{login:'alice'}})):url.includes('/community')?reply({}):reply([raw(1)]));
  await e.submit('https://github.com/a/b/issues/42');await tick();
  assert.equal(e.dialogTitle.textContent,'a/b #42');assert.match(e.plan.text,/Assigned to @alice/);
  assert.doesNotMatch(e.plan.text,/Suggested comment/);assert.match(e.issues.text,/Fix bug 1/);
  assert.match(e.notice.textContent,/outside your current filters/);
  e.workTitle.focused=false;e.close.click();assert(e.workTitle.focused);
  e.unassigned.checked=false;e.unassigned.onchange();
  assert.match(e.issues.text,/Assigned to @alice/);assert(e.notice.hidden);
});
test('revealing a triage hold clears the filter notice and keeps the search warning',async()=>{
  const issue=raw(1,{labels:['triage-needed']});
  const e=setup(url=>{
    if(url.includes('/search/issues'))return reply({items:[{...raw(),repository_url:'https://api.github.com/repos/a/b'}],total_count:1,incomplete_results:true});
    if(url.endsWith('/repos/a/b'))return repoReply();
    if(url.includes('/timeline'))return reply([]);
    if(url.includes('/community'))return reply({});
    return reply(issue);
  });
  e.discover.click();await e.submitForm.click();
  assert.match(e.notice.textContent,/partial search/);
  await e.issues.button(/Check issue/).click();e.close.click();
  assert.match(e.notice.textContent,/outside your current filters/);
  assert.match(e.notice.textContent,/partial search/);
  e.hideBlocked.checked=false;e.hideBlocked.onchange();
  assert.match(e.issues.text,/On hold/);
  assert.doesNotMatch(e.notice.textContent,/outside your current filters/);
  assert.match(e.notice.textContent,/partial search/);
});
test('a shared design task matches by label while the tracking dashboard stays reviewable',async()=>{
  const task=raw(1,{title:'Improve the weekly digest',body:'Simplify the summary.',labels:['design']});
  const tracking=raw(2,{title:'Dependency Dashboard',body:'This issue lists Renovate updates and detected dependencies.\n- @sample-ui/react-dialog'});
  const e=setup(url=>{
    if(url.endsWith('/repos/a/b'))return repoReply();
    if(url.includes('/community'))return reply({files:{contributing:{html_url:'https://github.com/a/b/blob/main/CONTRIBUTING.md'}}});
    if(url.includes('/timeline'))return reply([]);
    return reply(url.endsWith('/1')?task:tracking);
  },new Map(),'#issues=a%2Fb%231%2Ca%2Fb%232');
  await e.plan.button(/Load shared issues/).click();
  e.set('interest','design');e.strict.click();
  assert.equal(e.results.textContent,'Profile matches · 1 of 2');
  assert.match(e.issues.text,/Improve the weekly digest/);assert.doesNotMatch(e.issues.text,/Dashboard/);
  await e.issues.button(/Check issue/).click();
  assert.doesNotMatch(e.plan.text,/Check another/);e.close.click();
  e.ranked.click();await e.issues.flat.find(n=>n.dataset.issueKey==='a/b#2').click();
  assert.match(e.plan.text,/Tracking dashboard/);assert.match(e.plan.text,/Download report/);
  assert.doesNotMatch(e.plan.text,/Download checklist|Suggested comment/);
});
test('an older response cannot replace the active project',async()=>{
  let release;const slow=new Promise(resolve=>{release=resolve;});
  const e=setup(url=>url.includes('old/')?slow:reply([raw(8)]));
  const pending=e.submit('old/project');await e.submit('new/project');release(reply([raw(4)]));await pending;
  assert.equal(e.workTitle.textContent,'new/project');assert.match(e.issues.text,/Fix bug 8/);assert.doesNotMatch(e.issues.text,/Fix bug 4/);
});
test('rate limits are actionable, retries work and stale results are cleared',async()=>{
  let limit=false;const e=setup(()=>limit?reply({},429):reply([raw()]));
  await e.submit('a/b');limit=true;await e.submit('x/y');
  assert.match(e.errors.text,/rate-limited/);assert.doesNotMatch(e.issues.text,/Fix bug/);
  limit=false;await e.errors.button(/Retry/).click();assert.match(e.issues.text,/Fix bug/);
  e.startOver.click();e.demo.click();assert.match(e.issues.text,/Clarify local setup/);
});
test('project discovery is opt-in, uses only language, and shows three candidates per project',async()=>{
  const e=setup(url=>url.includes('/search/issues')?reply({items:[1,2,3,4].map(i=>raw(i,{repository_url:'https://api.github.com/repos/a/b'})),total_count:4}):reply([raw()]));
  e.discover.click();e.set('skills','MyPrivateSkill');e.language.value='Python';assert(!e.requests.length);
  await e.submitForm.click();assert.match(decodeURIComponent(e.requests[0]),/language:Python/);
  assert.doesNotMatch(e.requests.join(),/myprivateskill/i);assert.equal(e.issues.flat.filter(n=>n.tagName==='ARTICLE').length,3);
  e.issues.button(/Show 1 more/).click();assert.equal(e.issues.flat.filter(n=>n.tagName==='ARTICLE').length,4);
  await e.issues.button(/Explore repo/).click();assert.equal(e.workTitle.textContent,'a/b');
});
test('discovery failure offers retry and home without dropping the profile',async()=>{
  const e=setup(()=>reply({},403));e.discover.click();e.set('experience','beginner');
  await e.submitForm.click();assert.match(e.errors.text,/rate-limited/);assert(e.errors.button(/Retry/));
  e.startOver.click();assert(!e.welcome.hidden);assert.equal(e.experience.value,'beginner');
});
test('shared list asks for review before loading, keeps duplicate numbers, shares only names',async()=>{
  const e=setup(()=>reply([raw()]),new Map(),'#repos=A%2Fb%2Cc%2Fd');
  assert(e.modal.open);assert.equal(e.requests.length,0);
  await e.submitForm.click();assert.equal(e.requests.length,2);assert.equal(e.issues.children.length,2);
  e.set('skills','testing');await e.tools.button(/Copy list/).click();
  assert.equal(e.copied,'https://example.org/RepoScout/#repos=a%2Fb%2Cc%2Fd');
  e.set('sort','recent');e.query.value='bug';e.strict.click();await e.tools.button(/Refresh/).click();
  assert.equal(e.sort.value,'recent');assert.equal(e.query.value,'bug');assert.equal(e.strict.attributes['aria-pressed'],'true');
});
test('saved issues show status changes after reopening and support removal',async()=>{
  const e=setup(url=>url.endsWith('/1')?reply(raw(1,{state:'closed'})):reply([raw()]));
  await e.submit('a/b');e.issues.flat.find(n=>n.className==='bookmark').click();assert.equal(e.savedCount.textContent,1);
  await e.saved.click();assert.match(e.issues.text,/Changed since saving: Closed/);
  e.issues.flat.find(n=>n.className==='bookmark').click();assert(e.savedCount.hidden);assert.match(e.issues.text,/bookmark/);
});
function storedIssues(n=1){
  const items=Array.from({length:n},(_,i)=>({key:'a/b#'+(i+1),title:'Saved',state:'preview'}));
  return new Map([['reposcout.saved.v2',JSON.stringify(items)]]);
}
const watchOf=(e,n=1)=>e.issues.flat.find(x=>x.dataset.watch==='a/b#'+n);
test('shortlist links and Markdown include only explicitly chosen public IDs',async()=>{
  const store=storedIssues(9);
  const e=setup(url=>reply(raw(+url.split('/').pop(),{title:'Private title [spoof](https://example.net)'})),store,'#demo');
  e.set('skills','secret-skill');
  await e.saved.click();watchOf(e,2).click();
  e.query.value='Private';e.query.oninput();
  const before=JSON.stringify([...store]);
  e.tools.button(/Share issues/).click();
  const boxes=e.plan.flat.filter(n=>n.type==='checkbox');
  const toggle=i=>{boxes[i].checked=!boxes[i].checked;boxes[i].onchange();};
  const copy=e.plan.button(/Copy shortlist/),markdown=e.plan.button(/Copy Markdown/);
  assert.equal(boxes.length,9);assert(boxes.every(n=>!n.checked));assert(copy.disabled&&markdown.disabled);
  toggle(8);toggle(0);await copy.click();
  assert.equal(e.copied,'https://example.org/RepoScout/#issues=a%2Fb%231%2Ca%2Fb%239');
  await markdown.click();
  assert.match(e.copied,/https:\/\/github.com\/a\/b\/issues\/1>/);
  assert.match(e.copied,/https:\/\/github.com\/a\/b\/issues\/9>/);
  assert.doesNotMatch(e.copied,/Private|spoof|secret-skill|issues\/2|%232|other=|#demo|watch/i);
  for(let i=1;i<7;i++)toggle(i);
  assert(boxes[7].disabled);assert.match(e.plan.text,/8 of 8 selected/);
  toggle(0);assert(!boxes[7].disabled);toggle(7);
  assert.equal(e.requests.length,6);assert.equal(JSON.stringify([...store]),before);
  e.close.click();e.tools.button(/Share issues/).click();assert(e.plan.button(/Copy shortlist/).disabled);
});
test('a downloaded copy shares GitHub links without revealing the local file path',async()=>{
  const e=setup(url=>reply(url.endsWith('/1')?raw():[raw()]),storedIssues(),'#repos=a%2Fb%2Cc%2Fd');
  e.location.href='file:///Users/Example/Documents/RepoScout/index.html#repos=a%2Fb%2Cc%2Fd';
  await e.submitForm.click();await e.tools.button(/Copy/).click();
  assert.equal(e.copied,'https://github.com/a/b\nhttps://github.com/c/d');
  await e.saved.click();e.tools.button(/Share issues/).click();
  const box=e.plan.flat.find(n=>n.type==='checkbox');
  box.checked=true;box.onchange();
  await e.plan.button(/Copy GitHub links/).click();
  assert.equal(e.copied,'https://github.com/a/b/issues/1');
  await e.plan.button(/Copy Markdown/).click();
  assert.match(e.copied,/https:\/\/github.com\/a\/b\/issues\/1>/);
  assert.doesNotMatch(e.copied,/file:|Users|Example|Documents|index\.html|Review in RepoScout/);
  assert.equal(e.requests.length,3);
});
test('hosted list links strip URL credentials, query strings and previous fragments',async()=>{
  const e=setup(url=>reply(url.endsWith('/1')?raw():[raw()]),storedIssues(),'#repos=a%2Fb');
  e.location.href='https://reader:example@example.org/app/?filter=private#demo';
  await e.submitForm.click();await e.tools.button(/Copy list/).click();
  assert.equal(e.copied,'https://example.org/app/#repos=a%2Fb');
  await e.saved.click();e.tools.button(/Share issues/).click();
  const box=e.plan.flat.find(n=>n.type==='checkbox');
  box.checked=true;box.onchange();
  await e.plan.button(/Copy shortlist/).click();
  assert.equal(e.copied,'https://example.org/app/#issues=a%2Fb%231');
  await e.plan.button(/Copy Markdown/).click();
  assert.match(e.copied,/\(https:\/\/example.org\/app\/#issues=a%2Fb%231\)/);
  assert.doesNotMatch(e.copied,/reader|filter=|private|#demo/);
});
test('invalid lists and dismissed review dialogs make no requests',()=>{
  for(const hash of ['#issues=','#issues=%E0','#issues=bad','#issues=a/b#1,a/b#1','#issues=a/b#1,c/d#0','#issues='+'a'.repeat(4100)]){
    const e=setup(undefined,new Map(),hash);
    assert.match(e.status.text,/Invalid shortlist/);assert(!e.modal.open);assert.equal(e.requests.length,0);
  }
  const e=setup(undefined,new Map(),'#issues=a%2Fb%231');
  assert(e.modal.open);e.close.click();assert(!e.welcome.hidden);assert.equal(e.requests.length,0);
});
test('review precedes individual lookups, preserves recipient preferences and shows unavailable items',async()=>{
  const store=new Map([['reposcout.contributor-profile.v1',JSON.stringify({skills:['python']})]]);
  const e=setup(url=>reply(raw(1,url.includes('/a/b/')?{state:'closed'}:{assignees:[{login:'dev'}],labels:['blocked']})),store,
    '#issues=A%2Fb%231%2Cc%2Fd%231');
  assert(e.modal.open);assert.match(e.plan.text,/a\/b#1.*c\/d#1/);assert.equal(e.requests.length,0);
  await e.plan.button(/Load shared issues/).click();
  assert.deepEqual(e.requests,['https://api.github.com/repos/a/b/issues/1','https://api.github.com/repos/c/d/issues/1']);
  assert.equal(e.workTitle.text,'Shared issues');assert.match(e.notice.text,/claims/);
  assert.match(e.summary.text,/2 shared · 2 loaded · 0 unassigned/);assert.equal(e.results.text,'2 of 2 issues');
  assert.match(e.issues.text,/a\/b #1/);assert.match(e.issues.text,/c\/d #1/);assert.match(e.issues.text,/Closed/);
  assert.equal(e.skills.value,'python');assert.equal(store.size,1);assert(e.alertPanel.hidden);
  e.unassigned.checked=true;e.unassigned.onchange();assert.equal(e.results.text,'0 of 2 issues');
  e.resetFilters.click();assert.equal(e.results.text,'2 of 2 issues');
  e.issues.flat.find(n=>n.className==='bookmark').click();assert.equal(e.savedCount.textContent,1);
  await e.tools.button(/Refresh/).click();assert.equal(e.requests.length,4);assert.equal(e.results.text,'2 of 2 issues');
});
test('shared lists keep successful results and retry only the failed issue',async()=>{
  let fail=true;
  const e=setup(url=>url.endsWith('/2')&&fail?reply({},404):reply(raw(+url.split('/').pop())),new Map(),'#issues=a/b#1,a/b#2');
  await e.plan.button(/Load shared issues/).click();
  assert.match(e.summary.text,/2 shared · 1 loaded/);assert.match(e.errors.text,/a\/b#2/);
  assert.doesNotMatch(e.errors.text,/Remove saved/);
  fail=false;await e.errors.button(/Retry/).click();
  assert.equal(e.requests.length,3);assert(e.requests.at(-1).endsWith('/a/b/issues/2'));
  assert.match(e.summary.text,/2 shared · 2 loaded/);assert.equal(e.errors.children.length,0);
});
test('checking a newly closed shared issue keeps its report and card in the list',async()=>{
  let closed=false;
  const e=setup(url=>url.endsWith('/repos/a/b')?repoReply():url.includes('/timeline')?reply([]):url.includes('/community')?reply({}):
    reply(raw(1,{state:closed?'closed':'open'})),new Map(),'#issues=a/b#1');
  await e.plan.button(/Load shared issues/).click();closed=true;
  await e.issues.button(/Check issue/).click();
  assert.match(e.plan.text,/Closed/);assert.match(e.issues.text,/Closed/);assert.equal(e.results.text,'1 of 1 issue');
  assert.doesNotMatch(e.plan.text,/Download checklist|Suggested comment/);
});
test('change alerts require opt-in, cap requests at three and pause while hidden',async()=>{
  const store=storedIssues(4),before=JSON.stringify([...store]);
  let changed=false;
  const e=setup(url=>reply(raw(+url.split('/').pop(),changed?{comments:4}:{})),store);
  await e.saved.click();assert(!e.alertPanel.hidden);assert.equal(e.timers.size,0);
  for(const n of [1,2,3])watchOf(e,n).click();
  assert(watchOf(e,4).disabled);assert.equal(e.requests.length,4);assert.equal(e.timers.size,1);
  const run=()=>[...e.timers][0]();
  e.document.hidden=true;await run();assert.equal(e.requests.length,4);
  e.document.hidden=false;changed=true;await run();
  assert.equal(e.requests.length,7);assert.match(e.alertItems.text,/Comments 0 → 4/);
  assert.match(e.alertSummary.textContent,/3 issues changed/);assert.equal(JSON.stringify([...store]),before);
  watchOf(e,1).click();assert(!watchOf(e,4).disabled);await e.checkChanges.click();
  assert.equal(e.requests.length,9);
  e.stopWatching.click();assert.equal(e.timers.size,0);assert.equal(e.alertItems.children.length,0);
  watchOf(e,4).click();e.startOver.click();assert.equal(e.timers.size,0);
  await e.saved.click();assert(e.alertControls.hidden);
});
test('change alerts retire a cached checklist when an assignee appears',async()=>{
  let assigned=false;
  const e=setup(url=>{
    if(url.endsWith('/repos/a/b'))return repoReply();
    if(url.includes('/timeline'))return reply([]);
    if(url.includes('/community'))return reply({files:{contributing:{html_url:'https://github.com/a/b/blob/main/CONTRIBUTING.md'}}});
    return reply(raw(1,assigned?{assignees:[{login:'dev'}]}:{}));
  },storedIssues());
  await e.saved.click();watchOf(e).click();await e.issues.button(/Check issue/).click();
  assert.match(e.plan.text,/Download checklist/);
  const requests=e.requests.length;await [...e.timers][0]();
  assert.equal(e.requests.length,requests);
  e.close.click();assigned=true;await e.checkChanges.click();
  assert.match(e.alertItems.text,/Assigned/);assert.doesNotMatch(e.issues.text,/Review check/);
  await e.alertItems.button(/a\/b #1/).click();assert.match(e.plan.text,/Assigned to @dev/);
  assert.doesNotMatch(e.plan.text,/Download checklist/);
  assert.doesNotMatch(e.alertItems.text,/Assigned/);
});
test('a watch update cannot turn a possible claim into a suggested alternative',async()=>{
  let version=0,released=false;
  const claim={event:'commented',body:'Can I request assignment?',user:{login:'dev'}};
  const e=setup(url=>{
    if(url.endsWith('/repos/a/b'))return repoReply();
    if(url.includes('/community'))return reply({files:{contributing:{html_url:'https://github.com/a/b/blob/main/CONTRIBUTING.md'}}});
    if(url.includes('/timeline'))return reply(url.includes('/1/')?[claim,...(released?[{...claim,body:'/unassign'}]:[])]:[]);
    const id=Number(url.split('/').pop());
    return reply(raw(id,{comments:id===1?(released?2:1):0,title:'Revision '+version}));
  },storedIssues(2));
  const inspect=n=>e.issues.flat.find(x=>x.dataset.issueKey==='a/b#'+n).click();
  await e.saved.click();watchOf(e).click();await inspect(1);assert.match(e.plan.text,/Possible claim/);e.close.click();
  for(version=1;version<=2;version++)await e.checkChanges.click();
  assert.match(e.issues.text,/Recheck needed/);assert.match(e.issues.text,/Possible claim/);
  await inspect(2);assert.doesNotMatch(e.plan.text,/Check another/);e.close.click();
  released=true;await inspect(1);assert.match(e.plan.text,/Download checklist/);
  assert.doesNotMatch(e.issues.text,/Recheck needed|Possible claim/);e.close.click();
  await inspect(2);assert.match(e.plan.text,/Check another · #1/);
});
test('a failed watch or manual recheck retires a recently positive checklist until the next full check',async()=>{
  for(const trigger of ['watch','manual']){
    let fail=false,assigned=false;
    const e=setup(url=>{
      if(url.endsWith('/repos/a/b'))return repoReply();
      if(url.includes('/community'))return reply({files:{contributing:{html_url:'https://github.com/a/b/blob/main/CONTRIBUTING.md'}}});
      if(url.includes('/timeline'))return reply([]);
      return fail?reply({},429):reply(raw(1,assigned?{assignees:[{login:'other'}]}:{}));
    },storedIssues());
    await e.saved.click();watchOf(e).click();await e.issues.button(/Check issue/).click();
    assert.match(e.plan.text,/Download checklist/);fail=true;
    if(trigger==='watch'){
      e.close.click();await e.checkChanges.click();assert.match(e.alertSummary.text,/Alerts stopped/);
    }else{
      await e.plan.button(/Recheck now/).click();assert.match(e.plan.text,/Check incomplete/);e.close.click();
    }
    assert.match(e.issues.text,/Recheck needed/,trigger);assert.doesNotMatch(e.issues.text,/Review check|Review rules/);
    fail=false;assigned=true;await e.issues.button(/Check issue/).click();
    assert.match(e.plan.text,/Assigned to @other/);assert.doesNotMatch(e.plan.text,/Download checklist/);
    assert.equal(e.requests.filter(url=>url.endsWith('/repos/a/b')).length,2);
  }
});
test('reviewing a cached report during an alert waits for the result and respects a rate limit',async()=>{
  for(const failure of [false,true]){
    let finish,lookup=0;
    const e=setup(url=>{
      if(url.endsWith('/repos/a/b'))return repoReply();
      if(url.includes('/community'))return reply({files:{contributing:{html_url:'https://github.com/a/b/blob/main/CONTRIBUTING.md'}}});
      if(url.includes('/timeline'))return reply([]);
      if(url.includes('/contents/'))return reply({},404);
      if(++lookup===3)return new Promise(resolve=>{finish=resolve;});
      return reply(raw(1,lookup>3?{assignees:[{login:'other'}]}:{}));
    },storedIssues());
    await e.saved.click();watchOf(e).click();await e.issues.button(/Check issue/).click();
    assert.match(e.plan.text,/Download checklist/);e.close.click();
    const poll=e.checkChanges.click(),review=e.issues.button(/Review check/).click();
    assert.doesNotMatch(e.plan.text,/Download checklist/);
    finish(failure?reply({},429):reply(raw(1,{assignees:[{login:'other'}]})));
    await Promise.all([poll,review]);
    assert.doesNotMatch(e.plan.text,/Download checklist/);
    if(failure){
      assert.equal(lookup,3);assert.match(e.plan.text,/rate-limited/);
      assert.match(e.alertSummary.text,/Alerts stopped/);assert.equal(e.timers.size,0);
    }else{
      assert.match(e.plan.text,/Assigned to @other/);assert.equal(lookup,4);
    }
  }
});
test('a pending alert is not a suggested alternative and cannot replace a different report',async()=>{
  let finish,lookups=0;
  const e=setup(url=>{
    if(url.endsWith('/repos/a/b'))return repoReply();
    if(url.includes('/community'))return reply({files:{contributing:{html_url:'https://github.com/a/b/blob/main/CONTRIBUTING.md'}}});
    if(url.includes('/timeline'))return reply([]);
    const n=Number(url.split('/').pop());
    if(n===1 && ++lookups===2)return new Promise(resolve=>{finish=resolve;});
    return reply(raw(n));
  },storedIssues(2));
  await e.saved.click();watchOf(e).click();const poll=e.checkChanges.click();
  const inspect=n=>e.issues.flat.find(x=>x.dataset.issueKey==='a/b#'+n).click();
  const first=inspect(1);e.close.click();await inspect(2);
  assert.match(e.plan.text,/Fix bug 2/);assert.doesNotMatch(e.plan.text,/Check another/);
  finish(reply(raw(1,{state:'closed'})));await Promise.all([first,poll]);
  assert.equal(lookups,2);assert.match(e.plan.text,/Fix bug 2/);assert.match(e.issues.text,/Closed/);
});
test('an alert that already started keeps its result without interrupting a share dialog',async()=>{
  let finish,calls=0;
  const e=setup(()=>++calls===2?new Promise(resolve=>{finish=resolve;}):reply(raw()),storedIssues());
  await e.saved.click();watchOf(e).click();const poll=e.checkChanges.click();
  e.tools.button(/Share issues/).click();
  const box=e.plan.flat.find(n=>n.type==='checkbox');box.checked=true;box.onchange();
  finish(reply(raw(1,{state:'closed'})));await poll;
  assert.match(e.plan.text,/1 of 8 selected/);assert(e.modal.open);
  assert.match(e.issues.text,/Closed/);assert.match(e.alertSummary.text,/1 issue changed/);
});
test('unsaving, refreshing or leaving Saved cancels a pending alert without reviving an issue',async()=>{
  for(const cancel of [e=>e.issues.flat.find(n=>n.className==='bookmark').click(),e=>e.startOver.click(),e=>e.tools.button(/Refresh/).click()]){
    let finish,calls=0;
    const e=setup(()=>++calls===2?new Promise(r=>{finish=r;}):reply(raw()),storedIssues());
    await e.saved.click();watchOf(e).click();const poll=e.checkChanges.click();
    await cancel(e);finish(reply(raw(1,{title:'Stale response'})));await poll;
    assert.equal(e.timers.size,0);assert.doesNotMatch(e.issues.text,/Stale response/);
    assert(e.alertControls.hidden);
  }
});
test('a rate limit stops alert requests and leaves the saved list intact',async()=>{
  let requests=0;
  const e=setup(()=>requests++?reply({},429):reply(raw()),storedIssues());
  await e.saved.click();watchOf(e).click();await e.checkChanges.click();
  assert.equal(e.timers.size,0);assert.match(e.alertSummary.textContent,/Alerts stopped.*rate-limited/);
  assert.match(e.issues.text,/Fix bug 1/);assert(e.alertControls.hidden);
});
test('loading saved issues uses bounded pages and isolates per-item errors',async()=>{
  const items=Array.from({length:8},(_,i)=>({key:'x/y#'+(i+1),title:'item '+i,state:'preview'}));
  const store=new Map([['reposcout.saved.v2',JSON.stringify(items)]]);
  const e=setup(url=>url.endsWith('/2')?reply({},404):reply(raw(+url.split('/').pop())),store);
  await e.saved.click();assert.equal(e.requests.length,6);assert.match(e.errors.text,/not found/);
  await e.more.button(/Load more saved/).click();assert.equal(e.requests.length,8);
  assert.equal(e.issues.children.length,7);e.errors.button(/Remove saved/).click();assert.equal(e.savedCount.textContent,7);
});
test('failure to read storage does not prevent an offline demo or profile changes',()=>{
  const e=setup(undefined,{get(){throw Error('storage');},set(){throw Error('storage');}});
  e.demo.click();e.set('experience','advanced');assert.match(e.toast.textContent,/storage is unavailable/);
  assert.match(e.issues.children[0].text,/Improve error message/);
});
test('closing a live check restores keyboard focus to the new button, including expanded results',async()=>{
  const e=setup(url=>url.endsWith('/repos/a/b')?repoReply():url.includes('/timeline')?reply([]):url.includes('/community')?
    reply({files:{contributing:{html_url:'https://github.com/a/b/blob/main/CONTRIBUTING.md'}}}):
    url.endsWith('/1')?reply(raw()):reply([raw(1),raw(2),raw(3),raw(4)]));
  e.compare.click();e.repos.value='a/b';await e.submitForm.click();
  e.issues.button(/Show 1 more/).click();
  const first=e.issues.flat.find(x=>x.dataset.issueKey==='a/b#1');
  await first.click();e.close.click();
  const current=e.issues.flat.find(x=>x.dataset.issueKey==='a/b#1');
  assert.notEqual(first,current);assert.equal(current.textContent,'Review check');assert.equal(current.focused,true);
});
test('the packaged app suppresses a conflicting draft and links the right claim',async()=>{
  const target='https://github.com/a/b/issues/1#issuecomment-22';
  const e=setup(url=>url.endsWith('/repos/a/b')?repoReply():url.includes('/timeline')?reply([{event:'commented',body:'/claim',user:{login:'dev'},html_url:target}]):
    url.includes('/community')?reply({files:{contributing:{html_url:'https://github.com/a/b/blob/main/CONTRIBUTING.md'}}}):
    url.endsWith('/1')?reply(raw(1,{comments:1})):reply([raw()]));
  await e.submit('a/b#1');await tick();
  assert.match(e.plan.text,/Possible claim/);assert(e.plan.flat.some(n=>n.href===target));
  await e.plan.button(/Copy Markdown/).click();assert(e.copied.includes(target));
  assert.match(e.copied,/Pause here/);assert.doesNotMatch(e.copied,/Suggested comment/);
});
test('a shared issue suppresses the same assignment request until its author withdraws',async()=>{
  const repo='open-telemetry/opentelemetry-ecosystem-explorer',url='https://github.com/'+repo;
  const sha=require('./readiness.js').RULES[repo].sha;
  const events=[];
  const e=setup(path=>{
    if(path.endsWith('/repos/'+repo))return repoReply(repo);
    if(path.includes('/contents/'))return reply({sha,html_url:url+'/blob/main/CONTRIBUTING.md'});
    if(path.includes('/timeline'))return reply(events);
    return reply(raw(1,{labels:['contribution welcome'],comments:events.length}));
  },new Map(),'#issues='+encodeURIComponent(repo+'#1'));
  await e.plan.button(/Load shared issues/).click();
  await e.issues.button(/Check issue/).click();await e.plan.button(/Copy Markdown/).click();
  const draft=e.copied.split('\n').at(-1);assert.match(draft,/request assignment/);
  const post=body=>events.push({event:'commented',user:{login:'developer'},body,
    html_url:url+'/issues/1#issuecomment-'+(events.length+1)});
  post(draft);post('Please unassign me if I miss the deadline.');
  await e.plan.button(/Recheck now/).click();await e.plan.button(/Copy Markdown/).click();
  assert.match(e.plan.text,/Possible claim/);assert(e.copied.includes(events[0].html_url));
  assert.doesNotMatch(e.copied,/Suggested comment|After approval/);
  post('Please unassign me from this issue.');
  await e.plan.button(/Recheck now/).click();await e.plan.button(/Copy Markdown/).click();
  assert(e.copied.endsWith(draft));assert.doesNotMatch(e.plan.text,/Possible claim/);
});
test('the packaged TypeScript report only offers a plan after a milestone is verified',async()=>{
  const rules=require('./readiness.js');
  let item=raw(1,{milestone:null});
  const e=setup(url=>url.endsWith('/repos/microsoft/TypeScript')?repoReply('microsoft/TypeScript'):url.includes('/timeline')?reply([]):url.includes('/contents/')?
    reply({sha:rules.RULES['microsoft/typescript'].sha,html_url:'https://github.com/microsoft/TypeScript/blob/main/CONTRIBUTING.md'}):
    url.endsWith('/1')?reply(item):reply([item]));
  await e.submit('microsoft/TypeScript#1');await tick();assert.match(e.plan.text,/Needs a milestone/);
  item=raw(1,{milestone:{number:4}});await e.plan.button(/Recheck now/).click();
  assert.match(e.plan.text,/Review milestone/);
  await e.plan.button(/Copy Markdown/).click();assert.match(e.copied,/Do not request assignment/);
  assert.doesNotMatch(e.copied,/Suggested comment|Confirm with maintainers/);
});

function availabilityFixture(status) {
  return setup(url=>{
    const repo=url.includes('/repos/a/b')?'a/b':'c/d';
    if(url.endsWith('/repos/'+repo))return status(repo);
    if(url.includes('/community'))return reply({files:{contributing:{html_url:'https://github.com/'+repo+'/blob/main/CONTRIBUTING.md'}}});
    if(url.includes('/timeline'))return reply([]);
    if(url.endsWith('/1'))return reply(raw(1));
    if(url.endsWith('/2'))return reply(raw(2));
    return reply([raw(1),raw(2)]);
  });
}
test('repository stops apply to sibling issues and displace recent checklists until a fresh check',async()=>{
  let archived=false;
  const e=availabilityFixture(repo=>repoReply(repo,{archived,pushed_at:'2025-08-04T10:11:12Z'}));
  const check=n=>e.issues.flat.find(x=>x.dataset.issueKey==='a/b#'+n).click();
  await e.submit('a/b');
  assert.equal(e.requests.length,1);
  e.set('interest','frontend');e.strict.click();
  assert.equal(e.results.textContent,'Profile matches · 2 of 2');
  await check(1);assert.match(e.plan.text,/last push 2025-08-04 UTC/);assert.match(e.plan.text,/Download checklist/);
  e.close.click();await check(2);
  assert.equal(e.requests.filter(s=>s.endsWith('/repos/a/b')).length,1);
  archived=true;await e.plan.button(/Recheck now/).click();
  assert.match(e.plan.text,/Repository archived/);assert.match(e.plan.text,/Find another project/);
  assert.doesNotMatch(e.plan.text,/Check another|Download checklist|Suggested comment|Find files and setup/);
  assert.equal(e.issues.flat.filter(n=>n.textContent==='Repository archived').length,2);
  assert.equal(e.results.textContent,'Profile matches · 2 of 2');
  e.close.click();await check(1);
  await e.plan.button(/Copy Markdown/).click();
  assert.match(e.copied,/Repository archived/);assert.match(e.copied,/Pause here/);
  assert.match(e.copied,/last push 2025-08-04 UTC/);assert.doesNotMatch(e.copied,/Before starting/);
  archived=false;await e.plan.button(/Recheck now/).click();
  assert.match(e.plan.text,/Download checklist/);assert.doesNotMatch(e.issues.text,/Repository archived/);
});
test('a project pause redirects suggestions to a different repository only',async()=>{
  const e=availabilityFixture(repo=>repoReply(repo,{disabled:repo==='a/b'}));
  e.compare.click();e.repos.value='a/b, c/d';await e.submitForm.click();
  assert.equal(e.requests.length,2);
  await e.issues.flat.find(x=>x.dataset.issueKey==='a/b#1').click();
  assert.match(e.plan.text,/Repository disabled/);
  await e.plan.button(/Check another · c\/d/).click();
  assert.match(e.plan.text,/Download checklist/);assert.doesNotMatch(e.plan.text,/disabled/);
});
test('rate-limited status checks keep reports usable and recover after retry',async()=>{
  let limited=true;
  const e=availabilityFixture(repo=>limited?reply({},429):repoReply(repo));
  await e.submit('a/b#1');await tick();
  assert.match(e.plan.text,/Verify on GitHub/);assert.match(e.plan.text,/rate-limited/);
  assert(e.plan.flat.some(n=>n.href==='https://github.com/a/b'));
  assert.doesNotMatch(e.plan.text,/Suggested comment|Download checklist/);
  limited=false;await e.plan.button(/Recheck now/).click();
  assert.match(e.plan.text,/Download checklist/);
});

test('a delayed list exposes hidden prerequisites before offering a plan or alternative',async()=>{
  const dependent=raw(22,{body:'Use job.configPath to read settings.',labels:['good first issue']});
  const other=raw(19,{body:'Add job.configPath for new clients.',assignees:[{login:'helper'}]});
  let finish;
  const e=setup(url=>{
    if(url.endsWith('/repos/a/b'))return repoReply();
    if(url.includes('/community'))return reply({files:{contributing:{html_url:'https://github.com/a/b/blob/main/CONTRIBUTING.md'}}});
    if(url.includes('/timeline'))return reply([]);
    if(url.includes('/contents/'))return reply({},404);
    if(url.endsWith('/22'))return reply(dependent);
    if(url.endsWith('/19'))return reply(other);
    if(url.endsWith('/2'))return reply(raw(2));
    return new Promise(resolve=>{finish=resolve;});
  });
  const loading=e.submit('a/b#22');await tick();
  assert.doesNotMatch(e.plan.text,/Download checklist/);
  finish(reply([dependent,other,raw(2)]));await loading;await tick();
  assert.match(e.plan.text,/Possible dependency/);assert.match(e.plan.text,/job\.configPath/);
  assert.match(e.plan.text,/Check another · #2/);assert.doesNotMatch(e.plan.text,/Download checklist/);
  await e.plan.button(/Copy Markdown/).click();assert.match(e.copied,/issues\/19/);
  e.close.click();
  assert.equal(e.issues.children[0].flat.find(n=>n.dataset.issueKey).dataset.issueKey,'a/b#2');
  await e.issues.button(/Check issue/).click();assert.doesNotMatch(e.plan.text,/Check another/);
});

function assignmentView(patch={},events=[],store=new Map()){
  const item=raw(5,{assignees:[{login:'octo'}],labels:['SWoC27','Easy'],...patch});
  return setup(url=>{
    if(url.endsWith('/repos/a/b'))return repoReply();
    if(url.includes('/community'))return reply({files:{contributing:{html_url:'https://github.com/a/b/blob/main/CONTRIBUTING.md'}}});
    if(url.includes('/contents/'))return reply({type:'file',sha:'b'.repeat(40),path:'CONTRIBUTING.md',html_url:'https://github.com/a/b/blob/main/CONTRIBUTING.md',
      encoding:'base64',content:Buffer.from('Comment /claim on the issue.').toString('base64')});
    if(url.includes('/timeline'))return reply(events);
    if(url.endsWith('/5'))return reply(item);
    return reply([item]);
  },store);
}
test('an optional self-assignment handle stays local and updates a cached report both ways',async()=>{
  const e=assignmentView({},[{event:'commented',body:'/claim',user:{login:'Octo'}}]);
  await e.submit('a/b#5');await tick();assert.match(e.plan.text,/Assigned to @octo/);
  e.close.click();e.unassigned.checked=false;e.unassigned.onchange();
  const count=e.requests.length;
  e.set('myLogin','@Octo');assert.match(e.issues.text,/Assigned to you/);
  await e.issues.button(/Review check/).click();await e.plan.button(/Copy Markdown/).click();
  assert.match(e.copied,/Continue/);assert.match(e.copied,/SWoC27/);
  assert.doesNotMatch(e.copied,/Choose another|Suggested comment|After approval|request assignment|\/claim/);
  assert.equal(e.requests.length,count);assert(!JSON.stringify([...e.store]).includes('octo'));
  e.close.click();e.set('myLogin','someone-else');assert.doesNotMatch(e.issues.text,/Assigned to you/);
  e.set('myLogin','octo');e.resetProfile.click();assert.equal(e.myLogin.value,'');
  assert.doesNotMatch(e.issues.text,/Assigned to you/);assert(!e.requests.some(url=>url.includes('octo')));
});
test('self-assignment cannot clear a blocker or another person’s claim',async()=>{
  for(const [patch,events,reason] of [[{labels:['blocked']},[],/On hold/],[{locked:true},[],/Locked/],
    [{},[{event:'commented',body:'/claim',user:{login:'other'}}],/Possible claim/],
    [{body:'Depends on #4'},[],/Verify on GitHub/]]){
    const e=assignmentView(patch,events);e.set('myLogin','octo');
    await e.submit('a/b#5');await tick();
    assert.match(e.plan.text,reason);assert.match(e.plan.text,/Assigned to you/);
    assert.doesNotMatch(e.plan.text,/Continue your|Suggested comment|After approval|Download checklist/);
  }
});
test('guide commands are visible and copied only when appropriate, with a source line',async()=>{
  const e=assignmentView({assignees:[]});
  await e.submit('a/b#5');await tick();
  assert.match(e.plan.text,/comment \/claim/i);assert(e.plan.flat.some(n=>n.href?.endsWith('CONTRIBUTING.md#L1')));
  await e.plan.button(/Copy Markdown/).click();
  assert.match(e.copied,/comment \/claim/i);assert.doesNotMatch(e.copied,/Suggested comment/);
});
test('explain equal fit inside the visible list and flag missing programme labels on request',async()=>{
  const tasks=Array.from({length:6},(_,i)=>raw(i+1,{title:'Python reader '+i,body:'Fix reader. '.repeat(10),
    updated_at:new Date(Date.now()-i*60000).toISOString(),labels:['Easy',...(i===1?['SWoC27']:[])],comments:i}));
  const e=setup(()=>reply(tasks));await e.submit('a/b');
  e.set('experience','beginner');e.set('skills','Python');
  const top=e.issues.children[0].text;
  assert.match(top,/Fit 15/);assert.match(top,/Tied with 5/);assert.match(top,/update/i);
  assert.doesNotMatch(top,/SWoC27/);assert.match(e.issues.children[1].text,/verify.*PR/i);
  e.swoc.checked=true;e.swoc.onchange();
  assert.match(e.issues.children[0].text,/Missing SWoC27/);assert.equal(e.requests.length,1);
  e.set('sort','recent');assert.doesNotMatch(e.issues.text,/Tied with/);
  e.set('sort','fit');e.starter.checked=true;e.starter.onchange();assert.match(e.issues.text,/Tied with 5/);
  e.resetProfile.click();assert(!e.swoc.checked);
});

test('a second page can put a new or cached checklist on hold before export',async()=>{
  for(const cached of [false,true]){
    let finish;
    const dependent=raw(12,{body:'Check job.pageCount before running.'});
    const source=raw(11,{body:'Add job.pageCount for documents.',assignees:[{login:'other'}]});
    const e=setup(url=>{
      if(url.endsWith('/repos/a/b'))return repoReply();
      if(url.includes('/community'))return reply({files:{contributing:{html_url:'https://github.com/a/b/blob/main/CONTRIBUTING.md'}}});
      if(url.includes('/contents/'))return reply({},404);
      if(url.includes('/timeline'))return reply([]);
      if(url.includes('&page=2'))return new Promise(resolve=>{finish=resolve;});
      if(url.includes('&page=1'))return reply([dependent],200,'<more>; rel="next"');
      return reply(url.endsWith('/11')?source:dependent);
    });
    await e.submit('a/b');
    if(cached){
      await e.issues.button(/Check issue/).click();
      assert.match(e.plan.text,/Download checklist/);e.close.click();
    }
    const next=e.more.button(/Load more/).click();
    const checking=e.issues.button(/Check issue|Review check/).click();
    await tick();assert.doesNotMatch(e.plan.text,/Download checklist|Copy Markdown/);
    finish(reply([source]));await Promise.all([next,checking]);
    assert.match(e.plan.text,/Possible dependency/);
    assert.doesNotMatch(e.plan.text,/Download checklist|Suggested comment/);
    await e.plan.button(/Copy Markdown/).click();
    assert.match(e.copied,/issues\/11/);
    assert.doesNotMatch(e.copied,/After approval|Suggested comment/);
  }
});
test('progress alone allows an assignee to continue, while combined holds still win',async()=>{
  for(const label of ['in progress','claimed','WIP']){
    for(const hold of [null,'needs triage','blocked','duplicate']){
      const e=assignmentView({labels:[label,hold].filter(Boolean)});
      e.set('myLogin','octo');await e.submit('a/b#5');await tick();
      assert.match(e.plan.text,/Assigned to you/);
      if(hold){
        assert.match(e.plan.text,/On hold/);assert.doesNotMatch(e.plan.text,/Continue your|Download checklist/);
      }else{
        assert.match(e.plan.text,/Continue your/);assert.doesNotMatch(e.plan.text,/On hold|Suggested comment/);
      }
    }
  }
});
test('a pending watch on another issue retires the open plan if it reveals a new dependency',async()=>{
  const consumer=raw(1,{body:'Read job.pageCount from the request.'});
  const provider=raw(2,{body:'Add job.pageCount to the request.'});
  let requests=0,respond;
  const e=setup(url=>{
    if(url.endsWith('/repos/a/b'))return repoReply();
    if(url.includes('/community'))return reply({files:{contributing:{html_url:'https://github.com/a/b/blob/main/CONTRIBUTING.md'}}});
    if(url.includes('/contents/'))return reply({},404);
    if(url.includes('/timeline'))return reply([]);
    if(url.endsWith('/1'))return reply(consumer);
    if(++requests===2)return new Promise(resolve=>{respond=resolve;});
    return reply(requests===1?raw(2):provider);
  },storedIssues(2));
  await e.saved.click();watchOf(e,2).click();
  const polling=e.checkChanges.click();
  await e.issues.flat.find(n=>n.dataset.issueKey==='a/b#1').click();
  assert.match(e.plan.text,/Download checklist/);
  respond(reply(provider));await polling;
  assert.match(e.plan.text,/Possible dependency/);
  assert.doesNotMatch(e.plan.text,/Copy Markdown|Download checklist|Suggested comment/);
  await e.plan.button(/Recheck now/).click();
  assert.match(e.plan.text,/job\.pageCount/);assert.match(e.plan.text,/Download report/);
  assert.doesNotMatch(e.plan.text,/Download checklist/);
});

test('the assigned author sees the existing submission, never a duplicate checklist or claim',async()=>{
  const pr={state:'open',user:{login:'Octo'},body:'Fixes #5',html_url:'https://github.com/a/b/pull/9',pull_request:{}};
  const e=assignmentView({},[{event:'commented',user:{login:'octo'},body:'/claim'},
    {event:'cross-referenced',source:{issue:pr}}]);
  e.set('myLogin','@octo');
  await e.submit('a/b#5');await tick();
  assert.match(e.plan.text,/Assigned to you · Follow your PR/);
  assert.match(e.plan.text,/Check CI and the review discussion/);
  assert(e.plan.flat.some(node=>node.href===pr.html_url));
  await e.plan.button(/Copy Markdown/).click();
  assert.match(e.copied,/Your open PR #9/);
  assert.doesNotMatch(e.copied,/Check for overlap|Suggested comment|After approval|Choose another/);
  assert.doesNotMatch(e.plan.text,/Download checklist|Check another/);
  e.close.click();e.unassigned.checked=false;e.unassigned.onchange();
  const requests=e.requests.length;
  e.set('myLogin','guest');await e.issues.button(/Review check/).click();
  assert.match(e.plan.text,/Assigned to @octo/);
  assert.doesNotMatch(e.plan.text,/Follow your PR/);
  assert.equal(e.requests.length,requests);
});

test('targeted lookup is opt-in, retains filters and keeps normal pagination without duplicates',async()=>{
  const hit=raw(2,{labels:['E-easy'],repository_url:'https://api.github.com/repos/a/b'});
  const e=setup(url=>url.includes('/search/issues')?reply({items:[hit,hit],total_count:2}):
    url.includes('&page=2')?reply([hit,raw(3)]):reply([raw()],200,'<next>; rel="next"'));
  await e.submit('a/b');
  e.starter.checked=true;e.starter.onchange();
  assert.equal(e.requests.length,1);
  await e.more.button(/Search repository/).click();
  assert.equal(e.requests.length,2);assert(e.starter.checked);
  assert.equal(e.issues.children.length,1);assert.match(e.notice.text,/Starter search/);
  await e.more.button(/Load more/).click();
  assert.equal(e.issues.children.length,1);assert.match(e.summary.text,/3 open issue/);
});
test('a closure candidate has a warning in the report and copied Markdown',async()=>{
  const e=assignmentView({assignees:[],labels:['S-candidate-for-closing','E-easy']});
  await e.submit('a/b#5');await tick();
  assert.match(e.plan.text,/Proposed for closure/);
  await e.plan.button(/Copy Markdown/).click();
  assert.match(e.copied,/Proposed for closure/);assert.doesNotMatch(e.copied,/Suggested comment/);
});
