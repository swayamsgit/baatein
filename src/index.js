/**
 * Baatein — say it in your language, hear it in theirs.
 *
 * A voice-note thread between two people who don't share a language.
 * Each person records once; from then on every note is heard in the
 * listener's language, in the speaker's own cloned voice.
 *
 * Sarvam APIs used, each where it does real work:
 *   Saaras v4            POST /speech-to-text          listen to the note
 *   Sarvam Translate     POST /translate               carry the meaning across
 *   Instant Voice Cloning POST /voices/create          a voice from 12 seconds
 *                         POST /voices/clone           that voice in another language
 *   Bulbul v4 Flash      POST /text-to-speech          the fallback voice
 *   Language ID          POST /text-lid                "Auto": work out which language was typed
 *   Transliteration      POST /transliterate           names left in Latin script, written in the reader's script
 *   Document AI          POST /doc-ai/v1/job/parse     a letter or a bill, read out and carried across
 *   Sarvam 105B          POST /v2/chat/completions     the thread gathered into one note
 */

const SARVAM = 'https://api.sarvam.ai';
const MAX_CLONE_CHARS = 900;
const INDIC = new Set(['od-IN', 'hi-IN', 'bn-IN', 'gu-IN', 'kn-IN', 'ml-IN', 'mr-IN', 'pa-IN', 'ta-IN', 'te-IN']);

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
  const buf = await res.arrayBuffer();
  let text;
  if (buf.byteLength > 2 && new Uint8Array(buf)[0] === 0x1f && new Uint8Array(buf)[1] === 0x8b) {
    // Some Document AI endpoints hand back gzip whatever we asked for.
    const stream = new Response(buf).body.pipeThrough(new DecompressionStream('gzip'));
    text = await new Response(stream).text();
  } else {
    text = new TextDecoder().decode(buf);
  }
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

/** Listen to a note. With no language code Saaras works out the language itself. */
async function transcribe(file, lang, env) {
  const fd = new FormData();
  fd.append('file', file, file.name || 'note.wav');
  fd.append('model', 'saaras:v4');
  fd.append('mode', 'transcribe');
  if (lang && lang !== 'auto') fd.append('language_code', lang);
  const data = await sarvam('/speech-to-text', { method: 'POST', body: fd }, env);
  return {
    transcript: (data.transcript || '').trim(),
    language: data.language_code || (lang === 'auto' ? '' : lang),
  };
}

/** Write Latin letters back in the script they came from. */
async function transliterateText(text, lang, env) {
  const data = await sarvam('/transliterate', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      input: String(text || '').slice(0, 500),
      source_language_code: 'en-IN',
      target_language_code: srvCode(lang),
      numerals_format: 'native',
    }),
  }, env);
  return (data.transliterated_text || '').trim();
}

/** Which language is this text? Used when someone types instead of speaking. */
async function identify(text, env) {
  const data = await sarvam('/text-lid', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ input: text.slice(0, 1000) }),
  }, env);
  return data.language_code || '';
}

/**
 * Language detection that does not get fooled by an Indian name inside English
 * text: Latin script with an Indic guess means the words are English.
 */
async function sourceLang(text, env) {
  const data = await sarvam('/text-lid', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ input: text.slice(0, 1000) }),
  }, env).catch(() => ({}));
  const code = data.language_code || '';
  if (data.script_code === 'Latn' && code && code !== 'en-IN') return 'en-IN';
  return code || 'en-IN';
}

/**
 * Family notes are often typed in Latin letters: "aji office re meeting karibi".
 * The language detector calls that English, and an English target then hands the
 * Odia straight back, so the reader hears gibberish. Ask the model to carry it
 * into English when that happens. Anything already in English comes back as is.
 */
