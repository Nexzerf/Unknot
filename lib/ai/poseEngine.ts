import { installNetworkGuard } from "./networkGuard";
import type { PoseModel } from "./modelSources";
import type { PoseDetection } from "./poseRuntime";
import type { WorkerRequest, WorkerResponse } from "@/workers/protocol";

/**
 * Runs one pose model for a camera feed. Callers never see whether inference happens in a worker
 * (normal) or on the main thread (browsers without OffscreenCanvas).
 */
export interface PoseEngine {
  readonly model: PoseModel;
  readonly threaded: boolean;
  /** Analyses the current video frame. Resolves null when no frame is ready. */
  detect(
    video: HTMLVideoElement,
    timestamp: number,
    lookAtFace?: boolean,
  ): Promise<PoseDetection | null>;
  /** Calls back at a steady pace that survives background-tab throttling where possible. */
  schedule(intervalMs: number, onTick: () => void): void;
  dispose(): void;
}

export interface EngineOptions {
  model: PoseModel;
  delegate: "GPU" | "CPU";
  purpose: "studio" | "guardian";
  withFace?: boolean;
  onProgress?: (fraction: number) => void;
}

/** Longest side sent to the model. Landmarks are normalized, so precision is unaffected. */
const FRAME_WIDTH: Record<EngineOptions["purpose"], number> = { studio: 640, guardian: 384 };
const RESULT_TIMEOUT_MS = 8000;

export const supportsWorkerInference = (): boolean =>
  typeof Worker !== "undefined" &&
  typeof OffscreenCanvas !== "undefined" &&
  typeof createImageBitmap === "function";

const hasFrame = (video: HTMLVideoElement): boolean =>
  video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth > 0;

function spawnWorker(purpose: EngineOptions["purpose"]): Worker {
  // The URLs must be written out literally for the bundler to find them.
  return purpose === "studio"
    ? new Worker(new URL("../../workers/studioWorker.ts", import.meta.url), { type: "module" })
    : new Worker(new URL("../../workers/guardianWorker.ts", import.meta.url), { type: "module" });
}

class WorkerPoseEngine implements PoseEngine {
  readonly threaded = true;
  private pending: ((detection: PoseDetection | null) => void) | null = null;
  private onTick: (() => void) | null = null;
  private disposed = false;

  private constructor(
    readonly model: PoseModel,
    private readonly worker: Worker,
    private readonly frameWidth: number,
  ) {
    worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
      if (data.type === "tick") this.onTick?.();
      if (data.type === "result") this.settle(data.detection);
      if (data.type === "error") this.settle(null);
    };
    worker.onerror = () => this.settle(null);
  }

  static create({ model, delegate, purpose, withFace, onProgress }: EngineOptions): Promise<PoseEngine> {
    return new Promise((resolve, reject) => {
      const worker = spawnWorker(purpose);
      const fail = (message: string) => {
        worker.terminate();
        reject(new Error(message));
      };
      worker.onerror = (event) => fail(event.message || "The pose worker could not start");
      worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
        if (data.type === "progress") onProgress?.(data.fraction);
        if (data.type === "error") fail(data.message);
        if (data.type === "ready") {
          resolve(new WorkerPoseEngine(model, worker, FRAME_WIDTH[purpose]));
        }
      };
      worker.postMessage({ type: "init", model, delegate, withFace } satisfies WorkerRequest);
    });
  }

  async detect(
    video: HTMLVideoElement,
    timestamp: number,
    lookAtFace = false,
  ): Promise<PoseDetection | null> {
    if (this.disposed || this.pending || !hasFrame(video)) return null;
    let release: (detection: PoseDetection | null) => void = () => undefined;
    const result = new Promise<PoseDetection | null>((resolve) => {
      release = resolve;
    });
    this.pending = release;
    try {
      const scale = Math.min(1, this.frameWidth / Math.max(video.videoWidth, video.videoHeight));
      const bitmap = await createImageBitmap(video, {
        resizeWidth: Math.round(video.videoWidth * scale),
        resizeHeight: Math.round(video.videoHeight * scale),
        resizeQuality: "medium",
      });
      if (this.disposed) {
        bitmap.close();
        return null;
      }
      this.worker.postMessage(
        { type: "frame", bitmap, timestamp, lookAtFace } satisfies WorkerRequest,
        [bitmap],
      );
    } catch {
      this.settle(null);
    }
    const timeout = setTimeout(() => this.settle(null), RESULT_TIMEOUT_MS);
    return result.finally(() => clearTimeout(timeout));
  }

  schedule(intervalMs: number, onTick: () => void): void {
    this.onTick = onTick;
    this.worker.postMessage({ type: "schedule", intervalMs } satisfies WorkerRequest);
  }

  dispose(): void {
    this.disposed = true;
    this.onTick = null;
    this.settle(null);
    this.worker.terminate();
  }

  private settle(detection: PoseDetection | null): void {
    const resolve = this.pending;
    this.pending = null;
    resolve?.(detection);
  }
}

async function createMainThreadEngine(options: EngineOptions): Promise<PoseEngine> {
  installNetworkGuard(window, false);
  const { PoseRuntime } = await import("./poseRuntime");
  const runtime = await PoseRuntime.create(options);
  let timer: ReturnType<typeof setInterval> | undefined;
  let disposed = false;
  return {
    model: options.model,
    threaded: false,
    async detect(video, timestamp, lookAtFace) {
      return disposed || !hasFrame(video) ? null : runtime.detect(video, timestamp, lookAtFace);
    },
    schedule(intervalMs, onTick) {
      clearInterval(timer);
      timer = setInterval(onTick, intervalMs);
    },
    dispose() {
      disposed = true;
      clearInterval(timer);
      runtime.close();
    },
  };
}

export async function createPoseEngine(options: EngineOptions): Promise<PoseEngine> {
  if (supportsWorkerInference()) {
    try {
      return await WorkerPoseEngine.create(options);
    } catch (error) {
      console.warn("[unknot] Worker inference unavailable, using the main thread.", error);
    }
  }
  return createMainThreadEngine(options);
}
