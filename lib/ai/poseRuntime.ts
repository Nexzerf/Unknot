import type { FaceLandmarker, PoseLandmarker } from "@mediapipe/tasks-vision";
import { directionFromMatrix } from "./faceDirection";
import { LM, type FaceDirection, type Landmark, type PoseFrame } from "./landmarks";
import { WASM_BASE_URLS, modelUrls, type AiModel, type PoseModel } from "./modelSources";

export interface PoseDetection {
  frame: PoseFrame | null;
  inferenceMs: number;
  /** Mean luminance 0..255, sampled about once a second; null in between. */
  brightness: number | null;
}

export interface RuntimeOptions {
  model: PoseModel;
  /** GPU uses WebGL; CPU uses WebAssembly SIMD. GPU falls back to CPU automatically. */
  delegate: "GPU" | "CPU";
  /** Also load the face model, for exercises that steer the head. */
  withFace?: boolean;
  onProgress?: (fraction: number) => void;
}

interface FaceSighting {
  direction: FaceDirection;
  nose: { x: number; y: number };
}

export type FrameSource = ImageBitmap | HTMLVideoElement;

const MODEL_CACHE = "unknot-pose-models-v1";
const MIN_MODEL_BYTES = 1_000_000;
const BRIGHTNESS_INTERVAL_MS = 1000;
/** Tip of the nose in the face mesh. */
const FACE_NOSE_TIP = 1;
const BRIGHTNESS_SIZE = { width: 32, height: 18 };

async function openModelCache(): Promise<Cache | null> {
  try {
    return typeof caches === "undefined" ? null : await caches.open(MODEL_CACHE);
  } catch {
    return null; // Private browsing modes can refuse storage.
  }
}

async function readWithProgress(
  response: Response,
  onProgress?: (fraction: number) => void,
): Promise<Uint8Array<ArrayBuffer>> {
  const total = Number(response.headers.get("content-length")) || 0;
  if (!response.body || total === 0) return new Uint8Array(await response.arrayBuffer());
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.byteLength;
    onProgress?.(Math.min(received / total, 1));
  }
  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/** Loads a model once and keeps it on the device, so later sessions start without a download. */
