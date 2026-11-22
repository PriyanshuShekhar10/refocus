import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { metaRequestContext, sendMetaEvent } from "@/lib/meta/capi";
import { nextFbc } from "@/lib/meta/fbc";

const sha = (v: string) => createHash("sha256").update(v).digest("hex");

describe("meta capi", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("is a no-op without credentials", async () => {
    vi.stubEnv("META_PIXEL_ID", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await sendMetaEvent({ eventName: "CompleteSession", eventId: "x", userId: "u1" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends hashed user data, falling back to stored attribution", async () => {
    vi.stubEnv("META_PIXEL_ID", "123");
    vi.stubEnv("META_CAPI_ACCESS_TOKEN", "tok");
    vi.stubEnv("META_CAPI_TEST_EVENT_CODE", "TEST1");
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const ctx = metaRequestContext(
      new Request("https://dashboard.refocus.co.in/api/x", {
        headers: {
          "x-forwarded-for": "1.2.3.4, 10.0.0.1",
          "user-agent": "UA",
          cookie: "_fbp=fb.1.1.999; other=1",
        },
      }),
    );
    await sendMetaEvent({
      eventName: "CompleteRegistration",
      eventId: "reg:u1",
      userId: "u1",
      email: " Foo@Example.com ",
      ctx,
      stored: { fbc: "fb.1.1.CLICK", fbp: "fb.1.1.old" },
    });

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain("/123/events?access_token=tok");
    const body = JSON.parse(init.body);
    expect(body.test_event_code).toBe("TEST1");
    const ev = body.data[0];
    expect(ev).toMatchObject({
      event_name: "CompleteRegistration",
      event_id: "reg:u1",
      action_source: "website",
    });
    expect(ev.user_data).toEqual({
      external_id: [sha("u1")],
      em: [sha("foo@example.com")],
      client_ip_address: "1.2.3.4",
      client_user_agent: "UA",
      fbp: "fb.1.1.999",
      fbc: "fb.1.1.CLICK",
    });
  });

  it("never throws on network failure", async () => {
    vi.stubEnv("META_PIXEL_ID", "123");
    vi.stubEnv("META_CAPI_ACCESS_TOKEN", "tok");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));
    await expect(
      sendMetaEvent({ eventName: "PowerUser", eventId: "p", userId: "u1" }),
    ).resolves.toBeUndefined();
  });

  it("builds _fbc only for a new fbclid", () => {
    expect(nextFbc(null, undefined)).toBeNull();
    expect(nextFbc("ABC", "fb.1.5.ABC")).toBeNull();
    expect(nextFbc("ABC", undefined)).toMatch(/^fb\.1\.\d+\.ABC$/);
  });
});
