// Baatein — client
// Records a note, sends it through the Sarvam pipeline, plays it back in the
// listener's language in the speaker's own cloned voice. Live mode does the
// same sentence by sentence while a call is happening on speaker.

const LANGS = {
  'od-IN': 'Odia', 'hi-IN': 'Hindi', 'en-IN': 'English', 'bn-IN': 'Bengali',
  'ta-IN': 'Tamil', 'te-IN': 'Telugu', 'mr-IN': 'Marathi', 'kn-IN': 'Kannada',
  'ml-IN': 'Malayalam', 'gu-IN': 'Gujarati', 'pa-IN': 'Punjabi',
};

const state = {
  people: {
    a: { name: 'You', lang: 'od-IN', voiceId: '' },
    b: { name: 'Ma', lang: 'en-IN', voiceId: '' },
  },
  messages: [],
  speaker: 'a',
  recorder: null,
  chunks: [],
  stream: null,
  startedAt: 0,
  timerId: null,
  maxMs: 30000,
  busy: false,
  live: false,
  liveBusy: false,
  liveLines: 0,
  liveStartedAt: 0,
  liveTimerId: null,
};

const $ = (id) => document.getElementById(id);

// ---------- persistence ----------
function save() {
  try {
    localStorage.setItem('baatein.v1', JSON.stringify({
      people: state.people,
      messages: state.messages.map((m) => ({
        who: m.who, original: m.original, translated: m.translated, lang: m.lang, at: m.at,
      })),
    }));
  } catch (e) { /* private mode */ }
}

function load() {
  try {
    const raw = localStorage.getItem('baatein.v1');
    if (!raw) return;
    const data = JSON.parse(raw);
    if (data.people) state.people = { ...state.people, ...data.people };
    if (Array.isArray(data.messages)) state.messages = data.messages;
  } catch (e) { /* ignore */ }
}

// ---------- audio ----------
async function mic() {
  if (state.stream && state.stream.active) return state.stream;
  state.stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
  });
  return state.stream;
}

function encodeWav(buffer, sampleRate = 16000) {
  const src = buffer.getChannelData(0);
  const ratio = buffer.sampleRate / sampleRate;
  const length = Math.floor(src.length / ratio);
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) out[i] = src[Math.floor(i * ratio)];

  const bytes = new ArrayBuffer(44 + length * 2);
  const view = new DataView(bytes);
  const write = (offset, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };
  write(0, 'RIFF');
  view.setUint32(4, 36 + length * 2, true);
  write(8, 'WAVE');
  write(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, 'data');
  view.setUint32(40, length * 2, true);
  let offset = 44;
  for (let i = 0; i < length; i++) {
    const s = Math.max(-1, Math.min(1, out[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }
  return new Blob([bytes], { type: 'audio/wav' });
}

async function toWav(blob) {
  const arr = await blob.arrayBuffer();
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const decoded = await ctx.decodeAudioData(arr.slice(0));
  const wav = encodeWav(decoded, 16000);
  ctx.close();
  return wav;
}

function b64ToBlob(b64, type = 'audio/wav') {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

const player = new Audio();

function play(chunks) {
  return new Promise((resolve) => {
    const queue = (chunks || []).slice();
    const next = async () => {
      const chunk = queue.shift();
      if (!chunk) { resolve(); return; }
      player.src = URL.createObjectURL(b64ToBlob(chunk));
      player.onended = next;
      player.onerror = next;
      try { await player.play(); } catch (e) { resolve(); }
    };
    next();
  });
}

// ---------- recording ----------
function recordOnce(maxMs) {
  return new Promise(async (resolve) => {
    const stream = await mic();
    const chunks = [];
    const rec = new MediaRecorder(stream, { audioBitsPerSecond: 64000 });
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    rec.onstop = () => resolve(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }));
    state.recorder = rec;
    rec.start();
    state.startedAt = Date.now();
    state.maxMs = maxMs;
    state.timerId = setInterval(() => {
      const ms = Date.now() - state.startedAt;
      if (state.onTick) state.onTick(ms);
      if (ms >= maxMs) stopRecording();
    }, 100);
  });
}

function stopRecording() {
  if (state.recorder && state.recorder.state !== 'inactive') state.recorder.stop();
  clearInterval(state.timerId);
  state.recorder = null;
}

// ---------- setup ----------
function labelPeople() {
  $('thread-title').textContent = `${state.people.a.name} · ${state.people.b.name}`;
  $('thread-sub').textContent = `${LANGS[state.people.a.lang]} ⇄ ${LANGS[state.people.b.lang]}`;
  document.querySelector('[data-speaker="a"]').textContent = state.people.a.name || 'You';
  document.querySelector('[data-speaker="b"]').textContent = state.people.b.name || 'Them';
}

async function enroll(which) {
  const btn = $('enroll-' + which);
  const status = $('status-' + which);
  if (state.recorder) return;

  btn.classList.add('ready');
  btn.textContent = 'Listening… read the line above';
  status.className = 'status rec';
  status.textContent = 'Recording 12 seconds. Speak in a quiet room.';
  state.onTick = (ms) => { status.textContent = `Recording… ${Math.round((12000 - ms) / 1000)}s left`; };

  const blob = await recordOnce(12000);
  state.onTick = null;
  btn.classList.remove('ready');
  btn.textContent = 'Building the voice…';
  btn.disabled = true;
  status.className = 'status';
  status.textContent = 'Building the voice from your clip…';

  try {
    const wav = await toWav(blob);
    const fd = new FormData();
    fd.append('file', wav, 'clip.wav');
    fd.append('name', `${state.people[which].name || which}-baatein`);
    fd.append('language', state.people[which].lang);
    const res = await fetch('/api/voice', { method: 'POST', body: fd });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'could not build the voice');
    state.people[which].voiceId = data.voiceId;
    btn.textContent = 'Voice ready';
    btn.classList.add('ready');
    status.textContent = 'Saved. This is the voice the other side will hear.';
    save();
  } catch (err) {
    btn.textContent = 'Record 12 seconds';
    status.textContent = err.message;
  } finally {
    btn.disabled = false;
  }
}