async function loadModel(
  model: AiModel,
  onProgress?: (fraction: number) => void,
): Promise<Uint8Array<ArrayBuffer>> {
  const cache = await openModelCache();
  const urls = modelUrls(model);
  for (const url of urls) {
    const hit = await cache?.match(url).catch(() => undefined);
    if (hit) {
      onProgress?.(1);
      return new Uint8Array(await hit.arrayBuffer());
    }
  }
  let lastError: unknown = new Error("No model source configured");
  for (const url of urls) {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
      const bytes = await readWithProgress(response, onProgress);
      if (bytes.byteLength < MIN_MODEL_BYTES) throw new Error(`Unexpected content at ${url}`);
      await cache
        ?.put(url, new Response(bytes, { headers: { "content-type": "application/octet-stream" } }))
        .catch(() => undefined);
      return bytes;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

/** Module workers cannot run classic scripts, so MediaPipe ships a second loader for them. */
function needsModuleLoader(): boolean {
  const scope = globalThis as { importScripts?: (...urls: string[]) => void };
  if (typeof scope.importScripts !== "function") return false;
  try {
    scope.importScripts();
    return false;
  } catch {
    return true;
  }
}

async function resolveWasmFileset(): Promise<{ wasmLoaderPath: string; wasmBinaryPath: string }> {
  const name = needsModuleLoader() ? "vision_wasm_module_internal" : "vision_wasm_internal";
  // Blob-based workers have no usable base URL, so local paths must be absolute.
  const origin = globalThis.location?.origin;
  for (const base of WASM_BASE_URLS) {
    const absolute = base.startsWith("/") && origin && origin !== "null" ? origin + base : base;
    const loader = `${absolute}/${name}.js`;
    try {
      const probe = await fetch(loader, { method: "HEAD" });
      if (probe.ok) return { wasmLoaderPath: loader, wasmBinaryPath: `${absolute}/${name}.wasm` };
    } catch {
      // Try the next source.
    }
  }
  throw new Error("The pose runtime could not be downloaded from any source");
}

type BrightnessContext = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

function createBrightnessContext(): BrightnessContext | null {
  const options = { willReadFrequently: true } as const;
  if (typeof OffscreenCanvas !== "undefined") {
    const canvas = new OffscreenCanvas(BRIGHTNESS_SIZE.width, BRIGHTNESS_SIZE.height);
    return canvas.getContext("2d", options) as OffscreenCanvasRenderingContext2D | null;
  }
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = BRIGHTNESS_SIZE.width;
  canvas.height = BRIGHTNESS_SIZE.height;
  return canvas.getContext("2d", options) as CanvasRenderingContext2D | null;
}

/** MediaPipe pose landmarker, usable on the main thread and inside a worker. */
export class PoseRuntime {
  private lastTimestamp = 0;
  private lastBrightnessAt = Number.NEGATIVE_INFINITY;
  private readonly brightnessContext = createBrightnessContext();

  private constructor(
    private readonly landmarker: PoseLandmarker,
    private readonly faceLandmarker: FaceLandmarker | null,
    readonly delegate: "GPU" | "CPU",
  ) {}

  static async create({
    model,
    delegate,
    withFace = false,
    onProgress,
  }: RuntimeOptions): Promise<PoseRuntime> {
    const [{ PoseLandmarker, FaceLandmarker }, fileset, modelBytes, faceBytes] = await Promise.all([
      import("@mediapipe/tasks-vision"),
      resolveWasmFileset(),
      loadModel(model, onProgress),
      // Without the face model the pose alone still judges the head, just less precisely.
      withFace ? loadModel("face").catch(() => null) : null,
    ]);
    const build = (target: "GPU" | "CPU") =>
      PoseLandmarker.createFromOptions(fileset, {
        // MediaPipe may detach the buffer, so every attempt gets its own copy.
        baseOptions: { modelAssetBuffer: modelBytes.slice(), delegate: target },
        runningMode: "VIDEO",
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
    const buildFace = async (): Promise<FaceLandmarker | null> => {
      if (!faceBytes) return null;
      try {
        return await FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetBuffer: faceBytes, delegate: "CPU" },
          runningMode: "VIDEO",
          numFaces: 1,
          outputFacialTransformationMatrixes: true,
        });
      } catch {
        return null;
      }
    };
    if (delegate === "GPU") {
      try {
        const landmarker = await build("GPU");
        return new PoseRuntime(landmarker, await buildFace(), "GPU");
      } catch {
        // No usable WebGL2: continue on WebAssembly.
      }
    }
    const landmarker = await build("CPU");
    return new PoseRuntime(landmarker, await buildFace(), "CPU");
  }

  /** @param lookAtFace also measure the direction of the face, when its model is loaded */
  detect(source: FrameSource, timestamp: number, lookAtFace = false): PoseDetection {
    const width = "videoWidth" in source ? source.videoWidth : source.width;
    const height = "videoHeight" in source ? source.videoHeight : source.height;
    if (width === 0 || height === 0) return { frame: null, inferenceMs: 0, brightness: null };

    // MediaPipe rejects timestamps that do not increase.
    const time = Math.max(timestamp, this.lastTimestamp + 1);
    this.lastTimestamp = time;

    const startedAt = performance.now();
    const result = this.landmarker.detectForVideo(source, time);
    const inferenceMs = performance.now() - startedAt;
    const copy = (points: readonly Landmark[]): Landmark[] =>
      points.map(({ x, y, z, visibility }) => ({ x, y, z, visibility }));
    const landmarks = result.landmarks[0];
    const world = result.worldLandmarks[0];
    const face = landmarks && lookAtFace ? this.detectFace(source, time) : null;
    const points = landmarks ? copy(landmarks) : [];
    // On a lowered head the pose model puts the nose near the eyes; the face model does not.
    if (face) points[LM.NOSE] = { ...points[LM.NOSE], ...face.nose, visibility: 1 };
    return {
      frame: landmarks
        ? {
            landmarks: points,
            world: world ? copy(world) : null,
            aspect: width / height,
            timestamp: time,
            face: face?.direction ?? null,
          }
        : null,
      inferenceMs,
      brightness: this.sampleBrightness(source, time),
    };
  }

  close(): void {
    this.landmarker.close();
    this.faceLandmarker?.close();
  }

  private detectFace(source: FrameSource, time: number): FaceSighting | null {
    try {
      const result = this.faceLandmarker?.detectForVideo(source, time);
      const matrix = result?.facialTransformationMatrixes[0];
      const nose = result?.faceLandmarks[0]?.[FACE_NOSE_TIP];
      const direction = matrix ? directionFromMatrix(matrix.data) : null;
      return direction && nose ? { direction, nose: { x: nose.x, y: nose.y } } : null;
    } catch {
      return null;
    }
  }

  private sampleBrightness(source: FrameSource, timestamp: number): number | null {
    const context = this.brightnessContext;
    if (!context || timestamp - this.lastBrightnessAt < BRIGHTNESS_INTERVAL_MS) return null;
    this.lastBrightnessAt = timestamp;
    const { width, height } = BRIGHTNESS_SIZE;
    context.drawImage(source, 0, 0, width, height);
    const { data } = context.getImageData(0, 0, width, height);
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) {
      sum += data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722;
    }
    return sum / (data.length / 4);
  }
}
