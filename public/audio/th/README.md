# Recorded Thai cues (optional)

Name each clip after its cue code in `lib/content/cues.ts`, e.g. `lower_shoulder_right.mp3`, and
list it in `manifest.json`:

```json
{ "clips": ["lower_shoulder_right", "hold"] }
```

Cues that are not listed are spoken by the browser's own `th-TH` voice.
