javascript:(()=>{
if(window.krillionTools?.active){window.krillionTools.refresh();return;}
const K={active:true,oldFetch:window.fetch,mode:"single",prompts:[],answers:{},tickets:{},busy:new Set(),multi:false};
window.krillionTools=K;
const nf=(...a)=>K.oldFetch.call(window,...a);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const GEMINI_MODEL="gemini-2.5-flash";
let API_KEY=localStorage.getItem("krillion_gemini_key")||"AQ.Ab8RN6JdsfSmoNlYM1x0A9_jhN_8HTp8Lzy4PYEWt_MT1oP5iw";
if(!API_KEY||API_KEY==="AQ.Ab8RN6JdsfSmoNlYM1x0A9_jhN_8HTp8Lzy4PYEWt_MT1oP5iw"){
API_KEY=prompt("Enter your Gemini API key:");
if(!API_KEY)return;
localStorage.setItem("krillion_gemini_key",API_KEY.trim());
API_KEY=API_KEY.trim();
}
const el=(t,p={},par)=>{let e=document.createElement(t);Object.assign(e,p);if(par)par.appendChild(e);return e};
const box=el("div",{},document.body);
Object.assign(box.style,{position:"fixed",top:"75px",right:"12px",zIndex:999999,background:"#171717",color:"white",padding:"14px",borderRadius:"12px",width:"320px",maxHeight:"75vh",overflow:"auto",font:"13px Arial",boxShadow:"0 4px 20px #0008"});
const title=el("div",{textContent:"Krillion AI"},box);
title.style.cssText="font-size:19px;font-weight:bold;margin-bottom:10px";
const status=el("div",{textContent:"Detecting game mode..."},box);
status.style.cssText="color:#aaa;margin-bottom:10px";
const tabs=el("div",{},box);
tabs.style.cssText="display:flex;gap:6px;margin-bottom:10px";
const single=el("button",{textContent:"Singleplayer"},tabs);
const multi=el("button",{textContent:"Multiplayer"},tabs);
[single,multi].forEach(b=>b.style.cssText="flex:1;padding:8px;border:0;border-radius:6px;cursor:pointer");
const content=el("div",{},box);
const selector=el("select",{},content);
selector.style.cssText="width:100%;padding:8px;margin-bottom:8px";
const reveal=el("button",{textContent:"Get Answers"},content);
reveal.style.cssText="width:100%;padding:9px;border:0;border-radius:6px;background:#3478f6;color:white;font-weight:bold;cursor:pointer";
const output=el("div",{},content);
output.style.cssText="margin-top:10px;white-space:pre-wrap;overflow-wrap:anywhere";
const close=el("button",{textContent:"×"},box);
close.style.cssText="position:absolute;right:10px;top:8px;border:0;background:none;color:white;font-size:20px;cursor:pointer";
close.onclick=()=>{
K.active=false;
window.fetch=K.oldFetch;
box.remove();
};
function setStatus(s){status.textContent=s;}
function tab(mode){
K.mode=mode;
single.style.background=mode==="single"?"#3478f6":"#444";
multi.style.background=mode==="multi"?"#3478f6":"#444";
single.style.color=multi.style.color="white";
selector.style.display=mode==="single"?"block":"none";
reveal.style.display=mode==="single"?"block":"none";
output.textContent="";
if(mode==="multi")renderMulti();
}
single.onclick=()=>tab("single");
multi.onclick=()=>tab("multi");

function updateRound(data){
data=data?.data??data?.result??data;
if(!data||!Array.isArray(data.prompts))return;
K.prompts=data.prompts;
K.tickets=data.tickets||{};
selector.innerHTML="";
K.prompts.forEach((p,i)=>el("option",{value:p.id,textContent:`${i+1}. ${p.text}`},selector));
setStatus(`Singleplayer • Round ${data.lap??"?"}`);
}
async function getAnswers(id,ticket){
for(let i=0;i<4;i++){
const r=await nf(`/api/krillion/answers?prompt=${encodeURIComponent(id)}&ticket=${encodeURIComponent(ticket)}`,{credentials:"include"});
if(r.status===425){
const d=await r.clone().json().catch(()=>({}));
await sleep(Math.min(60000,Math.max(0,Number(d.wait)||0))+250);
continue;
}
if(!r.ok)throw Error("HTTP "+r.status);
return r.json();
}
throw Error("Retry limit reached");
}
reveal.onclick=async()=>{
const id=selector.value,ticket=K.tickets[id];
if(!ticket){output.textContent="No ticket found.";return;}
reveal.disabled=true;
try{
const d=await getAnswers(id,ticket);
output.textContent=(d.answers||[]).sort((a,b)=>b[0]-a[0]).map(a=>`Tier ${a[0]}: ${a[1]}`).join("\n");
}catch(e){output.textContent=e.message;}
finally{reveal.disabled=false;}
};

async function askGemini(promptText){
const instruction=`You are an expert at the game Krillion. The goal is to give ONE valid answer that is likely to be rare because most players would not think of it. Interpret the prompt carefully. Choose an answer that genuinely fits, but is unusually specific, obscure, or unexpected. Do not invent facts or give nonsense. Return ONLY the answer itself. No explanation, no alternatives, no quotation marks. Prompt: ${promptText}`;
const r=await nf(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,{
method:"POST",
headers:{"Content-Type":"application/json","x-goog-api-key":API_KEY},
body:JSON.stringify({
contents:[{parts:[{text:instruction}]}],
generationConfig:{temperature:0.9,maxOutputTokens:60}
})
});
const d=await r.json();
if(!r.ok)throw Error(d.error?.message||"Gemini API error");
const answer=d.candidates?.[0]?.content?.parts?.map(p=>p.text||"").join("").trim();
if(!answer)throw Error("Gemini returned no answer");
return answer.replace(/^["'`]|["'`]$/g,"").trim();
}

function getMultiPrompts(){
return [...document.querySelectorAll(".kr-prompt")]
.filter(e=>e.getClientRects().length)
.map(e=>e.innerText?.trim()||e.textContent?.trim())
.filter(Boolean);
}
async function generateMulti(prompts){
for(const p of prompts){
if(K.answers[p]||K.busy.has(p))continue;
K.busy.add(p);
renderMulti();
try{
K.answers[p]=await askGemini(p);
}catch(e){
K.answers[p]="ERROR: "+e.message;
}
K.busy.delete(p);
renderMulti();
}
}
function renderMulti(){
if(K.mode!=="multi")return;
const prompts=getMultiPrompts();
output.textContent=prompts.map((p,i)=>
`${i+1}. ${p}\n${K.answers[p]?"★ "+K.answers[p]:K.busy.has(p)?"Generating rare answer...":"Waiting..."}`
).join("\n\n")||"No multiplayer prompts detected.";
}
let lastSignature="";
function detectMulti(){
const prompts=getMultiPrompts();
if(!prompts.length){
if(K.multi){K.multi=false;tab("single");setStatus("Singleplayer detected");}
return;
}
K.multi=true;
if(K.mode!=="multi")tab("multi");
setStatus(`Multiplayer detected • ${prompts.length} prompts`);
const sig=prompts.join("|");
if(sig!==lastSignature){
lastSignature=sig;
generateMulti(prompts);
}
renderMulti();
}
K.refresh=()=>{lastSignature="";detectMulti();};
const observer=new MutationObserver(()=>detectMulti());
observer.observe(document.documentElement,{childList:true,subtree:true,characterData:true,attributes:true});
window.fetch=async function(...args){
const res=await nf(...args);
try{
const url=typeof args[0]==="string"?args[0]:args[0]?.url;
if(url?.includes("/api/krillion/deal"))res.clone().json().then(updateRound).catch(()=>{});
}catch{}
return res;
};
const oldOpen=XMLHttpRequest.prototype.open;
const oldSend=XMLHttpRequest.prototype.send;
XMLHttpRequest.prototype.open=function(method,url,...rest){
this.__krillionDeal=String(url).includes("/api/krillion/deal");
return oldOpen.call(this,method,url,...rest);
};
XMLHttpRequest.prototype.send=function(...args){
if(this.__krillionDeal)this.addEventListener("load",()=>{try{updateRound(JSON.parse(this.responseText));}catch{}});
return oldSend.apply(this,args);
};
tab("single");
detectMulti();
setInterval(detectMulti,1200);
setStatus("Active • Waiting for game mode...");
})();
