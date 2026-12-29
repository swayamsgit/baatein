/**
 * Baatein — say it in your language, hear it in theirs.
 *
 * A voice-note thread between two people who don't share a language.
 * Each person records once; from then on every note is heard in the
 * listener's language, in the speaker's own cloned voice.
 *
 * Sarvam APIs used:
 *   Saaras v4        POST /speech-to-text   (transcribe the note)
 *   Mayura           POST /translate        (carry it into the other language)
 *   Instant cloning  POST /voices/create    (a voice from 10-15s of speech)
 *                    POST /voices/clone     (that voice speaking the other language)
 *   Bulbul v4 Flash  POST /text-to-speech   (a stock voice when nobody has enrolled)
 *   Sarvam 105B      POST /v2/chat/completions (the thread, gathered into one note)
 */

const SARVAM = 'https://api.sarvam.ai';
const MAX_CLONE_CHARS = 900;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

function key(env) {
  const k = env.SARVAM_API_KEY;
  if (!k) throw new Error('SARVAM_API_KEY is not set on this deployment');
  return k;
}

async function sarvam(path, init, env) {
  const res = await fetch(SARVAM + path, {
    ...init,
    headers: { 'api-subscription-key': key(env), ...(init.headers || {}) },
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = { raw: text }; }
  if (!res.ok) {
    const err = new Error(data?.error?.message || data?.message || `Sarvam ${path} failed`);
    err.status = res.status;
    err.detail = data;
    throw err;
  }
  return data;
}

/** Transcribe a note in the language it was spoken in. */
async function transcribe(file, lang, env) {
  const fd = new FormData();
  fd.append('file', file, file.name || 'note.wav');
  fd.append('model', 'saaras:v4');
  fd.append('mode', 'transcribe');
  if (lang) fd.append('language_code', lang);
  const data = await sarvam('/speech-to-text', { method: 'POST', body: fd }, env);
  return (data.transcript || '').trim();
}

/** Transcribe with an explicit Saaras mode (translate hands back English directly). */
async function transcribeMode(file, lang, mode, env) {
  const fd = new FormData();
  fd.append('file', file, file.name || 'note.wav');
  fd.append('model', 'saaras:v4');
  fd.append('mode', mode);
  if (lang) fd.append('language_code', lang);
  const data = await sarvam('/speech-to-text', { method: 'POST', body: fd }, env);
  return (data.transcript || '').trim();
}

/** Carry text from one language to the other. */
async function translate(text, from, to, env) {
  if (!text) return '';
  if (from === to) return text;
  const data = await sarvam('/translate', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      input: text,
      source_language_code: from,
      target_language_code: to,
      model: 'sarvam-translate:v1',
    }),
  }, env);
  return (data.translated_text || '').trim();
}

/** Speak text in a cloned voice, in chunks the endpoint accepts. */
async function speakInClone(text, lang, voiceId, env) {
  const chunks = [];
  let rest = text;
  while (rest.length && chunks.length < 8) {
    let cut = Math.min(rest.length, MAX_CLONE_CHARS);
    if (cut < rest.length) {
      const stop = Math.max(rest.lastIndexOf('. ', cut), rest.lastIndexOf('। ', cut), rest.lastIndexOf('\n', cut));
      if (stop > 200) cut = stop + 1;
    }
    chunks.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  const audios = [];
  for (const chunk of chunks) {
    if (!chunk) continue;
    const fd = new FormData();
    fd.append('voice_id', voiceId);
    fd.append('text', chunk);
    fd.append('language_code', lang);
    const data = await sarvam('/voices/clone', { method: 'POST', body: fd }, env);
    const b64 = data.audio_b64 || data.audio;
    if (b64) audios.push(b64);
  }
  return audios;
}

/** A stock Bulbul voice, used before anyone has enrolled their own. */
async function speakStock(text, lang, env) {
  const data = await sarvam('/text-to-speech', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      text: text.slice(0, 2400),
      language_code: lang,
      model: 'bulbul:v4-flash',
      speech_sample_rate: 22050,
    }),
  }, env);
  return data.audios || [];
}