async function romanToEnglish(text, env) {
  try {
    const data = await sarvam('/v2/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: 'sarvam-105b-conversations',
        temperature: 0.1,
        max_tokens: 600,
        messages: [
          {
            role: 'system',
            content:
              'You are given a family voice note. It may be English, or it may be Odia, Hindi, Bengali, ' +
              'Tamil, Telugu, Kannada, Malayalam, Gujarati or Punjabi written in Latin letters. ' +
              'If it is English, repeat it unchanged. If it is an Indian language, give its meaning in ' +
              'natural spoken English, keeping names and places as they sound. ' +
              'Read the whole note as one Indian language before deciding: words that look English, such as ' +
              'mu, to, pai, re, karichi, aji, kana, nahi, bhala, are usually that language written in Latin letters, ' +
              'not English. For example "aji sakale mu to pai pitha karichi" means "I made pitha for you this morning". ' +
              'Reply with the note only: no quotes, no explanation.',
          },
          { role: 'user', content: text.slice(0, 1200) },
        ],
      }),
    }, env);
    const said = deMark(String(data?.choices?.[0]?.message?.content || '').trim());
    /* A short answer to a long note is a truncated one, not a translation. */
    const sound = (out) => out && out.length >= Math.min(12, text.length * 0.5);
    if (sound(said) && said !== text) return said;
    /* Handed back untouched: it is English, and there is nothing to carry. */
    if (said === text) return '';
    /* It came back untouched, which means the model read it as English. Say it plainly. */
    const again = await sarvam('/v2/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: 'sarvam-105b',
        temperature: 0.1,
        max_tokens: 5000,
        messages: [
          {
            role: 'system',
            content:
              'This note is an Indian language written in Latin letters, most often Odia or Hindi. ' +
              'Give its meaning in natural spoken English, keeping names and places as they sound. ' +
              'Reply with the English only: no quotes, no explanation.',
          },
          { role: 'user', content: text.slice(0, 1200) },
        ],
      }),
    }, env).catch(() => null);
    const last = deMark(String(again?.choices?.[0]?.message?.content || '').trim());
    return sound(last) ? last : '';
  } catch { return ''; }
}

/** Carry text from one language to the other. */
/** Break a long letter on sentence ends, so the translate endpoint never truncates. */
function chunks(text, size = 850) {
  const parts = [];
  let rest = text.trim();
  while (rest.length > size) {
    let cut = Math.max(rest.lastIndexOf('. ', size), rest.lastIndexOf('\n', size), rest.lastIndexOf('। ', size));
    if (cut < size * 0.4) cut = size;
    else cut += 1;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

async function translate(text, from, to, env) {
  if (!text) return '';
  if (srvCode(from || '') === srvCode(to)) return text;
  const out = [];
  for (const part of chunks(text)) {
    if (!part) continue;
    const data = await sarvam('/translate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        input: part,
        source_language_code: srvCode(from || 'auto'),
        target_language_code: srvCode(to),
        model: 'sarvam-translate:v1',
      }),
    }, env);
    out.push((data.translated_text || '').trim());
  }
  return out.filter(Boolean).join(' ').trim();
}

/**
 * Names and English words often survive a translation in Latin script, which
 * reads wrong to someone who only reads Odia. Transliterate the few that are
 * left, so "Beta" comes out as ବେଟା. At most three, so a note stays quick.
 */
