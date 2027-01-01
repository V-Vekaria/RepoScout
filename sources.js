// Static repository evidence. A filename mention is a reading suggestion, not
// an instruction to edit or run a file. No commands or issue URLs are followed.
(function(root){
'use strict';
const core=typeof module==='undefined'?root.RepoScout:require('./core.js');
const oid=value=>typeof value==='string'&&/^[a-f0-9]{40}$/i.test(value);
const codeFile=/\.(?:[cm]?[jt]sx?|vue|svelte|astro|html?|s?css|less|php|pyi?|go|rs|rb|java|swift|kt|cs|cpp|cc|[ch]|hpp|scala|dart|sql|json|toml|ya?ml|sh|mdx?|rst|txt|xml)$/i;
const docPath=/^(?:(?:\.github|docs)\/)?(contributing|readme)(?:\.(?:md|markdown|rst|txt))?$/i;
function safePath(p){
  return typeof p==='string'&&p.length<400&&/^[\w./+-]+$/.test(p)&&
    p.split('/').every(s=>s&&s!=='.'&&s!=='..');
}
function importantPaths(tree){
  // Resolve one guide and one README. Ignore symlinks, submodules and binaries.
  const docs=[];
  for(const type of ['contributing','readme']){
    const candidates=tree.filter(x=>x.type==='blob'&&/^100(?:644|755)$/.test(x.mode)&&
      oid(x.sha)&&docPath.exec(x.path)?.[1].toLowerCase()===type);
    candidates.sort((a,b)=>Number(a.path.includes('/'))-Number(b.path.includes('/'))||a.path.length-b.path.length);
    if(candidates.length)docs.push(candidates[0]);
  }
  return docs;
}
function fileMatches(item,tree,truncated){
  const text=(item.title+'\n'+item.body).slice(0,65536)
    .replace(/<!--[\s\S]*?(?:-->|$)/g,' ').replace(/(?:https?:\/\/|www\.)\S+/gi,' ');
  const tokens=new Set();
  for(const m of text.matchAll(/[\w./+-]+/g)){
    const path=m[0].replace(/^\.\//,'').replace(/\.$/,'');
    if(safePath(path)&&codeFile.test(path))tokens.add(path);
    if(tokens.size===200)break;
  }
  const found=new Map(),byName=new Map();
  for(const {type,mode,path} of tree){
    if(type!=='blob'||!/^100(?:644|755)$/.test(mode)||!safePath(path))continue;
    if(tokens.has(path)&&path.includes('/'))found.set(path,path);
    const name=path.slice(path.lastIndexOf('/')+1);
    if(tokens.has(name))byName.set(name,byName.has(name)?null:path);
  }
  // A partial tree cannot establish that a bare filename is unique.
  const paths=[...tokens].map(t=>found.get(t)||(!truncated&&byName.get(t))).filter(Boolean);
  return [...new Set(paths)].slice(0,6);
}
function docSections(body){
  const sections=[];
  let fence='';
  const lines=body.replace(/<!--[\s\S]*?(?:-->|$)/g,m=>m.replace(/[^\n]/g,'')).split(/\r?\n/);
  for(let i=0;i<lines.length;i++){
    const line=lines[i].trim();
    if(fence){
      if(line.startsWith(fence)&&!line.replace(/[\x60~]/g,'').trim())fence='';
      continue;
    }
    const mark=line.match(/^(\x60{3,}|~{3,})/);
    if(mark){fence=mark[1];continue;}
    const heading=line.match(/^#{1,6}\s+(.{1,125})$/)?.[1]||
      (/^(?:={3,}|-{3,})\s*$/.test(lines[i+1]||'')&&line.length<=125?line:'');
    if(!heading)continue;
    const name=heading.replace(/[\\\x60<>*#\[\]]/g,'').replace(/\s+/g,' ').trim();
    const kind=/\b(test(?:ing|s)?|validation|running checks)\b/i.test(name)?'Tests':
      /\b(set[ -]?up|getting started|quick[ -]?start|install(?:ation|ing)?|local(?:ly)?|development|prerequisites|environment|building|build)\b/i.test(name)?'Setup':null;
    if(kind&&!sections.some(x=>x.kind===kind))sections.push({kind,name,line:i+1});
    if(sections.length===2)break;
  }
  return sections;
}
function decode(blob,expected){
  if(blob?.sha!==expected||blob.encoding!=='base64'||!blob.content||blob.content.length>400000)
    throw Error('Unverified text.');
  const bytes=Uint8Array.from(atob(blob.content),c=>c.charCodeAt(0));
  return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
}
function sourceClient(get){
  const cache=new Map();
  async function index(repo,signal){
    const saved=cache.get(repo);
    if(saved&&Date.now()-saved.time<300000)return saved;
    const route='/repos/'+repo;
    const {data:commits}=await get(route+'/commits?per_page=1',signal);
    const commit=commits?.[0],sha=commit?.sha,treeId=commit?.commit?.tree?.sha;
    if(!oid(sha)||!oid(treeId))throw Error('No default branch revision could be verified.');
    const {data:listing}=await get(route+'/git/trees/'+treeId+'?recursive=1',signal);
    if(listing?.sha!==treeId||!Array.isArray(listing.tree))throw Error('Could not verify the repository file list.');
    const problems=[],truncated=listing.truncated!==false;
    if(truncated)problems.push('GitHub returned a partial tree. Only exact paths in this sample can be verified.');
    const docs=await Promise.all(importantPaths(listing.tree).map(async file=>{
      if(file.size>256*1024)return {path:file.path,sections:[],warning:'Too large to scan'};
      try{
        const {data}=await get(route+'/git/blobs/'+file.sha,signal);
        return {path:file.path,sections:docSections(decode(data,file.sha))};
      }catch(e){
        if(signal?.aborted)throw e;
        return {path:file.path,sections:[],warning:e.message};
      }
    }));
    if(signal?.aborted)throw signal.reason;
    for(const d of docs)if(d.warning)problems.push(d.path+' · '+d.warning);
    const result={sha,tree:listing.tree,truncated,docs,problems,time:Date.now(),latest:commit.commit.committer?.date};
    if(!problems.length&&listing.tree.length<=20000){
      if(cache.size>=3)cache.delete(cache.keys().next().value);
      cache.set(repo,result);
    }
    return result;
  }
  return async function lookup(item,signal){
    const repo=core.parseRepo(item.repo);
    if(repo!==item.repo)throw Error('Invalid repository.');
    const x=await index(repo,signal);
    const base='https://github.com/'+repo+'/blob/'+x.sha+'/';
    const files=fileMatches(item,x.tree,x.truncated).map(path=>({path,url:base+path}));
    const docs=x.docs.map(d=>({path:d.path,url:base+d.path,sections:d.sections.map(s=>({...s,url:base+d.path+'#L'+s.line}))}));
    const date=Date.parse(x.latest);
    return {files,docs,problems:x.problems,sha:x.sha,url:'https://github.com/'+repo+'/commit/'+x.sha,
      date:Number.isFinite(date)?new Date(date).toISOString().slice(0,10):''};
  };
}
function markdown(info){
  const lines=['','## Repository sources','Default branch snapshot · '+info.url];
  if(info.date)lines.push('Commit date · '+info.date+' UTC');
  for(const f of info.files)lines.push('- Issue mention · '+f.path+' — '+f.url);
  for(const doc of info.docs){
    lines.push('- '+doc.path+' — '+doc.url);
    for(const s of doc.sections)lines.push('  - '+s.kind+' — '+s.url);
  }
  for(const problem of info.problems)lines.push('- '+problem);
  return lines.join('\n');
}
const api={sourceClient,fileMatches,docSections,markdown,decode};
if(typeof module!=='undefined')module.exports=api;else root.ScoutSources=api;
})(typeof window!=='undefined'?window:globalThis);
