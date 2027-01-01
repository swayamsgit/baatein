'use strict'
document.querySelectorAll('[data-i]').forEach(i=>i.innerHTML=icon(i.dataset.i))
// ---- Baatein API bridge: the design's UI, Sarvam's models underneath ----
const BCP={en:'en-IN',or:'od-IN',hi:'hi-IN',bn:'bn-IN',ta:'ta-IN',te:'te-IN',mr:'mr-IN',kn:'kn-IN',ml:'ml-IN',gu:'gu-IN',pa:'pa-IN'}
const bcp=c=>BCP[c]||'en-IN'
let voiceIds=null
const V=()=>voiceIds||(voiceIds=pref('voiceIds',{})||{})
async function toWav16(blob){
 const arr=await blob.arrayBuffer()
 const ctx=new (window.AudioContext||window.webkitAudioContext)()
 const dec=await ctx.decodeAudioData(arr.slice(0))
 const src=dec.getChannelData(0),rate=16000,ratio=dec.sampleRate/rate,len=Math.floor(src.length/ratio)
 const out=new Float32Array(len)
 for(let i=0;i<len;i++)out[i]=src[Math.floor(i*ratio)]
 const buf=new ArrayBuffer(44+len*2),v=new DataView(buf)
 const w=(o,s)=>{for(let i=0;i<s.length;i++)v.setUint8(o+i,s.charCodeAt(i))}
 w(0,'RIFF');v.setUint32(4,36+len*2,true);w(8,'WAVE');w(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true)
 v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);w(36,'data');v.setUint32(40,len*2,true)
 let o=44
 for(let i=0;i<len;i++){const s=Math.max(-1,Math.min(1,out[i]));v.setInt16(o,s<0?s*0x8000:s*0x7fff,true);o+=2}
 ctx.close()
 return new Blob([buf],{type:'audio/wav'})
}
const b64Blob=(b64,type='audio/wav')=>{const bin=atob(b64),u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);return new Blob([u],{type})}
/** Sarvam hands a long line back in pieces. Join them into one WAV so it plays whole. */
async function joinWav(parts){
 const list=(parts||[]).filter(Boolean)
 if(!list.length)return null
 if(list.length===1)return b64Blob(list[0])
 const datas=[];let fmt=null,total=0
 for(const b64 of list){
  const buf=await b64Blob(b64).arrayBuffer()
  if(buf.byteLength<44)continue
  const v=new DataView(buf)
  let o=12,info=null,at=-1,len=0
  while(o+8<=buf.byteLength){
   const id=String.fromCharCode(v.getUint8(o),v.getUint8(o+1),v.getUint8(o+2),v.getUint8(o+3))
   const size=v.getUint32(o+4,true)
   if(id==='fmt '&&!info)info=new Uint8Array(buf,o+8,Math.min(size,buf.byteLength-o-8))
   if(id==='data'){at=o+8;len=Math.min(size,buf.byteLength-o-8);break}
   o+=8+size+(size%2)
  }
  if(at<0)continue
  if(!fmt&&info)fmt=info
  datas.push(new Uint8Array(buf,at,len));total+=len
 }
 if(!datas.length)return b64Blob(list[0])
 const fmtLen=fmt?fmt.byteLength:16,head=12+8+fmtLen+8
 const out=new Uint8Array(head+total),v=new DataView(out.buffer)
 const w=(o,t)=>{for(let i=0;i<t.length;i++)out[o+i]=t.charCodeAt(i)}
 w(0,'RIFF');v.setUint32(4,head+total-8,true);w(8,'WAVE')
 w(12,'fmt ');v.setUint32(16,fmtLen,true)
 if(fmt)out.set(fmt,20)
 else{v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,22050,true);v.setUint32(28,44100,true);v.setUint16(32,2,true);v.setUint16(34,16,true)}
 const at2=20+fmtLen
 w(at2,'data');v.setUint32(at2+4,total,true)
 let put=at2+8
 for(const d of datas){out.set(d,put);put+=d.length}
 return new Blob([out],{type:'audio/wav'})
}
async function apiVoice(clip,i){
 const wav=await toWav16(clip)
 const fd=new FormData();fd.append('file',wav,'clip.wav');fd.append('name',(people[i].name||'voice')+'-baatein');fd.append('language',bcp(lang(i)))
 const res=await fetch('/api/voice',{method:'POST',body:fd});const data=await res.json()
 if(!res.ok)throw new Error(data.error||'could not build the voice')
 V()[i]=data.voiceId;store('voiceIds',V());return data.voiceId
}
async function apiNote(i,{blob,text}){
 const other=1-i
 let res
 if(blob){
  const wav=await toWav16(blob)
  const fd=new FormData();fd.append('file',wav,'note.wav')
  fd.append('fromLang','auto');fd.append('toLang',bcp(lang(other)))
  if(V()[i])fd.append('voiceId',V()[i])
  fd.append('who',i)
  res=await fetch('/api/note',{method:'POST',body:fd})
 }else{
  res=await fetch('/api/note-text',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({text:text||'',fromLang:bcp(lang(i)),toLang:bcp(lang(other)),voiceId:V()[i]||'',who:i})})
 }
 const data=await res.json()
 if(!res.ok)throw new Error(data.error||'could not carry the note')
 const audio=data.audio&&data.audio.length?await joinWav(data.audio):null
 return {original:data.original,translated:data.translated,audio,heard:data.detected||''}
}

const html=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const pref=(key,d)=>{try{return JSON.parse(localStorage.getItem('baatein.'+key))??d}catch{return d}}
const store=(key,v)=>{try{localStorage.setItem('baatein.'+key,JSON.stringify(v))}catch{}}
let people=pref('people',[{name:'Ma',lang:'or',place:'Bhubaneswar'},{name:'You',lang:'en',place:'Bengaluru'}])
const place=i=>people[i]?.place||(i?'Bengaluru':'Bhubaneswar')
const who=i=>html(people[i].name),lang=i=>people[i].lang,L=c=>(allLangs[c]||langs[c])[0]
const time=sec=>String(Math.floor(sec/60)).padStart(2,'0')+':'+String(Math.floor(sec%60)).padStart(2,'0')
const stamp=()=>new Date().toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'})
const sample=(k,i,tm)=>({i,tm,k,a:lang(i),b:lang(1-i),original:phrase(k,lang(i))||phrases[k][0],translated:phrase(k,lang(1-i))||phrases[k][0],via:!phrase(k,lang(i))||!phrase(k,lang(1-i))})
const seeds=()=>[sample(0,0,'8:42 AM'),sample(1,1,'8:44 AM')]
const stockAudio=new Map(),digestCache=new Map()
let thread=pref('thread',null)??seeds(),speaker=pref('speaker',1),page,toastTimer,recording,live,listenId=0,clips=new Map(),samples=[],liveLines=[],turn=0
const persist=()=>{store('thread',thread);store('speaker',speaker)}
const saveBlob=(action,id,blob)=>new Promise((resolve,reject)=>{
 const db=indexedDB.open('baateinThread',1)
 db.onupgradeneeded=()=>db.result.createObjectStore('clips')
 db.onerror=reject
 db.onsuccess=()=>{
  const tx=db.result.transaction('clips',action==='get'?'readonly':'readwrite')
  const s=tx.objectStore('clips')
  const r=action==='put'?s.put(blob,id):action==='get'?s.get(id):s.clear()
  tx.oncomplete=()=>{db.result.close();resolve(r.result)};tx.onabort=reject
 }
})
async function getClip(id){if(!id)return;return clips.get(id)||await saveBlob('get',id).catch(()=>null)}
const TOUCH=matchMedia('(pointer:coarse)').matches
const human=err=>{const m=String(err&&err.message||err||'');return /failed to fetch|networkerror|load failed|network request|fetch/i.test(m)?'Could not reach Sarvam just now. Check your connection and try again.':(m||'Something went wrong. Try again.')}

