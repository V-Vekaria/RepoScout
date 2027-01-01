// Compare only public issues from the same project. No URL in a body is followed.
(function(root){
'use strict';
const cache=new WeakMap();
function facts(item){
  if(cache.has(item))return cache.get(item);
  const refs=new Set(), offers=[], uses=[], paths=new Set();
  const text=(item.title+'\n'+item.body).slice(0,65536).replace(/<!--[\s\S]*?(?:-->|$)/g,'');
  let fence='';
  for(let line of text.split(/\r?\n/)){
    if(fence){
      if(line.trim().startsWith(fence))fence='';
      continue;
    }
    const marker=line.trim().match(/^(\x60{3,}|~{3,})/);
    if(marker){fence=marker[1];continue;}
    if(/^(?: {4}|\t|\s*>)/.test(line))continue;
    line=line.replace(/\[([^\]]{1,200})\]\([^)]*\)/g,'$1').replace(/https?:\/\/\S+/gi,'')
      .replace(/[*\x60]/g,'').trim();
    if(!line||/\b(?:example|optional|unrelated|not required|no longer|doesn't|does not|do not|don't|without|not blocked|not dependent|never)\b/i.test(line))continue;
    for(const m of line.matchAll(/(?:\b(?:depends? on|blocked by|requires?|needs?|waiting (?:on|for)|prerequisites?|dependencies|dependency)[:\s]+(?:issue\s+)?|\b(?:needs?|requires?)\s+[^.!?]{1,90}?\bwhich\s+)(#[1-9]\d*(?:\s*(?:,|and|&)\s*#[1-9]\d*)*)/gi)){
      for(const n of m[1].matchAll(/#(\d+)/g)){
        const id=Number(n[1]);
        if(id!==item.number&&Number.isSafeInteger(id))refs.add(id);
      }
    }
    for(const m of line.matchAll(/(?:^|\s)([\w.-]+(?:\/[\w.+-]+)+\.[a-z0-9]{1,10})\b/gi))paths.add(m[1]);
    // Prefer a qualified name. A short local variable needs an additional shared file.
    const added=line.match(/^(?:[-+]\s*)?(?:\[[^\]]{1,24}\]\s*)?(?:add|introduce|define|expose)\s+(?:the\s+)?(?:field\s+)?([a-z_]\w{1,60})(?:\s*:\s*.{1,100}?)?\s+(?:field\s+)?(?:to|on|in)\s+([A-Z]\w{2,60})\b/i);
    if(added)offers.push({owner:added[2],field:added[1]});
    for(const m of line.matchAll(/\b([a-zA-Z_]\w{2,60})\.([a-zA-Z_]\w{1,60})\b/g)){
      if(/\.(?:py|ts|js|css|html|md|json|go|rs|java|yml|sh)$/i.test(m[0]))continue;
      if(/^(?:[-+]\s*)?(?:\[[^\]]{1,24}\]\s*)?(?:add|introduce|define|expose)\s+(?:the\s+)?(?:field\s+)?$/i.test(line.slice(0,m.index)))
        offers.push({owner:m[1],field:m[2]});
      else if(uses.length<50)uses.push({name:m[0],owner:m[1],field:m[2]});
    }
  }
  const result={refs,offers,uses,paths};
  cache.set(item,result);
  return result;
}
function matchField(item,other){
  const from=facts(item),to=facts(other);
  for(const use of from.uses){
    for(const offer of to.offers){
      if(offer.field!==use.field)continue;
      if(offer.owner.toLowerCase()===use.owner.toLowerCase())return use.name;
      if(use.owner.length>=4 && offer.owner.endsWith(use.owner[0].toUpperCase()+use.owner.slice(1)) &&
         [...from.paths].some(path=>to.paths.has(path)))return use.name;
    }
  }
}
// Include assigned and filtered-out providers. Keep the scan independent of profile fit.
function scan(items){
  const index=new Map(), hints=new Map();
  const key=(x,field)=>x.repo.toLowerCase()+'#'+field;
  for(const item of items){
    if(item.state!=='open'||item.dashboard||item.sample||item.replay)continue;
    for(const {field} of facts(item).offers){
      const id=key(item,field);
      if(!index.has(id))index.set(id,new Set());
      index.get(id).add(item);
    }
  }
  for(const item of items){
    if(item.state!=='open'||item.dashboard||item.sample||item.replay)continue;
    const {refs,uses}=facts(item), candidates=new Map();
    for(const number of refs)candidates.set(number,{number});
    for(const {field} of uses){
      for(const other of index.get(key(item,field))||[]){
        if(other.number===item.number||candidates.has(other.number))continue;
        const symbol=matchField(item,other);
        if(symbol)candidates.set(other.number,{number:other.number,symbol});
      }
    }
    if(candidates.size)hints.set(item.key,[...candidates.values()]);
  }
  return hints;
}
async function verify(item,peers,get,one,signal){
  const hints=scan([item,...peers.filter(x=>x.repo.toLowerCase()===item.repo.toLowerCase()&&x.number!==item.number)]).get(item.key)||[];
  const dependencies=[],problems=[];
  if(item.blockedBy){
    try{
      const {data}=await get('/repos/'+item.repo+'/issues/'+item.number+'/dependencies/blocked_by?per_page=100',signal);
      for(const row of data){
        const ref=row?.html_url?.match(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/issues\/([1-9]\d*)$/);
        if(ref && Number(ref[2])===row.number && row.state==='open' && !row.pull_request)
          dependencies.push({repo:ref[1],number:row.number,native:true});
      }
      if(dependencies.length<item.blockedBy)problems.push('Some GitHub dependencies could not be confirmed.');
    }catch(error){
      if(signal?.aborted)throw error;
      problems.push('Dependency list unavailable. '+error.message);
    }
  }
  const pending=hints.filter(h=>!dependencies.some(d=>d.repo.toLowerCase()===item.repo.toLowerCase()&&d.number===h.number));
  if(pending.length>3)problems.push('Only three potential dependencies could be checked. Review the remaining references on GitHub.');
  const results=await Promise.all(pending.slice(0,3).map(async hint=>{
    try{
      const other=await one(item.repo,hint.number,signal);
      if(other.state==='open' && (!hint.symbol || matchField(item,other)))return hint;
    }catch(error){
      if(signal?.aborted)throw error;
      problems.push('Dependency #'+hint.number+' could not be verified. '+error.message);
    }
  }));
  return {dependencies:dependencies.concat(results.filter(Boolean)),problems,examined:hints.map(h=>h.number)};
}
const api={scan,verify};
if(typeof module!=='undefined')module.exports=api;else root.ScoutDependencies=api;
})(typeof window!=='undefined'?window:globalThis);
