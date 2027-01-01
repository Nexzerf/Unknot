/** Most accurate to fastest. Practice starts with heavy and steps down on slower devices. */
export type PoseModel = "heavy" | "full" | "lite";

const MEDIAPIPE_VERSION = process.env.NEXT_PUBLIC_MEDIAPIPE_VERSION ?? "1.5.0";
const LOCAL_MODELS = (process.env.NEXT_PUBLIC_LOCAL_MODELS ?? "").split(",");

const modelFile = (model: PoseModel): string => `pose_landmarker_${model}.task`;

/** Self-hosted model first (see scripts/download-models.mjs), then Google's public bucket. */
export function modelUrls(model: PoseModel): string[] {
  const cdn = `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_${model}/float16/1/${modelFile(model)}`;
  return LOCAL_MODELS.includes(model) ? [`/models/${modelFile(model)}`, cdn] : [cdn];
}

/** The WASM runtime is copied into /public at build time; CDNs are only a fallback. */
export const WASM_BASE_URLS: readonly string[] = [
  `/wasm/${MEDIAPIPE_VERSION}`,
  `https://www.gstatic.com/mediapipe/tasks-vision/${MEDIAPIPE_VERSION}`,
  `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`,
];
