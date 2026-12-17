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
function panel(title,kind,read){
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
      if(kind==='projects')version=saved.sha;
      say('Saved to GitHub. Allow a moment for the site to deploy.');
    }catch(e){say(e.message)}finally{button.disabled=false}
  };
  return node=>section.insertBefore(node,button);
}
function show({projects,sha}){
  version=sha;
  el('auth').hidden=true;
  el('editor').hidden=el('out').hidden=false;
  say('Signed in. Published files and their Git history are public.');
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