// ---------- thread ----------
function renderMessage(msg) {
  const wrap = document.createElement('div');
  wrap.className = 'msg ' + msg.who;

  const who = document.createElement('div');
  who.className = 'who';
  who.textContent = state.people[msg.who].name || msg.who;

  const main = document.createElement('div');
  main.className = 'main';
  main.textContent = msg.translated;

  const other = document.createElement('div');
  other.className = 'orig';
  other.textContent = msg.original;
  other.style.display = 'none';

  const meta = document.createElement('div');
  meta.className = 'meta';

  if (msg.audio && msg.audio.length) {
    const hear = document.createElement('button');
    hear.className = 'play';
    hear.textContent = '▶ hear it';
    hear.onclick = () => play(msg.audio);
    meta.appendChild(hear);
  }

  if (msg.original && msg.original !== msg.translated) {
    const toggle = document.createElement('button');
    toggle.className = 'play';
    const otherLang = msg.who === 'a' ? state.people.a.lang : state.people.b.lang;
    toggle.textContent = `read in ${LANGS[otherLang]}`;
    toggle.onclick = () => {
      const showingOther = other.style.display !== 'none';
      if (showingOther) {
        other.style.display = 'none';
        main.textContent = msg.translated;
        toggle.textContent = `read in ${LANGS[otherLang]}`;
      } else {
        other.style.display = 'block';
        main.textContent = msg.original;
        toggle.textContent = `read in ${LANGS[msg.lang]}`;
      }
    };
    meta.appendChild(toggle);
  }

  const lang = document.createElement('span');
  lang.className = 'lang';
  lang.textContent = LANGS[msg.lang] || msg.lang;
  meta.appendChild(lang);

  wrap.append(who, main, other, meta);
  $('messages').appendChild(wrap);
}

function renderThread() {
  $('messages').innerHTML = '';
  if (!state.messages.length) {
    const p = document.createElement('p');
    p.className = 'empty';
    p.textContent = 'Nobody has said anything yet. Record the first note.';
    $('messages').appendChild(p);
  } else {
    state.messages.forEach(renderMessage);
  }
  $('messages').scrollTop = $('messages').scrollHeight;
}

