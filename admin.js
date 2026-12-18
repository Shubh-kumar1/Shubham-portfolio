const el=id=>document.getElementById(id);
const say=text=>el('status').textContent=text;
let version;
async function call(action,payload={}){
  const result=await fetch('/api/owner',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...payload})});
  const body=await result.json();
  if(!result.ok){
    if(result.status===401)locked();
    throw Error(body.error||'Please retry.');
  }
  return body;
}
function locked(){
  el('editor').hidden=el('out').hidden=el('challenge').hidden=true;
  el('editor').replaceChildren();
  el('auth').hidden=false;
}
function make(tag,text){
  const node=document.createElement(tag);
  node.textContent=text;
  return node;
}
function panel(title,kind,read,onSave){
  const section=make('section','');
  const button=make('button','Publish '+title.toLowerCase());
  section.append(make('h2',title),button);
  el('editor').append(section);
  button.onclick=async()=>{
    try{
      button.disabled=true;
      const data=await read();
      if(!confirm('Publish '+title.toLowerCase()+' to the public GitHub repository and live site?'))return;
      say('Saving to GitHub…');
      const saved=await call('publish',{kind,data,sha:version});
      if(['projects','entry','skills'].includes(kind))version=saved.sha;
      onSave?.(saved);
      say('Saved to GitHub. Allow a moment for the site to deploy.');
    }catch(e){say(e.message)}finally{button.disabled=false}
  };
  return node=>section.insertBefore(node,button);
}
function show({projects,sha,skills,entries}){
  version=sha;
  el('auth').hidden=true;
  el('editor').hidden=el('out').hidden=false;
  say('Signed in. Published files and their Git history are public.');
  projectPanel(entries);
  skillsPanel(skills);
  for(const [kind,title,accept] of [['resume','Resume','application/pdf'],['photo','Profile photo','image/jpeg']]){
    const input=document.createElement('input');
    input.id=kind;input.type='file';input.accept=accept;
    const add=panel(title,kind,async()=>{
      const file=input.files[0];
      if(!file||file.size>3145728)throw Error('Select a file up to 3 MB.');
      return new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result.split(',')[1]);
        reader.onerror=()=>reject(Error('Unable to read the file.'));
        reader.readAsDataURL(file);
      });
    });
    const label=make('label',(kind==='resume'?'PDF':'JPEG')+' · up to 3 MB');
    label.htmlFor=kind;add(label);add(input);
  }
  const boxes=[];
  const add=panel('Project descriptions','projects',()=>boxes.map(box=>box.value));
  projects.forEach(({name,text})=>{
    const label=make('label',name);
    const box=make('textarea',text);box.maxLength=1200;
    boxes.push(box);label.append(box);add(label);
  });
}
el('start').onclick=async()=>{
  el('start').disabled=true;
  try{
    const auth=await call('start');
    el('code').textContent=auth.code;
    el('challenge').hidden=false;
    say('Waiting for GitHub verification…');
    let seconds=auth.interval||5;
    const deadline=Date.now()+auth.expires*1000;
    while(Date.now()<deadline){
      await new Promise(resolve=>setTimeout(resolve,seconds*1000));
      const state=await call('poll');
      if(!state.wait)return show(state);
      if(state.slow)seconds+=5;
    }
    throw Error('Code expired. Try again.');
  }catch(e){locked();say(e.message)}finally{el('start').disabled=false}
};
el('out').onclick=async()=>{
  try{await call('logout');locked();say('Signed out.')}catch(e){say(e.message)}
};
call('read').then(show).catch(e=>{locked();say(e.message)});
function inputField(title,limit,value='',multi=false){
  const label=make('label',title);
  const box=document.createElement(multi?'textarea':'input');
  box.value=value;
  box.maxLength=limit;
  label.append(box);
  return {label,box};
}
async function screenshot(file){
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>12582912)
    throw Error('Choose JPEG, PNG or WebP images up to 12 MB each.');
  const bitmap=await createImageBitmap(file);
  try{
    const canvas=document.createElement('canvas');
    let scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
    for(const quality of [.9,.8,.7,.6]){
      canvas.width=Math.max(1,Math.round(bitmap.width*scale));
      canvas.height=Math.max(1,Math.round(bitmap.height*scale));
      canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
      const url=canvas.toDataURL('image/webp',quality);
      if(url.startsWith('data:image/webp;base64,')&&url.length<960000)return url;
      scale*=.85;
    }
    throw Error('Try a smaller screenshot or a browser with WebP support.');
  }finally{bitmap.close()}
}
function projectPanel(entries){
  const fields={};
  const localImages=new Map();
  const choice=document.createElement('select');
  const files=document.createElement('input');
  const previews=make('div','');
  previews.className='previews';
  let images,pending=false,generation=0;
  const add=panel('Project','entry',()=>{
    if(pending)throw Error('Wait for the image previews.');
    const data={id:choice.value,images};
    for(const [key,input] of Object.entries(fields))data[key]=input.value.trim();
    data.stack=data.stack.split(/[,·\n]/).map(t=>t.trim()).filter(Boolean);
    if(!data.name||!data.description||!data.stack.length)throw Error('Enter a name, description and tech stack.');
    return data;
  },({entry})=>{
    if(images)entry.images.forEach((path,i)=>localImages.set(path,'data:image/webp;base64,'+images[i]));
    entries=[entry,...entries.filter(item=>item.id!==entry.id)];
    selectProject(entry.id);
  });
  const label=make('label','Add or edit a project');
  label.append(choice);add(label);
  for(const [key,title,limit] of [['name','Project name',90],['description','Description',1200],['github','GitHub repository (optional)',500],['demo','Live demo URL (optional)',500],['stack','Tech stack · comma separated',1300]]){
    const field=inputField(title,limit,'',key==='description');
    if(['github','demo'].includes(key))field.box.placeholder=key==='github'?'https://github.com/owner/repository':'https://';
    fields[key]=field.box;add(field.label);
  }
  const upload=make('label','Screenshots · up to 4 JPEG, PNG or WebP files');
  files.type='file';files.accept='image/png,image/jpeg,image/webp';files.multiple=true;
  upload.append(files);add(upload);
  add(make('p','The first image is the cover. Selecting files replaces the gallery. Images are compressed before publishing.'));
  add(previews);
  const clear=make('button','Clear images');clear.className='secondary';add(clear);
  function preview(urls){
    previews.replaceChildren();
    urls.forEach((url,i)=>{
      const img=new Image();img.src=url;img.alt='Screenshot '+(i+1);previews.append(img);
    });
    clear.hidden=!urls.length;
  }
  function loadProject(){
    const item=entries.find(e=>e.id===choice.value);
    for(const [key,input] of Object.entries(fields))input.value=item?(key==='stack'?item.stack.join(', '):item[key]):'';
    generation++;pending=false;files.value='';images=undefined;
    preview(item?item.images.map(path=>localImages.get(path)||'/'+path):[]);
  }
  function selectProject(id){
    choice.replaceChildren(new Option('+ Add new project',''));
    entries.forEach(item=>choice.add(new Option(item.name,item.id)));
    choice.value=id;loadProject();
  }
  choice.onchange=loadProject;
  clear.onclick=()=>{generation++;pending=false;images=[];files.value='';preview([])};
  files.onchange=async()=>{
    const current=++generation;
    pending=true;
    try{
      const list=Array.from(files.files);
      if(!list.length||list.length>4)throw Error('Select one to four images.');
      const urls=[];
      for(const file of list)urls.push(await screenshot(file));
      if(current!==generation)return;
      images=urls.map(url=>url.split(',')[1]);preview(urls);say('Screenshots ready for review.');
    }catch(e){if(current===generation){files.value='';say(e.message)}}
    finally{if(current===generation)pending=false}
  };
  selectProject('');
}
function skillsPanel(groups){
  const rows=make('div','');
  const add=panel('Technical skills','skills',()=>{
    const data=Array.from(rows.children,row=>Array.from(row.querySelectorAll('input,textarea'),field=>field.value.trim()));
    if(!data.length||data.some(pair=>pair.some(value=>!value)))throw Error('Fill in each group or remove the empty row.');
    return data;
  });
  const details=make('details','');
  details.append(make('summary','Edit skill groups'),rows);
  function append(name='',skills=''){
    const row=make('div','');row.className='group';
    const title=inputField('Group name',60,name);
    const list=inputField('Skills',600,skills,true);
    const remove=make('button','Remove group');remove.className='secondary';
    remove.onclick=()=>row.remove();
    row.append(title.label,list.label,remove);rows.append(row);
    return title.box;
  }
  groups.forEach(pair=>append(...pair));
  const more=make('button','+ Add skill group');more.className='secondary';
  more.onclick=()=>append().focus();
  details.append(more);add(details);
}
