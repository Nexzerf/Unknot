/**
 * MediaPipe 1.x reports usage metrics to Google and offers no switch to turn that off. Metrics
 * never contain images, but Unknot promises that nothing about the camera session leaves the
 * device, so they are answered locally instead of being sent.
 *
 * The Content-Security-Policy in next.config.ts enforces the same rule at browser level.
 */
const METRICS_HOSTS = ["odml.pa.googleapis.com", "play.googleapis.com", "play.google.com"];

interface FetchScope {
  fetch: typeof fetch;
}

const guarded = new WeakSet<object>();

export function isBlockedRequest(url: string, method: string, downloadOnly: boolean): boolean {
  const verb = method.toUpperCase();
  if (downloadOnly && verb !== "GET" && verb !== "HEAD") return true;
  try {
    return METRICS_HOSTS.includes(new URL(url, "http://localhost").hostname);
  } catch {
    return false;
  }
}

/**
 * @param downloadOnly Inside AI workers nothing may be uploaded at all, to any host. The page
 *   itself still needs POST for the optional account sync.
 */
export function installNetworkGuard(scope: FetchScope, downloadOnly: boolean): void {
  if (guarded.has(scope)) return;
  guarded.add(scope);
  const original = scope.fetch.bind(scope);
  scope.fetch = (input, init) => {
    const request = typeof Request !== "undefined" && input instanceof Request ? input : null;
    const url = request ? request.url : String(input);
    const method = init?.method ?? request?.method ?? "GET";
    if (isBlockedRequest(url, method, downloadOnly)) {
      return Promise.resolve(new Response(null, { status: 204 }));
    }
    return original(input, init);
  };
}
