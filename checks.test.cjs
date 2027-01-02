const {test}=require('node:test');
const assert=require('node:assert/strict');
const core=require('./core.js'), rules=require('./readiness.js'), {client}=require('./github.js');
const known='vib3withsimran/AI-Context-Companion';
const raw={number:25,title:'Refine the popup',body:'Improve keyboard navigation with React.',state:'open',
  labels:['ready-for-contribution'],user:{login:'vib3withsimran'},comments:0,assignees:[]};
const issue=(changes={},repo=known)=>core.normalize([{...raw,...changes}],Date.now(),repo,true)[0];
const guide={sha:rules.RULES[known.toLowerCase()].sha,url:'https://github.com/'+known+'/blob/main/CONTRIBUTING.md'};
const full={guide,events:[],checked:1780000000000,repository:{state:'open'}};
const metadata={full_name:known,archived:false,disabled:false,has_issues:true,pushed_at:'2026-12-27T19:15:00Z'};
const reply=(data,status=200,headers={})=>({ok:status===200,status,headers:{get:key=>headers[key]??null},json:async()=>data});
const comment=(login,body,extra={})=>({event:'commented',user:{login},body,html_url:'https://github.com/'+known+'/issues/25#issuecomment-1',...extra});
const pr=(state='open',merged_at=null)=>({event:'cross-referenced',source:{issue:{
  state,html_url:'https://github.com/'+known+'/pull/30',pull_request:{merged_at}
}}});
const sources=require('./sources.js');
const sha='1'.repeat(40),treeId='2'.repeat(40),docId='3'.repeat(40);
const entry=(path,extra={})=>({path,type:'blob',sha:docId,mode:'100644',size:128,...extra});
const sampleFiles=['web/app.js','lib/parser.py','lib/index.js','web/index.js','CONTRIBUTING.md'].map(p=>entry(p));
function sourceFixture(options={}){
  const calls=[];
  const request=async(url,opts)=>{
    calls.push(url);assert.equal(opts.credentials,'omit');
    if(url.endsWith('/commits?per_page=1'))return reply([{sha,commit:{tree:{sha:treeId},committer:{date:'2026-12-03T12:00:00Z'}}}]);
    if(url.endsWith('/git/trees/'+treeId+'?recursive=1'))return reply({sha:treeId,tree:sampleFiles,truncated:false,...options.tree});
    if(url.endsWith('/git/blobs/'+docId))return options.doc||reply({sha:docId,encoding:'base64',content:Buffer.from('# Welcome\n## Local setup\n## Tests').toString('base64')});
    throw Error('Unexpected API call');
  };
  return {calls,api:client(request)};
}
test('file guidance skips duplicate basenames, unknown paths and URLs',()=>{
  const item=issue({title:'Review app.js',body:'index.js, parser.py and unknown.py. See https://other.test/lib/index.js'});
  assert.deepEqual(sources.fileMatches(item,sampleFiles,false),['web/app.js','lib/parser.py']);
  assert.deepEqual(sources.fileMatches({...item,body:'See web/index.js:30'},sampleFiles,true),['web/index.js']);
});
test('unsafe path segments and symlinks are excluded even if directly mentioned',()=>{
  const files=[entry('../setup.sh'),entry('file.js',{mode:'120000'}),entry('a/b.js',{type:'tree'}),entry('a/a.md',{mode:'160000'})];
  assert.deepEqual(sources.fileMatches(issue({body:'../setup.sh file.js a/b.js a/a.md'}),files,false),[]);
});
test('guide section links use actual line numbers without surfacing code or hidden headings',()=>{
  const text=['<!--','## Installation','-->','~~~','## Testing','~~~','Development','===','## Running tests'].join('\n');
  assert.deepEqual(sources.docSections(text).map(x=>[x.kind,x.line]),[['Setup',7],['Tests',9]]);
});
test('pinned file and setup links are exported, with cached metadata but per-issue matching',async()=>{
  const {api,calls}=sourceFixture();
  const a=await api.sources(issue({body:'Start in parser.py'}));
  assert.equal(a.files[0].url,'https://github.com/'+known+'/blob/'+sha+'/lib/parser.py');
  assert.equal(a.docs[0].sections[0].url,'https://github.com/'+known+'/blob/'+sha+'/CONTRIBUTING.md#L2');
  assert.equal(a.date,'2026-12-03');
  assert(sources.markdown(a).includes(a.docs[0].sections[1].url));
  const b=await api.sources(issue({number:3,body:'app.js'}));
  assert.equal(b.files[0].path,'web/app.js');
  assert.equal(calls.length,3);
  assert(!calls.some(url=>url.includes('app.js')||url.includes('parser.py')));
});
test('partial trees, missing documents and mismatched hashes are reported conservatively',async()=>{
  const {api}=sourceFixture({tree:{truncated:true},doc:reply({},403)});
  const result=await api.sources(issue({body:'app.js'}));
  assert.equal(result.files.length,0);assert.equal(result.problems.length,2);
  assert.equal(result.docs[0].sections.length,0);
  const bad=sourceFixture({tree:{sha:'0'.repeat(40)}});
  await assert.rejects(bad.api.sources(issue()),/verify/);
  const blob=sourceFixture({doc:reply({sha:'wrong',encoding:'base64',content:'Tm8='})});
  const other=await blob.api.sources(issue());
  assert(other.problems.length);assert(!other.docs[0].sections.length);
});
test('source requests are restricted to verified repos, docs and commit IDs',async()=>{
  const {api,calls}=sourceFixture();
  await assert.rejects(api.sources({repo:'a/../b'}));assert.equal(calls.length,0);
  const fake=client(()=>reply([{sha:'../../wrong',commit:{tree:{sha:treeId}}}]));
  await assert.rejects(fake.sources(issue()),/revision/);
});
test('preserves issue IDs, rejects malformed numbers, PRs and ambiguous shorthand',()=>{
  for(const input of ['Me/Project#25','github.com/Me/Project/issues/25?tab=1#x'])
    assert.deepEqual(core.parseTarget(input),{repo:'Me/Project',number:25});
  for(const input of ['a/b#0','a/b#2#3','a/b#999999999999999999','https://github.com/a/b/pull/43','https://github.com/a/b/issues/new','a/..'])
    assert.throws(()=>core.parseTarget(input));
});
test('shared list validates every repo, folds case, deduplicates and caps at eight',()=>{
  assert.deepEqual(core.repoList('A/b, a/B https://github.com/c/d.git'),['a/b','c/d']);
  assert.throws(()=>core.repoList('a/b https://example.org/a/b'));
  assert.throws(()=>core.repoList(Array.from({length:9},(_,i)=>'a/b'+i).join('\n')));
});
test('triage and progress variants are hidden, their reasons remain inspectable',()=>{
  for(const label of ['needs-triage','Needs Triage','needs_triage','work-in-progress','in_progress','in review']){
    const x=issue({labels:[label]});
    assert.equal(core.filterIssues([x]).length,0);
    assert.equal(core.filterIssues([x],{hideBlocked:false}).length,1);
    assert(rules.assess(x,full).stop);
  }
  assert(issue({title:'[WIP] refactor'}).blocked);
});
test('triage-needed is a hold even with a strong match, unlike automatic or finished triage',()=>{
  for(const label of ['triage-needed','Triage Needed','triage_needed']){
    const x=issue({labels:[...raw.labels,label]});
    assert(core.profileFit(x,{interest:'frontend'}).exactMatch);
    assert.equal(core.filterIssues([x]).length,0);
    assert.equal(core.filterIssues([x],{hideBlocked:false}).length,1);
    assert.equal(rules.assess(x,full).code,'blocked');
    assert.equal(rules.assess(x,full).draft,'');
  }
  for(const label of ['automated-triage','no triage needed','triage-not-needed','triage-complete']){
    assert.equal(issue({labels:[label]}).blocked,false);
  }
});
test('priority and size are not experience evidence and explicit difficulty outranks starter labels',()=>{
  assert.equal(issue({labels:['priority:medium','size:hard']}).level,'unknown');
  assert.equal(issue({labels:['good first issue','Medium']}).level,'intermediate');
  assert.equal(issue({labels:['good-first-issue']}).level,'beginner');
});
test('interest evidence excludes examples, template fields, quotes, out of scope and link targets',()=>{
  const body=['See [the report](https://example.org/api/react)','> React',
    '<!-- React -->','~~~html','React','~~~','### Steps to reproduce','Use HTML.',
    '### Out of scope','UI and CSS','### Pre-Submission Checks','- [x] I removed all API keys.'].join('\n');
  const x=issue({body});
  for(const interest of ['frontend','backend'])assert.equal(core.profileFit(x,{interest}).profileScore,0);
  assert.equal(core.profileFit(issue({body:'I removed all API keys'}),{interest:'backend'}).profileScore,0);
  assert.equal(core.profileFit(issue({body:'Avoid React. No CSS changes'}),{interest:'frontend'}).profileScore,0);
});
test('design interest recognises an explicit label without confusing database design with UI work',()=>{
  const task=issue({title:'Improve the weekly digest',labels:['Design'],body:'Simplify the summary.'});
  const fit=core.profileFit(task,{interest:'design'});
  assert.equal(fit.profileScore,4);assert(fit.exactMatch);
  assert.deepEqual(fit.proofs.map(p=>[p.source,p.text]),[['Label','Design']]);
  assert.equal(core.filterIssues([task],{profile:{interest:'design'},exact:true}).length,1);
  const schema=issue({title:'Design a new schema',labels:['database design'],body:'Improve database design.'});
  assert.equal(core.profileFit(schema,{interest:'design'}).profileScore,0);
  assert.equal(core.profileFit(schema,{interest:'backend'}).profileScore,4);
});
test('automated tracking inventories cannot suggest skills, a direct task or an assignment draft',()=>{
  for(const [title,body] of [
    ['Dependency Dashboard','This issue lists Renovate updates and detected dependencies.\n## Detected Dependencies\n- @sample-ui/react-dialog\n- testing\n- docs\n- docker\n- database'],
    ['Pull Request Dashboard','> Open non-draft PRs grouped by who is expected to act next.\n\n| AI | deployment | API | React |']
  ]){
    const x=issue({title,body,labels:['dashboard']},'a/b');
    assert.equal(core.filterIssues([x]).length,0);
    assert.equal(core.filterIssues([x],{hideBlocked:false}).length,1);
    for(const interest of ['design','frontend','backend','documentation','testing','devops','ai']){
      const fit=core.profileFit(x,{interest,skills:'React, Docker'});
      assert.equal(fit.profileScore,0);assert(!fit.exactMatch);
    }
    for(const data of [undefined,full]){
      const d=rules.assess(x,data);
      assert.equal(d.code,'dashboard');assert(d.stop);assert(!d.draft);
      assert.doesNotMatch(core.checklist(x,x.repo,d),/Suggested comment|## Implementation/);
    }
  }
});
test('a dashboard name, a package reference or a quote by itself cannot hide a real task',()=>{
  for(const [title,body] of [
    ['Dependency Dashboard','Improve the React layout.'],
    ['Pull Request Dashboard','Adjust keyboard navigation in the UI.'],
    ['Fix the import','This issue lists Renovate updates and detected dependencies. Fix the React parser.']
  ]){
    const x=issue({title,body,labels:['dashboard']},'a/b');
    assert.equal(core.filterIssues([x]).length,1);
    assert.equal(rules.assess(x).code,'preview');
    assert(core.profileFit(x,{interest:'frontend'}).exactMatch);
  }
});
test('skill evidence captures the cited section after an excluded section',()=>{
  const x=issue({body:'## Out of scope\nAPI\n## Required skills\nBuild the UI with React and C++'});
  const fit=core.profileFit(x,{skills:['python','C++'],interest:'frontend'});
  assert.deepEqual(fit.matched,['c++']);assert.equal(fit.exactMatch,true);
  assert(fit.proofs.every(p=>p.source==='Required skills'));
  assert.match(core.checklist(fit,known, rules.assess(x,full)),/Required skills/);
});
test('matching only requires all fields and at least one skill, including under Recent',()=>{
  const a=issue({labels:['advanced']}),b=issue({number:26}),c=issue({number:27,body:'Test API changes.'});
  const profile={experience:'advanced',interest:'frontend',skills:'React, Python'};
  const select=(unknown,sort)=>core.filterIssues([a,b,c],{profile,unknown,sort,exact:true}).map(x=>x.number);
  assert.deepEqual(select(false,'recent'),[25]);assert.deepEqual(select(true,'fit'),[25,26]);
  assert.equal(core.filterIssues([a],{profile:{...profile,skills:'Rust'},exact:true}).length,0);
  assert.equal(core.filterIssues([a,b,c],{profile}).length,3);
});
test('a high match never overrides closed, assigned, locked or in-progress work',()=>{
  for(const [code,changes] of [['closed',{state:'closed'}],['assigned',{assignee:{login:'dev'}}],['locked',{locked:true}],['progress',{labels:['in progress']}]]){
    const x=core.profileFit(issue(changes),{interest:'frontend',skills:'React'});
    assert(x.exactMatch);
    const d=rules.assess(x,full);assert.equal(d.code,code);assert(d.stop);
    const md=core.checklist(x,known,d);
    assert.doesNotMatch(md,/After approval|Suggested comment/);assert.match(md,/Pause here/);
  }
});
test('change alerts ignore ordering and dates, and flag changes without guessing availability',()=>{
  const a=issue({assignees:[{login:'dev'}],labels:['Help Wanted','docs']});
  const b=issue({assignees:[{login:'DEV'}],labels:['docs','help wanted'],updated_at:'2026-12-31T00:01:00Z'});
  assert.deepEqual(core.issueChanges(a,b),[]);
  const c=issue({state:'closed',locked:true,comments:1,body:'Revised'});
  assert.deepEqual(core.issueChanges(b,c),['Closed','Assignment removed','Locked','Labels changed','Comments 0 → 1','Issue text changed']);
  assert.deepEqual(core.issueChanges(c,a),['Reopened','Assigned','Unlocked','Labels changed','Comments 1 → 0','Issue text changed']);
  assert.deepEqual(core.issueChanges(a,{...a,assignees:['other']}),['Assignee changed']);
});
test('explicit instructions override help labels and recent claims',()=>{
  assert.equal(rules.assess(issue({body:'Please do not ask to be assigned.',labels:['help wanted']}),full).code,'restricted');
  const restriction=comment('owner','Do not claim this issue!',{author_association:'MEMBER'});
  const d=rules.assess(issue(),{...full,events:[restriction]});
  assert.equal(d.code,'restricted');assert(d.links.some(l=>l.name==='Maintainer comment'));
});
test('expiration clears only the named claim and leaves other requests visible',()=>{
  const events=[comment('a','/assign'),comment('b','I am working on this'),comment('github-actions[bot]','Assignment expired for @a')];
  assert.deepEqual(rules.history(events).claims.map(e=>e.user.login),['b']);
  assert.equal(rules.assess(issue(),{...full,events}).code,'claim');
  events.push(comment('b','/unassign'));
  assert.equal(rules.assess(issue(),{...full,events}).code,'request');
});
test('PR references distinguish open or merged work from closed, unmerged work',()=>{
  for(const event of [pr(),pr('closed','2026-11-01')]){
    const d=rules.assess(issue(),{...full,events:[event]});
    assert.equal(d.code,'overlap');assert(d.links.some(l=>l.name==='Related PR #30'));
  }
  assert.equal(rules.assess(issue(),{...full,events:[pr('closed')]}).code,'request');
  const example=pr();example.source.issue.title='Document an example, unrelated to implementation';
  const decision=rules.assess(issue(),{...full,events:[example]});
  assert(decision.links.some(l=>l.name.startsWith('Related PR #30 · Document an example')));
  assert.match(decision.reason,/mention alone does not confirm/);
});
test('label-based projects require exact labels, guide revision and evidence before a request',()=>{
  for(const [repo,rule] of Object.entries(rules.RULES)){
    if(!rule.label)continue;
    const info={guide:{sha:rule.sha,url:guide.url}};
    assert.equal(rules.assess(issue({labels:[]},repo),info).code,'approval');
    assert.equal(rules.assess(issue({labels:[rule.label]},repo),info).code,'request');
    assert.equal(rules.assess(issue({labels:[rule.label]},repo),{guide:{sha:'changed'}}).code,'partial');
  }
  assert.equal(rules.assess(issue({user:{login:'guest'}}),full).code,'author');
});
test('generic projects and real demo owners never inherit practice mode or claim instructions',()=>{
  const x=issue({},'demo/repo');
  assert.equal(rules.assess(x).code,'preview');
  assert.equal(rules.assess(x,{}).code,'partial');
  assert.equal(rules.assess(x,full).code,'review');
});
test('Markdown neutralises issue titles and includes incomplete check details',()=>{
  const x=issue({title:'[trick](link)\n<img src=x> **bold**'});
  const md=core.checklist(x,known,rules.assess(x,{problems:['Timeline unavailable.']}));
  assert.match(md,/Timeline unavailable/);assert.doesNotMatch(md,/\[trick\]\(link\)|(?<!\\)<img|\*\*bold/);
});
test('repository pagination distinguishes raw items and usable issues and uses read-only requests',async()=>{
  const api=client(async (url,options)=>{
    assert.match(url,/^https:\/\/api.github.com\/repos\/x\/y\/issues\?/);assert.match(url,/page=2$/);
    assert.equal(options.credentials,'omit');assert.equal(options.referrerPolicy,'no-referrer');
    assert.equal(options.method,undefined);assert(!options.headers.Authorization);
    return reply([raw,{...raw,number:2,pull_request:{}}],200,{link:'<next>; rel="next"'});
  });
  const r=await api.list('x/y',2);
  assert(r.next);assert.equal(r.total,2);assert.equal(r.items.length,1);
  await assert.rejects(api.list('x/../t'));await assert.rejects(api.one('x/y',-1));
});
test('equivalent manual and suggested skills cannot double the points for a language',()=>{
  const x=issue({body:'Update the JavaScript page.'});
  const fit=core.profileFit(x,{skills:'JavaScript, js, JS'});
  assert.equal(fit.profileScore,3);assert.deepEqual(fit.matched,['javascript']);
  assert.deepEqual(core.normalizeProfile({skills:'ts, TypeScript, py, Python, C++, C#'}).skills,['ts','py','c++','c#']);
});
test('public skill suggestions count only the named owner’s active original public projects',async()=>{
  const project=(name,language,patch={})=>({full_name:'Coder/'+name,language,private:false,archived:false,disabled:false,fork:false,...patch});
  const rows=[project('one','TypeScript'),project('other','Python'),project('two','TypeScript'),
    project('TWO','TypeScript'),project('unknown',null),project('fork','Java',{fork:true}),
    project('mirror','Java',{mirror_url:'https://example.org'}),project('archived','Go',{archived:true}),
    project('private','Rust',{private:true}),project('disabled','PHP',{disabled:true}),
    project('wrong','Ruby',{full_name:'else/other'}),project('broken','<tag>'),project('../bad','C')];
  const calls=[];
  const api=client(async (url,opts)=>{
    calls.push(url);assert.equal(opts.credentials,'omit');assert.equal(opts.referrerPolicy,'no-referrer');
    return reply(rows);
  });
  for(const input of ['@coder','coder','https://github.com/coder/']){
    const result=await api.suggestSkills(input);
    assert.deepEqual(result,[{language:'TypeScript',count:2,example:'Coder/one'},{language:'Python',count:1,example:'Coder/other'}]);
  }
  assert.equal(calls.length,3);
  assert(calls.every(x=>x==='https://api.github.com/users/coder/repos?type=owner&sort=pushed&direction=desc&per_page=30'));
});
test('invalid handles stay local and unavailable profiles have useful errors',async()=>{
  let calls=0;
  const api=client(async()=>{calls++;return reply({},404);});
  for(const input of ['','-coder','foo--bar','a/b','@coder?x','https://github.com.example.com/coder',
    'https://github.com/u/repo','https://someone@github.com/user', 'ghp_example', 'a'.repeat(40)]){
    await assert.rejects(api.suggestSkills(input),/username/);
  }
  assert.equal(calls,0);
  await assert.rejects(api.suggestSkills('nobody'),/username/i);
  await assert.rejects(client(()=>reply({},429)).suggestSkills('coder'),/rate-limited/);
  await assert.rejects(client(()=>reply({})).suggestSkills('coder'),/incomplete/i);
  assert.deepEqual(await client(()=>reply([])).suggestSkills('coder'),[]);
});
test('project discovery uses public issue search, detects partial results, never accepts qualifiers as a language',async()=>{
  const api=client(async url=>{
    const q=new URL(url).searchParams.get('q');
    assert.match(q,/is:issue is:open/);assert.match(q,/no:assignee/);assert.match(q,/language:C\+\+/);
    assert.doesNotMatch(q,/stars:|topic:/);
    return reply({items:[{...raw,repository_url:'https://api.github.com/repos/foo/bar'}],total_count:110,incomplete_results:true});
  });
  const r=await api.discover('C++');assert.equal(r.items[0].repo,'foo/bar');assert(r.partial&&r.next);
  await assert.rejects(api.discover('python org:test'),/single programming language/);
});
test('fresh issue checks always read issue state, reuse metadata and guides, and support forced refresh',async()=>{
  let guides=0,reads=0,repos=0;
  const api=client(async url=>{
    if(url.toLowerCase().endsWith('/'+known.toLowerCase())){repos++;return reply(metadata);}
    if(url.includes('/contents/')){guides++;return reply({sha:guide.sha,html_url:guide.url});}
    if(url.includes('/timeline'))return reply([]);
    reads++;return reply(reads===1?raw:{...raw,assignees:[{login:'other'}]});
  });
  assert.equal((await api.check(known,25)).decision.code,'request');
  assert.equal((await api.check(known.toLowerCase(),25)).decision.code,'assigned');
  assert.equal(guides,1);assert.equal(repos,1);await api.check(known,25,undefined,true);
  assert.equal(guides,2);assert.equal(reads,3);assert.equal(repos,2);
});
test('missing discussion pages and failed APIs yield an incomplete report',async()=>{
  for(const thread of [reply({},403),reply([],200,{link:'<next>; rel="next"'}),reply([])]){
    const api=client(async url=>url.endsWith('/'+known)?reply(metadata):url.includes('/timeline')?thread:url.includes('/contents/')?reply({sha:guide.sha,html_url:guide.url}):reply({...raw,comments:1}));
    const d=(await api.check(known,25)).decision;
    assert.equal(d.code,'partial');assert(d.stop&&d.problems.length);assert.equal(d.draft,'');
  }
});
function statusClient(repository,{thread=reply([]),policy=reply({sha:guide.sha,html_url:guide.url}),item=raw}={}){
  return client(async (url,opts)=>{
    if(url==='https://api.github.com/repos/'+known){
      assert.equal(opts.credentials,'omit');assert.equal(opts.referrerPolicy,'no-referrer');
      return repository();
    }
    if(url.endsWith('/issues/25'))return reply(item);
    if(url.endsWith('/timeline?per_page=100'))return thread;
    if(url.endsWith('/contents/CONTRIBUTING.md'))return policy;
    throw Error('Unexpected request');
  });
}
test('archived, disabled and issues-off repositories never offer a claim or implementation',async()=>{
  for(const [flags,code] of [[{archived:true},'archived'],[{disabled:true},'disabled'],[{has_issues:false},'issues-off']]){
    for(const options of [{},{thread:reply([pr()])},{thread:reply({},403),policy:reply({},404)}]){
      const api=statusClient(()=>reply({...metadata,...flags}),options);
      const {item,decision:d}=await api.check(known,25);
      assert.equal(d.code,code);assert(d.stop);assert.equal(d.draft,'');
      const match=core.profileFit(item,{interest:'frontend',skills:'React'});
      assert(match.exactMatch);
      const md=core.checklist(match,known,d);
      assert.match(md,/Pause here/);assert(md.includes('https://github.com/'+known));
      assert.doesNotMatch(md,/Suggested comment|After approval|Before starting|\/assign/);
    }
  }
});
test('unverified or mismatched repository metadata blocks positive results and preserves known stops',async()=>{
  for(const response of [reply(null),reply({},403),reply({},404),reply({},429),reply({...metadata,archived:'false'}),
    reply({...metadata,disabled:undefined}),reply({...metadata,has_issues:undefined}),reply({...metadata,full_name:'other/repo'})]){
    const {decision:d}=await statusClient(()=>response).check(known,25);
    assert.equal(d.code,'partial');assert(d.stop&&!d.draft);assert.match(d.problems.join(' '),/Repository status/);
  }
  const conflict=await statusClient(()=>reply({},403),{thread:reply([comment('alice','/claim')])}).check(known,25);
  assert.equal(conflict.decision.code,'claim');assert.match(conflict.decision.problems.join(' '),/rate-limited/);
  const archived=await statusClient(()=>reply({full_name:known,archived:true})).check(known,25);
  assert.equal(archived.decision.code,'archived');
});
test('failed forced checks cannot silently reuse an older positive repository result',async()=>{
  const queue=[reply(metadata),reply({},429),reply({...metadata,archived:true}),reply(metadata)];
  const api=statusClient(()=>queue.shift());
  for(const [force,code] of [[false,'request'],[true,'partial'],[false,'archived'],[false,'archived'],[true,'request']]){
    assert.equal((await api.check(known,25,undefined,force)).decision.code,code);
  }
  assert.equal(queue.length,0);
});
test('repository metadata expires at five minutes and stays isolated by project',async t=>{
  let now=Date.now(),reads=0;
  t.mock.method(Date,'now',()=>now);
  const api=client(async url=>{
    const name=url.includes('/repos/x/a')?'x/a':'x/b';
    if(url.endsWith('/repos/'+name)){
      reads++;
      return reply({...metadata,full_name:name,archived:name==='x/b'||reads===3});
    }
    if(url.includes('/timeline'))return reply([]);
    if(url.includes('/community'))return reply({files:{contributing:{html_url:'https://github.com/'+name+'/blob/main/CONTRIBUTING.md'}}});
    return reply(raw);
  });
  assert.equal((await api.check('x/a',25)).decision.code,'review');
  assert.equal((await api.check('x/b',25)).decision.code,'archived');
  now+=299999;
  assert.equal((await api.check('x/a',25)).decision.code,'review');assert.equal(reads,2);
  now++;
  assert.equal((await api.check('x/a',25)).decision.code,'archived');assert.equal(reads,3);
});
test('an aborted response cannot replace the repository status for a later check',async()=>{
  const controller=new AbortController();
  let finish,started;
  const pending=new Promise(resolve=>{finish=resolve;});
  const ready=new Promise(resolve=>{started=resolve;});
  const api=statusClient(()=>{started();return controller.signal.aborted?reply({...metadata,archived:true}):pending;});
  const first=api.check(known,25,controller.signal);
  await ready;controller.abort();
  assert.equal((await api.check(known,25)).decision.code,'archived');
  finish(reply(metadata));
  await assert.rejects(first,{name:'AbortError'});
  assert.equal((await api.check(known,25)).decision.code,'archived');
});
test('last push is optional context and never a scoring or permission signal',async()=>{
  for(const pushed_at of [null,'unavailable','2010-01-02T00:01:00Z']){
    const {item,decision:d}=await statusClient(()=>reply({...metadata,pushed_at})).check(known,25);
    assert.equal(d.code,'request');assert.equal(item.score,issue().score);
    const md=core.checklist(item,known,d);
    if(pushed_at?.startsWith('2010'))assert.match(md,/last push 2010-01-02 UTC/i);
    else assert.doesNotMatch(md,/last push|Invalid Date/i);
  }
});
test('rate limits, missing resources, wrong issue IDs, PRs and network failures surface actionable errors',async()=>{
  for(const [response,re] of [[reply({},429),/limit/],[reply({},404),/not found/],[reply({},422),/search/],
    [reply({...raw,number:26}),/verified/],[reply({...raw,pull_request:{}}),/pull request/]]){
    await assert.rejects(client(async()=>response).one(known,25),re);
  }
  await assert.rejects(client(async()=>{throw Error('offline');}).list(known),/connection/);
});

const claimReport=(events,changes={})=>rules.assess(issue(changes),{...full,events});
test('every live suggested comment prevents a duplicate draft when it appears in the discussion',()=>{
  const covered=[];
  for(const [repo,rule] of Object.entries({...rules.RULES,'example/project':{}})){
    const item=issue({user:{login:repo.split('/')[0]},milestone:{number:3},labels:rule.label?[rule.label]:[]},repo);
    const context={...full,guide:{sha:rule.sha,url:'https://github.com/'+repo+'/blob/main/CONTRIBUTING.md'}};
    const initial=rules.assess(item,context);
    if(!initial.draft)continue;
    covered.push(repo);
    const evidence='https://github.com/'+repo+'/issues/25#issuecomment-123';
    const posted=comment('dev',initial.draft,{html_url:evidence});
    const check=events=>rules.assess(item,{...context,events});
    const d=check([posted]);
    assert.equal(d.code,'claim',repo);assert(d.stop&&!d.draft);
    assert(d.links.some(link=>link.url===evidence));
    assert.doesNotMatch(core.checklist(item,repo,d),/Suggested comment|## Implementation|After approval/);
    assert.equal(check([posted,comment('dev','/unclaim')]).code,initial.code);
    assert.equal(check([comment('dev','> '+initial.draft)]).code,initial.code);
  }
  assert(covered.includes('example/project')&&covered.includes('open-telemetry/opentelemetry-ecosystem-explorer'));
});
test('direct assignment requests and work already started are distinguished from examples and other tasks',()=>{
  for(const body of ['Could I be assigned to this issue?', 'Can I request assignment?',
    'I would like to request assignment for this task.', 'May I please be assigned this one?',
    'I’ve started work on this.', 'I’m interested in helping with this issue.',
    'I have picked this up.', 'I’m already working on a fix for this issue.',
    'Can I pick this up?', 'I can pick this up.', 'Could someone assign this one to me?',
    'Could I have this issue assigned to me?', 'Hi team\nCan I request assignment?',
    'I’ve already opened a PR for this issue.', 'I’m happy to work on this.']){
    assert.equal(claimReport([comment('dev',body)]).code,'claim',body);
  }
  for(const body of ['Can I request assignment for another issue?', 'Could I be assigned to the design team?',
    'I’m interested in helping with this event.', 'Can I request assignment after my other issue closes?',
    'If I have picked this up, what should I do?', 'I have picked this up from the documentation.',
    'I’m already working on a fix for another issue.', 'I’ve started work on this other project.',
    'Example: “Can I request assignment?”','Could I be assigned to #123?',
    'Can I work on this other project?', 'I can pick this up from the logs.',
    'Can I pick this up at the office?', 'Could I have a reviewer assigned to me?',
    'I’ve opened a PR for another project.', 'I’m happy to work on this documentation for another team.']){
    assert.equal(claimReport([comment('dev',body)]).code,'request',body);
  }
});
test('conditional or unrelated unassignment requests preserve the original evidence',()=>{
  const prior=comment('dev','/claim');
  for(const body of ['Please unassign me if I miss the deadline.', 'If the tests fail, please unassign me.',
    'Please unassign me\nif someone else wants this.', 'Please unassign me when my PR is merged.',
    'Please unassign me from the other issue.', 'Please unassign me from #123.',
    'Please unassign me from this issue only if I stop responding.',
    'I withdraw my claim once someone else takes over.', 'I withdraw my claim on that task.',
    'The example says “please unassign me”.', 'Until the build passes, I cannot work on this.',
    'If the API changes, I will be unable to finish.','If nobody responds, I give up this issue.']){
    const followup=comment('dev',body,{html_url:prior.html_url+'2'});
    assert.deepEqual(rules.history([prior,followup]).claims,[prior],body);
    assert.equal(claimReport([prior,followup]).draft,'',body);
  }
});
test('direct releases clear only the author and a later request still counts',()=>{
  const a=comment('dev','/assign'),b=comment('second','/claim');
  for(const body of ['Please unassign me from this issue.', 'Could you please unassign me?',
    'I withdraw my claim.', 'I’m withdrawing my claim on this.', 'I can’t continue working on this issue anymore.',
    'Sorry, I can no longer work on this.', 'Please unassign me, thanks!', 'I give up my claim on this issue.',
    "I'm sorry, please unassign me.", "I can't work on this anymore, please unassign me.",
    'I will not be able to work on this issue.','Please unassign me so someone else can take it.']){
    const release=comment('DEV',body);
    assert.deepEqual(rules.history([a,b,release]).claims,[b],body);
    assert.equal(claimReport([a,release,comment('dev','Can I request assignment?')]).code,'claim',body);
  }
});
test('a missing author or unreadable comment cannot produce a positive assignment recommendation',async()=>{
  for(const event of [comment('dev',null),comment('dev','/claim',{user:null}),null,{event:'commented',user:{}}]){
    const api=statusClient(()=>reply(metadata),{thread:reply([event]),item:{...raw,comments:1}});
    const {decision:d}=await api.check(known,25);
    assert.equal(d.code,'partial');assert(d.stop&&!d.draft);assert.match(d.problems.join(' '),/discussion/);
  }
  const thread=reply([null,comment('dev','/claim')]);
  const {decision:d}=await statusClient(()=>reply(metadata),{thread}).check(known,25);
  assert.equal(d.code,'claim');assert(d.stop&&!d.draft);assert.match(d.problems.join(' '),/discussion/);
});
test('all six reported claim phrasings stop a conflicting request and link the evidence',()=>{
  for(const body of ['/assign','/claim','I am working on this','I have a patch ready and will open a PR tonight.',
    'I can take this one.','I’m already fixing this.']){
    const msg=comment('dev',body), result=claimReport([msg]);
    assert.equal(result.code,'claim',body);
    assert.equal(result.stop,true);assert.equal(result.draft,'');
    assert(result.links.some(l=>l.url===msg.html_url));
    assert.doesNotMatch(core.checklist(issue(),known,result),/Suggested comment|After approval/);
  }
});
test('requests, in-progress work and proposed patches are all possible claims',()=>{
  for(const body of ['Hey team!\n/claim','Could you assign this issue to me?',
    "I'm working on the popup accessibility issue","I'm currently working on implementing this fix.",'I will work on the dropdown bug',
    "I'd like to take this issue.",'I am currently implementing this fix.','I have a PR ready for review.',
    'I will open a pull request tomorrow.','I’ve started working on this issue.', 'Can I take this?',
    'I am interested in working on this issue.', 'I’m working on it now.']){
    assert.equal(claimReport([comment('dev',body)]).code,'claim',body);
  }
});
test('boilerplate, sample commands, quotes, unrelated work and negation are not claims',()=>{
  for(const body of ['> I am working on this','    /assign','  > /claim','~~~\n/assign\n~~~',
    '```md\nI am working on this\n```','<!-- /claim -->','Use `/claim` to start.',
    '`/assign` is a command.', '/claim-example','/assign @someone','/assignable',
    'Do not assign this to me.',"Please don’t assign me.","I don't have a patch ready.",
    'I’m not working on this.', 'I will take a look at the logs.', 'I can take a screenshot.',
    'I am working on another issue.', 'I can take this to the design team.', 'I can take this issue to our next meeting.',
    'I have a patch ready for another project.', 'I will work on something else.',
    'If I have a patch ready, should I share it?', 'Can I take a screenshot?']){
    assert.equal(claimReport([comment('dev',body)]).code,'request',body);
  }
});
test('a withdrawal only removes that author, including when a new request follows',()=>{
  for(const body of ['/unclaim','@zulipbot abandon','I’m no longer working on this.','Please unassign me.',
    'I am unable to work on this issue.','I’m stepping away from this issue.',"I won't be able to work on this anymore."]){
    const events=[comment('Dev','/claim'),comment('other','/assign'),comment('dev',body)];
    assert.deepEqual(rules.history(events).claims.map(x=>x.user.login),['other'],body);
    events.push(comment('Dev','/claim'));
    assert.deepEqual(rules.history(events).claims.map(x=>x.user.login),['other','Dev']);
  }
});
test('bot chatter, quoted withdrawals and unrelated third-party commands cannot clear a request',()=>{
  const events=[comment('dev','/assign'),comment('dev','> /unassign'),comment('other','/unassign @dev'),
    comment('dev','I am stepping down as a reviewer.'),comment('helper[bot]','/claim'),
    comment('helper[bot]','Please unassign @dev only on request.')];
  assert.deepEqual(rules.history(events).claims.map(x=>x.user.login),['dev']);
  events.push({event:'unassigned',assignee:{login:'Dev'}});
  assert.equal(claimReport(events).code,'request');
});
test('a temporary delay keeps the original claim and its evidence until a real release',()=>{
  const original=comment('Dev','/claim');
  for(const body of ["I can't work on this until Friday.","I'm unable to work on it this week.",
    'I won’t be able to work on this issue today.','I can’t work on this for a few days.',
    "I can't work on this right now, but I'll resume tomorrow.","I can't work on this.\nI'll be back Monday.",
    'I can’t work on this\nuntil my build passes.','I’m stepping away from this issue for the weekend.',
    'If I cannot work on this, I will let you know.']){
    const events=[original,comment('dev',body,{html_url:original.html_url+'2'})];
    const d=claimReport(events);
    assert.equal(d.code,'claim',body);assert.equal(d.draft,'');
    assert(d.links.some(l=>l.url===original.html_url));
    assert.equal(claimReport([...events,comment('dev','/unassign')]).code,'request');
  }
  for(const body of ["I can't work on this anymore.",'I cannot work on it.','I can no longer work on this issue.',
    "I can't work on this today. Please unassign me.",'I am stepping away from this issue.']){
    assert.equal(claimReport([original,comment('dev',body)]).code,'request',body);
  }
});
test('direct instructions to keep a task unassigned override labels and claims',()=>{
  for(const body of ['Please leave this issue unassigned.','Keep this unassigned for discussion.',
    'Please keep it unassigned.','Leave this task unassigned until triage.','Please do not start working on this.']){
    const restriction=comment('maintainer',body,{author_association:'MEMBER'});
    const d=claimReport([comment('other','/claim'),restriction]);
    assert.equal(d.code,'restricted',body);assert(d.links.some(l=>l.name==='Maintainer comment'));
    assert.equal(claimReport([],{body}).code,'restricted',body);
    assert.equal(d.draft,'');assert(d.stop);
  }
  for(const body of ["Don't leave this issue unassigned.",'Do not keep it unassigned.',
    'Can I leave this issue unassigned?', 'Please keep the other issue unassigned.', '> Please keep this issue unassigned.']){
    assert.equal(claimReport([],{body}).code,'request',body);
  }
  assert.equal(claimReport([comment('visitor','Leave this issue unassigned.')]).code,'request');
  assert.equal(claimReport([],{body:'Please do not \x60claim\x60 this issue.'}).code,'restricted');
  assert.equal(claimReport([],{body:'~~~\nLeave this issue unassigned.\n~~~'}).code,'request');
});
test('a claim never overrides an assignment, project restriction, missing approval or PR',()=>{
  const events=[comment('dev','/claim')];
  assert.equal(claimReport(events,{assignees:[{login:'owner'}]}).code,'assigned');
  assert.equal(claimReport(events,{body:'Please do not ask to be assigned.'}).code,'restricted');
  assert.equal(claimReport(events,{labels:[]}).code,'approval');
  assert.equal(claimReport([...events,pr()]).code,'overlap');
});

function projectCheck(repo,changes={},extra={}){
  const item=issue(changes,repo);
  const data={...full,guide:{sha:rules.RULES[repo.toLowerCase()].sha,url:'https://github.com/'+repo+'/blob/main/CONTRIBUTING.md'},...extra};
  const d=rules.assess(item,data);
  return {item,d,md:core.checklist(item,repo,d)};
}
test('all reviewed projects stop for unknown guide revisions and incomplete timelines',()=>{
  for(const repo of Object.keys(rules.RULES)){
    const {label}=rules.RULES[repo],changes={labels:label?[label]:[],milestone:{number:4}};
    for(const extra of [{guide:null},{guide:{sha:'unreviewed'}},{problems:['Truncated timeline']}]) {
      const {d,md}=projectCheck(repo,changes,extra);
      assert.equal(d.code,'partial',repo);assert(d.stop&&!d.draft);
      assert.doesNotMatch(md,/After approval|Suggested comment|## Implementation/);
    }
    assert.equal(projectCheck(repo,changes,{events:[comment('dev','/claim')]}).d.code,'claim');
    assert.equal(projectCheck(repo,changes,{events:[pr()]}).d.code,'overlap');
  }
});
test('TypeScript checks the milestone and never drafts assignment requests',()=>{
  const repo='microsoft/TypeScript';
  for(const milestone of [{},undefined,{number:0},'future']){
    assert.equal(projectCheck(repo,{milestone}).d.code,'partial');
  }
  const absent=projectCheck(repo,{milestone:null});
  assert.equal(absent.d.code,'milestone');assert(absent.d.stop);
  const eligible=projectCheck(repo,{milestone:{number:8}});
  assert.equal(eligible.d.code,'direct');assert.equal(eligible.d.draft,'');
  assert.match(eligible.md,/Do not request assignment/);
  for(const {md} of [eligible,absent])assert.doesNotMatch(md,/Confirm with maintainers|Suggested comment|After approval/);
});
test('CircuitVerse applies triage and directory restrictions before a comment',()=>{
  const repo='CircuitVerse/CircuitVerse';
  const wait=projectCheck(repo,{labels:['pending triage']});
  assert.equal(wait.d.code,'blocked');assert.equal(core.filterIssues([wait.item]).length,0);
  for(const label of ['simulator','scope: simulator']){
    const {d}=projectCheck(repo,{labels:[label]});
    assert.equal(d.code,'moved');assert(d.stop);assert.match(d.next,/cv-frontend-vue/);
  }
  const {d,md}=projectCheck(repo,{labels:['platform']});
  assert.equal(d.code,'comment');assert.match(md,/Leave a comment/);assert.doesNotMatch(md,/Confirm with maintainers|After approval/);
  assert(rules.assess(wait.item).links.some(l=>l.url.includes('/blob/master/')));
});
test('Layer5 and RepoScout direct contributors to the required human decision',()=>{
  const layer=projectCheck('layer5io/layer5');
  assert.equal(layer.d.code,'request');assert.match(layer.md,/wait until the issue is assigned/);
  const scout=projectCheck('V-Vekaria/RepoScout');
  assert.equal(scout.d.code,'proposal');assert.match(scout.md,/wait for maintainer confirmation/);
  assert.equal(projectCheck('V-Vekaria/RepoScout',{assignee:{login:'dev'}}).d.code,'assigned');
});
test('RepoScout policy hash matches the checked-in contribution guide',()=>{
  const contents=require('node:fs').readFileSync(__dirname+'/CONTRIBUTING.md');
  const digest=require('node:crypto').createHash('sha1')
    .update(Buffer.from('blob '+contents.length+'\0')).update(contents).digest('hex');
  assert.equal(rules.RULES['v-vekaria/reposcout'].sha,digest,
    'Review the changed contribution guide and update the pinned policy hash');
});

// Public issue shapes only. The supplying issue is hidden by Unassigned only.
const peer=(number,body,patch={})=>issue({number,body,title:'Change reader',...patch},'sample/lib');
const consumer=peer(12,'- Validate `context.entries` on each pass.\n- `tests/test_reader.py`');
const provider=peer(11,'- Add `entries: list | None = None` to `ReadContext`.\n- `tests/test_reader.py`',{assignees:[{login:'someone'}]});
function dependencyFixture(item,other,options={}){
  const calls=[];
  const api=client(async url=>{
    calls.push(url);
    if(url.endsWith('/repos/sample/lib'))return reply({...metadata,full_name:'sample/lib'});
    if(url.includes('/community'))return reply({files:{contributing:{html_url:'https://github.com/sample/lib/blob/main/CONTRIBUTING.md'}}});
    if(url.includes('/contents/'))return guideReply(options.guide||'## How to help');
    if(url.includes('/timeline'))return reply(options.events||[]);
    if(url.includes('/dependencies/blocked_by'))return options.native||reply([]);
    if(url.endsWith('/12'))return reply({...raw,...item,assignees:[],...options.patch});
    if(url.endsWith('/11'))return other;
    return reply({},404);
  });
  return {calls,check:(peers=[])=>api.check('sample/lib',12,undefined,true,peers)};
}
function guideReply(text,path='CONTRIBUTING.md'){
  return reply({type:'file',path,html_url:'https://github.com/sample/lib/blob/main/'+path,sha:docId,
    encoding:'base64',content:Buffer.from(text).toString('base64')});
}
test('a high fit cannot clear a probable field dependency on a hidden assigned issue',async()=>{
  const other=reply({...provider,assignees:[{login:'dev'}]});
  const {item,decision:d}=await dependencyFixture(consumer,other).check([consumer,provider]);
  assert.equal(d.code,'dependency');assert(d.stop&&!d.draft);
  assert.match(d.reason,/context\.entries/);assert.match(d.reason,/#11/);assert.match(d.next,/Wait/);
  assert(d.links.some(l=>l.url==='https://github.com/sample/lib/issues/11'));
  assert.doesNotMatch(core.checklist(item,item.repo,d),/Suggested comment|After approval/);
});
test('a live dependency recheck handles closed, edited and unavailable evidence conservatively',async()=>{
  for(const other of [reply({...provider,state:'closed'}),reply({...provider,body:'Reformat the file.'})]){
    const {decision:d}=await dependencyFixture(consumer,other).check([provider]);
    assert.equal(d.code,'review');
  }
  const {decision:d}=await dependencyFixture(consumer,reply({},429)).check([provider]);
  assert(d.stop&&!d.draft);assert.match(d.problems.join(' '),/rate-limited/);
});
test('explicit dependencies are checked even off-page and unrelated numbers are ignored',async()=>{
  for(const text of ['Depends on #11.','Blocked by #11','Needs records, which #11 adds.','Requires [#11](https://github.com/sample/lib/issues/11).']){
    const {decision:d}=await dependencyFixture(peer(12,text),reply(provider)).check();
    assert.equal(d.code,'dependency',text);
  }
  for(const text of ['See also #11','Not blocked by #11','Blocks #11','> Depends on #11','~~~\nDepends on #11\n~~~','Depends on team/other#11','Requires #12','Example: depends on #11']){
    const {calls,check}=dependencyFixture(peer(12,text),reply(provider));
    assert.equal((await check()).decision.code,'review',text);
    assert(!calls.some(s=>s.endsWith('/11')),text);
  }
});
test('GitHub dependency summaries trigger a bounded public check and fail closed on missing data',async()=>{
  const patch={issue_dependencies_summary:{blocked_by:1}};
  for(const native of [reply([{number:7,state:'open',html_url:'https://github.com/sample/lib/issues/7'}]),reply([]),reply({},403)]){
    const {decision:d}=await dependencyFixture(consumer,null,{patch,native}).check();
    assert(d.stop&&!d.draft);assert.match(d.label+' '+d.problems.join(' '),/dependenc|blocked/i);
  }
});
test('a discussion request leads when a linked PR closes a different issue',()=>{
  const mention=pr();mention.source.issue.body='Closes #321';mention.source.issue.title='Add a command line flag';
  const person=comment('person',"I'd like to work on this issue.");
  const response=comment('maintainer','Before I assign it, can you explain the plan?',{author_association:'OWNER',html_url:person.html_url+'2'});
  const d=claimReport([person,response,mention]);
  assert.match(d.label,/Possible claim/);assert.match(d.reason,/discussion|assignment/);
  assert(d.stop&&!d.draft);
  const names=d.links.map(l=>l.name);
  assert(names.indexOf('Possible claim')<names.findIndex(n=>n.startsWith('Related PR')));
  assert(names.includes('Maintainer reply'));
  mention.source.issue.body='Fixes #25';
  assert.equal(claimReport([person,response,mention]).label,'Check for overlap');
});

test('field hints require an open provider, same repository and evidence for shortened names',()=>{
  const deps=require('./dependencies.js');
  assert.equal(deps.scan([consumer,provider]).get(consumer.key)[0].number,11);
  for(const row of [peer(11,'Add entries to ReadContext.'),peer(11,'Add entries to Other.\n- tests/test_reader.py'),
    {...provider,state:'closed'},{...provider,repo:'another/lib'},peer(11,'> Add context.entries')]){
    assert(!deps.scan([consumer,row]).has(consumer.key));
  }
});
test('multiple text dependencies are bounded and excess references require manual checking',async()=>{
  const {calls,check}=dependencyFixture(peer(12,'Depends on #11, #20, #30 and #40'),reply(provider));
  const {decision:d}=await check();
  assert.match(d.problems.join(' '),/three/);assert(d.stop);
  assert(!calls.some(url=>url.endsWith('/40')));
});

test('a direct guide instruction identifies the command and points at the limit, without auto-posting',async()=>{
  const guide='## Assignment\n\n> **Rule — Get assigned first:** Comment **'+'\x60/claim\x60** (or **\x60/assign\x60**) on an\n'+
    '> unassigned issue before you start.\n> (limit: **2** open assigned issues at a time, use /unclaim to release).';
  const {calls,check}=dependencyFixture(consumer,null,{guide});
  const {item,decision:d}=await check();
  assert.equal(d.code,'command');assert(!d.stop&&!d.draft);
  assert.match(d.next,/2 open/);assert.match(d.next,/comment \/claim/i);
  assert(d.links.some(l=>l.url.endsWith('/CONTRIBUTING.md#L3')));
  assert(calls.some(url=>url.endsWith('/contents/CONTRIBUTING.md')));
  assert.match(core.checklist(item,item.repo,d),/comment \/claim/i);
  assert.equal((await dependencyFixture(consumer,null,{guide,events:[comment('dev','/claim')]}).check()).decision.code,'claim');
  assert.equal((await dependencyFixture(peer(12,'Blocked by #11'),reply(provider),{guide}).check()).decision.code,'dependency');
});
test('guide parsing ignores examples, conflicting rules and commands with arguments',()=>{
  for(const text of ['Comment /assign on the issue.','To claim an issue, type \x60/assign\x60 in a comment.','- Use /assign to claim this issue.']){
    assert.equal(rules.guideCommand(text)?.command,'/assign',text);
  }
  for(const text of ['Do not comment /assign.','Never use /claim.','For example, comment /claim.',
    '## Examples\nComment /claim','<!-- Comment /claim -->','~~~\nComment /claim\n~~~','    Comment /claim',
    'Comment /claim @other','Comment /assign-me','Comment /assign on the issue.\nDo not use /assign.',
    'Comment /claim if you are a maintainer.','Comment /assign.\nComment /claim.', 'Comment /assign; echo hello',
    'Comment /claim on the issue.\nOnly maintainers can use /claim.','Send /assign by email']){
    assert(!rules.guideCommand(text),text);
  }
});
test('the guide reader stays on a recognised path in the current repo and cannot bypass a pinned guide',async()=>{
  for(const url of ['https://github.com/other/repo/blob/main/CONTRIBUTING.md','https://github.com/sample/lib/blob/main/readme.md',
    'https://github.com/sample/lib/blob/main/../CONTRIBUTING.md','https://github.com/sample/lib/blob/main/docs/CONTRIBUTING.md?force=1']){
    const calls=[];
    const api=client(async path=>{
      calls.push(path);
      if(path.includes('/community'))return reply({files:{contributing:{html_url:url}}});
      if(path.includes('/timeline'))return reply([]);
      if(path.endsWith('/repos/sample/lib'))return reply({...metadata,full_name:'sample/lib'});
      return reply(raw);
    });
    const {decision:d}=await api.check('sample/lib',25);
    assert(!calls.some(p=>p.includes('/contents/')));assert.notEqual(d.code,'command');
  }
  assert.equal(rules.assess(issue(),{...full,guide:{...guide,sha:'changed',hint:{command:'/claim'}}}).code,'partial');
});

test('SWoC label pairs distinguish absent and conflicting labels without predicting points',()=>{
  assert.equal(core.swocStatus(['Easy']),'');
  assert.match(core.swocStatus(['not-SWoC27','Medium'],true),/Missing SWoC27/);
  assert.match(core.swocStatus(['SWoC27','priority: high']),/Missing difficulty/);
  assert.match(core.swocStatus(['SWoC27','Easy','Hard']),/Conflicting/);
  for(const level of ['easy','Medium','HARD']){
    const text=core.swocStatus(['swoc27',level]);assert.match(text,/verify.*PR/i);
    assert.doesNotMatch(text,/will score|earns|eligible/i);
  }
});
test('recognising your assignment requires an exact valid login and keeps shared restrictions',()=>{
  const x=issue({assignees:[{login:'my-handle'}]});
  const assigned=rules.assess(x,full);
  for(const name of ['','@my','my-handle2','@@my-handle','bad/my-handle','my-handle/']){
    assert.equal(rules.forViewer(assigned,name).code,'assigned');
  }
  assert.equal(rules.forViewer(assigned,'@My-Handle').code,'mine');
  const pending=rules.forViewer(rules.assess(x),'my-handle');
  assert(pending.stop);assert.doesNotMatch(pending.next,/Continue/);
  const changed=rules.forViewer(rules.assess(x,{...full,guide:{sha:'changed'}}),'my-handle');
  assert(changed.stop&&!changed.draft);assert.match(changed.label,/Verify/);
});

test('an open submission belongs to the matching assignee only, even after changing the viewer',()=>{
  const item=issue({assignees:[{login:'teammate'},{login:'Dev'}]});
  const linked=(patch={})=>{
    const event=pr();
    Object.assign(event.source.issue,{user:{login:'DEV'},body:'## Summary\n\nCloses #25',...patch});
    return event;
  };
  const report=(events,extra={})=>rules.assess(item,{...full,events,...extra});
  const original=report([linked()]);
  const view=d=>rules.forViewer(d,'@dev');
  assert.match(view(original).label,/Follow your PR/);
  assert.match(view(original).reason,/#30/);
  assert.equal(rules.forViewer(original,'teammate').label,'Assigned to you · Check for overlap');
  assert.equal(rules.forViewer(original,'guest').code,'assigned');
  assert.equal(view(original).stop,true);
  for(const body of [null,'Closes #250','Does not fix #25','Closes other/repo#25','> Closes #25','Related to #25']){
    const d=view(report([linked({body})]));
    assert.match(d.label,/scope/);assert.doesNotMatch(d.next,/Update the existing branch/);
  }
  for(const d of [report([linked({user:null})]),report([linked({user:{login:'someone'}})]),
    report([linked({html_url:'https://github.com/other/lib/pull/30'})]),
    report([linked({state:'closed',pull_request:{merged_at:'2026-11-02'}})]),
    report([linked(),linked({html_url:'https://github.com/'+known+'/pull/31'})]),
    report([linked(),comment('visitor','/claim')]),
    report([linked()],{problems:['Incomplete discussion.']}),
    report([linked()],{dependencies:[{number:24}]})]){
    const mine=view(d);
    assert(mine.stop&&!mine.draft);
    assert.doesNotMatch(mine.label,/Follow your|your PR’s scope/);
  }
});

test('closure candidates stay open but out of default recommendations until the label disappears',()=>{
  for(const label of ['S-candidate-for-closing','Pending closure','status: pending close']){
    const x=issue({labels:['E-easy',label]});
    assert.equal(x.state,'open');
    assert.equal(core.filterIssues([x]).length,0);
    assert.equal(core.filterIssues([x],{hideBlocked:false}).length,1);
    const d=rules.assess(x,{...full,events:[pr()]});
    assert.equal(d.code,'closing');assert(d.stop && d.links.some(l=>l.url.endsWith('/pull/30')));
    assert.equal(rules.assess({...x,state:'closed'}).code,'closed');
  }
  const cleared=issue({labels:['E-easy','closure documentation']});
  assert.equal(core.filterIssues([cleared]).length,1);
  assert.notEqual(rules.assess(cleared).code,'closing');
});
test('explicit fixes outrank incidental references even beyond the four-link limit',()=>{
  const events=['See #25','Does not fix #25','Fixes other/project#25','Fixes #250','Fixes #25'].map((body,i)=>{
    const event=pr();Object.assign(event.source.issue,{body,html_url:'https://github.com/'+known+'/pull/'+(40+i)});
    return event;
  });
  const d=rules.assess(issue(),{...full,events});
  assert.equal(d.code,'overlap');assert.match(d.reason,/PR #44/);
  const links=d.links.filter(l=>l.url.includes('/pull/'));
  assert.equal(links.length,4);assert.match(links[0].name,/Closing reference.*44/);
  assert(links.slice(1).every(l=>l.name.includes('mention only')));
});
test('targeted search rejects foreign results and pull requests and preserves partial status',async()=>{
  const hit={...raw,repository_url:'https://api.github.com/repos/a/b'};
  const api=client(async url=>{
    const q=new URL(url).searchParams.get('q');
    assert.match(q,/repo:a\/b is:issue is:open no:assignee/);assert.match(q,/E-easy/);
    return reply({items:[hit,{...hit,number:26,repository_url:'https://api.github.com/repos/x/y'},
      {...hit,number:27,pull_request:{}}],total_count:120,incomplete_results:true});
  });
  const r=await api.starters('a/b');
  assert.deepEqual(r.items.map(x=>x.key),['a/b#25']);assert(r.partial && r.next);
});

test('a moved repository uses its canonical name for both list and targeted search',async()=>{
  const hit={...raw,repository_url:'https://api.github.com/repos/react/react'};
  const api=client(async url=>{
    if(url.includes('/search/')){
      assert.match(new URL(url).searchParams.get('q'),/^repo:react\/react /);
      return reply({items:[hit],total_count:1});
    }
    return reply([hit]);
  });
  const list=await api.list('facebook/react');
  const hits=await api.starters('Facebook/React');
  assert.equal(list.items[0].key,'react/react#25');
  assert.equal(hits.items[0].key,list.items[0].key);
});
const nextPage={link:'<https://example.invalid/wrong>; rel="next"'};
function timelineClient(page){
  return client(async url=>{
    if(url.includes('/timeline?')){
      assert.equal(new URL(url).origin,'https://api.github.com');
      return page(Number(new URL(url).searchParams.get('page')||1));
    }
    if(url.endsWith('/'+known))return reply(metadata);
    if(url.includes('/contents/'))return reply({sha:guide.sha,html_url:guide.url});
    return reply(raw);
  });
}
test('a claim on the fourth timeline page stops a recommendation',async()=>{
  const api=timelineClient(n=>n<4?reply([{event:'labeled'}],200,nextPage):reply([comment('dev','/claim')]));
  const {decision:d}=await api.check(known,25);
  assert.equal(d.code,'claim');assert.deepEqual(d.problems,[]);
});
test('an interrupted discussion keeps claim evidence and reports the missing page',async()=>{
  const api=timelineClient(n=>n===1?reply([comment('dev','/claim')],200,nextPage):reply({},403));
  const {decision:d}=await api.check(known,25);
  assert.equal(d.code,'claim');assert.match(d.problems.join(' '),/rate-limited/);
});
test('five pages bound the discussion scan and suppress positive recommendations',async()=>{
  let pages=0;
  const api=timelineClient(()=>{pages++;return reply(Array(100).fill({event:'labeled'}),200,nextPage);});
  const {decision:d}=await api.check(known,25);
  assert.equal(pages,5);assert.equal(d.code,'partial');assert(d.stop&&!d.draft);
  assert.match(d.problems.join(' '),/500/);
});
