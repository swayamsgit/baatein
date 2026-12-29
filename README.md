# Baatein (बातें)

**Say it in your language. They hear it in theirs, in your own voice.**

Live: https://baatein-app.pages.dev

A voice-note thread for two people who do not share a language. A mother speaks Odia, her son reads and hears it in English, in her own voice, cloned from twelve seconds of her talking. He answers in English and she hears Odia, in his voice. Letters work too: photograph a school notice or a bill and it is read out in the family's language, or translated as a PDF with the layout kept.

Built for the Sarvam AI Year-End Hackathon.

<p align="center">
  <img src="docs/thread.png" alt="The thread: an Odia note from Ma and an English reply, with both places" width="330">
  <img src="docs/letter.png" alt="A school fee notice read by Document AI, translated and spoken in Odia" width="330">
</p>

The thread on the left is the live site: Ma in Bhubaneswar, her son in Bengaluru, each note kept in both languages. On the right, a photographed school fee notice read by Document AI and spoken back in Odia, in the family voice.

## What it does

- **Two-person thread.** Each person picks a name, a language and records twelve seconds of consent and speech. The clip becomes a cloned voice.
- **A note, carried across.** Speak a note; it is transcribed (Saaras), translated (Sarvam Translate), and spoken in the sender's cloned voice in the listener's language. Both texts stay on the note, one tap swaps them.
- **Typed notes** work the same way, with automatic language detection.
- **Live mode** sits between two people on speaker: six-second turns, each line heard, translated and spoken back, alternating speakers.
- **The whole thread**, gathered into one short spoken update in the last speaker's voice.
- **A letter arrives.** Photograph a notice or upload a PDF: Document AI reads it, the text is translated and read aloud, and it can be kept in the thread.
- **Keep the layout.** Document Translation turns the same PDF into the target language with tables and spacing intact.
- **Transcript download** for the whole thread, in both languages.

## Languages

23 languages across speech, translation and reading: Assamese, Bengali, Bodo, Dogri, English, Gujarati, Hindi, Kannada, Kashmiri, Konkani, Maithili, Malayalam, Manipuri, Marathi, Nepali, Odia, Punjabi, Sanskrit, Santali, Sindhi, Tamil, Telugu, Urdu.

Eleven of them have a Bulbul voice (English, Hindi, Bengali, Gujarati, Kannada, Malayalam, Marathi, Odia, Punjabi, Tamil, Telugu); the rest are read as text and say so in the picker rather than pretending.

## Sarvam products used

| Product | Where |
| --- | --- |
| Saaras (speech to text) | every recorded note, every live turn, the letter flow |
| Sarvam Translate | every note, the letter, the live turns |
| Instant Voice Cloning | the twelve-second enrolment, and every spoken line |
| Bulbul (`bulbul:v4-flash`) | the stock voices, one per person per language, chosen from that model's own speaker list |
| Document AI | reading a photographed notice or bill |
| Document Translation | the translated PDF that keeps its layout |
| Sarvam 105B | gathering the thread into one spoken update |
| Language ID | typed notes, so nobody picks a language before they talk |
| Transliteration | names and English words that survive a translation, put back into the reader's script |

## Run it

```bash
npm install
cp .dev.vars.example .dev.vars   # add SARVAM_API_KEY
npx wrangler dev                 # local
npx wrangler deploy              # Cloudflare Worker with static assets
```

For Cloudflare Pages, deploy the `public` directory with `_worker.js` as the function (it is the same API, with `env.ASSETS` for the static files).

## Layout

```
src/index.js        the Worker: API routes and static assets
public/index.html   the app shell
public/app-v3.js    the app (served as app.js)
public/language-v3.js  languages, phrasebook, consent lines (served as language.js)
public/_worker.js   the same API as a Pages function
public/tapes.html   the cassette player for saved threads
public/demo.mp4     a 46-second run of the product
```

No keys are in this repository. The API key lives in the deployment's environment.

MIT licensed.
