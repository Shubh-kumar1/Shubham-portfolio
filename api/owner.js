const {readPage,editSkills,editEntry,commitImages}=require('../lib/editor');
const owner = 209013836;
const client = process.env.PORTFOLIO_GITHUB_CLIENT_ID || 'Iv23lie5UGgJ6NzNAYg8';
const repo = 'repos/Shubh-kumar1/Shubham-portfolio';
const files = new Map([['resume','output/pdf/Shubham_Kumar_Resume.pdf'],['photo','assets/portrait.json'],['projects','index.html'],['entry','index.html'],['skills','index.html']]);
const names = ['SportO','GateKeeper','Cricket Connect','BlueSignal','Earthquake Mapping'];
const pattern = /(<p data-project="([0-4])">)([^<]*)(<\/p>)/g;
const escapeText = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const plain = s => s.replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&');
const cookie = (name,value,seconds) => '__Host-'+name+'='+encodeURIComponent(value)+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+seconds;

async function oauth(path, values) {
  const response = await fetch('https://github.com/login/'+path,{
    method:'POST', headers:{Accept:'application/json','Content-Type':'application/json'},
    body:JSON.stringify({client_id:client,...values}),redirect:'error'
  });
  if(!response.ok) throw Error();
  return response.json();
}
async function github(token,path,body,method=body?'PUT':'GET') {
  const response = await fetch('https://api.github.com/'+path,{
    headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','Content-Type':'application/json','User-Agent':'Shubham-portfolio'},
    method,body:body?JSON.stringify(body):undefined,redirect:'error',cache:'no-store'
  });
  if(!response.ok) throw Object.assign(Error(),{status:response.status});
  return response.json();
}
module.exports = async (req,res)=>{
  res.setHeader('Cache-Control','private, no-store');
  const fail=(status,error)=>res.status(status).json({error});
  if(req.method!=='POST'||req.headers.origin!=='https://www.shubh1.me'||req.headers['content-type']!=='application/json') return fail(403,'Open the editor on www.shubh1.me.');
  const {action,kind,data,sha}=req.body||{};
  const session=req.cookies?.['__Host-owner'];
  const pending=req.cookies?.['__Host-pending'];
  try{
    if(action==='logout'){
      res.setHeader('Set-Cookie',[cookie('owner','',0),cookie('pending','',0)]);
      return res.json({ok:true});
    }
    if(!client) return fail(503,'GitHub registration is pending.');
    if(action==='start'){
      const code=await oauth('device/code',{});
      if(!code.device_code) return fail(503,'GitHub login unavailable.');
      res.setHeader('Set-Cookie',cookie('pending',code.device_code,code.expires_in));
      return res.json({code:code.user_code,interval:code.interval,expires:code.expires_in});
    }
    let token=session;
    if(action==='poll' && pending){
      const result=await oauth('oauth/access_token',{device_code:pending,grant_type:'urn:ietf:params:oauth:grant-type:device_code'});
      if(['authorization_pending','slow_down'].includes(result.error))return res.json({wait:true,slow:result.error==='slow_down'});
      token=result.access_token;
    }
    if(!token)return fail(401,'Sign in with GitHub.');
    const user=await github(token,'user');
    if(user.id!==owner)return fail(403,'Only the portfolio owner can publish.');
    if(action==='poll')res.setHeader('Set-Cookie',[cookie('owner',token,1800),cookie('pending','',0)]);
    if(['poll','read'].includes(action)){
      const file=await github(token,repo+'/contents/index.html?ref=main');
      const html=Buffer.from(file.content,'base64').toString();
      const projects=Array.from(html.matchAll(pattern),m=>({name:names[m[2]],text:plain(m[3])}));
      if(projects.length!==5)throw Error();
      return res.json({projects,sha:file.sha,...readPage(html)});
    }
    if(action!=='publish'||!files.has(kind))return fail(400,'Invalid action.');
    const path=repo+'/contents/'+files.get(kind);
    const current=await github(token,path+'?ref=main');
    let content,entry;
    if(kind==='skills'||kind==='entry'){
      if(current.sha!==sha)return fail(409,'The page changed. Reload before editing.');
      const source=Buffer.from(current.content,'base64').toString();
      if(kind==='skills')content=Buffer.from(editSkills(source,data));
      else{
        const edit=editEntry(source,data);
        entry=edit.entry;
        if(edit.uploads.length){
          const request=(endpoint,body,method)=>github(token,repo+'/'+endpoint,body,method);
          const next=await commitImages(request,sha,edit.updated,edit.uploads);
          return res.json({sha:next,entry});
        }
        content=Buffer.from(edit.updated);
      }
    }else if(kind==='projects'){
      if(current.sha!==sha)return fail(409,'The page changed. Reload before editing.');
      if(!Array.isArray(data)||data.length!==5||data.some(t=>typeof t!=='string'||!t.trim()||t.length>1200))return fail(400,'Enter 1–1200 characters per project.');
      const html=Buffer.from(current.content,'base64').toString();
      content=Buffer.from(html.replace(pattern,(_,open,id,old,close)=>open+escapeText(data[id].trim())+close));
    }else{
      if(typeof data!=='string'||data.length>4200000)return fail(400,'Select a file up to 3 MB.');
      content=Buffer.from(data,'base64');
      const valid=kind==='resume'?content.subarray(0,5).toString()==='%PDF-'&&content.subarray(-1024).includes('%%EOF'):content.subarray(0,3).toString('hex')==='ffd8ff'&&content.subarray(-2).toString('hex')==='ffd9';
      if(!valid||content.length>3145728)return fail(400,'Check the file format and size.');
    }
    if(kind==='photo')content=Buffer.from(JSON.stringify({jpeg:content.toString('base64')}));
    const saved=await github(token,path,{message:'Update portfolio '+kind,content:content.toString('base64'),sha:current.sha,branch:'main'});
    return res.json({sha:saved.content.sha,entry});
  }catch(e){
    if(e.status===400)return fail(400,e.message);
    if(e.status===401)return fail(401,'Session expired. Sign in again.');
    if(e.status===409)return fail(409,'A newer version exists. Reload and retry.');
    return fail(502,'GitHub could not complete this action. Check app access and retry.');
  }
};
