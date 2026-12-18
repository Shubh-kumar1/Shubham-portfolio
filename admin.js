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
      section.inert=true;
      const data=await read();
      if(!confirm('Publish '+title.toLowerCase()+' to the public GitHub repository and live site?'))return;
      say('Saving to GitHub…');
      const saved=await call('publish',{kind,data,sha:version});
      if(['entry','skills'].includes(kind))version=saved.sha;
      onSave?.(saved);
      say('Saved to GitHub. Allow a moment for the site to deploy.');
    }catch(e){say(e.message)}finally{button.disabled=false;section.inert=false}
  };
  return node=>section.insertBefore(node,button);
}
function show({sha,skills,entries}){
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
  const manager=make('section','');
  manager.className='manager';
  const rows=make('ol','');
  const saveOrder=make('button','Publish order');
  let order=entries.map(e=>e.id);
  let busy=false;
  manager.append(make('h2','Manage projects'),make('p','Move projects up or down, then publish the order. Select Edit to change a project below.'),rows,saveOrder);
  el('editor').prepend(manager);
  async function manage(kind,data,message){
    if(busy||!confirm(message))return;
    busy=true;
    manager.inert=true;
    try{
      say('Saving to GitHub…');
      const result=await call('publish',{kind,data,sha:version});
      version=result.sha;
      if(kind==='order'){
        entries=order.map(id=>entries.find(e=>e.id===id));
        const selected=choice.value;
        const options=new Map(Array.from(choice.options,o=>[o.value,o]));
        order.forEach(id=>choice.append(options.get(id)));
        choice.value=selected;
        say('Order saved. The live site will update after deployment.');
      }else{
        entries=entries.filter(e=>e.id!==data);
        order=order.filter(id=>id!==data);
        if(choice.value===data)selectProject('');
        else Array.from(choice.options).find(o=>o.value===data)?.remove();
        say('Project removed. The public page will update after deployment.');
      }
      draw();
    }catch(error){say(error.message)}
    finally{busy=false;manager.inert=false}
  }
  saveOrder.onclick=()=>manage('order',order,'Publish this project order to the portfolio?');
  function draw(){
    rows.replaceChildren();
    saveOrder.disabled=order.every((id,i)=>entries[i]?.id===id);
    order.forEach((id,i)=>{
      const item=entries.find(e=>e.id===id);
      const row=make('li','');
      const controls=make('div','');
      row.append(make('strong',(i+1)+'. '+item.name),controls);
      function action(text,fn,disabled=false){
        const button=make('button',text);
        button.type='button';
        button.setAttribute('aria-label',text+' '+item.name);
        button.onclick=fn;
        button.disabled=disabled;
        controls.append(button);
      }
      function move(delta){
        order.splice(i,1);
        order.splice(i+delta,0,id);
        draw();
        rows.children[i+delta].querySelector('button').focus({preventScroll:true});
      }
      action('Edit',()=>{
        choice.value=id;loadProject();
        choice.scrollIntoView({block:'center'});fields.name.focus({preventScroll:true});
      });
      action('↑ Up',()=>move(-1),i===0);
      action('↓ Down',()=>move(1),i===order.length-1);
      action('Delete',()=>manage('delete',id,'Remove “'+item.name+'” from your public portfolio now? Its repository, deployed app and uploaded files will remain. This does not publish pending moves.'));
      rows.append(row);
    });
  }
  draw();
  const add=panel('Project','entry',()=>{
    if(pending)throw Error('Wait for the image previews.');
    const data={id:choice.value,images};
    for(const [key,input] of Object.entries(fields))data[key]=input.value.trim();
    data.stack=data.stack.split(/[,·\n]/).map(t=>t.trim()).filter(Boolean);
    if(!data.name||!data.description||(!data.stack.length&&choice.value!=='sporto'))throw Error('Enter a name, description and tech stack.');
    return data;
  },({entry})=>{
    entry.images.forEach((path,i)=>{if(typeof images[i]==='string')localImages.set(path,'data:image/webp;base64,'+images[i])});
    const at=entries.findIndex(item=>item.id===entry.id);
    if(at>=0)entries[at]=entry;
    else{
      const pos=entries[0]?.id==='sporto'?1:0;
      entries.splice(pos,0,entry);
      order.splice(pos,0,entry.id);
    }
    draw();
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
  add(make('p','Select files to add to the gallery. The first image is the cover. Clear images before replacing the entire gallery. Clearing custom images restores the default artwork where available.'));
  add(previews);
  const clear=make('button','Clear images');clear.className='secondary';add(clear);
  function preview(){
    previews.replaceChildren();
    images.forEach((image,i)=>{
      const tile=make('div','');
      const img=new Image();
      img.src=typeof image==='string'?'data:image/webp;base64,'+image:localImages.get(image.keep)||'/'+image.keep;
      img.alt='Screenshot '+(i+1);
      const cover=make('button',i?'Set cover':'Cover');
      cover.disabled=i===0;
      cover.onclick=()=>{images.unshift(...images.splice(i,1));preview()};
      const remove=make('button','Remove');
      remove.setAttribute('aria-label','Remove screenshot '+(i+1));
      remove.onclick=()=>{images.splice(i,1);preview()};
      tile.append(img,cover,remove);
      previews.append(tile);
    });
    clear.hidden=!images.length;
  }
  function loadProject(){
    const item=entries.find(e=>e.id===choice.value);
    for(const [key,input] of Object.entries(fields))input.value=item?(key==='stack'?item.stack.join(', '):item[key]):'';
    generation++;pending=false;files.value='';images=(item?.images||[]).map(keep=>({keep}));
    preview();
  }
  function selectProject(id){
    choice.replaceChildren(new Option('+ Add new project',''));
    entries.forEach(item=>choice.add(new Option(item.name,item.id)));
    choice.value=id;loadProject();
  }
  choice.onchange=loadProject;
  clear.onclick=()=>{generation++;pending=false;images=[];files.value='';preview()};
  files.onchange=async()=>{
    const current=++generation;
    pending=true;
    try{
      const list=Array.from(files.files);
      if(!list.length||images.length+list.length>4)throw Error('Keep up to four images. Remove an existing image to make room.');
      const urls=[];
      for(const file of list)urls.push(await screenshot(file));
      if(current!==generation)return;
      images.push(...urls.map(url=>url.split(',')[1]));files.value='';preview();say('Screenshots ready for review.');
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