async function fixLatinWords(text, toLang, env) {
  if (!text || !INDIC.has(toLang)) return text;
  const words = [...new Set((text.match(/\b[A-Za-z][A-Za-z'’]{2,}\b/g) || []))]
    .filter((w) => w.length < 20 && w !== w.toUpperCase())
    .slice(0, 3);
  if (!words.length) return text;
  /* One round trip for all of them: three in a row cost a second of the note. */
  const pairs = await Promise.all(words.map(async (word) => {
    try {
      const data = await sarvam('/transliterate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          input: word,
          source_language_code: 'en-IN',
          target_language_code: toLang,
          numerals_format: 'native',
        }),
      }, env);
      return [word, (data.transliterated_text || '').trim()];
    } catch { return [word, '']; /* a missing transliteration is not worth failing a note over */ }
  }));
  let out = text;
  for (const [word, replacement] of pairs) {
    if (replacement && replacement !== word) {
      out = out.replace(new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g'), replacement);
    }
  }
  return out;
}

/** The endpoint takes about 900 characters at a time; a long letter is cut on a
 *  sentence end so each piece can be spoken while the next one is still being made. */
function cloneChunks(text) {
  const chunks = [];
  let rest = String(text || '');
  while (rest.length && chunks.length < 8) {
    let cut = Math.min(rest.length, MAX_CLONE_CHARS);
    if (cut < rest.length) {
      const stop = Math.max(rest.lastIndexOf('. ', cut), rest.lastIndexOf('। ', cut), rest.lastIndexOf('\n', cut));
      if (stop > 200) cut = stop + 1;
    }
    chunks.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  return chunks.filter(Boolean);
}

/** One piece of text, in a cloned voice. */
async function speakCloneChunk(chunk, lang, voiceId, env) {
  const fd = new FormData();
  fd.append('voice_id', voiceId);
  fd.append('text', chunk);
  fd.append('language_code', srvCode(lang));
  const data = await sarvam('/voices/clone', { method: 'POST', body: fd }, env);
  return data.audio_b64 || data.audio || '';
}

/** Speak text in a cloned voice, in chunks the endpoint accepts. */
async function speakInClone(text, lang, voiceId, env) {
  /* Chunks are independent, so they are asked for together and stitched in order. */
  const parts = await Promise.all(cloneChunks(text).map((chunk) => speakCloneChunk(chunk, lang, voiceId, env)));
  return parts.filter(Boolean);
}

/** Bulbul v4-flash persona per app language. Speakers are model-specific: these
 *  names are only valid for bulbul:v4-flash, which every spoken line asks for. */
const STOCK = {
  0: {
    'en-IN': 'aparna_en_companion', 'or-IN': 'rashmita_or_companion', 'hi-IN': 'roopa_hi_companion',
    'bn-IN': 'roopa_bn_conversational', 'ta-IN': 'meenakshi_ta_narration', 'te-IN': 'sravani_te_companion',
    'mr-IN': 'ishita_mr_conversational', 'kn-IN': 'chaitra_kn_conversation', 'ml-IN': 'anagha_ml_companion',
    'gu-IN': 'pooja_gu_conversational', 'pa-IN': 'harpreet_pa_narration',
  },
  1: {
    'en-IN': 'dev_en_conversational', 'or-IN': 'niranjan_or_companion', 'hi-IN': 'rahul_hi_conversational',
    'bn-IN': 'arnab_bn_conversation', 'ta-IN': 'ilango_ta_customer', 'te-IN': 'charan_te_companion',
    'mr-IN': 'nilesh_mr_conversation', 'kn-IN': 'chetan_kn_conversation', 'ml-IN': 'midhun_ml_companion',
    'gu-IN': 'bhavik_gu_conversation', 'pa-IN': 'anand_pa_conversation',
  },
};
/** Two different people should never sound like one voice. */
/* Only these have a bulbul:v4-flash voice; the rest are read as text. */
const VOICE_CODES = new Set(['en-IN','or-IN','hi-IN','bn-IN','ta-IN','te-IN','mr-IN','kn-IN','ml-IN','gu-IN','pa-IN']);
const speakerFor = (code, who) => (STOCK[who === 1 ? 1 : 0][code] || STOCK[0]['en-IN']);
const TTS_MODEL = 'bulbul:v4-flash';
/* Sarvam spells Odia `od-IN` on every endpoint; the browser and BCP-47 say `or-IN`. */
const SRV = { 'or-IN': 'od-IN' };
/* Which script a language is written in, and which language a script belongs to.
   Used to notice a note written in something other than the speaker's setting. */
const LANG_SCRIPT = {
  'en-IN': 'Latn', 'or-IN': 'Odia', 'od-IN': 'Odia', 'hi-IN': 'Deva', 'mr-IN': 'Deva', 'ne-IN': 'Deva',
  'bn-IN': 'Beng', 'as-IN': 'Beng', 'ta-IN': 'Taml', 'te-IN': 'Telu', 'kn-IN': 'Knda',
  'ml-IN': 'Mlym', 'gu-IN': 'Gujr', 'pa-IN': 'Guru', 'ur-IN': 'Arab',
};
const SCRIPTS = [[0x0900, 0x097f, 'Deva'], [0x0980, 0x09ff, 'Beng'], [0x0a00, 0x0a7f, 'Guru'],
  [0x0a80, 0x0aff, 'Gujr'], [0x0b00, 0x0b7f, 'Odia'], [0x0b80, 0x0bff, 'Taml'],
  [0x0c00, 0x0c7f, 'Telu'], [0x0c80, 0x0cff, 'Knda'], [0x0d00, 0x0d7f, 'Mlym'],
  [0x0600, 0x06ff, 'Arab'], [0x0041, 0x024f, 'Latn']];
/** The script a piece of text is written in, most present one wins. */
function scriptOf(text) {
  const counts = {};
  for (const ch of String(text || '')) {
    const cp = ch.codePointAt(0);
    for (const [from, to, name] of SCRIPTS) {
      if (cp >= from && cp <= to) { counts[name] = (counts[name] || 0) + 1; break; }
    }
  }
  let best = '', most = 0;
  for (const [name, n] of Object.entries(counts)) if (n > most) { most = n; best = name; }
  return best;
}
const srvCode = (code) => SRV[code] || code;

/** A stock Bulbul voice, used before anyone has enrolled their own. */
async function speakStock(text, lang, env, who = 0) {
  const base = (lang === 'auto' ? 'hi-IN' : String(lang || 'en-IN'));
  const code = (/^[a-z]{2}$/i.test(base) ? base.toLowerCase() + '-IN' : base).replace(/^od-IN$/, 'or-IN');
  if (!VOICE_CODES.has(code)) return [];
  const data = await sarvam('/text-to-speech', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      text: text.slice(0, 2400),
      language_code: srvCode(code),
      model: TTS_MODEL,
      speaker: speakerFor(code, who),
      speech_sample_rate: 22050,
    }),
  }, env);
  return data.audios || [];
}

/** The whole thread, gathered into one short note in the listener's language. */
/** Sarvam sometimes returns markdown emphasis in plain text; letters should read clean. */
const deMark = (s) => String(s || '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/\*\*/g, '').replace(/(^|\s)__(.+?)__(?=\s|$)/g, '$1$2').replace(/^\s*#+\s*/gm, '').trim()

const LANG_NAME = {'or-IN':'Odia','hi-IN':'Hindi','en-IN':'English','bn-IN':'Bengali','ta-IN':'Tamil','te-IN':'Telugu','mr-IN':'Marathi','kn-IN':'Kannada','ml-IN':'Malayalam','gu-IN':'Gujarati','pa-IN':'Punjabi','as-IN':'Assamese','ur-IN':'Urdu','ne-IN':'Nepali','sa-IN':'Sanskrit','kok-IN':'Konkani','ks-IN':'Kashmiri','sd-IN':'Sindhi','brx-IN':'Bodo','mni-IN':'Manipuri','doi-IN':'Dogri','sat-IN':'Santali','mai-IN':'Maithili'}
const langName = (code) => LANG_NAME[(code||'').replace(/^od-IN$/,'or-IN')] || code

async function digest(notes, toLang, env) {
  const lines = notes.slice(-12).map((n) => `${n.who}: ${n.original}`).join('\n');
  /* 105B sometimes spends the whole budget thinking and hands back nothing,
     so the ask is made again before falling back to the raw lines. */
  /* The conversational model answers in about a second and does not spend the
     budget thinking; the big one is kept as the second ask. */
  for (const [model, budget] of [['sarvam-105b-conversations', 900], ['sarvam-105b', 5000]]) {
  const data = await sarvam('/v2/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model,
      temperature: 0.3,
      max_tokens: budget,
      messages: [
        {
          role: 'system',
          content:
            'You gather a family voice-note thread into one short spoken update. ' +
            'Write 3 to 5 sentences, warm and plain, as if telling someone what their family said. ' +
            'Keep every fact, date and name exactly as given. No lists, no headings, no emoji. ' +
            `Write everything in ${langName(toLang)} (code ${toLang}); if a line arrives in another language, translate it and never leave a word of the other language in. ` +
            'Reply immediately with the sentences only: no analysis, no preamble, no headings.',
        },
        { role: 'user', content: lines },
      ],
    }),
  }, env);
  const said = (data.choices?.[0]?.message?.content || '').trim();
  if (said) return said;
  }
  /* Both asks came back empty: carry each line with the translator instead, so
     the note is still in the listener's language rather than a mix of two. */
  const carried = [];
  for (const n of notes.slice(-12)) {
    const one = await translate(String(n.original || ''), 'auto', toLang, env).catch(() => '');
    carried.push(one || String(n.original || ''));
  }
  return carried.filter(Boolean).join(' ');
}

