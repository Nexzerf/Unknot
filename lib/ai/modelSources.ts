/** Most accurate to fastest. Practice starts with heavy and steps down on slower devices. */
export type PoseModel = "heavy" | "full" | "lite";
/** "face" measures where the head points; pose models misjudge a head that is turned and lowered. */
export type AiModel = PoseModel | "face";

const MEDIAPIPE_VERSION = process.env.NEXT_PUBLIC_MEDIAPIPE_VERSION ?? "1.5.0";
const LOCAL_MODELS = (process.env.NEXT_PUBLIC_LOCAL_MODELS ?? "").split(",");

const modelFile = (model: AiModel): string =>
  model === "face" ? "face_landmarker.task" : `pose_landmarker_${model}.task`;

/** Self-hosted model first (see scripts/download-models.mjs), then Google's public bucket. */
export function modelUrls(model: AiModel): string[] {
  const folder =
    model === "face" ? "face_landmarker/face_landmarker" : `pose_landmarker/pose_landmarker_${model}`;
  const cdn = `https://storage.googleapis.com/mediapipe-models/${folder}/float16/1/${modelFile(model)}`;
  return LOCAL_MODELS.includes(model) ? [`/models/${modelFile(model)}`, cdn] : [cdn];
}

/** The WASM runtime is copied into /public at build time; CDNs are only a fallback. */
export const WASM_BASE_URLS: readonly string[] = [
  `/wasm/${MEDIAPIPE_VERSION}`,
  `https://www.gstatic.com/mediapipe/tasks-vision/${MEDIAPIPE_VERSION}`,
  `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`,
];
