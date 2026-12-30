# Baatein

**Say it in your language. They hear it in theirs. In your own voice.**

Baatein is a voice-note thread for two people who don't share a language. A mother in Bhubaneswar speaks Odia; her son in Bangalore opens the note and hears it in English, in her own voice. He replies in English; she hears Odia, in his voice.

Sarvam's Instant Voice Cloning is cross-lingual: a voice cloned from a short clip can speak a language the speaker never spoke. That is the whole trick, and it is why this works at all.

- Live: https://baatein-app.pages.dev (mirror: https://baatein.swayamsdeep444.workers.dev)
- Demo (1 min 57 s, screen-recorded on the live site): https://baatein-app.pages.dev/demo.mp4
- Track: Call Family More, Sarvam Year-End Hackathon 2026

## What it does

1. **Two voices, two languages.** Each person reads one line out loud for twelve seconds. That line is the consent: *"I agree to my voice being cloned for Baatein. This is my own voice, and I am recording it myself."* Sarvam builds a voice from it.
2. **A note.** You speak for up to thirty seconds in your language. Baatein transcribes it, carries the meaning into the other person's language, and speaks that version in your cloned voice.
3. **Both texts, always.** Every note keeps what was said and what was heard, and you can swap the bubble between them with one tap. The spoken version plays first, because that is the point.
4. **Live.** While a call is happening on speaker, Baatein listens in six-second turns and says each sentence back in the other language, in the speaker's voice, a beat behind, the way an interpreter works.
5. **A letter, read out.** Photograph a school note, a bill or a government letter. Document AI reads the page, Sarvam Translate carries it into the family's language, and it is spoken in the cloned voice. A second button keeps the layout: Document Translation returns the same page as a PDF with its tables and spacing intact.
6. **The whole thread, in one note.** Sarvam 105B gathers everything said into a few spoken sentences, in the voice of whoever spoke last. Every note can also be exported as a transcript in both languages.

Twenty-three Indian languages are offered across the app, from Odia and Bengali to Kashmiri and Manipuri; eleven of them have a Bulbul voice, and the rest are read as text so nothing is silently dropped.

## How it is built

A single Cloudflare Worker serves the page and proxies every Sarvam call, so the API key never reaches the browser. There is no database: the thread and the two voice IDs live in the browser's local storage, and audio is never stored on a server.

```
public/              the whole front end, and the Worker that Pages runs
  index.html
  app-v3.js          recording, WAV encoding, thread, live turns, playback (served as app.js)
  style.css          design tokens at the top, components below
  _worker.js         the API proxy Pages runs: /api/voice, /api/note, /api/note-text,
                     /api/letter, /api/translate-doc, /api/say, /api/digest
  tapes.html         the tape player view
src/index.js         the same Worker for the standalone deploy, with the shell served no-store
test/local.mjs       a headless run of the pipeline against the real API
```

### Sarvam products used

| Product | Where | What for |
| --- | --- | --- |
| Saaras v4 | `POST /speech-to-text` | transcribes the note; `mode=translate` hands back English directly when the listener reads English |
| Sarvam Translate | `POST /translate` | carries the text between any two of the twenty-three languages offered |
| Instant Voice Cloning | `POST /voices/create`, `POST /voices/clone` | builds the voice once, then speaks the other language in it |
| Bulbul v4 Flash | `POST /text-to-speech` | the fallback voice when someone has not enrolled their own |
| Document AI | `POST /doc-ai/v1/job/parse` | reads a photographed letter into text |
| Document Translation | `POST /translate/document/jobs` and its live-status and export steps | returns the same page translated with its layout kept |
| Sarvam 105B | `POST /v2/chat/completions` | gathers the thread into one spoken note, and carries notes typed in Latin letters into English |

Audio in: any browser mic, encoded to 16 kHz mono WAV in the page. Audio out: WAV from Sarvam, played back in the page.

## Run it

```bash
npm install
echo 'SARVAM_API_KEY=your-key' > .dev.vars
npm run dev          # wrangler dev, http://localhost:8787
npm run deploy       # wrangler deploy
```

`test/local.mjs` runs enrol, a note in both directions and the digest against the live API, without a browser:

```bash
node test/local.mjs
```

## Honest limits

- **Cloning needs consent.** The app only asks for a voice that the person recording owns, and the prompt they read says so out loud.
- **Live mode is sentence-by-sentence**, not word-by-word: roughly two to four seconds behind. It listens through the laptop or phone mic next to a phone on speaker; it does not inject audio into the call itself.
- **The thread lives in one browser.** There is no account and no server storage yet, so the other person either uses the same device or gets the note another way: every note has a Copy action that puts both languages, labelled, on the clipboard for a paste into WhatsApp or anything else.
- **Accuracy is Sarvam's.** Very short or heavily code-mixed notes can be transcribed or translated imperfectly; the original text is always kept beside the translated one so nothing is lost silently.

Built by Swayams Mohanty for the Sarvam Year-End Hackathon, December 2026.