/** The whole thread, gathered into one short note in the listener's language. */
async function digest(notes, toLang, env) {
  const lines = notes.slice(-12).map((n) => `${n.who}: ${n.original}`).join('\n');
  const data = await sarvam('/v2/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model: 'sarvam-105b',
      temperature: 0.3,
      max_tokens: 1600,
      messages: [
        {
          role: 'system',
          content:
            'You gather a family voice-note thread into one short spoken update. ' +
            'Write 3 to 5 sentences, warm and plain, as if telling someone what their family said. ' +
            'Keep every fact, date and name exactly as given. No lists, no headings, no emoji. ' +
            `Write only in the language with BCP-47 code ${toLang}.`,
        },
        { role: 'user', content: lines },
      ],
    }),
  }, env);
  return (data.choices?.[0]?.message?.content || '').trim();
}

async function handleApi(request, url, env) {
  const path = url.pathname;

  if (path === '/api/health') {
    return json({ ok: true, service: 'baatein' });
  }

  try {
    if (path === '/api/voice' && request.method === 'POST') {
      const form = await request.formData();
      const file = form.get('file');
      const name = (form.get('name') || 'voice').toString().slice(0, 100);
      const lang = (form.get('language') || 'en-IN').toString();
      if (!file) return json({ error: 'no audio' }, 400);
      const fd = new FormData();
      fd.append('file', file, file.name || 'clip.wav');
      fd.append('name', name);
      fd.append('language', lang);
      const data = await sarvam('/voices/create', { method: 'POST', body: fd }, env);
      const voiceId = data?.data?.voice_id || data?.voice_id;
      return json({ voiceId, referenceText: data?.data?.reference_text || '' });
    }

    if ((path === '/api/note' || path === '/api/note-text') && request.method === 'POST') {
      let original = '';
      let fromLang;
      let toLang;
      let voiceId = '';
      let file = null;
      let english = '';

      if (path === '/api/note') {
        const form = await request.formData();
        file = form.get('file');
        fromLang = (form.get('fromLang') || 'en-IN').toString();
        toLang = (form.get('toLang') || 'en-IN').toString();
        voiceId = (form.get('voiceId') || '').toString();
        if (!file) return json({ error: 'no audio' }, 400);
        if (toLang === 'en-IN' && fromLang !== 'en-IN') {
          // Saaras can hand back the English directly, so skip the extra hop.
          original = await transcribeMode(file, fromLang, 'transcribe', env);
          english = await transcribeMode(file, fromLang, 'translate', env);
        } else {
          original = await transcribe(file, fromLang, env);
        }
      } else {
        const body = await request.json();
        original = (body.text || '').toString();
        fromLang = body.fromLang || 'en-IN';
        toLang = body.toLang || 'en-IN';
        voiceId = body.voiceId || '';
      }

      if (!original) {
        return json({ error: 'I did not catch any speech in that. Try again, a little closer to the mic.' }, 422);
      }
      const translated = english || await translate(original, fromLang, toLang, env);
      const spoken = translated || original;
      const chunks = voiceId
        ? await speakInClone(spoken, toLang, voiceId, env)
        : await speakStock(spoken, toLang, env);

      return json({ original, translated, lang: toLang, audio: chunks, voice: voiceId ? 'clone' : 'stock' });
    }

    if (path === '/api/digest' && request.method === 'POST') {
      const body = await request.json();
      const text = await digest(body.notes || [], body.toLang || 'en-IN', env);
      const chunks = body.voiceId
        ? await speakInClone(text, body.toLang, body.voiceId, env)
        : await speakStock(text, body.toLang, env);
      return json({ text, audio: chunks });
    }

    return json({ error: 'not found' }, 404);
  } catch (err) {
    return json(
      { error: err.message || 'something went wrong', detail: err.detail || null },
      err.status && err.status >= 400 && err.status < 600 ? err.status : 500,
    );
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) return handleApi(request, url, env);
    return env.ASSETS.fetch(request);
  },
};
