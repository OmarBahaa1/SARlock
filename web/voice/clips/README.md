# Recorded narration

Put Sar's `.mp3` files here, then list each one in `../clips.js`. The key is the exact caption text:

```js
export const CLIPS = {
  "It was a flood.": "voice/clips/it-was-a-flood.mp3",
};
```

- Record one file per sentence as it appears in the `voice` lists of `web/data/*/brief.json`. The tour's lines are in `web/tour/scenes.js`.
- Lines without a file use the browser's voice.
- The voice stays off until the visitor turns it on. To change that, edit `readSetting()` in `../voice.js`.
