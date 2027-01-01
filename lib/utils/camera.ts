export type CameraErrorCode = "denied" | "missing" | "busy" | "unsupported" | "unknown";

export class CameraError extends Error {
  constructor(readonly code: CameraErrorCode) {
    super(`Camera unavailable: ${code}`);
  }
}

function classify(error: unknown): CameraErrorCode {
  const name = error instanceof DOMException || error instanceof Error ? error.name : "";
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
      return "denied";
    case "NotFoundError":
    case "OverconstrainedError":
      return "missing";
    case "NotReadableError":
    case "AbortError":
      return "busy";
    default:
      return "unknown";
  }
}

/** Some browsers report a blocked camera under another error name. */
async function isBlocked(): Promise<boolean> {
  try {
    const status = await navigator.permissions.query({ name: "camera" as PermissionName });
    return status.state === "denied";
  } catch {
    return false;
  }
}

export async function openCamera(
  constraints: Pick<MediaTrackConstraints, "width" | "height" | "frameRate">,
): Promise<MediaStream> {
  // Undefined on plain http, in many in-app browsers and during server rendering.
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    throw new CameraError("unsupported");
  }
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: "user", ...constraints },
    });
  } catch (error) {
    const code = classify(error);
    throw new CameraError(code === "unknown" && (await isBlocked()) ? "denied" : code);
  }
}

export function closeCamera(stream: MediaStream | null): void {
  stream?.getTracks().forEach((track) => track.stop());
}

/** Waits for the first decodable frame. */
export async function playStream(video: HTMLVideoElement, stream: MediaStream): Promise<void> {
  video.srcObject = stream;
  video.muted = true;
  video.playsInline = true;
  await video.play().catch((error: unknown) => {
    // Replaced or removed while starting; the caller has already moved on.
    if (error instanceof DOMException && error.name === "AbortError") return;
    throw error;
  });
}
