// Optional: self-host the pose and face models in /public/models instead of using Google's bucket.
// Usage: npm run assets:models
import { mkdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const target = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "models");
const MIN_BYTES = 1_000_000;

await mkdir(target, { recursive: true });

async function download(folder, file) {
  const destination = join(target, file);
  const existing = await stat(destination).catch(() => null);
  if (existing && existing.size > MIN_BYTES) {
    console.log(`${file} already present`);
    return;
  }
  const url = `https://storage.googleapis.com/mediapipe-models/${folder}/float16/1/${file}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} responded with HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.byteLength < MIN_BYTES) throw new Error(`${url} returned unexpected content`);
  // Write then rename, so an interrupted download never leaves a broken model behind.
  const partial = `${destination}.partial`;
  try {
    await writeFile(partial, bytes);
    await rename(partial, destination);
  } finally {
    await rm(partial, { force: true });
  }
  console.log(`${file} saved (${(bytes.byteLength / 1_048_576).toFixed(1)} MB)`);
}

await Promise.all([
  ...["heavy", "full", "lite"].map((model) =>
    download(`pose_landmarker/pose_landmarker_${model}`, `pose_landmarker_${model}.task`),
  ),
  download("face_landmarker/face_landmarker", "face_landmarker.task"),
]);
console.log("Rebuild the app so it picks up the self-hosted models.");