async function sendNote(blob) {
  const from = state.speaker;
  const to = from === 'a' ? 'b' : 'a';
  const speaker = state.people[from];
  const listener = state.people[to];
  const hint = $('hint');
  const micBtn = $('mic');

  micBtn.classList.add('working');
  micBtn.classList.remove('rec');
  $('mic-label').textContent = 'Listening back…';
  hint.textContent = `Carrying it into ${LANGS[listener.lang]} in ${speaker.name}'s voice…`;

  try {
    const wav = await toWav(blob);
    const fd = new FormData();
    fd.append('file', wav, 'note.wav');
    fd.append('fromLang', speaker.lang);
    fd.append('toLang', listener.lang);
    if (speaker.voiceId) fd.append('voiceId', speaker.voiceId);
    const res = await fetch('/api/note', { method: 'POST', body: fd });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'could not carry the note');

    const msg = {
      who: from, original: data.original, translated: data.translated,
      lang: data.lang, audio: data.audio, at: Date.now(),
    };
    state.messages.push(msg);
    save();
    renderThread();
    play(data.audio);
    hint.textContent = data.voice === 'clone'
      ? `Heard in ${LANGS[listener.lang]}, in ${speaker.name}'s own voice.`
      : `Heard in ${LANGS[listener.lang]}. Record 12 seconds to hear it in ${speaker.name}'s own voice.`;
  } catch (err) {
    hint.textContent = err.message;
  } finally {
    micBtn.classList.remove('working');
    $('mic-label').textContent = 'Tap to talk';
  }
}

async function sendTyped(text) {
  const from = state.speaker;
  const to = from === 'a' ? 'b' : 'a';
  const speaker = state.people[from];
  const listener = state.people[to];
  $('typed-hint').textContent = 'Carrying it over…';
  try {
    const res = await fetch('/api/note-text', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        text, fromLang: speaker.lang, toLang: listener.lang, voiceId: speaker.voiceId,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'could not carry it');
    state.messages.push({
      who: from, original: data.original, translated: data.translated,
      lang: data.lang, audio: data.audio, at: Date.now(),
    });
    save();
    renderThread();
    play(data.audio);
    $('typed-text').value = '';
    $('typed-hint').textContent = 'It is carried over and spoken in the same voice.';
  } catch (err) {
    $('typed-hint').textContent = err.message;
  }
}

// ---------- live ----------
async function liveLoop() {
  if (!state.live) return;
  const from = state.speaker;
  const to = from === 'a' ? 'b' : 'a';
  const speaker = state.people[from];
  const listener = state.people[to];

  let blob;
  try {
    blob = await recordOnce(6000);
  } catch (err) {
    $('live-hint').textContent = err.message;
    stopLive();
    return;
  }
  if (!state.live) return;

  try {
    const wav = await toWav(blob);
    const fd = new FormData();
    fd.append('file', wav, 'live.wav');
    fd.append('fromLang', speaker.lang);
    fd.append('toLang', listener.lang);
    if (speaker.voiceId) fd.append('voiceId', speaker.voiceId);
    const res = await fetch('/api/note', { method: 'POST', body: fd });
    const data = await res.json();
    if (res.ok && data.original) {
      state.liveLines += 1;
      const line = document.createElement('div');
      line.className = 'live-line ' + from;
      line.innerHTML = '<div class="live-who"></div><div class="live-main"></div><div class="live-orig"></div>';
      line.querySelector('.live-who').textContent = `${speaker.name} · ${LANGS[speaker.lang]}`;
      line.querySelector('.live-main').textContent = data.translated;
      line.querySelector('.live-orig').textContent = data.original;
      $('live-lines').appendChild(line);
      $('live-lines').scrollTop = $('live-lines').scrollHeight;
      await play(data.audio);
    } else if (data.error) {
      $('live-hint').textContent = data.error;
    }
  } catch (err) {
    $('live-hint').textContent = err.message;
  }

  if (state.live) liveLoop();
}

function startLive() {
  state.live = true;
  state.liveStartedAt = Date.now();
  $('live-btn').textContent = 'Stop listening';
  $('live-btn').classList.add('rec');
  $('live-hint').textContent = 'Listening. Speak normally, one thought at a time.';
  state.liveTimerId = setInterval(() => {
    const s = Math.floor((Date.now() - state.liveStartedAt) / 1000);
    $('live-timer').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }, 500);
  liveLoop();
}

function stopLive() {
  state.live = false;
  clearInterval(state.liveTimerId);
  stopRecording();
  $('live-btn').textContent = 'Start listening';
  $('live-btn').classList.remove('rec');
  $('live-hint').textContent = 'Stopped.';
}

