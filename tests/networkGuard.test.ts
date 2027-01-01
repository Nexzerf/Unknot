import { describe, expect, it, vi } from "vitest";
import { installNetworkGuard } from "@/lib/ai/networkGuard";

describe("network guard", () => {
  const scopeWithSpy = () => {
    const spy = vi.fn(async () => new Response("ok"));
    return { scope: { fetch: spy as unknown as typeof fetch }, spy };
  };

  it("lets workers download but never upload", async () => {
    const { scope, spy } = scopeWithSpy();
    installNetworkGuard(scope, true);
    await scope.fetch("https://storage.googleapis.com/model.task");
    expect(spy).toHaveBeenCalledTimes(1);
    const blocked = await scope.fetch("https://anywhere.example/upload", { method: "POST", body: "x" });
    expect(blocked.status).toBe(204);
    await scope.fetch(new Request("https://anywhere.example/upload", { method: "PUT", body: "x" }));
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("blocks MediaPipe metrics on the page while account sync keeps working", async () => {
    const { scope, spy } = scopeWithSpy();
    installNetworkGuard(scope, false);
    await scope.fetch("https://odml.pa.googleapis.com/v1/log", { method: "POST", body: "x" });
    expect(spy).not.toHaveBeenCalled();
    await scope.fetch("https://project.supabase.co/rest/v1/pain_logs", { method: "POST", body: "[]" });
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
