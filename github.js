// Read-only GitHub REST client. All public resource paths are constructed here.
(function(root) {
'use strict';
const core = typeof module==='undefined' ? root.RepoScout : require('./core.js');
const rules = typeof module==='undefined' ? root.ScoutRules : require('./readiness.js');
const deps = typeof module==='undefined' ? root.ScoutDependencies : require('./dependencies.js');
const sources = typeof module==='undefined' ? root.ScoutSources : require('./sources.js');
const host = 'https://api.github.com';
const pageSize = 100;
function safeRepo(repo) {
  if (typeof repo!=='string' || core.parseRepo(repo)!==repo) throw Error('Invalid repository name.');
  return repo;
}
function number(n) {
  if (!Number.isSafeInteger(n) || n<1) throw Error('Invalid number.');
  return n;
}
function client(request = root.fetch.bind(root)) {
  const aliases = new Map();
  const guides = new Map(), repositories = new Map();
  async function get(path, signal) {
    const timer = AbortSignal.timeout(18000);
    const stop = signal ? AbortSignal.any([signal,timer]) : timer;
    let response;
    try {
      response = await request(host+path, {headers:{Accept:'application/vnd.github+json'},
        credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal:stop});
    } catch (e) {
      if (signal?.aborted) throw e;
      throw Error('Could not reach GitHub. Check your connection and retry.');
    }
    if (!response.ok) {
      const code=response.status;
      if (code===403 || code===429) {
        const until = Number(response.headers?.get('x-ratelimit-reset'));
        const msg = until ? ' Retry after '+new Date(until*1000).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})+'.' : ' Try again later.';
        throw Error('GitHub denied or rate-limited this request.'+msg);
      }
      if (code===404 && path.startsWith('/users/')) throw Error('No public profile found. Check the GitHub username.');
      if (code===404) throw Error('Repository or issue not found. Check that it is public.');
      if (code===422) throw Error('GitHub could not run that search. Try another language or a repository link.');
      throw Error('GitHub returned HTTP '+code+'. Retry in a moment.');
    }
    return {data:await response.json(),link:response.headers?.get('link') || ''};
  }
  // This optional read uses only the handle. Never fetch a URL from the field.
  async function suggestSkills(input,signal) {
    const match=String(input||'').trim().match(/^(?:@|https:\/\/github\.com\/)?([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/i);
    if(!match || match[1].length>39)throw Error('Enter a GitHub username or public profile URL.');
    const login=match[1].toLowerCase();
    const {data}=await get('/users/'+login+'/repos?type=owner&sort=pushed&direction=desc&per_page=30',signal);
    if(!Array.isArray(data))throw Error('GitHub returned an incomplete repository list.');
    const seen=new Set(), groups=new Map();
    for(const row of data.slice(0,30)){
      if(row?.private!==false || row.fork!==false || row.archived!==false || row.disabled!==false || row.mirror_url)continue;
      const name=row.full_name, language=row.language;
      if(typeof name!=='string'||name.split('/')[0].toLowerCase()!==login||seen.has(name.toLowerCase()))continue;
      try{safeRepo(name);}catch{continue;}
      if(typeof language!=='string'||!/^[-a-z0-9+#. ]{1,50}$/i.test(language)||!language.trim())continue;
      seen.add(name.toLowerCase());
      const key=language.trim().toLowerCase();
      if(!groups.has(key))groups.set(key,{language:language.trim(),count:0,example:name});
      groups.get(key).count++;
    }
    return [...groups.values()].sort((a,b)=>b.count-a.count||a.language.localeCompare(b.language)).slice(0,6);
  }
  async function list(repo, page=1, signal) {
    const r = await get('/repos/'+safeRepo(repo)+'/issues?state=open&sort=updated&direction=desc&per_page='+pageSize+'&page='+number(page),signal);
    // GitHub follows repository moves for REST lists, but not for search qualifiers.
    const names=new Set(r.data.map(row=>row?.repository_url?.match(/^https:\/\/api\.github\.com\/repos\/([\w.-]+\/[\w.-]+)$/i)?.[1]));
    const current=names.size===1 && [...names][0];
    if(current && !signal?.aborted){
      aliases.set(repo.toLowerCase(),safeRepo(current));
      repo=current;
    }
    return {items:core.normalize(r.data, Date.now(), repo), total:r.data.length,
      next:r.link ? r.link.includes('rel="next"') : r.data.length===pageSize};
  }
  async function discover(language='', page=1, signal, project='') {
    const lang=language.trim();
    if (lang && !/^[\w.+#-]{1,40}$/.test(lang)) throw Error('Enter a single programming language.');
    const search = project ?
      'repo:'+safeRepo(project)+' is:issue is:open no:assignee label:"good first issue","good-first-issue","help wanted","beginner","easy","E-easy","up for grabs","ready-for-contribution"' :
      'is:issue is:open archived:false no:assignee -linked:pr label:"good first issue","help wanted","good-first-issue","beginner","contribution welcome","ready-for-contribution","up for grabs"'+
      (lang?' language:'+lang:'');
    const {data} = await get('/search/issues?q='+encodeURIComponent(search)+'&sort=updated&order=desc&per_page='+pageSize+'&page='+number(page),signal);
    if (!Array.isArray(data.items)) throw Error('Incomplete GitHub search response.');
    const now=Date.now(), items=[];
    for (const raw of data.items) {
      const repo = raw.repository_url?.match(/^https:\/\/api\.github\.com\/repos\/([\w.-]+\/[\w.-]+)$/i)?.[1];
      if (!repo || (project && repo.toLowerCase()!==project.toLowerCase())) continue;
      items.push(...core.normalize([raw],now,safeRepo(repo)));
    }
    if (data.items.length && !items.length) throw Error('No usable issue records were returned. Try another search.');
    return {items, total:data.items.length,partial:!!data.incomplete_results,
      next:page<10 && page*pageSize<data.total_count && data.items.length>0, capped:data.total_count>1000 && page===10};
  }
  async function one(repo, n, signal) {
    const {data} = await get('/repos/'+safeRepo(repo)+'/issues/'+number(n),signal);
    if (data.pull_request) throw Error('This is a pull request. Paste the issue it fixes.');
    if (data.number!==n || !['open','closed'].includes(data.state)) throw Error('Issue number or state could not be verified.');
    return core.normalize([data],Date.now(),repo,true)[0];
  }
  async function guide(repo,signal,force) {
    const id=repo.toLowerCase(), saved=guides.get(id);
    if (!force && saved && Date.now()-saved.time < 300000) return saved.guide;
    guides.delete(id);
    const known = rules.RULES[id];
    const path = '/repos/'+safeRepo(repo)+(known?'/contents/CONTRIBUTING.md':'/community/profile');
    const {data}=await get(path,signal);
    const url=known ? data.html_url : data.files?.contributing?.html_url;
    if (signal?.aborted) throw signal.reason;
    if (!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/blob\//i.test(url||'')) throw Error('No contribution guide confirmed.');
    const info={url,sha:known ? data.sha : null};
    if(!known){
      // Resolve a standard guide using our own REST path, never a supplied URL.
      const match=url.match(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/blob\/([\w.-]+)\/((?:(?:docs|\.github)\/)?CONTRIBUTING(?:\.(?:md|markdown|txt|rst))?)$/i);
      if(match&&match[1].toLowerCase()===id&&!/^\.+$/.test(match[2])){
        try{
          const {data:file}=await get('/repos/'+repo+'/contents/'+match[3],signal);
          if(file?.type==='file' && file.path===match[3] && file.html_url===url &&
             /^[a-f0-9]{40}$/i.test(file.sha) && !(file.size>256*1024)){
            info.hint=rules.guideCommand(sources.decode(file,file.sha));
          }
        }catch(error){
          if(signal?.aborted)throw error;
          // Keep the verified manual link, and retry a failed read on the next check.
          return info;
        }
      }
    }
    if(signal?.aborted)throw signal.reason;
    guides.set(id,{time:Date.now(),guide:info});
    return info;
  }
  // Neither a contribution file nor the community profile establishes whether
  // the project is read-only. Fetch metadata only on a live check.
  async function repository(repo,signal,force) {
    const id=repo.toLowerCase(), saved=repositories.get(id);
    if (!force && saved && Date.now()-saved.time < 300000) return saved;
    repositories.delete(id);
    const {data}=await get('/repos/'+safeRepo(repo),signal);
    if (signal?.aborted) throw signal.reason;
    if (typeof data?.full_name!=='string' || data.full_name.toLowerCase()!==id)
      throw Error('Check the current repository name on GitHub.');
    let state;
    if (data.archived===true) state='archived';
    else if (data.disabled===true) state='disabled';
    else if (data.has_issues===false) state='issues-off';
    else if (data.archived===false && data.disabled===false && data.has_issues===true) state='open';
    else throw Error('GitHub returned incomplete repository settings.');
    const date=typeof data.pushed_at==='string' ? Date.parse(data.pushed_at) : NaN;
    const status={state,time:Date.now(),pushed:Number.isFinite(date)?new Date(date).toISOString().slice(0,10):''};
    repositories.set(id,status);
    return status;
  }
  async function discussion(repo,n,signal){
    const data=[];
    const path='/repos/'+repo+'/issues/'+n+'/timeline?per_page=100';
    // Construct page paths locally. Preserve earlier evidence if a later request fails.
    for(let page=1;page<=5;page++){
      let result;
      try{
        result=await get(path+(page===1?'':'&page='+page),signal);
      }catch(error){
        if(page===1 || signal?.aborted)throw error;
        return {data,problem:'Discussion interrupted. '+error.message};
      }
      if(!Array.isArray(result.data))return {data,problem:'Invalid discussion page.'};
      data.push(...result.data);
      if(!result.link.includes('rel="next"') && (result.link || result.data.length<100))return {data};
      if(!result.data.length)return {data,problem:'Missing discussion events.'};
    }
    return {data,problem:'Only the first 500 discussion events were checked. Review the rest on GitHub.'};
  }
  async function check(repo,n,signal,force=false,peers=[]) {
    const item = await one(repo,n,signal);
    const info={events:[],guide:null,repository:null,problems:[]};
    const [thread,policy,status]=await Promise.allSettled([
      discussion(repo,n,signal),
      guide(repo,signal,force),
      repository(repo,signal,force)
    ]);
    if (signal?.aborted) throw signal.reason;
    if (thread.status==='fulfilled' && Array.isArray(thread.value.data)) {
      // A deleted author or missing body can hide a claim. Keep usable
      // evidence for explicit stops while preventing a positive result.
      const events=thread.value.data;
      info.events=events.filter(e=>typeof e?.event==='string' &&
        (e.event!=='commented' || (typeof e.body==='string' && typeof e.user?.login==='string' && e.user.login.trim())));
      if(thread.value.problem)info.problems.push(thread.value.problem);
      if (info.events.length!==events.length ||
          info.events.filter(e=>e.event==='commented').length<item.comments)
        info.problems.push('Only part of this discussion was available.');
    } else info.problems.push('Timeline unavailable. '+(thread.reason?.message||''));
    if (policy.status==='fulfilled') info.guide=policy.value;
    else info.problems.push(policy.reason.message);
    if (status.status==='fulfilled') info.repository=status.value;
    else info.problems.push('Repository status unavailable. '+status.reason.message);
    if(item.state==='open'&&(!info.repository||info.repository.state==='open')){
      const others=typeof peers==='function'?await peers():peers;
      if(signal?.aborted)throw signal.reason;
      const result=await deps.verify(item,others,get,one,signal);
      if(signal?.aborted)throw signal.reason;
      info.dependencies=result.dependencies;
      info.problems.push(...result.problems);
      info.examined=result.examined;
    }
    info.checked=Date.now();
    return {item,decision:rules.assess(item,info)};
  }
  return {one,list,check,discover,starters:(repo,signal)=>discover('',1,signal,aliases.get(safeRepo(repo).toLowerCase())||repo),suggestSkills,sources:sources.sourceClient(get)};
}
const api={client};
if(typeof module!=='undefined') module.exports=api; else root.ScoutGitHub=api;
})(typeof window!=='undefined'?window:globalThis);