// ---------- wiring ----------
function wire() {
  ['a', 'b'].forEach((which) => {
    $('name-' + which).value = state.people[which].name;
    $('lang-' + which).value = state.people[which].lang;
    $('name-' + which).oninput = (e) => {
      state.people[which].name = e.target.value.slice(0, 24) || (which === 'a' ? 'You' : 'Them');
      labelPeople();
      save();
    };
    $('lang-' + which).onchange = (e) => {
      state.people[which].lang = e.target.value;
      labelPeople();
      save();
    };
    $('enroll-' + which).onclick = () => enroll(which);
    if (state.people[which].voiceId) {
      $('enroll-' + which).textContent = 'Voice ready';
      $('enroll-' + which).classList.add('ready');
      $('status-' + which).textContent = 'Saved. This is the voice the other side will hear.';
    }
  });

  $('start').onclick = () => {
    $('setup').classList.add('hidden');
    $('tabs').classList.remove('hidden');
    $('thread').classList.remove('hidden');
    $('digest').classList.remove('hidden');
    labelPeople();
    renderThread();
  };

  $('reset').onclick = () => {
    if (!confirm('Clear the thread and both voices?')) return;
    localStorage.removeItem('baatein.v1');
    location.reload();
  };

  document.querySelectorAll('.chip').forEach((chip) => {
    chip.onclick = () => {
      state.speaker = chip.dataset.speaker;
      document.querySelectorAll('.chip').forEach((c) => c.classList.toggle('active', c === chip));
      labelPeople();
    };
  });

  document.querySelectorAll('.tab').forEach((tab) => {
    tab.onclick = () => {
      const name = tab.dataset.tab;
      document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t === tab));
      $('thread').classList.toggle('hidden', name !== 'thread');
      $('live').classList.toggle('hidden', name !== 'live');
      if (name !== 'live' && state.live) stopLive();
    };
  });

  $('mic').onclick = async () => {
    if (state.recorder) { stopRecording(); return; }
    if (state.busy) return;
    if (!state.recorder) {
      state.busy = true;
      $('mic').classList.add('rec');
      $('mic-label').textContent = 'Listening… tap to send';
      state.onTick = (ms) => { $('timer').textContent = `0:${String(Math.floor(ms / 1000)).padStart(2, '0')}`; };
      const blob = await recordOnce(30000);
      state.onTick = null;
      $('timer').textContent = '0:00';
      state.busy = false;
      await sendNote(blob);
    }
  };

  $('typed-send').onclick = () => {
    const text = $('typed-text').value.trim();
    if (text) sendTyped(text);
  };
  $('typed-text').onkeydown = (e) => {
    if (e.key === 'Enter') $('typed-send').click();
  };

  $('live-btn').onclick = () => {
    if (state.live) stopLive();
    else startLive();
  };

  $('digest-btn').onclick = async () => {
    if (!state.messages.length) {
      $('digest-text').textContent = 'Nothing to gather yet.';
      return;
    }
    const last = state.messages[state.messages.length - 1];
    const speaker = state.people[last.who];
    const listener = state.people[last.who === 'a' ? 'b' : 'a'];
    $('digest-text').textContent = 'Gathering the thread…';
    try {
      const res = await fetch('/api/digest', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          notes: state.messages.map((m) => ({ who: state.people[m.who].name || m.who, original: m.original })),
          toLang: listener.lang,
          voiceId: speaker.voiceId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'could not gather it');
      $('digest-text').textContent = data.text;
      play(data.audio);
    } catch (err) {
      $('digest-text').textContent = err.message;
    }
  };

  $('export-btn').onclick = () => {
    const lines = state.messages.map((m) => {
      const who = state.people[m.who].name || m.who;
      const when = new Date(m.at).toLocaleString();
      return `[${when}] ${who} (${LANGS[m.who === 'a' ? state.people.a.lang : state.people.b.lang]})\n  said: ${m.original}\n  heard: ${m.translated} (${LANGS[m.lang]})\n`;
    });
    const blob = new Blob([`Baatein — ${state.people.a.name} and ${state.people.b.name}\n\n${lines.join('\n')}`], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'baatein-transcript.txt';
    a.click();
  };
}

load();
wire();
labelPeople();
