const {randomUUID}=require('node:crypto');
const skillsBlock=/(<div class="skill-groups">)([\s\S]*?)(\s*<\/div>\s*<\/section>)/;
const cards=/<article data-entry="([A-Za-z0-9_-]+)"[\s\S]*?<\/article>/g;
const html=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const decode=s=>s.replaceAll('&quot;','"').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&');
function ensure(ok,message){
  if(!ok) throw Object.assign(Error(message),{status:400});
}
function field(s,max){
  ensure(typeof s==='string'&&s.trim()&&s.length<=max,'Check required fields and length limits.');
  return s.trim();
}
function readPage(source){
  const skills=Array.from(source.match(skillsBlock)[2].matchAll(/<div><span>([^<]+)<\/span><p>([^<]+)<\/p><\/div>/g),
    m=>[decode(m[1]),decode(m[2])]);
  const entries=Array.from(source.matchAll(cards),m=>JSON.parse(Buffer.from(m[1],'base64url').toString()));
  return {skills,entries};
}
function editSkills(source,groups){
  ensure(Array.isArray(groups)&&groups.length&&groups.length<=40,'Use 1–40 skill groups.');
  const rows=groups.map(pair=>{
    ensure(Array.isArray(pair),'Invalid group.');
    return '<div><span>'+html(field(pair[0],60))+'</span><p>'+html(field(pair[1],600))+'</p></div>';
  });
  if(!skillsBlock.test(source))throw Error();
  return source.replace(skillsBlock,(_,open,old,end)=>open+'\n          '+rows.join('\n          ')+end);
}
function link(value,repo){
  if(!value)return '';
  let url;
  try{url=new URL(field(value,500))}catch{ensure(false,'Enter a full HTTPS URL.')}
  ensure(url.protocol==='https:'&&!url.username&&!url.password,'Use HTTPS links without credentials.');
  if(repo)ensure(url.host==='github.com'&&/^\/[\w-]+\/[\w.-]+\/?$/.test(url.pathname),'Use a github.com/owner/repository URL.');
  return url.href;
}
function render(entry){
  const {name,description,stack,github,demo,images}=entry;
  const metadata=Buffer.from(JSON.stringify(entry)).toString('base64url');
  const actions=[[github,'GitHub'],[demo,'Live demo']].filter(([href])=>href).map(([href,label])=>
    '<a class="project-link" target="_blank" rel="noreferrer" href="'+html(href)+'">'+label+' ↗</a>').join('');
  const shots=images.map((src,i)=>'<a href="/'+src+'" target="_blank" rel="noreferrer"><img loading="lazy" src="/'+src+'" alt="'+html(name)+' screenshot '+(i+1)+'"></a>').join('');
  return '<article data-entry="'+metadata+'" class="project-card addition"><div class="project-index">↗</div><div class="project-copy"><p class="project-type">Project</p><h3>'+html(name)+'</h3><p>'+html(description)+'</p><ul>'+stack.map(t=>'<li>'+html(t)+'</li>').join('')+'</ul><div class="project-actions">'+actions+'</div></div><div class="project-visual shots">'+(shots||'<strong>'+html(name.slice(0,2).toUpperCase())+'</strong>')+'</div></article>';
}
function editEntry(source,data){
  const {entries}=readPage(source);
  const old=entries.find(e=>e.id===data?.id);
  ensure(data&&(!data.id||old),'Reload the project list.');
  ensure(Array.isArray(data.stack)&&data.stack.length&&data.stack.length<=24,'Add 1–24 technologies.');
  const entry={id:old?.id||randomUUID(),name:field(data.name,90),description:field(data.description,1200),
    github:link(data.github,true),demo:link(data.demo,false),stack:data.stack.map(t=>field(t,50)),images:old?.images||[]};
  ensure(!entries.some(e=>e.id!==entry.id&&e.name.toLowerCase()===entry.name.toLowerCase()),'This project already exists. Select it to edit.');
  const uploads=[];
  if(data.images!==undefined){
    ensure(Array.isArray(data.images)&&data.images.length<=4,'Choose up to four screenshots.');
    entry.images=data.images.map(image=>{
      ensure(typeof image==='string'&&image.length<=960000,'Image too large.');
      const b=Buffer.from(image,'base64');
      ensure(b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP'&&b.readUInt32LE(4)===b.length-8,'Invalid WebP image.');
      const path='assets/projects/'+randomUUID()+'.webp';
      uploads.push({path,content:b.toString('base64')});
      return path;
    });
  }
  const marker='<div class="project-list">';
  if(!source.includes(marker))throw Error();
  const updated=old?source.replace(cards,(card,meta)=>JSON.parse(Buffer.from(meta,'base64url')).id===entry.id?render(entry):card)
    :source.replace(marker,()=>marker+'\n            '+render(entry));
  ensure(Buffer.byteLength(updated)<950000,'Portfolio page has reached its size limit.');
  return {updated,uploads,entry};
}

// Advance main only if the page and its new screenshots can be published together.
async function commitImages(request,sha,content,uploads){
  const head=await request('commits/main');
  const page=await request('contents/index.html?ref='+head.sha);
  if(page.sha!==sha)throw Object.assign(Error(),{status:409});
  const tree=await Promise.all(uploads.map(async file=>{
    const blob=await request('git/blobs',{content:file.content,encoding:'base64'},'POST');
    return {path:file.path,mode:'100644',type:'blob',sha:blob.sha};
  }));
  tree.push({path:'index.html',mode:'100644',type:'blob',content});
  const base=await request('git/trees',{base_tree:head.commit.tree.sha,tree},'POST');
  const commit=await request('git/commits',{message:'Publish project and screenshots',parents:[head.sha],tree:base.sha},'POST');
  await request('git/refs/heads/main',{sha:commit.sha,force:false},'PATCH');
  return base.tree.find(item=>item.path==='index.html').sha;
}
module.exports={readPage,editSkills,editEntry,commitImages};