function toast(msg){$('toast').textContent=msg;$('toast').classList.add('open');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('open'),3500)}
let onDismiss
function modal(title,body,cleanup){
 endPlayback();$('title').textContent=title;$('detail').innerHTML=body;onDismiss=cleanup
 if(!$('dialog').open)$('dialog').showModal()
}
function closeDialog(){if($('dialog').open){$('dialog').close();onDismiss?.();onDismiss=null;$('detail').replaceChildren()}}
$('close').onclick=closeDialog
$('dialog').oncancel=e=>{e.preventDefault();closeDialog()}
const arrow=ico('down')
function mascot(i){
 return `<svg class="face" viewBox="-26 -26 52 52" aria-hidden="true" stroke="#28231c" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round">
 ${i?'<path fill="#ffb632" d="M0-25 5-17 13-21 14-12 23-12 19-4 25 2 17 6 20 15 11 14 9 23 2 18 -5 25 -9 16 -18 18 -17 9 -25 5 -19-2 -24-10 -14-11 -13-21 -5-17Z"/><path fill="#28231c" d="M-13-5H13V-3H11C10 6 2 5 1-3H-1C-2 5-11 5-11-3H-13Z"/><path d="M-5 6Q0 12 5 6"/>':'<path fill="#fffdf4" d="M-6-15C-6-28 7-28 7-15C17-24 24-13 15-7C29-7 27 7 15 6C24 15 14 24 7 15C7 28-7 28-7 15C-15 24-24 14-15 7C-28 7-28-7-15-7C-24-14-14-24-6-15Z"/><circle r="13" fill="#ffbf31"/><path d="M-6-2q2-4 4 0m4 0q2-4 4 0M-5 3q5 8 10 0"/>'}
 </svg>`
}
function tape(i,name,sz=0){
 const s=$('cassette').firstElementChild.cloneNode(true)
 s.querySelector('#from').textContent=name
 const label=s.querySelector('#from'),len=Array.from(name).length
 label.setAttribute('font-family','Pen, Odia, Devanagari, Bengali, Tamil, Telugu, Kannada, Malayalam, Gujarati, Gurmukhi, sans-serif')
 if(len>7){label.setAttribute('textLength',180);label.setAttribute('lengthAdjust','spacingAndGlyphs')}
 label.setAttribute('font-size',Math.min(49,230/Math.max(4,len)*1.6))
 s.querySelector('#side').textContent=i?'B':'A'
 s.querySelector('#stamp').textContent=sz?'':'BAATEIN'
 s.querySelector('#tapeDate').textContent=L(lang(i)).toUpperCase()
 s.querySelector('#doodle').setAttribute('transform','translate('+(Math.min(307,138+len*24)-274)+' 0)')
 // Give each cassette its own print color and self-contained set of gradient references.
 const prefix='t'+Math.random().toString(36).slice(2)+'-'
 s.querySelectorAll('[id]').forEach(el=>el.id=prefix+el.id)
 let svg=s.outerHTML.replaceAll('url(#','url(#'+prefix)
 if(i){
  const palette={'ff7a42':'78cbc0','ff5424':'54b3a7','fc481d':'3aa499','f44419':'309a90','ea3711':'24847b','ffbd75':'afede0','eb4912':'33897e','d3320b':'22675e','a01e08':'195048','86230e':'17433b','b92d0b':'245a55','f84512':'27877a','992708':'13594f','ff8759':'78dbca','ff8858':'aae7dc','e63c13':'298173','aa320d':'17443f','ff9460':'83d7c9','92280e':'175448','fa5c2b':'49b3a3','f5491a':'329989','dc2c09':'277c6e','aa280b':'154f46','ff9969':'81cfbf','a52406':'105047','ff9862':'89c9bb','9f2507':'22675c','641d0b':'0c352e','ffb125':'e5b658','ff771b':'48afa4','f74017':'197579'}
  svg=svg.replace(/#([a-f0-9]{6})/g,(v,c)=>palette[c]?'#'+palette[c]:v)
 }
 return '<span class="tape" aria-hidden="true">'+svg+'</span>'
}
function wave(n=26,seed=0){
 return '<span aria-hidden="true" class="wave">'+around(n,k=>'<b style="--bar:'+Math.round(3+Math.abs(Math.cos((k+seed)*.28)*Math.sin((k+seed+1)*2.1))*19)+'px;--delay:-'+((k*17)%63)/100+'s"></b>')+'</span>'
}
function wings(){
 return [0,1].map(i=>`<div class="wing side${i}"><svg class="line" viewBox="0 0 340 250" preserveAspectRatio="none" aria-hidden="true"><path d="${i?'M92 69 C56 145 112 196 196 232 C188 210 133 168 163 145 C180 131 202 148 203 169 C217 132 257 136 254 166 C250 195 207 222 196 232 Q267 244 360 149':'M-8 149 C60 206 113 96 65 86 C17 76 54 210 164 191 Q229 179 264 82'}"/></svg><button class="paperTape" data-side="${i}" aria-label="Play latest note from ${who(i)}">${tape(i,people[i].name)}</button></div>`).join('')
}
const heart='<svg width="73" height="20" viewBox="0 0 86 22" aria-hidden="true"><path d="M1 12Q18 5 31 11M55 11Q70 18 85 10" stroke="#6a6058" stroke-width="1.5" stroke-dasharray="3 4" fill="none"/><path d="M43 18C40 14 32 10 36 5C38 2 42 4 43 7C46 1 52 3 51 8Q50 12 43 18" fill="#e84424"/></svg>'
function heading(){return `<h1>${who(0)} <em>&amp;</em> ${who(1)}</h1><div class="pair">${L(lang(0))} ${heart} ${L(lang(1))}</div><div class="places">${place(0)} ${heart} ${place(1)}</div>`}
function chips(selected,id='chips'){
 return `<div class="chips" id="${id}" role="group" aria-label="Who speaks next?">${[1,0].map(i=>`<button data-speaker="${i}" aria-pressed="${selected===i}">${mascot(i)}${who(i)}</button>`).join('')}</div>`
}
const labelSpeaker=i=>i?'You':'Ma'
function bubble(n,j,original=false){
 const text=original?n.original:n.translated,code=original?n.a:n.b
 return `<article class="bubble side${n.i}" data-msg="${j}">
 <div class="meta">${mascot(n.i)}<strong>${who(n.i)}</strong><time>${html(n.tm)}</time><small>${L(code)}</small></div>
 <p lang="${code}"${String(text||'').length>240?' class="long"':''}>${html(text)}</p>
 ${String(text||'').length>240?`<button class="more" aria-label="Show the whole note">${ico('doc')}Show all</button>`:''}
 <div class="bubbleControls"><button class="hear" aria-label="Hear it, note ${j+1}"><span>${ico('play')}Hear it</span>${wave(22,2*j+1)}</button>
 ${n.a===n.b?'':`<button class="swap">${ico('translate')}Read in ${L(original?n.b:n.a)}</button>`}</div>
 <button class="copy" aria-label="Copy both languages, note ${j+1}">${ico('doc')}Copy both languages</button></article>`
}
/* There are no accounts yet, so the way a note reaches the other person today
   is a paste into whatever they already use. Give them both sides, labelled. */
async function copyText(both){
 try{
  await navigator.clipboard.writeText(both)
  toast('Copied both languages. Paste it wherever they will read it.')
 }catch{
  const ta=document.createElement('textarea');ta.value=both;document.body.appendChild(ta);ta.select()
  try{document.execCommand('copy');toast('Copied both languages. Paste it wherever they will read it.')}catch{toast('Could not copy here. Long-press the text to select it.')}
  ta.remove()
 }
}
async function copyNote(j){
 const n=thread[j];if(!n)return
 return copyText(who(n.i)+' ('+L(n.a)+'): '+n.original+'\n\n'+who(1-n.i)+' reads it in '+L(n.b)+': '+n.translated)
}
function showMessages(){
 $('messages').innerHTML=thread.length?thread.map((n,j)=>bubble(n,j)).join(''):`<div class="blank">${mascot(0)}${mascot(1)}<h2>Who goes first?</h2><p>Pick a speaker below to leave the first note.</p><button class="outline" id="examples">Load sample notes</button></div>`
 if($('examples'))$('examples').onclick=()=>{thread=seeds();persist();notesView()}
 $('messages').scrollTop=$('messages').scrollHeight
}
function bottomCard(){
 return `<section class="ticket"><div class="ticketArt">${tape(thread.at(-1)?.i||0,'Us',1)}</div><div><h2>The whole thread</h2><p>${thread.length} ${thread.length===1?'message':'messages'} · ${L(lang(0))} &amp; ${L(lang(1))}</p></div><div class="ticketActions"><button id="gather" class="ink" ${thread.length?'':'disabled'}>${ico('tape')}Gather it</button><button class="download" ${thread.length?'':'disabled'}>${ico('download')}Download transcript</button></div></section>`
}
function notesView(){
 $('main').innerHTML=`<section class="conversation">${heading()}${wings()}
 <div id="messages" aria-label="Voice notes" tabindex="0"></div>
 <section class="composer">${chips(speaker)}
 <div class="console"><div class="level">${wave(19)}${wave(19,5)}</div>
 <button class="record" id="record" aria-label="Record voice note" title="Record voice note">${ico('mic')}</button></div>
 <div class="hint"><time id="timer">00:00</time><span id="hint" role="status"></span><button type="button" class="slowBtn" id="slow" aria-pressed="false" title="Play notes a little slower">Slower</button></div>
 <p id="voiceNote" class="voiceNote" hidden>Notes play in a stock voice until you record your own. <a href="#setup">Record 12 seconds</a> and every note after this is in your voice.</p>
 <details id="type"><summary>${ico('keys')}or type it instead ${arrow}</summary>
 <form id="typeForm"><div class="entry"><textarea id="draft" aria-label="Type a note" maxlength="600" rows="2" required></textarea><button class="ink">Add note</button></div>
 <div id="suggest"></div></form></details>
 </section>${bottomCard()}</section>`
 showMessages()
 /* An older listener often needs the note a touch slower; the voice keeps its pitch. */
 const slowBtn=$('slow')
 const paintSlow=()=>{const on=!!pref('slow',false);if(!slowBtn)return;slowBtn.setAttribute('aria-pressed',on);slowBtn.textContent=on?'Slower on':'Slower'}
 if(slowBtn)slowBtn.onclick=()=>{const on=!pref('slow',false);store('slow',on);paintSlow();toast(on?'Notes play a little slower now.':'Notes play at normal speed.')}
 paintSlow()
 function setSpeaker(i){
  if(recording)return
  speaker=i;store('speaker',i)
  document.querySelectorAll('[data-speaker]').forEach(e=>e.setAttribute('aria-pressed',e.dataset.speaker==i))
  $('hint').textContent=TOUCH?'Tap to record in '+L(lang(i)):'Click to record in '+L(lang(i))
  $('draft').placeholder='Write in '+L(lang(i))+' for '+people[1-i].name+'…'
  $('suggest').innerHTML=[3,4,5].map(k=>`<button type="button" data-k="${k}">${phrase(k,lang(i))}</button>`).join('')
  if($('voiceNote'))$('voiceNote').hidden=!!V()[i]
 }
 setSpeaker(speaker)
 $('chips').onclick=e=>{let btn=e.target.closest('button');if(btn)setSpeaker(Number(btn.dataset.speaker))}
 $('messages').onclick=e=>{
  const box=e.target.closest('article');if(!box)return
  const j=+box.dataset.msg,n=thread[j],orig=box.dataset.orig==='yes'
  if(e.target.closest('.swap')){
   endPlayback()
   box.innerHTML=new DOMParser().parseFromString(bubble(n,j,!orig),'text/html').querySelector('article').innerHTML
   box.dataset.orig=orig?'no':'yes';box.classList.remove('pop');void box.offsetWidth;box.classList.add('pop')
   box.querySelector('.swap').focus({preventScroll:true})
  }
  if(e.target.closest('.hear'))speakOne(j,box,orig)
  if(e.target.closest('.copy'))copyNote(j)
  if(e.target.closest('.more')){
   const para=box.querySelector('p');para.classList.toggle('open')
   e.target.closest('.more').textContent=para.classList.contains('open')?'Show less':'Show all'
  }
 }
 document.querySelectorAll('[data-side]').forEach(b=>b.onclick=()=>{
  const j=thread.findLastIndex(n=>n.i===+b.dataset.side)
  if(j<0)return toast('No note from this speaker yet.')
  const box=document.querySelector('[data-msg="'+j+'"]')
  box.scrollIntoView({block:'nearest',behavior:'smooth'});speakOne(j,box,box.dataset.orig==='yes')
 })
 $('suggest').onclick=e=>{if(e.target.dataset.k){$('draft').value=e.target.textContent;$('draft').focus()}}
 $('typeForm').onsubmit=async e=>{
  e.preventDefault();const txt=$('draft').value.trim()
  if(!txt||recording)return
  const i=speaker,form=e.target
  form.querySelector('button').disabled=true
  try{
   const out=await apiNote(i,{text:txt})
   if(!form.isConnected)return
   form.querySelector('button').disabled=false
   addMessage(i,out.original,out.translated,out.audio,out.heard)
  }catch(err){
   form.querySelector('button').disabled=false
   toast(human(err))
  }
 }
 $('record').onclick=()=>recording?finishRecording():beginRecording('note',speaker)
 $('gather').onclick=()=>{location.hash='whole'}
 document.querySelector('.download').onclick=download
}
/* Sarvam spells Odia od-IN; the app says or. A note is labelled in the language it
   was actually spoken in, not the one the speaker had chosen. */
const appCode=c=>{const k=String(c||'');if(!k)return '';if(k==='od-IN')return 'or';const short=k.split('-')[0];return (allLangs[short]||langs[short])?short:''}
function addMessage(i,original,translated,blob,heard){
 const item={i,tm:stamp(),original,translated,a:appCode(heard)||lang(i),b:lang(1-i)}
 if(blob){item.id=crypto.randomUUID();clips.set(item.id,blob);saveBlob('put',item.id,blob).catch(()=>toast('Audio is available until you leave this page.'))}
 thread.push(item);speaker=1-i;persist();closeDialog();endPlayback();notesView()
 $('messages').lastElementChild.classList.add('pop')
 $('messages').lastElementChild.scrollIntoView({block:'nearest',behavior:'smooth'})
}
/** A dropped connection should not cost a recording: try once more, quietly. */
async function sendClip(i,clip){
 try{return await apiNote(i,{blob:clip})}
 catch(err){
  const soft=/network|fetch|load failed|timeout|502|503|504/i.test(String(err&&err.message||''))
  if(!soft)throw err
  $('hint').textContent='The connection dropped. Trying once more…'
  await new Promise(r=>setTimeout(r,900))
  return apiNote(i,{blob:clip})
 }
}
async function retryClip(i,clip){
 $('hint').textContent='Sending your note again…'
 try{
  const out=await sendClip(i,clip)
  addMessage(i,out.original,out.translated,out.audio,out.heard)
  $('hint').textContent='Heard in '+L(lang(1-i))+', in '+who(i)+"'s own voice."
 }catch(err){
  $('hint').textContent=human(err)+' Your recording is still here: press the mic to try again.'
 }
}
function review(i,txt,blob,retry){
 const a=lang(i),b=lang(1-i),url=blob?URL.createObjectURL(blob):null
 modal(blob?'Your recording':'Add a translation',`
 ${url?'<audio controls src="'+url+'"></audio>':''}
 <form id="review">
 <label>${L(a)} · ${who(i)}<textarea id="source" maxlength="600" required placeholder="Type what you said">${html(txt)}</textarea></label>
 <label ${a===b?'hidden':''}>${L(b)} · ${who(1-i)}<textarea id="target" maxlength="600" placeholder="Add the translation here"></textarea></label>
 <p id="reason">${a===b?'Review your words before adding them.':'Sarvam carries it across and speaks it in the other person\'s language. Check the words before you add them.'}</p>
 <div class="actions"><button type="button" class="outline" id="discard">Cancel</button>${retry?'<button type="button" class="outline" id="retry">Send it again</button>':''}<button class="ink">Add note</button></div></form>`,()=>{if(url)URL.revokeObjectURL(url)})
 const src=$('source'),target=$('target')
 let last=''
 async function update(){
  const t=src.value.trim()
  const tr=t?await translate(t,a,b):''
  if(src.value.trim()===t&&(!target.value||target.value===last)){target.value=tr;last=tr}
 }
 update();src.oninput=update
 $('discard').onclick=closeDialog
 if(retry){const b=$('retry');if(b)b.onclick=()=>{closeDialog();retry()}}
 $('review').onsubmit=async e=>{e.preventDefault();const form=e.target,t=src.value.trim(),tr=a===b?t:target.value.trim()||await translate(t,a,b);if(!form.isConnected)return
 if(!t){src.focus();return}if(!tr){$('reason').textContent='Add the '+L(b)+' version to complete both sides of the note.';target.focus();return}
 addMessage(i,t,tr,blob)}
}
let player=null
const synth=window.speechSynthesis
synth?.getVoices()
function endPlayback(){
 listenId++
 if(!player)return
 const p=player;player=null
 if(p.caption)p.caption.textContent=p.text
 if(p.utter)synth?.cancel()
 if(p.audio){p.audio.pause();URL.revokeObjectURL(p.audio.src)}
 clearTimeout(p.timer);clearInterval(p.tick)
 if(p.btn?.isConnected)p.btn.innerHTML=p.before
 document.querySelectorAll('.playing,.reading').forEach(el=>el.classList.remove('playing','reading'))
}
function startPlayback(btn,i){
 if(recording)return null
 const stop=player?.btn===btn
 endPlayback();if(stop)return null
 const p=player={btn,before:btn.innerHTML,id:listenId}
 document.querySelector('.wing.side'+i)?.classList.add('playing')
 btn.classList.add('playing')
 return p
}
function speak(text,code,i,p,done,caption){
 if(player!==p)return
 const all=synth?.getVoices().filter(v=>v.lang.split(/[-_]/)[0]===code)||[]
 const voices=all.filter(v=>/-IN$/i.test(v.lang));if(!voices.length)voices.push(...all)
 let finished=false
 function complete(){if(finished||player!==p)return;finished=true;clearTimeout(p.timer);clearInterval(p.tick);done()}
 function silent(){
  if(player!==p||finished||p.silent)return
  p.silent=true
  toast('No '+L(code)+' voice available. Showing timed text.')
  const start=Date.now(),duration=Math.max(2100,text.split(/\s+/).length*460)
  if(caption){
   p.caption=caption;p.text=text
   const words=text.split(/\s+/)
   const highlight=()=>{const split=Math.ceil(words.length*(Date.now()-start)/duration);caption.innerHTML='<mark>'+html(words.slice(0,split).join(' '))+'</mark> '+html(words.slice(split).join(' '))}
   p.tick=setInterval(highlight,85);highlight()
  }
  p.timer=setTimeout(()=>{if(caption)caption.textContent=text;complete()},duration)
 }
 p.silent=false
 if(!synth||!window.SpeechSynthesisUtterance||(!voices.length&&(code!=='en'||synth.getVoices().length)))return silent()
 const u=p.utter=new SpeechSynthesisUtterance(text)
 if(voices.length)u.voice=voices[i%voices.length]
 u.lang=u.voice?.lang||code+'-IN';u.pitch=i?.94:1.04;u.rate=i?1:.9
 u.onend=()=>{if(!p.silent)complete()};u.onerror=silent
 try{synth.speak(u);setTimeout(()=>{if(player===p&&p.utter===u&&!finished&&!synth.speaking&&!p.silent)silent()},1400)}catch{silent()}
}
/** Sample notes have no recording: ask Sarvam for a stock voice, one per person. */
async function stockClip(text,code,whoIdx){
 const key=code+'|'+whoIdx+'|'+text.slice(0,48)
 if(stockAudio.has(key))return stockAudio.get(key)
 const job=fetch('/api/note-text',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({text,fromLang:code,toLang:code,voiceId:'',who:whoIdx})})
  .then(r=>r.ok?r.json():null).then(d=>d&&d.audio&&d.audio.length?b64Blob(d.audio[0]):null).catch(()=>null)
 stockAudio.set(key,job)
 const blob=await job
 if(!blob)stockAudio.delete(key)
 return blob
}
async function speakOne(j,box,orig){
 const n=thread[j],btn=box.querySelector('.hear'),p=startPlayback(btn,n.i)
 if(!p)return
 btn.querySelector('span').innerHTML=ico('stop')+'Stop'
 const code=orig?n.a:n.b,text=orig?n.original:n.translated
 /* What is heard has to be what is on screen: the saved clip is the other
    language's version, so it only plays when that is the side being shown. */
 let blob=(n.a===n.b||!orig)?await getClip(n.id):null
 if(!blob)blob=await stockClip(text,code,n.i)
 if(player!==p)return
 if(blob){
  const audio=p.audio=new Audio(URL.createObjectURL(blob))
  audio.playbackRate=pref('slow',false)?0.8:1
  audio.onended=()=>{if(player===p)endPlayback()}
  try{await audio.play();return}catch{}
 }
 speak(text,code,n.i,p,endPlayback,box.querySelector('p'))
}
function setupView(){
 $('main').innerHTML=`<section class="welcome">
 <div class="word"><span lang="hi">बातें</span><h1><img alt="" src="mark.svg">Baatein</h1></div>
 <p class="tagline">Say it in your language. They hear it in theirs. In your own voice.</p>
 <div class="heroDemo" id="heroDemo">
  <div class="hdLine"><span class="hdWho">Ma · Odia</span><p lang="or">ଧନ, ତୁ ଖାଇଲୁଣି? ଆଜି ସକାଳେ ତୋ ପସନ୍ଦର ପିଠା କରିଛି।</p></div>
  <div class="hdLine you"><span class="hdWho">You · English</span><p>Did you eat, dear? I made your favourite pitha this morning.</p></div>
  <p class="hdCaption">One note, two languages. Ma said it in Odia; you read and hear it in English, and she gets yours in Odia.</p>
  <button type="button" class="hdPlay" id="heroPlay">${ico('play')}Hear the same note both ways</button>
 </div>
 <form id="setupForm"><div class="cards">${[1,0].map(i=>`
 <section class="person side${i}">
 <div class="personHead">${mascot(i)}<h2>${labelSpeaker(i)}</h2>${tape(i,labelSpeaker(i),1)}</div>
 <div class="fields"><label>Name<input id="name${i}" maxlength="16" value="${who(i)}" placeholder="${labelSpeaker(i)}" autocomplete="off"></label>
 <label>Place<input id="place${i}" maxlength="24" value="${place(i)}" placeholder="City" autocomplete="off"></label>
 <label>Language<span class="select"><select id="lang${i}">${pickCodes.map(k=>'<option value="'+k+'" '+(lang(i)===k?'selected':'')+'>'+L(k)+(VOICE.has(k)?'':' · text only')+'</option>').join('')}</select>${arrow}</span></label></div>
 <div class="consent"><strong>Read aloud to give your consent</strong><p id="consent${i}" lang="${lang(i)}">${langs[lang(i)][1]}</p></div>
 <button class="enroll outline" type="button" id="enroll${i}">${ico('mic')}Record 12 seconds</button>
 <div class="status" role="status" id="status${i}">Optional · Use a stock voice</div>
 </section>`).join('')}</div>
 <button class="primary" id="open">Open the thread</button>
 <p class="footnote">Skip recording to use a stock voice. Twelve seconds of your voice is enough to build a clone, and the sample stays in this tab.</p></form></section>`
 for(const i of [0,1]){
  $('lang'+i).onchange=e=>{
   const code=e.target.value
   $('consent'+i).lang=code;$('consent'+i).textContent=(allLangs[code]||langs[code])[1];samples[i]=null;status(i,'Optional · Use a stock voice')
   const tapeNode=$('enroll'+i).closest('.person').querySelector('[id$="tapeDate"]');if(tapeNode)tapeNode.textContent=L(code).toUpperCase()
  }
  $('name'+i).oninput=()=>{samples[i]=null;status(i,'Optional · Use a stock voice')}
  $('enroll'+i).onclick=()=>recording?cancelRecording():beginRecording('setup',i)
  /* A voice saved on this device should still say so after a reload. */
  if(V()[i]){status(i,'Voice ready · saved on this device',true);$('enroll'+i).innerHTML=ico('mic')+'Record again'}
  if(samples[i])ready(i)
 }
 $('heroPlay').onclick=async()=>{
  const btn=$('heroPlay'),say=async(text,code)=>{
   const r=await fetch('/api/say',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({text,lang:code,who:code==='od-IN'?1:0})})
   const d=await r.json();if(!d.audio||!d.audio.length)throw new Error('no audio')
   const url=URL.createObjectURL(b64Blob(d.audio[0]))
   await new Promise(res=>{const a=new Audio(url);a.onended=res;a.onerror=res;a.play().catch(res)})
  }
  btn.disabled=true;const was=btn.innerHTML;btn.innerHTML='Playing…'
  try{await say('ଧନ, ତୁ ଖାଇଲୁଣି? ଆଜି ସକାଳେ ତୋ ପସନ୍ଦର ପିଠା କରିଛି।','od-IN');await say('Did you eat, dear? I made your favourite pitha this morning.','en-IN')}
  catch(e){toast('That did not play. Try once more.')}
  btn.disabled=false;btn.innerHTML=was
 }
 $('setupForm').onsubmit=e=>{
  e.preventDefault();if(recording)return
  const updated=people.map((_,i)=>({name:$('name'+i).value.trim()||labelSpeaker(i),lang:$('lang'+i).value,place:$('place'+i).value.trim()||place(i)}))
  const changed=updated.some((p,i)=>p.lang!==lang(i))
  function apply(){
   people=updated
   store('people',people)
   if(changed){
    thread=thread.map(n=>n.k!==undefined?sample(n.k,n.i,n.tm):n)
    liveLines=[];persist()
   }
   store('opened',true);location.hash='notes'
  }
  if(changed&&thread.some(n=>n.k===undefined)){
   modal('Change languages?','<p>Your own notes will keep their original language pairs. Sample notes and new messages will use the new choices.</p><div class="actions"><button class="outline" id="back">Cancel</button><button class="ink" id="change">Continue</button></div>')
   $('back').onclick=closeDialog;$('change').onclick=()=>{closeDialog();apply()}
  }else apply()
 }
}
function status(i,text,ok=false){const el=$('status'+i);if(el){el.classList.toggle('ok',ok);el.textContent=text}}
/** A new clone, saying one line in the other person's language: the proof it works. */
async function hearClone(i,voiceId){
 const other=1-i,langOther=bcp(lang(other))
 try{
  const r=await fetch('/api/voice-check',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({voiceId,toLang:langOther,name:$('name'+i)?$('name'+i).value.trim():people[i].name})})
  const d=await r.json()
  if(!r.ok||!d.audio||!d.audio.length)throw new Error(d.error||'no audio')
  const url=URL.createObjectURL(b64Blob(d.audio[0]))
  const play=()=>{const a=new Audio(url);a.play().catch(()=>toast('Tap to hear your voice in '+L(lang(other))+'.'))}
  play()
  status(i,'Voice ready · this is you in '+L(lang(other)),true)
  const again=document.createElement('button');again.type='button';again.innerHTML=ico('play')+'Hear it again';again.onclick=play
  $('status'+i).append(again)
 }catch{
  status(i,'Voice ready · saved on this device',true)
 }
}
function ready(i){
 status(i,'Voice ready · Demo ',true)
 const play=document.createElement('button');play.type='button';play.innerHTML=ico('play')+'Sample'
 play.onclick=()=>{const p=startPlayback(play,i);if(!p)return;play.innerHTML=ico('stop')+'Stop';const audio=p.audio=new Audio(URL.createObjectURL(samples[i]));audio.onended=()=>{if(player===p)endPlayback()};audio.play().catch(()=>{if(player===p)endPlayback()})}
 $('status'+i).append(play)
}
const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition
function recordUI(r,on){
 const i=r.i,setup=r.type==='setup'
 if(setup&&$('setupForm')){
  $('setupForm').querySelectorAll('input,select,button').forEach(el=>el.disabled=on&&el!==$('enroll'+i))
  $('enroll'+i).innerHTML=on?ico('stop')+'Cancel recording':ico('mic')+(V()[i]?'Record again':'Record 12 seconds')
  $('enroll'+i).closest('.person').classList.toggle('playing',on)
  status(i,on?'Recording…':'Optional · Use a stock voice')
  if(!on&&samples[i])ready(i)
 }else if($('record')){
  $('record').innerHTML=ico(on?'stop':'mic')
  $('record').setAttribute('aria-label',on?'Stop recording':'Record voice note')
  $('record').title=$('record').getAttribute('aria-label')
  $('record').closest('.composer').classList.toggle('recording',on)
  $('timer').textContent='00:00'
  $('hint').textContent=on?'Getting the microphone ready…':(TOUCH?'Tap to record in ':'Click to record in ')+L(lang(i))
  $('type').open=false
  document.querySelectorAll('[data-speaker],#gather').forEach(b=>b.disabled=on||(b.id==='gather'&&!thread.length))
 }
}
function release(r){
 clearInterval(r.timer);clearTimeout(r.ready)
 if(r.rec?.state==='recording')r.rec.stop()
 r.stream?.getTracks().forEach(t=>t.stop())
 try{r.dictation?.stop()}catch{}
}
function cancelRecording(){
 if(!recording)return
 const r=recording;recording=null;release(r);recordUI(r,false)
}
function finishRecording(){
 const r=recording
 if(!r?.rec){cancelRecording();return}
 release(r)
}
async function beginRecording(type,i){
 endPlayback()
 if(recording)return
 const r=recording={type,i,chunks:[],words:''},setup=type==='setup'
 recordUI(r,true)
 if(setup)status(i,'Recording · Waiting for the microphone…')
 const fail=()=>{
  if(recording!==r)return
  cancelRecording()
  if(setup)status(i,'Microphone unavailable. You can skip this step.')
  else{$('hint').textContent='No microphone access. Type your note below.';$('type').open=true;$('draft').focus()}
 }
 try{
  if(!window.MediaRecorder||!navigator.mediaDevices?.getUserMedia)return fail()
  r.stream=await navigator.mediaDevices.getUserMedia({audio:true})
  if(recording!==r){release(r);return}
  const rec=r.rec=new MediaRecorder(r.stream)
  rec.ondataavailable=e=>{if(e.data.size)r.chunks.push(e.data)}
  rec.onerror=fail
  rec.onstop=async()=>{
   if(recording!==r)return
   release(r)
   const clip=new Blob(r.chunks,{type:rec.mimeType||r.chunks[0]?.type})
   if(!clip.size)return fail()
   if(setup){
    if(performance.now()-r.t0<11700){
     recording=null;recordUI(r,false)
     const left=Math.max(1,Math.ceil((11700-(performance.now()-r.t0))/1000))
     status(i,'That clip was too short. Record the full twelve seconds, about '+left+' more.')
     return
    }
    status(i,'Building the voice from your clip…')
    try{
     const voiceId=await apiVoice(clip,i)
     if(recording!==r)return
     recording=null;samples[i]=clip;recordUI(r,false)
     status(i,'Voice ready · hearing it in '+L(lang(1-i))+'…',true)
     hearClone(i,voiceId)
    }catch(err){
     recording=null;recordUI(r,false);status(i,human(err))
    }
   }else{
    recording=null;recordUI(r,false)
    $('hint').textContent='Listening back in '+L(lang(1-i))+'…'
    try{
     const out=await sendClip(i,clip)
     addMessage(i,out.original,out.translated,out.audio,out.heard)
     $('hint').textContent='Heard in '+L(lang(1-i))+', in '+who(i)+"'s own voice."
    }catch(err){
     $('hint').textContent=human(err)
     review(i,r.words,clip,()=>retryClip(i,clip))
    }
   }
  }
  rec.start();r.t0=performance.now()
  if(!setup&&Recognition&&'processLocally' in Recognition.prototype){
   try{const recg=r.dictation=new Recognition();recg.processLocally=true;recg.continuous=true;recg.lang=lang(i)+'-IN';recg.onresult=e=>{r.words=Array.from(e.results,t=>t[0].transcript).join(' ')};recg.start()}catch{}
  }
  const update=()=>{
   const elapsed=Math.floor((performance.now()-r.t0)/1000)
   if(elapsed>=(setup?12:60))return finishRecording()
   if(setup)status(i,'Recording · Listening '+time(12-elapsed))
   else{$('timer').textContent=time(elapsed);$('hint').textContent='Listening in '+L(lang(i))+' · Tap to stop'}
  }
  r.timer=setInterval(update,150);update()
 }catch{fail()}
}
function download(){
 const body=thread.map(n=>people[n.i].name+' · '+n.tm+'\n'+L(n.a)+' — '+n.original+'\n'+L(n.b)+' — '+n.translated).join('\n\n')
 const url=URL.createObjectURL(new Blob(['\ufeffBaatein · '+people[0].name+' & '+people[1].name+'\n\n'+body+'\n'],{type:'text/plain;charset=utf-8'}))
 const a=document.createElement('a');a.href=url;a.download='Baatein-transcript.txt';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),5000)
}
function wholeView(){
 const last=thread.at(-1)
 if(!last){location.replace('#notes');return}
 let selected=last.b
 $('main').innerHTML=`<section class="whole"><h1>The whole thread</h1><p>${thread.length} messages · Read as ${who(last.i)}, in their own voice</p>
 <div class="album">${tape(last.i,'For us')}</div>
 <div class="chips" id="chooseLang">${[...new Set([last.b,last.a])].map(c=>`<button data-lang="${c}">${L(c)}</button>`).join('')}</div>
 <div class="letter"></div>
 <div class="actions"><button id="readAll" class="primary">${ico('play')}Hear it all</button><button class="download">${ico('download')}Download transcript</button></div>
 <p><a href="#notes">Back to voice notes</a></p></section>`
 const update=()=>{
  endPlayback()
  document.querySelectorAll('[data-lang]').forEach(btn=>btn.setAttribute('aria-pressed',selected===btn.dataset.lang))
  const text=thread.map(n=>n.a===selected?n.original:n.b===selected?n.translated:known(n.original,n.a,selected)||n.translated)
  document.querySelector('.album [id$=tapeDate]').textContent=L(selected).toUpperCase()
  const blocks=document.querySelector('.letter')
  blocks.innerHTML=thread.map((n,j)=>'<span lang="'+(n.a===selected||n.b===selected||text[j]!==n.translated?selected:n.b)+'">'+html(text[j])+' </span>').join('')
  $('readAll').onclick=async()=>{
   const p=startPlayback($('readAll'),last.i)
   if(!p)return
   document.querySelector('.album').classList.add('playing')
   $('readAll').innerHTML=ico('stop')+'Stop'
   let lines=Array.from(blocks.children)
   const voiceId=V()[last.i]||''
   const key=selected+voiceId,hit=digestCache.get(key)
   let blob=hit&&hit.blob?hit.blob:hit,digestText=(hit&&hit.text)||''
   if(!blob){
    try{
     const r=await fetch('/api/digest',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({notes:thread.map((n,j)=>({who:people[n.i].name,original:text[j]||n.original})),toLang:bcp(selected),who:last.i,voiceId})})
     const d=await r.json()
     if(r.ok&&d.audio&&d.audio.length){blob=b64Blob(d.audio[0]);digestText=String(d.text||'').trim();digestCache.set(key,{blob,text:digestText})}
    }catch{}
   }
   /* What is heard is the gathered note, not the raw thread, so what is shown
      has to be the same words or the highlight runs under the wrong line. */
   if(digestText){
    const said=digestText.match(/[^.।!?]+[.।!?]+|[^.।!?]+$/g)||[]
    const parts=said.map(x=>x.trim()).filter(x=>x.length>1)
    if(parts.length){
     blocks.innerHTML=parts.map(x=>'<span lang="'+selected+'">'+html(x)+'</span>').join(' ')
     lines=Array.from(blocks.children)
    }
   }
   if(player!==p){if(player)return;player=p}
   if(blob){
    const audio=p.audio=new Audio(URL.createObjectURL(blob))
    audio.onended=()=>{if(player===p)endPlayback()}
    const per=Math.max(1400,(audio.duration||lines.length*3)*1000/Math.max(1,lines.length))
    lines.forEach((line,k)=>setTimeout(()=>{if(player===p){lines.forEach(l=>l.classList.remove('reading'));line.classList.add('reading')}},k*per))
    try{await audio.play();return}catch{}
   }
   function next(j){
    if(player!==p)return
    lines.forEach((line,k)=>line.classList.toggle('reading',k===j))
    if(!lines[j])return endPlayback()
    lines[j].scrollIntoView({block:'nearest',behavior:'smooth'})
    speak(text[j]+' ',lines[j].lang,last.i,p,()=>next(j+1),lines[j])
   }
   next(0)
  }
 }
 $('chooseLang').onclick=e=>{if(e.target.dataset.lang){selected=e.target.dataset.lang;update()}}
 document.querySelector('.download').onclick=download
 update();$('readAll').click()
}
function liveView(){
 $('main').innerHTML=`<section class="liveView"><h1>Live, while the call is happening</h1>
 <p>Put your phone on speaker next to you and choose who’s talking.</p>
 <div class="air">${wave(25)}<div class="radio">${ico('radio')}</div>${wave(25,2)}</div>
 ${chips(turn,'liveChips')}<div class="pair" id="direction"></div>
 <div class="actions"><button id="tryLive" class="primary">${ico('play')}Hear a sample call</button></div>
 <p class="liveCaption">Two turns in Sarvam’s voices: ${who(0)} speaks ${L(lang(0))}, ${who(1)} hears it in ${L(lang(1))}, then the other way. No microphone needed.</p>
 <div class="actions"><button id="start" class="outline">${ico('mic')}Start listening</button><time id="liveTimer">00:00</time></div>
 <p id="liveInfo" role="status"></p>
 <div id="lines" aria-live="polite"></div></section>`
 function direction(){$('direction').textContent=L(lang(turn))+' to '+L(lang(1-turn))}
 direction()
 $('liveChips').onclick=e=>{
  const b=e.target.closest('button');if(!b||b.disabled)return
  const running=!!live
  const start=live?.start
  if(live)stopLive()
  turn=+b.dataset.speaker;direction()
  document.querySelectorAll('[data-speaker]').forEach(el=>el.setAttribute('aria-pressed',el===b))
  if(running)startLive(false,start)
 }
 $('start').onclick=()=>live?stopLive():startLive(false)
 $('tryLive').onclick=()=>startLive(true)
 $('liveInfo').textContent='Get everyone’s permission first. Each turn is heard, translated and spoken back by Sarvam, in the voice you recorded.'
 $('lines').onclick=e=>{const b=e.target.closest('[data-replay]');if(!b)return;const l=liveLines[+b.dataset.replay];if(l&&l.url){const a=new Audio(l.url);a.play().catch(()=>toast('Tap it again to play.'))}}
 liveRender()
}
function liveRender(){
 $('lines').innerHTML=liveLines.map(({i,txt,tr,ts,url},k)=>`<div class="liveLine side${i}"><div class="meta">${mascot(i)}<strong>${who(i)}</strong><time>${ts}</time><small>${L(lang(1-i))}</small></div><p lang="${lang(1-i)}">${html(tr||'That line could not be carried across')}</p><em lang="${lang(i)}">${html(txt)}</em>${url?`<button class="again" data-replay="${k}" aria-label="Play that line again">${ico('play')}Again</button>`:''}</div>`).join('')
 $('lines').scrollTop=$('lines').scrollHeight
}
function stopLive(msg){
 if(!live)return
 const current=live;live=null;clearInterval(current.timer);clearTimeout(current.next)
 try{current.rec?.abort()}catch{}
 try{current.recorder?.state!=='inactive'&&current.recorder.stop()}catch{}
 try{current.stream?.getTracks().forEach(t=>t.stop())}catch{}
 try{current.audio?.pause()}catch{}
 if(!$('start'))return
 $('start').innerHTML=ico('mic')+'Start listening'
 $('tryLive').hidden=false
 document.querySelector('.air').classList.remove('playing')
 $('liveInfo').textContent=msg||'Listening stopped. You can start again whenever you’re ready.'
 document.querySelectorAll('[data-speaker]').forEach(btn=>btn.disabled=false)
}
async function startLive(demo,start=Date.now()){
 if(!demo&&!Recognition){$('liveInfo').textContent='This browser has no speech recognition. Try a sample call below.';return}
 const session=live={start,demo}
 $('start').innerHTML=ico('stop')+(demo?'Stop the sample':'Stop listening');$('tryLive').hidden=true
 $('liveInfo').textContent=demo?'Sample call · Prepared translations':'Waiting for microphone access…'
 document.querySelector('.air').classList.add('playing')
 const update=()=>{$('liveTimer').textContent=time((Date.now()-session.start)/1000)}
 update();session.timer=setInterval(update,250)
 const push=async(txt,i)=>{
  if(!txt.trim()||live!==session)return
  const line={i,txt,ts:$('liveTimer').textContent,tr:'Translating…'}
  liveLines.push(line);liveRender();line.tr=await translate(txt,lang(i),lang(1-i));if($('lines'))liveRender()
 }
 if(demo){
  document.querySelectorAll('[data-speaker]').forEach(btn=>btn.disabled=true)
  let j=0
  const sayIn=async(text,i)=>{
   const code=lang(1-i)==='or'?'od-IN':lang(1-i)+'-IN'
   try{
    const r=await fetch('/api/say',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({text,lang:code,who:1-i})})
    const d=await r.json();if(!d.audio||!d.audio.length)return
    await new Promise(res=>{
     const a=session.audio=new Audio(URL.createObjectURL(b64Blob(d.audio[0])))
     a.onended=res;a.onerror=res;a.play().catch(res);setTimeout(res,15000)
    })
   }catch{}
  }
  const run=async()=>{
   if(live!==session)return
   if(j===4){stopLive('Sample call finished.');return}
   const i=j%2
   document.querySelectorAll('[data-speaker]').forEach(btn=>btn.setAttribute('aria-pressed',btn.dataset.speaker==i))
   turn=i;$('direction').textContent=L(lang(i))+' to '+L(lang(1-i))
   const said=phrase([0,1,2,4][j],lang(i));j++
   const line={i,txt:said,ts:$('liveTimer').textContent,tr:'Translating…'}
   liveLines.push(line);liveRender()
   line.tr=await translate(said,lang(i),lang(1-i))
   if(live!==session)return
   liveRender()
   $('liveInfo').textContent=L(lang(i))+' said it · now in '+L(lang(1-i))
   await sayIn(line.tr||said,i)
   if(live!==session)return
   session.next=setTimeout(run,700)
  }
  run();return
 }
 try{
  const stream=await navigator.mediaDevices.getUserMedia({audio:true})
  if(live!==session){stream.getTracks().forEach(t=>t.stop());return}
  session.stream=stream
  $('liveInfo').textContent='Listening in '+L(lang(turn))+' · six-second turns'
  const chunk=()=>new Promise(resolve=>{
   const rec=new MediaRecorder(stream)
   const parts=[]
   rec.ondataavailable=e=>{if(e.data.size)parts.push(e.data)}
   rec.onstop=()=>resolve(new Blob(parts,{type:'audio/webm'}))
   session.recorder=rec
   rec.start()
   setTimeout(()=>{try{if(rec.state!=='inactive')rec.stop()}catch{}},6000)
  })
  const loop=async()=>{
   while(live===session){
    const clip=await chunk()
    if(live!==session)return
    if(!clip||clip.size<2000)continue
    const i=turn
    $('liveInfo').textContent='Carrying that line into '+L(lang(1-i))+'…'
    try{
     const out=await apiNote(i,{blob:clip})
     if(live!==session)return
     const url=out.audio?URL.createObjectURL(out.audio):''
     liveLines.push({i,txt:out.original,tr:out.translated,ts:$('liveTimer').textContent,url})
     liveRender()
     if(url){
      const audio=session.audio=new Audio(url)
      /* The mic is next to the speaker, so it waits for Baatein's own voice to stop. */
      await new Promise(res=>{
       audio.onended=res;audio.onerror=res
       audio.play().catch(res)
       setTimeout(res,20000)
      })
      if(live!==session)return
     }
     turn=1-i
     if($('direction'))$('direction').textContent=L(lang(turn))+' to '+L(lang(1-turn))
     document.querySelectorAll('[data-speaker]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.speaker==turn))
     $('liveInfo').textContent='Listening in '+L(lang(turn))+'…'
    }catch(err){
     $('liveInfo').textContent=human(err)
    }
   }
  }
  loop()
 }catch{
  stopLive('Microphone access is off. Allow it or try a sample call.')
 }
}
$('reset').onclick=()=>{
 cancelRecording();stopLive()
 const isLive=page==='live'
 modal(isLive?'Reset this call?':'Reset the thread?',isLive?'<p>This clears the live transcript and timer.</p>':'<p>This clears your notes and recordings from the thread. Your names, languages and separate tape library will stay as they are.</p><button class="download" id="backup">'+ico('download')+'Download transcript</button>')
 $('detail').insertAdjacentHTML('beforeend','<div class="actions"><button class="outline" id="cancel">Cancel</button><button class="primary" id="confirm">Reset</button></div>')
 if($('backup'))$('backup').onclick=download
 $('cancel').onclick=closeDialog
 $('confirm').onclick=()=>{
  closeDialog()
  if(isLive){liveLines=[];liveView()}else{
   thread=[];speaker=1;persist();clips.clear();saveBlob('clear').catch(()=>{})
   if(page!=='notes')location.hash='notes';else notesView()
  }
 }
}
/** A letter arrives: Document AI reads it, we say it in the family's language. */
function noticeView(){
 const nl=pref('noticeLang',lang(0))
 $('main').innerHTML=`<section class="welcome noticeView">
 <div class="word"><span lang="hi">चिट्ठी</span><h1><img alt="" src="mark.svg">A letter arrives</h1></div>
 <p class="tagline">A school note, a bill, a government letter. Photograph it and hear it read out in your language, in a voice you know.</p>
 <form id="noticeForm">
 <label class="drop" id="drop"><input type="file" id="docFile" accept="image/*,application/pdf" hidden>
 <i>${icon('doc')}</i><strong id="docName">Choose a photo or a PDF</strong><span>Read by Document AI</span></label>
 <button type="button" class="sampleLetter" id="sampleLetter">No letter handy? Use a sample school notice</button>
 <div class="fields"><label>Read it in<span class="select"><select id="toLang">${['or','hi','en','bn','ta','te','mr','kn','ml','gu','pa'].map(k=>'<option value="'+k+'" '+(nl===k?'selected':'')+'>'+L(k)+'</option>').join('')}</select>${arrow}</span></label></div>
 <button class="primary" id="read" type="submit" disabled>${ico('wave')}Read it aloud</button>
 </form>
 <div id="noticeOut" hidden></div>
 <p class="footnote">The file is sent to Sarvam once for reading, then spoken in ${who(0)}'s own voice if it has been recorded.</p>
 </section>`
 let file=null
 const pick=$('docFile'),read=$('read'),out=$('noticeOut')
 pick.onchange=()=>{
  file=pick.files[0]||null
  $('docName').textContent=file?file.name:'Choose a photo or a PDF'
  $('drop').classList.toggle('has',!!file)
  read.disabled=!file
  if(!file)out.hidden=true
 }
 $('sampleLetter').onclick=async()=>{
  const btn=$('sampleLetter');btn.disabled=true;btn.textContent='Fetching the sample…'
  try{
   const r=await fetch('sample-letter.pdf');if(!r.ok)throw new Error()
   const blob=await r.blob()
   file=new File([blob],'sample-school-notice.pdf',{type:'application/pdf'})
   $('docName').textContent=file.name;$('drop').classList.add('has');read.disabled=false;out.hidden=true
   btn.textContent='Use another letter'
  }catch{toast('That sample did not load. Choose your own file instead.');btn.textContent='No letter handy? Use a sample school notice'}
  btn.disabled=false
 }
 $('toLang').onchange=e=>{store('noticeLang',e.target.value);if(!out.hidden)out.hidden=true}
 $('noticeForm').onsubmit=async e=>{
  e.preventDefault()
  if(!file)return
  const toLang=bcp($('toLang').value),voiceId=V()[0]||V()[1]||''
  read.disabled=true;read.textContent='Reading the letter…'
  out.hidden=false;out.innerHTML=`<div class="reading"><span class="dots"><i></i><i></i><i></i></span><p id="stage">Reading the page with Document AI…</p></div>`
  const stages=[['Reading the page with Document AI…',0],['Carrying it into '+L($('toLang').value)+'…',6000],['Still reading the page. A long letter takes longer.',20000]]
  const t0=Date.now()
  const ticker=setInterval(()=>{const el=document.getElementById('stage');if(!el)return;const s=Date.now()-t0;let msg=stages[0][0];for(const [m,at] of stages){if(s>=at)msg=m}el.textContent=msg},500)
  try{
   const fd=new FormData();fd.append('file',file,file.name||'letter');fd.append('toLang',toLang)
   const res=await fetch('/api/letter',{method:'POST',body:fd})
   const data=await res.json()
   if(!res.ok)throw new Error(data.error||'Could not read that letter')
   /* The text is what he is waiting for, so it goes up now; the voice follows. */
   clearInterval(ticker)
   out.innerHTML=`<article class="letterCard"><div class="meta">${mascot(0)}<strong>${who(0)}</strong><small>${L($('toLang').value)}</small></div>
    <p lang="${bcp($('toLang').value)}">${html(data.translated)}</p>
    <details><summary>What the letter says</summary><p class="raw">${html(data.original)}</p></details>
    ${data.truncated?'<p class="layoutNote" id="longLetter">This letter is longer than one reading. What is here is its first part.</p>':''}
    <div class="ticketActions"><button class="ink" id="hear" disabled>${ico('play')}Saying it…</button><button class="outline" id="copyLetter">${ico('doc')}Copy both languages</button><button class="outline" id="keep">Keep in the thread</button><button class="outline" id="keepLayout">${ico('doc')}Keep the layout</button></div>
    <p class="layoutNote" id="voiceNote">${voiceId?'Saying it in '+who(0)+"'s own voice…":'Saying it aloud…'}</p><p class="layoutNote" id="layoutNote" hidden></p></article>`
   /* Playback: chunks arrive one at a time and play in order, so a long letter
      starts speaking while its last sentences are still being made. */
   const all=[],heard=[]
   let idx=0,playing=null,started=false,closed=false
   const playFrom=i=>{
    idx=i
    if(playing){playing.pause();playing=null}
    const go=()=>{
     if(!all[idx]){playing=null;return}
     const a=playing=new Audio(all[idx])
     a.playbackRate=pref('slow',false)?0.8:1
     a.onended=()=>{playing=null;idx++;go()}
     a.onerror=()=>{playing=null;idx++;go()}
     a.play().catch(()=>{playing=null;const b=$('hear');if(b){b.disabled=false;b.innerHTML=ico('play')+'Hear it'}toast('Tap Hear it to play the letter.')})
    }
    go()
   }
   const add=b64=>{
    heard.push(b64);all.push(URL.createObjectURL(b64Blob(b64)))
    if(!started){started=true;playFrom(0)}
   }
   ;(async()=>{
    let failure=''
    try{
     const r=await fetch('/api/letter-audio',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({text:data.translated,lang:toLang,voiceId,who:0})})
     if(!r.ok||!r.body)throw new Error((await r.json().catch(()=>({}))).error||'Could not say that letter')
     const reader=r.body.getReader(),dec=new TextDecoder();let buf=''
     for(;;){
      const {value,done}=await reader.read()
      if(done)break
      buf+=dec.decode(value,{stream:true})
      let nl
      while((nl=buf.indexOf('\n'))>=0){
       const line=buf.slice(0,nl).trim();buf=buf.slice(nl+1)
       if(!line)continue
       let j;try{j=JSON.parse(line)}catch{continue}
       if(j.audio)add(j.audio)
       if(j.error)throw new Error(j.error)
      }
     }
    }catch(err){failure=err.message||'Could not say that letter'}
    finally{
     closed=true
     const note=$('voiceNote');if(note)note.remove()
     const b=$('hear')
     if(b){
      b.disabled=!all.length
      b.innerHTML=ico('play')+(all.length?'Hear it':'No voice came back')
     }
     if(failure)toast(failure)
    }
   })()
   $('hear').onclick=()=>{
    if(!all.length)return toast(closed?'That letter came back without audio.':'The voice is still being made.')
    playFrom(0)
   }
   $('copyLetter').onclick=()=>copyText('The letter, read in '+L($('toLang').value)+':\n'+data.translated+'\n\nAs it was written:\n'+data.original)
   $('keep').onclick=async()=>{
    if(!all.length&&!closed)return toast('The voice is still being made. Try again in a moment.')
    const blob=await joinWav(heard)
    addMessage(0,data.original,data.translated,blob);toast('Kept in the thread, at the top of Voice notes.');setTimeout(()=>{location.hash='#notes'},700)
   }
   $('keepLayout').onclick=async()=>{
    const btn=$('keepLayout'),note=$('layoutNote'),sleep=ms=>new Promise(r=>setTimeout(r,ms))
    btn.disabled=true;note.hidden=false;note.textContent='Reading the page again, keeping its layout…'
    try{
     const fd=new FormData();fd.append('file',file,file.name||'letter.pdf');fd.append('toLang',toLang)
     const r=await fetch('/api/translate-doc',{method:'POST',body:fd});const j=await r.json()
     if(!r.ok)throw new Error(j.error||'Could not start the translation')
     for(let i=0;i<45;i++){
      await sleep(3000)
      const s2=await (await fetch('/api/translate-doc?job='+encodeURIComponent(j.jobId)+'&lang='+encodeURIComponent(toLang))).json()
      if(s2.state==='ready'){
       const pdf=b64Blob(s2.pdf,'application/pdf')
       const a=document.createElement('a');a.href=URL.createObjectURL(pdf)
       a.download=(file.name||'letter').replace(/\.\w+$/,'')+'-'+toLang+'.pdf';a.click()
       note.textContent='Saved. The translated file keeps the tables and the spacing.'
       btn.innerHTML=ico('doc')+'Saved';return
      }
      if(s2.state==='failed')throw new Error('The page could not be translated')
      note.textContent=s2.state==='exporting'?'Setting the pages back…':'Translating the page… '+(s2.progress||0)+'%'
     }
     throw new Error('That took too long. Try a smaller file.')
    }catch(err){
     note.textContent=err.message||'Could not translate that file'
     btn.disabled=false;btn.innerHTML=ico('doc')+'Keep the layout'
    }
   }
  }catch(err){
   /* The file is still chosen, so a failure should not mean choosing it again. */
   out.innerHTML=`<p class="noticeError">${html(err.message||'Could not read that letter')}</p><div class="actions"><button class="outline" id="retryLetter" type="button">${ico('wave')}Try again</button></div>`
   if($('retryLetter'))$('retryLetter').onclick=()=>$('read').click()
  }finally{
   clearInterval(ticker)
   read.disabled=!file;read.innerHTML=ico('wave')+'Read it aloud'
  }
 }
}

function route(){
 cancelRecording();endPlayback();closeDialog();stopLive()
 page=location.hash.slice(1)||(pref('opened',false)?'notes':'setup')
 if(!['setup','notes','live','whole','notice'].includes(page))page='notes'
 $('bar').hidden=page==='setup'
 document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('active',a.hash==='#'+(page==='whole'?'notes':page)))
 document.body.dataset.page=page
 ;({setup:setupView,notes:notesView,live:liveView,whole:wholeView,notice:noticeView})[page]()
 window.scrollTo(0,0)
}
window.onhashchange=route
window.onpagehide=()=>{cancelRecording();stopLive();endPlayback()}
route()