/** Read a letter, a bill or a circular: Document AI turns it into text. */
async function readDocument(file, lang, env) {
  const fd = new FormData();
  fd.append('file', file, file.name || 'letter.pdf');
  if (lang && lang !== 'auto') fd.append('language', lang);
  fd.append('output_format', 'json');
  const job = await sarvam('/doc-ai/v1/job/parse', { method: 'POST', body: fd }, env);
  const id = job.job_id || job.id;
  if (!id) throw new Error('Document AI did not return a job');

  let status = job.status || 'pending';
  for (let i = 0; i < 25 && !['completed', 'partially_completed', 'failed', 'rejected'].includes(status); i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const s = await sarvam(`/doc-ai/v1/job/${id}/status`, { method: 'GET' }, env);
    status = s.status || status;
  }
  if (status === 'failed' || status === 'rejected') throw new Error(`Document AI could not read that (${status})`);

  const res = await sarvam(`/doc-ai/v1/job/${id}/results`, { method: 'GET' }, env);
  const docs = res.documents || res.result?.documents || [];
  const blocks = docs.flatMap((d) => (d.pages || []).flatMap((pg) => pg.blocks || []));
  const text = blocks
    .map((b) => String(b.text || '').replace(/<[^>]+>/g, ' ').replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .trim();
  if (!text) throw new Error('Document AI read the file but found no text in it');
  /* A government order or a long circular runs past what one reading covers. */
  return { text: text.slice(0, 2400), truncated: text.length > 2400 };
}

async function handleApi(request, url, env) {
  const path = url.pathname;

  if (path === '/api/health') return json({ ok: true, service: 'baatein' });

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
      fd.append('language', lang === 'auto' ? 'hi-IN' : lang);
      const data = await sarvam('/voices/create', { method: 'POST', body: fd }, env);
      const voiceId = data?.data?.voice_id || data?.voice_id;
      return json({ voiceId, referenceText: data?.data?.reference_text || '' });
    }

    /* The moment a voice is built, say one line in the other person's language, so
       whoever recorded it can hear that the clone carries across before they use it. */
    if (path === '/api/voice-check' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const voiceId = (body.voiceId || '').toString();
      const toLang = (body.toLang || 'en-IN').toString();
      const name = (body.name || '').toString().slice(0, 40);
      if (!voiceId) return json({ error: 'no voice' }, 400);
      const line = (name ? name + ', your voice is ready. ' : 'Your voice is ready. ') +
        'This is you, speaking ' + langName(toLang) + '.';
      const said = await translate(line, 'en-IN', toLang, env).catch(() => '');
      const text = (said || line).trim();
      const audio = await speakCloneChunk(text.slice(0, MAX_CLONE_CHARS), toLang, voiceId, env).catch(() => '');
      return json({ text, lang: toLang, audio: audio ? [audio] : [] });
    }

    if ((path === '/api/note' || path === '/api/note-text') && request.method === 'POST') {
      let original = '';
      let fromLang;
      let toLang;
      let voiceId = '';
      let detected = '';
      let who = 0;
      let wasAuto = false;

      if (path === '/api/note') {
        const form = await request.formData();
        const file = form.get('file');
        fromLang = (form.get('fromLang') || 'auto').toString();
        wasAuto = fromLang === 'auto';
        toLang = (form.get('toLang') || 'en-IN').toString();
        voiceId = (form.get('voiceId') || '').toString();
        who = Number(form.get('who')) === 1 ? 1 : 0;
        if (!file) return json({ error: 'no audio' }, 400);
        const heard = await transcribe(file, fromLang, env);
        original = heard.transcript;
        detected = heard.language || fromLang;
        if (fromLang === 'auto') fromLang = detected;
      } else {
        const body = await request.json();
        original = (body.text || '').toString();
        fromLang = body.fromLang || 'auto';
        wasAuto = fromLang === 'auto';
        toLang = body.toLang || 'en-IN';
        voiceId = body.voiceId || '';
        who = Number(body.who) === 1 ? 1 : 0;
        if (fromLang === 'auto') {
          detected = await sourceLang(original, env);
          fromLang = detected || 'en-IN';
        }
      }

      if (!original) {
        return json({ error: 'I did not catch any speech in that. Try again, a little closer to the mic.' }, 422);
      }

      /* What was actually said or typed, not what the speaker was set to. Someone
         whose language is Odia may type in Hindi, or type Odia in Latin letters;
         carrying either across as if it were Odia hands back nonsense, silently. */
      const written = scriptOf(original);
      const expected = LANG_SCRIPT[srvCode(fromLang)] || '';
      const wrongScript = written && expected && written !== expected;
      if (wrongScript && written !== 'Latn') {
        const seen = await sourceLang(original, env);
        const seenScript = LANG_SCRIPT[srvCode(seen)] || '';
        if (seen && seenScript && seenScript === written) fromLang = seen;
      }

      /* Latin letters and an English target: the detector cannot tell romanised
         Odia from English, so the model decides, and only here. */
      const latinOnly = written === 'Latn';
      /* Odia or Hindi typed in Latin letters, which is how most people actually
         type: put the words back in their own script first, then translate. The
         model alone reads "pai" as the English word and invents a meaning. */
      let translated;
      const srcScript = LANG_SCRIPT[srvCode(fromLang)] || '';
      if (latinOnly && srcScript && srcScript !== 'Latn') {
        const native = await transliterateText(original, fromLang, env).catch(() => '');
        if (native && scriptOf(native) === srcScript) {
          translated = deMark(await fixLatinWords(await translate(native, fromLang, toLang, env), toLang, env));
        }
      }
      if (!translated && wasAuto && srvCode(fromLang) === 'en-IN' && srvCode(toLang) === 'en-IN' && latinOnly) {
        const carried = await romanToEnglish(original, env);
        translated = carried || original;
      }
      if (!translated) {
        translated = deMark(await fixLatinWords(await translate(original, fromLang, toLang, env), toLang, env));
      }
      const spoken = translated || original;
      const chunks = voiceId
        ? await speakInClone(spoken, toLang, voiceId, env)
        : await speakStock(spoken, toLang, env, who);

      return json({
        original, translated, lang: toLang, detected,
        audio: chunks, voice: voiceId ? 'clone' : 'stock',
      });
    }

    /* The letter in two calls. Reading the page and carrying it across is what the
       reader is waiting for, so that comes back on its own, as text. */
    if (path === '/api/letter' && request.method === 'POST') {
      const form = await request.formData();
      const file = form.get('file');
      const toLang = (form.get('toLang') || 'en-IN').toString();
      const name = (form.get('name') || 'letter').toString();
      if (!file) return json({ error: 'no file' }, 400);
      const read = await readDocument(file, 'auto', env);
      const original = read.text;
      const srcLang = await sourceLang(original, env);
      const translated = deMark(await fixLatinWords(await translate(original, srcLang, toLang, env), toLang, env));
      return json({ original, translated, lang: toLang, name, truncated: !!read.truncated });
    }

    /* Then the voice, sent as it is made: the first sentence can be playing while
       the rest of a long letter is still being spoken. One JSON object per line. */
    if (path === '/api/letter-audio' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const text = String(body.text || '').trim();
      const lang = (body.lang || 'en-IN').toString();
      const voiceId = (body.voiceId || '').toString();
      const who = Number(body.who) === 1 ? 1 : 0;
      if (!text) return json({ error: 'no text' }, 400);
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          const send = (o) => controller.enqueue(encoder.encode(JSON.stringify(o) + '\n'));
          try {
            if (voiceId) {
              for (const piece of cloneChunks(text)) {
                const audio = await speakCloneChunk(piece, lang, voiceId, env);
                if (audio) send({ audio, voice: 'clone' });
              }
            } else {
              const audio = await speakStock(text, lang, env, who);
              if (audio && audio.length) send({ audio: audio[0], voice: 'stock' });
            }
            send({ done: true });
          } catch (err) {
            send({ error: err.message || 'Could not say that letter' });
          }
          controller.close();
        },
      });
      return new Response(stream, {
        headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' },
      });
    }

    /* Document Translation: the same letter, layout kept, in the family's language. */
    if (path === '/api/translate-doc' && request.method === 'POST') {
      const form = await request.formData();
      const file = form.get('file');
      const toLang = srvCode((form.get('toLang') || 'hi-IN').toString());
      const fromLang = srvCode((form.get('fromLang') || 'en-IN').toString());
      if (!file) return json({ error: 'no file' }, 400);
      const name = (file.name || 'letter.pdf');
      const job = await sarvam('/translate/document/jobs', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          source_language_code: fromLang,
          target_language_codes: [toLang],
          original_filename: name,
          job_name: 'baatein ' + name.slice(0, 40),
        }),
      }, env);
      if (!job.job_id || !job.upload_url) throw new Error('Document Translation did not start');
      const bytes = await file.arrayBuffer();
      const put = await fetch(job.upload_url, {
        method: 'PUT',
        headers: { 'content-type': file.type || 'application/pdf', 'x-ms-blob-type': 'BlockBlob' },
        body: bytes,
      });
      if (!put.ok) throw new Error('Could not hand the file to Document Translation');
      await sarvam(`/translate/document/jobs/${job.job_id}/start`, { method: 'POST' }, env);
      return json({ jobId: job.job_id, toLang });
    }

    if (path === '/api/translate-doc' && request.method === 'GET') {
      const jobId = url.searchParams.get('job');
      const lang = srvCode(url.searchParams.get('lang') || 'hi-IN');
      if (!jobId) return json({ error: 'no job' }, 400);
      const live = await sarvam(`/translate/document/jobs/${jobId}/live-status`, { method: 'GET' }, env);
      const state = String(live.job_state || live.state || '').toLowerCase();
      if (state === 'failed' || state === 'error') return json({ state: 'failed' });
      if (state !== 'completed') return json({ state: 'running', progress: live.progress || 0 });
      await sarvam(`/translate/document/jobs/${jobId}/export?lang=${encodeURIComponent(lang)}`, { method: 'POST' }, env).catch(() => null);
      const exp = await sarvam(`/translate/document/jobs/${jobId}/export/status?lang=${encodeURIComponent(lang)}`, { method: 'GET' }, env);
      const es = String(exp.export_state || '').toLowerCase();
      if (es !== 'completed' || !exp.download_url) return json({ state: 'exporting' });
      const fileRes = await fetch(exp.download_url);
      if (!fileRes.ok) throw new Error('Could not download the translated file');
      const buf = new Uint8Array(await fileRes.arrayBuffer());
      let bin = '';
      for (let i = 0; i < buf.length; i += 8192) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 8192));
      return json({ state: 'ready', format: exp.format || 'pdf', pdf: btoa(bin) });
    }

    /* Text only: the tapes page asks for the same stock voice the thread uses. */
    if (path === '/api/say' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const text = (body.text || '').toString();
      const lang = (body.lang || 'en-IN').toString().replace(/^od-IN$/, 'or-IN');
      const who = Number(body.who) === 1 ? 1 : 0;
      if (!text) return json({ error: 'no text' }, 400);
      const audio = await speakStock(text, lang, env, who);
      return json({ audio, lang, voice: 'stock' });
    }

    if (path === '/api/digest' && request.method === 'POST') {
      const body = await request.json();
      const said = await digest(body.notes || [], body.toLang || 'en-IN', env);
      const text = deMark(await fixLatinWords(said, body.toLang || 'en-IN', env));
      const chunks = body.voiceId
        ? await speakInClone(text, body.toLang, body.voiceId, env)
        : await speakStock(text, body.toLang, env, Number(body.who) === 1 ? 1 : 0);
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

const NO_STORE = { 'cache-control': 'no-store, max-age=0' };

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) return handleApi(request, url, env);
    // The app shell and its two scripts change often; serve them fresh so a
    // cached HTML file and a new script can never disagree.
    const fresh = { '/app.js': '/app-v3.js', '/language.js': '/language-v3.js' }[url.pathname];
    if (fresh) {
      const res = await env.ASSETS.fetch(new URL(fresh, url));
      return new Response(res.body, { headers: { 'content-type': 'application/javascript; charset=utf-8', ...NO_STORE } });
    }
    if (url.pathname === '/' || url.pathname === '/index.html') {
      const res = await env.ASSETS.fetch(new URL('/index.html', url));
      return new Response(res.body, { headers: { 'content-type': 'text/html; charset=utf-8', ...NO_STORE } });
    }
    return env.ASSETS.fetch(request);
  },
};
