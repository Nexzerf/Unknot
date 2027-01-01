import type { PoseDetection } from "@/lib/ai/poseRuntime";
import type { PoseModel } from "@/lib/ai/modelSources";

export type WorkerRequest =
  | { type: "init"; model: PoseModel; delegate: "GPU" | "CPU"; withFace?: boolean }
  | { type: "frame"; bitmap: ImageBitmap; timestamp: number; lookAtFace?: boolean }
  /** Guardian only: ask the page for a frame every `intervalMs`. 0 stops asking. */
  | { type: "schedule"; intervalMs: number };

export type WorkerResponse =
  | { type: "progress"; fraction: number }
  | { type: "ready"; delegate: "GPU" | "CPU" }
  | { type: "error"; message: string }
  | { type: "result"; detection: PoseDetection }
  | { type: "tick" };
