const $=id=>document.getElementById(id)
const shapes={
 listen:'<path d="M3 16v-4a9 9 0 0118 0v4"/><rect x="3" y="12" width="5" height="9" rx="2"/><rect x="16" y="12" width="5" height="9" rx="2"/>',
 tape:'<rect x="1.5" y="4.5" width="21" height="15" rx="2.5"/><circle cx="8" cy="11" r="2.25"/><circle cx="16" cy="11" r="2.25"/><path d="M6 19l1.5-3h9l1.5 3"/>',
 heart:'<path d="M12 21S2 15 2 8.6C2 3.3 8.5 1 12 6.4 15.5 1 22 3.3 22 8.6 22 15 12 21 12 21Z"/>',
 settings:'<circle cx="12" cy="12" r="3.6"/><path d="M10 2h4l.7 2.4 2 .9 2.3-1.1 2.3 3.6-1.8 2v4.4l1.8 2-2.3 3.6-2.3-1.1-2 .9L14 22h-4l-.7-2.4-2-.9L5 19.8l-2.3-3.6 1.8-2V9.8l-1.8-2L5 4.2l2.3 1.1 2-.9Z"/>',
 wave:'<path stroke-width="2.6" d="M2 10v4m5-8v12m5-15v18m5-14v10m5-7v4"/>',
 play:'<path fill="currentColor" stroke="none" d="M5.8 4.5q0-3.4 3-1.7l12 7.4q2.9 1.8 0 3.6l-12 7.4q-3 1.7-3-1.7Z"/>',
 pause:'<path stroke-width="5" d="M7.5 5v14m9 0V5"/>',
 next:'<path fill="currentColor" d="M5 5.5q0-1.5 1.6-.6l9.1 6.2q1.4.9 0 1.8L6.6 19q-1.6.9-1.6-.6Z"/><path stroke-width="3" d="M19 5v14"/>',
 transcript:'<rect x="2" y="3" width="20" height="18" rx="4"/><path d="M6.5 8h11m-11 4h11m-11 4H13"/>',
 mic:'<rect x="8.5" y="2" width="7" height="13" rx="3.5"/><path d="M5 10.5v1a7 7 0 0014 0v-1M12 19v3"/>',
 close:'<path d="m6 6 12 12M18 6 6 18"/>',
 stop:'<rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor"/>',
 trash:'<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>'
}
shapes.prev='<g transform="translate(24 0) scale(-1 1)">'+shapes.next+'</g>'
function icon(k){return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">'+shapes[k]+'</svg>'}
document.querySelectorAll('[data-i]').forEach(i=>i.innerHTML=icon(i.dataset.i))
const notes=[
 {id:'breakfast',time:'8:42 AM',day:'Today',sec:9,en:'Did you eat, dear? I made your favourite pitha this morning. When are you coming home?',or:'ଧନ, ତୁ ଖାଇଲୁଣି? ଆଜି ସକାଳେ ତୋ ପସନ୍ଦର ପିଠା କରିଛି। କେବେ ଘରକୁ ଆସୁଛୁ?'},
 {id:'reply',mine:true,time:'8:50 AM',day:'Today',sec:8,en:'I did, Aai. Save some for me! I booked my ticket. I’ll be home on Sunday.',or:'ହଁ ଆଈ, ଖାଇଛି। ମୋ ପାଇଁ କିଛି ରଖିଥିବୁ! ଟିକେଟ କରିସାରିଛି। ରବିବାର ଘରକୁ ଆସିବି।'},
 {id:'welcome',time:'9:01 AM',day:'Today',sec:7,en:'Sunday? Oh, what lovely news! I’ll make a fresh batch just for you.',or:'ରବିବାର? ଆରେ ବାଃ, କେତେ ଭଲ ଖବର! ତୋ ପାଇଁ ପୁଣି ତାଜା ପିଠା କରିବି।'}
]
const sayCache={}
let lang='en',index=0,t=0,playing=false,serial=0,showText=false,fallback=false,audioEl,started,offset,frame,toastTimer,speaking
const note=()=>notes[index],synth=window.speechSynthesis
function readPref(key,def){try{return JSON.parse(localStorage.getItem('bt-'+key))??def}catch{return def}}
function writePref(key,value){try{localStorage.setItem('bt-'+key,JSON.stringify(value))}catch{notify('Changes will last until you leave this page.')}}
let saved=new Set(readPref('saved',[])),speed=readPref('speed',1),speech=readPref('speech',true),initials=readPref('initials','SM')
$('profile').textContent=initials
function notify(msg){$('toast').textContent=msg;$('toast').classList.add('on');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('on'),2500)}
function clock(s){return Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0')}
function label(id,msg){$(id).title=msg;$(id).setAttribute('aria-label',msg)}
function pressed(id,on){$(id).setAttribute('aria-pressed',!!on)}
function saveState(){
 let yes=saved.has(note().id)
 pressed('save',yes);label('save',yes?'Remove from saved':'Save tape')
}
function transcript(){
 const box=$('caption')
 box.hidden=!(showText||fallback)
 pressed('read',!box.hidden);label('read',box.hidden?'Show transcript':'Hide transcript')
 if(box.hidden)return
 box.replaceChildren()
 if(note().blob){box.textContent='This recording is stored in your browser. Transcripts and translation are available for sample tapes only.';return}
 const words=note()[lang].split(' ')
 const line=document.createElement('span');line.lang=lang
 words.forEach((w,i)=>{const x=document.createElement('span');x.textContent=w+' ';line.append(x)})
 box.append(line)
 if(fallback){const msg=document.createElement('small');msg.textContent=speech?'No '+(lang==='en'?'English':'Odia')+' audio available here. Showing timed captions.':'Device speech is off. Showing timed captions.';box.append(msg)}
}
function progress(){
 const f=Math.min(1,t/note().sec)
 $('now').textContent=clock(t)
 $('scrub').value=Math.round(f*1000)
 $('scrub').setAttribute('aria-valuetext',clock(t)+' of '+clock(note().sec))
 const bars=document.querySelector('.bars').children
 for(let i=0;i<bars.length;i++)bars[i].classList.toggle('done',i<bars.length*f)
 const words=document.querySelectorAll('#caption span span')
 words.forEach((el,i)=>el.style.color=i<words.length*f?'#cd3c1e':'')
}
function render(){
 const n=note()
 $('stamp').textContent=n.time
 $('cassette').setAttribute('aria-label',(n.mine?'Tape from you':'Tape from Aai')+', '+n.day+' at '+n.time)
 $('from').textContent=n.mine?'From You':'From Aai'
 $('side').textContent=n.mine?'B':'A'
 $('doodle').setAttribute('transform',n.mine?'translate(10 0)':'')
 $('tapeDate').textContent=n.day.toUpperCase()
 $('total').textContent=clock(n.sec)
 $('or').disabled=!!n.blob
 $('or').title=n.blob?'Odia translation is available on sample tapes':'Play in Odia'
 for(let k of ['or','en']){
   const original=(k==='en')===!!n.mine
   pressed(k,lang===k)
   $(k).innerHTML=(original?'':'<i>'+icon('wave')+'</i>')+(k==='en'?'English':'Odia')+(original?'<small>Original</small>':'')
 }
 let rnd=4+index*7+(lang==='or'?6:0)
 document.querySelector('.bars').innerHTML=around(69,k=>{
   rnd=(rnd*16807)%2147483647
   let h=4+Math.abs(Math.sin(k*.236+.25))**.7*(8+27*rnd/2147483647)
   return '<b style="height:'+h+'px"></b>'
 })
 saveState();transcript();progress()
}
function playerState(on){
 playing=on;$('play').innerHTML='<i>'+icon(on?'pause':'play')+'</i>';label('play',on?'Pause':'Play')
 $('cassette').classList.toggle('playing',on)
}
function halt(){
 serial++;cancelAnimationFrame(frame)
 if(speaking){synth.cancel();speaking=null}
 if(audioEl){audioEl.pause();audioEl=null}
 playerState(false)
}
function finish(){halt();t=note().sec;progress()}
function play(){
 if(playing){halt();return}
 if(t>=note().sec-.02)t=0
 const n=note(),id=++serial
 fallback=false;offset=t;started=performance.now();playerState(true)
 const captionOnly=()=>{if(serial===id){fallback=true;speaking=null;transcript()}}
 if(n.blob){
   audioEl=new Audio(n.url);audioEl.currentTime=t;audioEl.playbackRate=speed
   audioEl.onended=()=>{if(serial===id)finish()}
   audioEl.play().catch(()=>{if(serial===id){halt();notify('This browser could not play the recording.')}})
 }else{
   const cacheKey=lang+':'+n.id
   sayCache[cacheKey]=sayCache[cacheKey]||fetch('/api/say',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({text:n[lang],lang:lang==='or'?'od-IN':'en-IN',who:n.mine?1:0})}).then(r=>r.json()).then(d=>{
     if(!d.audio||!d.audio.length)throw new Error('no audio')
     const bytes=Uint8Array.from(atob(d.audio[0]),c=>c.charCodeAt(0))
     return URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}))
   })
   sayCache[cacheKey].then(url=>{
     if(serial!==id)return
     audioEl=new Audio(url);audioEl.currentTime=t;audioEl.playbackRate=speed
     audioEl.onloadedmetadata=()=>{if(serial===id&&audioEl&&isFinite(audioEl.duration)&&audioEl.duration>1){n.sec=Math.round(audioEl.duration);const tot=document.getElementById('total');if(tot)tot.textContent=clock(n.sec)}}
     audioEl.onended=()=>{if(serial===id)finish()}
     audioEl.play().catch(()=>{if(serial===id)captionOnly()})
   }).catch(()=>{if(serial===id)localPlay()})
 function localPlay(){
    const voices=synth?.getVoices()||[]
    const match=voices.filter(v=>v.lang.toLowerCase().split(/[-_]/)[0]===lang)
    const india=match.filter(v=>/[-_]in$/i.test(v.lang))
    const choices=india.length?india:match
    if(!speech||!synth||!window.SpeechSynthesisUtterance||(!match.length&&(lang==='or'||voices.length)))captionOnly()
    else{
      const words=n[lang].split(' ')
      const u=new SpeechSynthesisUtterance(words.slice(Math.floor(t/n.sec*words.length)).join(' '))
      if(choices.length)u.voice=choices[n.mine?1%choices.length:0]
      u.lang=u.voice?.lang||(lang==='en'?'en-IN':'or-IN')
      u.rate=speed*(n.mine?1:.9);u.pitch=n.mine?.92:1.03
      u.onend=()=>{if(serial===id)finish()}
      u.onerror=captionOnly;speaking=u
      try{synth.speak(u)}catch{captionOnly()}
      setTimeout(()=>{if(serial===id&&speaking===u&&!synth.speaking){captionOnly();synth.cancel()}},1200)
    }
 }

 }
 transcript()
 function tick(){
   if(serial!==id)return
   const pos=audioEl?audioEl.currentTime:offset+(performance.now()-started)*.001*speed
   t=Math.min(n.sec,pos)
   if((fallback&&pos>=n.sec)||(!audioEl&&pos>2*n.sec+2)){finish();return}
   progress();frame=requestAnimationFrame(tick)
 }
 tick()
}
function choose(i){
 halt();index=(i+notes.length)%notes.length;t=0;fallback=false
 lang=note().mine&&!note().blob?'or':'en'
 $('cassette').classList.remove('changed');void $('cassette').offsetWidth;$('cassette').classList.add('changed')
 render()
}
function switchLanguage(k){
 if(lang===k)return
 const resume=playing;halt();lang=k;t=0;fallback=false;render();if(resume)play()
}
$('play').onclick=play
$('or').onclick=()=>switchLanguage('or')
$('en').onclick=()=>switchLanguage('en')
$('next').onclick=()=>choose(index+1)
$('prev').onclick=()=>choose(index-1)
$('home').onclick=()=>location.href='index.html#notes'
$('listen').onclick=$('home').onclick
$('save').onclick=()=>{
 const id=note().id
 if(saved.has(id)){saved.delete(id);notify('Removed from saved')}else{saved.add(id);notify('Tape saved')}
 writePref('saved',[...saved]);saveState()
}
$('read').onclick=()=>{
 if(fallback){fallback=false;showText=false;halt()}else showText=!showText
 transcript()
}
let seekResume=false
$('scrub').oninput=e=>{if(playing){seekResume=true;halt()}t=note().sec*Number(e.target.value)/1000;progress()}
$('scrub').onchange=()=>{if(seekResume){seekResume=false;play()}}
document.addEventListener('keydown',e=>{if(e.code==='Space'&&!$('panel').open&&!['BUTTON','INPUT','SELECT'].includes(e.target.tagName)){e.preventDefault();if(!e.repeat)play()}})
render()
const panel=$('panel'),content=$('content')
function modal(title,html){
 halt();$('modalTitle').textContent=title;content.innerHTML=html
 if(!panel.open)panel.showModal()
}
$('close').onclick=()=>panel.close()
panel.onclick=e=>{if(e.target===panel&&e.clientX!==0){let r=panel.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)panel.close()}}
function library(onlySaved=false){
 modal(onlySaved?'Saved tapes':'All tapes','')
 notes.forEach((n,i)=>{
  if(onlySaved&&!saved.has(n.id))return
  const row=document.createElement('div')
  row.className='row'
  row.innerHTML='<button class="open"><b class="mini '+(n.mine?'b':'')+'"></b><span><strong>'+(n.mine?'You':'Aai')+'</strong> · '+n.time+'<small>'+(n.blob?'Local recording':n.en.split(/[?.!]/)[0])+' · '+clock(n.sec)+'</small></span></button>'
  row.firstChild.onclick=()=>{panel.close();choose(i)}
  if(n.blob){
   const del=document.createElement('button');del.className='round';del.innerHTML='<i>'+icon('trash')+'</i>';del.setAttribute('aria-label','Delete recording')
   del.onclick=()=>{
    modal('Delete this tape?','<p>This recording will be removed from this browser permanently.</p><div class="actions"><button class="secondary" id="keep">Keep</button><button class="primary" id="remove">Delete</button></div>')
    $('keep').onclick=()=>library(onlySaved)
    $('remove').onclick=async()=>{
     $('remove').disabled=true
     try{if(!n.temp)await dbAction('delete',n.id)}catch{content.innerHTML='<p>This recording could not be deleted. Please try again.</p>';return}
     URL.revokeObjectURL(n.url);notes.splice(i,1);saved.delete(n.id);writePref('saved',[...saved]);choose(index===i?0:index>i?index-1:index);library(onlySaved)
    }
   }
   row.append(del)
  }
  content.append(row)
 })
 if(!content.childElementCount)content.innerHTML='<p>Tap the heart below a tape to keep it here.</p><div class="actions"><button class="secondary" id="browse">Browse all tapes</button></div>'
 if($('browse'))$('browse').onclick=()=>library(false)
}
$('tapes').onclick=()=>library()
$('saved').onclick=()=>library(true)
$('settings').onclick=()=>{
 modal('Playback','<label class="row">Speed<select id="speed"><option value="0.75">0.75×</option><option value="1">Normal</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option></select></label><label class="row"><span>Device speech<small>Read sample notes aloud when a matching voice is available.</small></span><input type="checkbox" id="speech"></label><p>Baatein uses practice tapes with prepared English and Odia text. If a voice is missing, you’ll see timed captions. Your recordings stay in this browser.</p>')
 $('speed').value=speed;$('speech').checked=speech
 $('speed').onchange=e=>{speed=Number(e.target.value);writePref('speed',speed)}
 $('speech').onchange=e=>{speech=e.target.checked;writePref('speech',speech);fallback=false;transcript()}
}
$('profile').onclick=()=>{
 modal('Your profile','<form id="profileForm"><label class="row">Your initials<input type="text" id="initials" required maxlength="2" pattern="[^ ]{1,2}"></label><div class="row"><span>You<small>Bengaluru</small></span> English</div><div class="row"><span>Aai<small>Bhubaneswar</small></span> Odia</div><div class="actions"><button class="primary">Save profile</button></div></form>')
 $('initials').value=initials
 $('profileForm').onsubmit=e=>{e.preventDefault();initials=$('initials').value.trim().toUpperCase().slice(0,2);writePref('initials',initials);$('profile').textContent=initials;panel.close()}
}
function dbAction(method,data){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open('baatein',1)
  req.onupgradeneeded=()=>req.result.createObjectStore('recordings',{keyPath:'id'})
  req.onerror=()=>reject(req.error)
  req.onsuccess=()=>{
   const db=req.result,tx=db.transaction('recordings',method==='getAll'?'readonly':'readwrite')
   const store=tx.objectStore('recordings'),result=method==='getAll'?store.getAll():store[method](data)
   tx.oncomplete=()=>{db.close();resolve(result.result)}
   tx.onabort=()=>{db.close();reject(tx.error)}
  }
 })
}
dbAction('getAll').then(items=>items.forEach(n=>notes.push({...n,url:URL.createObjectURL(n.blob)}))).catch(()=>{})
let recordSession
function discard(){
 const s=recordSession
 if(!s)return
 recordSession=null
 clearInterval(s.timer)
 if(s.rec?.state==='recording')s.rec.stop()
 s.stream?.getTracks().forEach(track=>track.stop())
 if(s.url)URL.revokeObjectURL(s.url)
}
panel.onclose=()=>{discard();content.replaceChildren()}
function recorder(error=''){
 discard()
 modal('Reply to Aai','<div class="rec"><p>'+(error||'Record up to a minute in English. You can listen back before keeping the tape in this browser.')+'</p><h3>0:00</h3><button class="primary" id="record"><i>'+icon('mic')+'</i>'+(error?'Try again':'Start recording')+'</button><p>This demo keeps your voice local. It won’t translate or send the recording.</p><button class="secondary" id="sample">Try a sample reply</button></div>')
 $('sample').onclick=()=>{panel.close();choose(1);showText=true;transcript();play()}
 $('record').onclick=startRecording
}
$('reply').onclick=()=>recorder()
async function startRecording(){
 const s=recordSession={}
 $('record').disabled=true;$('record').textContent='Waiting for microphone…'
 try{
  if(!window.MediaRecorder||!navigator.mediaDevices?.getUserMedia){recorder('Recording needs a browser with microphone support. You can still try the sample reply.');return}
  const stream=await navigator.mediaDevices.getUserMedia({audio:true})
  if(recordSession!==s||!panel.open){stream.getTracks().forEach(tr=>tr.stop());return}
  s.stream=stream
  const rec=s.rec=new MediaRecorder(stream),data=[]
  rec.ondataavailable=e=>{if(e.data.size)data.push(e.data)}
  rec.onerror=()=>{if(recordSession===s)recorder('Recording stopped unexpectedly. Please check your microphone.')}
  rec.onstop=()=>{
   clearInterval(s.timer);stream.getTracks().forEach(tr=>tr.stop())
   if(recordSession!==s||!panel.open)return
   const blob=new Blob(data,{type:rec.mimeType||data[0]?.type})
   const sec=Math.max(1,Math.round((performance.now()-s.start)/1000))
   if(!blob.size){recorder('No sound was captured. Please try again.');return}
   s.url=URL.createObjectURL(blob)
   content.innerHTML='<div class="rec"><h3>'+clock(sec)+'</h3><audio controls></audio><p>Listen back, then keep this recording on your device or try another take.</p><div class="actions"><button class="secondary" id="redo">Retake</button><button id="keep" class="primary">Keep tape</button></div></div>'
   const preview=content.querySelector('audio');preview.src=s.url
   $('redo').onclick=()=>{preview.pause();recorder()}
   $('keep').onclick=async()=>{
    preview.pause()
    const now=new Date()
    const n={id:'local-'+Date.now(),mine:true,blob,sec,day:now.toLocaleDateString('en-GB',{day:'numeric',month:'short'}),time:now.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'})}
    $('keep').disabled=true;$('redo').disabled=true
    n.url=URL.createObjectURL(blob)
    try{const {url,...stored}=n;await dbAction('put',stored)}catch{n.temp=true}
    notes.push(n);if(s===recordSession)panel.close()
    choose(notes.length-1);notify(n.temp?'Storage unavailable. This tape lasts until you leave.':'Recording kept in this browser')
   }
  }
  rec.start();s.start=performance.now()
  content.innerHTML='<div class="rec"><p>Recording your reply</p><div class="live">'+around(31,i=>'<b style="animation-delay:-'+(i*0.39)+'s"></b>')+'</div><h3 id="elapsed">0:00</h3><button class="primary" id="stop"><i>'+icon('stop')+'</i>Stop recording</button></div>'
  const stop=()=>{clearInterval(s.timer);if(rec.state==='recording')rec.stop()}
  $('stop').onclick=stop
  s.timer=setInterval(()=>{const elapsed=(performance.now()-s.start)/1000;if($('elapsed'))$('elapsed').textContent=clock(elapsed);if(elapsed>=60)stop()},200)
 }catch(e){if(s===recordSession)recorder(e.name==='NotAllowedError'?'Microphone access is off. Allow it in your browser to record, or try the sample below.':'No microphone is available. Connect one or try the sample below.')}
}
window.addEventListener('pagehide',()=>{halt();discard();if(panel.open)panel.close()})
