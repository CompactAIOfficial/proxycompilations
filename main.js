
javascript:(()=>{
if(window.krillionTools?.active){
 window.krillionTools.refresh();
 return;
}

const K={
 active:true,
 oldFetch:window.fetch,
 oldOpen:XMLHttpRequest.prototype.open,
 oldSend:XMLHttpRequest.prototype.send,
 prompts:[],
 tickets:{},
 answers:{},
 busy:new Set(),
 mode:"single",
 multi:false,
 generation:0,
 signature:"",
 requestQueue:[],
 processing:false,
 roundSignature:""
};

window.krillionTools=K;

// Replace with a newly generated Gemini API key.
// WARNING: A browser bookmarklet cannot keep this key secret.
const API_KEY="AQ.Ab8RN6LdbZXrO9_QEHlfDEn9PX6orirKOZitYNYKNS05O9zs-g";
const MODEL="gemini-3.5-flash-lite";

const nf=(...a)=>K.oldFetch.call(window,...a);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

const el=(tag,props={},parent)=>{
 const e=document.createElement(tag);
 Object.assign(e,props);
 if(parent)parent.appendChild(e);
 return e;
};

const box=el("div",{},document.body);

Object.assign(box.style,{
 position:"fixed",
 top:"75px",
 right:"12px",
 zIndex:999999,
 background:"#171717",
 color:"white",
 padding:"14px",
 borderRadius:"12px",
 width:"320px",
 maxHeight:"75vh",
 overflow:"auto",
 font:"13px Arial",
 boxShadow:"0 4px 20px #0008"
});

const title=el("div",{textContent:"Krillion AI"},box);
title.style.cssText="font-size:19px;font-weight:bold;margin-bottom:10px";

const status=el("div",{textContent:"Detecting game mode..."},box);
status.style.cssText="color:#aaa;margin-bottom:10px";

const tabs=el("div",{},box);
tabs.style.cssText="display:flex;gap:6px;margin-bottom:10px";

const single=el("button",{textContent:"Singleplayer"},tabs);
const multi=el("button",{textContent:"Multiplayer"},tabs);

[single,multi].forEach(b=>{
 b.style.cssText="flex:1;padding:8px;border:0;border-radius:6px;cursor:pointer";
});

const content=el("div",{},box);
const selector=el("select",{},content);

selector.style.cssText="width:100%;padding:8px;margin-bottom:8px";

const reveal=el("button",{textContent:"Get Answers"},content);

reveal.style.cssText=
"width:100%;padding:9px;border:0;border-radius:6px;background:#3478f6;color:white;font-weight:bold;cursor:pointer";

const output=el("div",{},content);
output.style.cssText="margin-top:10px;white-space:pre-wrap;overflow-wrap:anywhere";

const close=el("button",{textContent:"×"},box);

close.style.cssText=
"position:absolute;right:10px;top:8px;border:0;background:none;color:white;font-size:20px;cursor:pointer";

function setStatus(s){
 if(K.active)status.textContent=s;
}

function tab(mode){
 K.mode=mode;

 single.style.background=mode==="single"?"#3478f6":"#444";
 multi.style.background=mode==="multi"?"#3478f6":"#444";

 single.style.color="white";
 multi.style.color="white";

 selector.style.display=mode==="single"?"block":"none";
 reveal.style.display=mode==="single"?"block":"none";

 output.textContent="";

 if(mode==="multi")renderMulti();
}

single.onclick=()=>tab("single");
multi.onclick=()=>tab("multi");

function cleanup(){
 if(!K.active)return;

 K.active=false;
 K.generation++;

 K.observer?.disconnect();
 clearInterval(K.timer);
 clearTimeout(K.debounce);

 window.fetch=K.oldFetch;
 XMLHttpRequest.prototype.open=K.oldOpen;
 XMLHttpRequest.prototype.send=K.oldSend;

 box.remove();
 delete window.krillionTools;
}

close.onclick=cleanup;

function updateRound(data){
 data=data?.data??data?.result??data;

 if(!data||!Array.isArray(data.prompts)||!data.tickets)return;

 const signature=JSON.stringify({
  lap:data.lap,
  prompts:data.prompts.map(p=>p.id),
  tickets:data.tickets
 });

 if(signature===K.roundSignature)return;

 K.roundSignature=signature;

 const previous=selector.value;

 K.prompts=data.prompts;
 K.tickets=data.tickets;

 selector.innerHTML="";

 K.prompts.forEach((p,i)=>{
  el("option",{
   value:p.id,
   textContent:`${i+1}. ${p.text}`
  },selector);
 });

 if([...selector.options].some(o=>o.value===previous)){
  selector.value=previous;
 }

 output.textContent="";
 setStatus(`Singleplayer • Round ${data.lap??"?"}`);
}

async function getAnswers(id,ticket){
 const url =
  `/api/krillion/answers?prompt=encodeURIComponent(id)&ticket={encodeURIComponent(ticket)}`;

 for(let i=0;i<4;i++){
  if(!K.active)throw Error("Bookmarklet closed");

  const r=await nf(url,{
   method:"GET",
   credentials:"same-origin"
  });

  const body=await r.text();

  if(r.status===425){
   let d={};
   try{d=JSON.parse(body)}catch{}

   const wait=
    Math.min(60000,Math.max(0,Number(d.wait)||0))+250;

   setStatus(
    `Waiting ${Math.ceil(wait/1000)}s • retry ${i+1}/4`
   );

   await sleep(wait);
   continue;
  }

  if(!r.ok){
   throw Error(`HTTP ${r.status}: ${body.slice(0,500)}`);
  }

  let d;
  try{
   d=JSON.parse(body);
  }catch{
   throw Error("Invalid JSON response: "+body.slice(0,300));
  }

  return d?.data??d;
 }

 throw Error("Retry limit reached after HTTP 425");
}

function getRoundSignature(prompts,tickets){
 return JSON.stringify({
  prompts:prompts.map(p=>p.id),
  tickets
 });
}

reveal.onclick=async()=>{
 const prompts=[...K.prompts];
 const tickets={...K.tickets};

 if(!prompts.length){
  output.textContent="No prompts available yet.";
  return;
 }

 const roundSignature=getRoundSignature(prompts,tickets);

 reveal.disabled=true;

 const results=new Array(prompts.length);
 let completed=0;
 let successful=0;

 const isCurrentRound=()=>{
  return K.active&&
   getRoundSignature(K.prompts,K.tickets)===roundSignature;
 };

 const renderProgress=()=>{
  if(!isCurrentRound())return;

  output.textContent=
   `Fetching answers: completed/{prompts.length}\n\n`+
   prompts.map((p,i)=>{
    const result=results[i];

    if(!result)return `${i+1}. ${p.text}\nLoading...`;

    if(result.error)
     return `${i+1}. ${p.text}\nError: ${result.error}`;

    return `${i+1}. ${p.text}\n`+
     (result.answers.length
      ?result.answers.map(a=>`Tier ${a[0]}: ${a[1]}`).join("\n")
      :"No answers returned.");
   }).join("\n\n--------------------\n\n");
 };

 renderProgress();

 await Promise.all(prompts.map(async(p,i)=>{
  const ticket=tickets[p.id];

  if(!ticket){
   results[i]={error:"No ticket found."};
  }else{
   try{
    const d=await getAnswers(p.id,ticket);

    const answers=Array.isArray(d?.answers)?d.answers:[];
    answers.sort((a,b)=>Number(b[0])-Number(a[0]));

    results[i]={answers};
    successful++;
   }catch(e){
    results[i]={error:e.message};
   }
  }

  completed++;

  if(isCurrentRound()){
   renderProgress();
   setStatus(`Fetching answers • completed/{prompts.length}`);
  }
 }));

 if(isCurrentRound()){
  renderProgress();
  setStatus(`Loaded successful/{prompts.length} prompts`);
 }

 reveal.disabled=false;
};

async function askGemini(promptText){
 if(!API_KEY||API_KEY==="PASTE_NEW_GEMINI_API_KEY_HERE"){
  throw Error("Add your new Gemini API key first.");
 }

 const instruction=
 `You are an expert at the game Krillion.

 Your task is to provide ONE answer to this prompt.

 Your goal is to maximize the chance that the answer is rare.

 Rules:
 - Give exactly ONE answer.
 - Choose an unusual, obscure, unexpected but valid answer.
 - Avoid obvious or commonly guessed answers.
 - Be specific when appropriate.
 - Never invent facts.
 - Make sure the answer genuinely fits the prompt.
 - Do not give alternatives.
 - Do not explain your reasoning.

 Return ONLY the answer itself.

 Prompt: ${promptText}`;

 const r=await nf(
 `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
 {
  method:"POST",
  headers:{
   "Content-Type":"application/json",
   "x-goog-api-key":API_KEY
  },
  body:JSON.stringify({
   contents:[{
    parts:[{text:instruction}]
   }],
   generationConfig:{
    temperature:1,
    maxOutputTokens:60
   }
  })
 }
 );

 const d=await r.json();

 if(!r.ok){
  throw Error(d.error?.message||"Gemini API error");
 }

 const answer=d.candidates?.[0]?.content?.parts
  ?.map(p=>p.text||"").join("").trim();

 if(!answer)throw Error("Gemini returned no answer");

 return answer.replace(/^["'`]|["'`]$/g,"").trim();
}

function getMultiPrompts(){
 return [...new Set(
  [...document.querySelectorAll(".kr-prompt")]
   .filter(e=>e.getClientRects().length)
   .map(e=>(e.innerText||e.textContent||"").replace(/\s+/g," ").trim())
   .filter(Boolean)
 )];
}

function regenerateAnswer(prompt){
 if(!K.active||K.busy.has(prompt))return;

 delete K.answers[prompt];

 K.requestQueue=K.requestQueue.filter(t=>t.prompt!==prompt);

 K.requestQueue.unshift({
  prompt,
  generation:K.generation,
  force:true
 });

 renderMulti();
 processQueue();
}

function renderMulti(){
 if(K.mode!=="multi")return;

 const prompts=getMultiPrompts();
 output.replaceChildren();

 if(!prompts.length){
  output.textContent="No multiplayer prompts detected.";
  return;
 }

 prompts.forEach((p,i)=>{
  const row=el("div",{},output);
  row.style.cssText="padding:8px 0;border-bottom:1px solid #444";

  const heading=el("div",{
   textContent:`${i+1}. ${p}`
  },row);
  heading.style.cssText="font-weight:bold;margin-bottom:5px";

  const answer=K.answers[p];

  const result=el("div",{
   textContent:answer?"★ "+answer:
    K.busy.has(p)?"Generating rare answer...":"Waiting..."
  },row);

  result.style.cssText="overflow-wrap:anywhere;margin-bottom:7px";

  const regenerate=el("button",{
   textContent:K.busy.has(p)?"Generating...":"Regenerate"
  },row);

  regenerate.disabled=K.busy.has(p);
  regenerate.style.cssText=
   "padding:5px 9px;border:0;border-radius:5px;background:#444;color:white;cursor:pointer";

  regenerate.onclick=()=>regenerateAnswer(p);
 });
}

async function processQueue(){
 if(K.processing||!K.active)return;

 K.processing=true;

 try{
  while(K.requestQueue.length&&K.active){
   const task=K.requestQueue.shift();

   if(task.generation!==K.generation)continue;
   if(K.busy.has(task.prompt))continue;
   if(K.answers[task.prompt]&&!task.force)continue;

   K.busy.add(task.prompt);
   renderMulti();

   try{
    const answer=await askGemini(task.prompt);

    if(task.generation===K.generation&&K.active){
     K.answers[task.prompt]=answer;
    }
   }catch(e){
    if(task.generation===K.generation&&K.active){
     K.answers[task.prompt]="ERROR: "+e.message;
    }
   }finally{
    K.busy.delete(task.prompt);
    renderMulti();
   }
  }
 }finally{
  K.processing=false;
  if(K.requestQueue.length&&K.active)processQueue();
 }
}

function detectMulti(){
 if(!K.active)return;

 const prompts=getMultiPrompts();

 if(!prompts.length){
  if(K.multi){
   K.multi=false;
   K.generation++;
   K.signature="";
   K.answers={};
   K.busy.clear();
   K.requestQueue=[];
   setStatus("Singleplayer detected");
  }
  return;
 }

 const signature=prompts.join("\u0000");

 if(!K.multi||signature!==K.signature){
  K.multi=true;
  K.signature=signature;
  K.generation++;
  K.answers={};
  K.busy.clear();
  K.requestQueue=[];
 }

 if(K.mode==="multi"){
  setStatus(`Multiplayer detected • ${prompts.length} prompts`);
  renderMulti();
 }

 for(const prompt of prompts){
  if(!K.answers[prompt]&&!K.busy.has(prompt)&&
     !K.requestQueue.some(t=>t.prompt===prompt)){
   K.requestQueue.push({
    prompt,
    generation:K.generation
   });
  }
 }

 processQueue();
}

K.refresh=()=>{
 detectMulti();
 if(K.mode==="multi")renderMulti();
};

K.observer=new MutationObserver(()=>{
 clearTimeout(K.debounce);
 K.debounce=setTimeout(detectMulti,100);
});

K.observer.observe(document.documentElement,{
 childList:true,
 subtree:true,
 characterData:true,
 attributes:true
});

window.fetch=async function(...args){
 const res=await nf(...args);

 try{
  const url=typeof args[0]==="string"
   ?args[0]
   :args[0]?.url;

  if(url?.includes("/api/krillion/deal")){
   res.clone().json().then(updateRound).catch(()=>{});
  }
 }catch{}

 return res;
};

XMLHttpRequest.prototype.open=function(method,url,...rest){
 this.__krillionDeal=String(url).includes("/api/krillion/deal");
 return K.oldOpen.call(this,method,url,...rest);
};

XMLHttpRequest.prototype.send=function(...args){
 if(this.__krillionDeal){
  this.addEventListener("load",()=>{
   try{
    const data=this.responseType==="json"
     ?this.response
     :JSON.parse(this.responseText);

    updateRound(data);
   }catch{}
  },{once:true});
 }

 return K.oldSend.apply(this,args);
};

tab("single");
detectMulti();

K.timer=setInterval(detectMulti,1200);

setStatus("Active • Waiting for game mode...");

})();


