import type { PoseModel } from "./modelSources";

const KEY = "unknot-pose-model";
/** The choice is measured again after a week, in case the device was only busy that day. */
const VALID_MS = 7 * 24 * 60 * 60 * 1000;
const MODELS: readonly PoseModel[] = ["heavy", "full", "lite"];

/** Above its median inference time a model lags the body, so a faster one takes over. */
const LIMIT_MS: Record<PoseModel, number> = { heavy: 90, full: 130, lite: Infinity };
/** Full needs about a third of the time of heavy; beyond this it would be too slow as well. */
const HEAVY_HOPELESS_MS = 400;

/** The next model to try, or null when this one keeps up with the user. */
export function fasterModel(model: PoseModel, inferenceMs: number): PoseModel | null {
  if (inferenceMs <= LIMIT_MS[model]) return null;
  return model === "heavy" && inferenceMs <= HEAVY_HOPELESS_MS ? "full" : "lite";
}

/** The model this device settled on last time, so a slow one does not start over every session. */
export function rememberedModel(now: number = Date.now()): PoseModel {
  try {
    const [model, savedAt] = (localStorage.getItem(KEY) ?? "").split(":");
    const known = MODELS.find((candidate) => candidate === model);
    const age = now - Number(savedAt);
    if (known && age >= 0 && age < VALID_MS) return known;
  } catch {
    // Storage can be blocked; measuring again costs only a few seconds.
  }
  return "heavy";
}

export function rememberModel(model: PoseModel, now: number = Date.now()): void {
  try {
    if (rememberedModel(now) !== model) localStorage.setItem(KEY, `${model}:${now}`);
  } catch {
    // See rememberedModel.
  }
}
