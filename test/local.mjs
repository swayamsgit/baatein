import worker from '../src/index.js';
import { readFile } from 'node:fs/promises';

const env = { SARVAM_API_KEY: process.env.SARVAM_API_KEY, ASSETS: { fetch: async () => new Response('static', { status: 200 }) } };
const wav = await readFile('/tmp/test_en.wav');

let fd = new FormData();
fd.append('file', new Blob([wav], { type: 'audio/wav' }), 'clip.wav');
fd.append('name', 'Test Voice');
fd.append('language', 'en-IN');
let res = await worker.fetch(new Request('https://x/api/voice', { method: 'POST', body: fd }), env);
let data = await res.json();
console.log('enrol', res.status, JSON.stringify(data).slice(0, 200));
const voiceId = data.voiceId;

fd = new FormData();
fd.append('file', new Blob([wav], { type: 'audio/wav' }), 'note.wav');
fd.append('fromLang', 'en-IN');
fd.append('toLang', 'od-IN');
fd.append('voiceId', voiceId);
res = await worker.fetch(new Request('https://x/api/note', { method: 'POST', body: fd }), env);
data = await res.json();
console.log('note', res.status, JSON.stringify({ original: data.original, translated: data.translated, lang: data.lang, voice: data.voice, chunks: (data.audio||[]).length, err: data.error }));

res = await worker.fetch(new Request('https://x/api/digest', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ notes: [{ who: 'Ma', original: data.original }], toLang: 'od-IN', voiceId }),
}), env);
const dg = await res.json();
console.log('digest', res.status, JSON.stringify({ text: (dg.text||'').slice(0, 220), chunks: (dg.audio||[]).length, err: dg.error }));
