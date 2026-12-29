# Baatein UI

Unzip the folder and open index.html in a browser. The interface uses plain HTML, CSS and JavaScript. There is no build step.

For local development, run `python3 -m http.server 8000 --bind 127.0.0.1` inside this folder and open http://127.0.0.1:8000/. Microphone access needs a compatible browser and permission.

## Screens

- index.html#setup opens the two-person setup.
- index.html#notes opens the conversation.
- index.html#live includes a sample call.
- Choose Gather it below a conversation to play the whole thread and export both languages.
- tapes.html opens the original cassette player.

## Editing

- app.js controls the main screens, local recording, playback and transcript export.
- style.css controls the responsive layout and visual theme.
- language.js contains consent lines and sample translations for 11 languages.
- tape.js, icons.js, mark.svg and grain.svg provide the cassette artwork, icons, brand and texture.
- player.js and player.css power the original tape player.
- fonts/ includes local typefaces and their licenses.

## Prototype limits

Voice enrolment simulates voice building. Playback uses device voices or timed text. Translation uses the sample phrasebook, available device translation or manual entry. Live speech recognition depends on the browser and may process audio online. There is no Sarvam backend or message delivery service. The archive contains no personal recordings.
