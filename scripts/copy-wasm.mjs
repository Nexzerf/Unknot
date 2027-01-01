// Copies the MediaPipe vision runtime into /public so the app does not depend on a CDN.
import { cp, mkdir, readFile, readdir, rm, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = join(root, "node_modules", "@mediapipe", "tasks-vision");
const { version } = JSON.parse(await readFile(join(pkg, "package.json"), "utf8"));
const wasmRoot = join(root, "public", "wasm");
const target = join(wasmRoot, version);

await mkdir(target, { recursive: true });
for (const entry of await readdir(wasmRoot)) {
  if (entry !== version) await rm(join(wasmRoot, entry), { recursive: true });
}

const files = (await readdir(join(pkg, "wasm"))).filter((file) => file.startsWith("vision_wasm_"));
for (const file of files) {
  const source = join(pkg, "wasm", file);
  const destination = join(target, file);
  const [from, to] = await Promise.all([stat(source), stat(destination).catch(() => null)]);
  if (to?.size !== from.size) await cp(source, destination);
}
console.log(`MediaPipe ${version}: ${files.length} runtime files ready in public/wasm/${version}`);
