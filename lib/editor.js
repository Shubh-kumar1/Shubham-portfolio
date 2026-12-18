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
const layouts=require('./layouts.json');
function render(entry,index){
  const {id,name,description,stack,github,demo,images}=entry;
  const layout=layouts[id];
  const meta=Buffer.from(JSON.stringify(entry)).toString('base64url');
  const links=[[demo,id==='gateway'?'Test live API':'Live demo'],[github,'GitHub']];
  if(id==='gateway'){
    if(demo==='https://gatekeeper-api-gateway.vercel.app/?live')links.push(['https://gatekeeper-api-gateway.vercel.app/','Demo console']);
    if(github==='https://github.com/Shubh-kumar1/gatekeeper-api-gateway'){
      links.push([github+'/blob/main/docs/failover.mp4','Failover video'],[github+'/tree/main/performance','Load test']);
    }
  }
  const actions=links.filter(([href])=>href).map(([href,label])=>
    '<a class="project-link" target="_blank" rel="noreferrer" aria-label="'+html(name)+' — '+label+'" href="'+html(href)+'">'+label+' ↗</a>').join('');
  const tags=stack.map(t=>'<li>'+html(t)+'</li>').join('');
  const footer=(tags?'<ul>'+tags+'</ul>':'')+(actions?'<div class="project-actions">'+actions+'</div>':'');
  const shots=images.map((src,i)=>'<a href="/'+html(src)+'" target="_blank" rel="noreferrer"><img loading="lazy" src="/'+html(src)+'" alt="'+html(name)+' screenshot '+(i+1)+'"></a>').join('');
  const gallery='<div class="project-visual shots">'+(shots||'<strong>'+html(name.slice(0,2).toUpperCase())+'</strong>')+'</div>';
  const heading=layout?.name===name?layout.heading:'<h3>'+html(name)+'</h3>';
  const start='<article data-entry="'+meta+'" ';
  const type='<p class="project-type">'+html(layout?.type||'Project')+'</p>';
  const text='<p>'+html(description)+'</p>';
  if(id==='sporto'){
    const original=JSON.stringify(images)===JSON.stringify(layout.images);
    return start+'class="sporto-feature reveal" id="sporto"><div class="sporto-intro">'+type+heading+layout.intro+text+layout.details+footer+'</div>'+(original?layout.visual:gallery)+'</article>';
  }
  const visual=images.length||!layout?gallery:layout.visual;
  const note=id==='gateway'&&demo==='https://gatekeeper-api-gateway.vercel.app/?live'?layout.extra:'';
  return start+'class="project-card '+(layout?id:'addition')+' reveal"><div class="project-index">'+String(index+1).padStart(2,'0')+'</div><div class="project-copy">'+type+heading+text+note+footer+'</div>'+visual+'</article>';
}
function writeList(source,entries){
  const region=/(<div class="project-list">)[\s\S]*?(<!-- end projects -->)/;
  if(!region.test(source))throw Error('Missing project list');
  const updated=source.replace(region,(_,start,end)=>start+'\n'+entries.map(render).join('\n')+'\n'+end);
  ensure(Buffer.byteLength(updated)<950000,'Portfolio page has reached its size limit.');
  return updated;
}
function manageList(source,kind,data){
  const {entries}=readPage(source);
  if(kind==='order'){
    const byId=new Map(entries.map(e=>[e.id,e]));
    ensure(Array.isArray(data)&&data.length===entries.length&&new Set(data).size===entries.length&&data.every(id=>byId.has(id)),'Submit each project exactly once.');
    return writeList(source,data.map(id=>byId.get(id)));
  }
  ensure(kind==='delete'&&entries.some(e=>e.id===data),'Select an existing project.');
  if(data==='sporto'){
    source=source.replace('href="#sporto">Explore SportO','href="#projects">Explore projects')
      .replace(' I’m building SportO so you can move to a new city, show up alone and find people to play with every week.','');
  }
  return writeList(source,entries.filter(e=>e.id!==data));
}
function editEntry(source,data){
  const {entries}=readPage(source);
  const old=entries.find(e=>e.id===data?.id);
  ensure(data&&(!data.id||old),'Reload the project list.');
  ensure(Array.isArray(data.stack)&&(data.stack.length||old?.id==="sporto")&&data.stack.length<=24,'Add 1–24 technologies.');
  const entry={id:old?.id||randomUUID(),name:field(data.name,90),description:field(data.description,1200),
    github:link(data.github,true),demo:link(data.demo,false),stack:data.stack.map(t=>field(t,50)),images:old?.images||[]};
  ensure(!entries.some(e=>e.id!==entry.id&&e.name.toLowerCase()===entry.name.toLowerCase()),'This project already exists. Select it to edit.');
  const uploads=[];
  if(data.images!==undefined){
    ensure(Array.isArray(data.images)&&data.images.length<=4,'Choose up to four screenshots.');
    entry.images=data.images.map(image=>{
      if(image&&typeof image==='object'){
        ensure(old?.images.includes(image.keep),'Only existing images from this project can be retained.');
        return image.keep;
      }
      ensure(typeof image==='string'&&image.length<=960000,'Image too large.');
      const b=Buffer.from(image,'base64');
      ensure(b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP'&&b.readUInt32LE(4)===b.length-8,'Invalid WebP image.');
      const path='assets/projects/'+randomUUID()+'.webp';
      uploads.push({path,content:b.toString('base64')});
      return path;
    });
  }
  if(old)entries[entries.indexOf(old)]=entry;
  else entries.splice(entries[0]?.id==='sporto'?1:0,0,entry);
  const updated=writeList(source,entries);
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
module.exports={writeList,manageList,readPage,editSkills,editEntry,commitImages};
