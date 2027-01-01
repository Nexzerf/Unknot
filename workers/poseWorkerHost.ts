import { installNetworkGuard } from "@/lib/ai/networkGuard";
import { PoseRuntime } from "@/lib/ai/poseRuntime";
import type { WorkerRequest, WorkerResponse } from "./protocol";

interface WorkerScope {
  fetch: typeof fetch;
  postMessage(message: WorkerResponse): void;
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
}

/**
 * Hosts a pose model in a dedicated worker. Frames arrive as transferred bitmaps, are analysed,
 * then closed immediately: no frame is ever stored, and the network guard blocks all uploads.
 *
 * @param minTickMs Lower bound for the frame schedule, which caps the analysis rate.
 */
export function hostPoseWorker(minTickMs: number): void {
  const scope = globalThis as unknown as WorkerScope;
  installNetworkGuard(scope, true);

  let runtime: PoseRuntime | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;
  const send = (message: WorkerResponse) => scope.postMessage(message);

  scope.onmessage = async ({ data }) => {
    if (data.type === "init") {
      try {
        runtime = await PoseRuntime.create({
          model: data.model,
          delegate: data.delegate,
          withFace: data.withFace,
          onProgress: (fraction) => send({ type: "progress", fraction }),
        });
        send({ type: "ready", delegate: runtime.delegate });
      } catch (error) {
        send({ type: "error", message: error instanceof Error ? error.message : String(error) });
      }
      return;
    }

    if (data.type === "schedule") {
      clearInterval(timer);
      // Worker timers keep their pace while the tab is in the background; page timers do not.
      if (data.intervalMs > 0) {
        timer = setInterval(() => send({ type: "tick" }), Math.max(data.intervalMs, minTickMs));
      }
      return;
    }

    try {
      const detection = runtime?.detect(data.bitmap, data.timestamp, data.lookAtFace) ?? {
        frame: null,
        inferenceMs: 0,
        brightness: null,
      };
      send({ type: "result", detection });
    } catch (error) {
      send({ type: "error", message: error instanceof Error ? error.message : String(error) });
    } finally {
      data.bitmap.close();
    }
  };
}
