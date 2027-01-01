import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

const { version: mediapipeVersion } = JSON.parse(
  readFileSync(join(process.cwd(), "node_modules/@mediapipe/tasks-vision/package.json"), "utf8"),
) as { version: string };

const modelFiles = {
  heavy: "pose_landmarker_heavy.task",
  full: "pose_landmarker_full.task",
  lite: "pose_landmarker_lite.task",
  face: "face_landmarker.task",
};
const localModels = Object.entries(modelFiles)
  .filter(([, file]) => existsSync(join(process.cwd(), "public/models", file)))
  .map(([model]) => model);

/** The app may only talk to itself, the model hosts and the configured Supabase project. */
function supabaseOrigins(): string[] {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) return [];
  try {
    return [new URL(url).origin];
  } catch {
    return [];
  }
}

const contentSecurityPolicy = [
  "default-src 'self'",
  // 'wasm-unsafe-eval' lets the local pose model compile; it does not allow eval() of JavaScript.
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob: https://www.gstatic.com https://cdn.jsdelivr.net${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "font-src 'self'",
  "worker-src 'self' blob:",
  [
    "connect-src 'self' blob: data:",
    "https://storage.googleapis.com/mediapipe-models/",
    "https://www.gstatic.com/mediapipe/",
    "https://cdn.jsdelivr.net/npm/@mediapipe/",
    ...supabaseOrigins(),
    ...(isDev ? ["ws:"] : []),
  ].join(" "),
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  env: {
    NEXT_PUBLIC_MEDIAPIPE_VERSION: mediapipeVersion,
    NEXT_PUBLIC_LOCAL_MODELS: localModels.join(","),
  },
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      {
        source: "/wasm/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        source: "/models/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ];
  },
};

export default nextConfig;
