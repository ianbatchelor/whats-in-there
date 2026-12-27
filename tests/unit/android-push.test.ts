import { describe, expect, it } from "vitest";
import { ANDROID_CHANNEL, fcmMessage, fcmOutcome, isAppleToken } from "../../supabase/functions/send-notifications/google";

describe("Android notifications", () => {
  it("tells Apple and Google addresses apart", () => {
    expect(isAppleToken("a".repeat(64))).toBe(true);
    expect(isAppleToken("dKq3Zx_9-AbC:APA91bHx_Long-Token")).toBe(false);
  });

  it("sends a banner on the app's channel, with the page to open as data", () => {
    const body = fcmMessage("tok", { title: "Shopping", body: "Sam added milk", url: "/lists/?id=1", thread: "list:1", circle: "h1" });
    expect(body.message.token).toBe("tok");
    expect(body.message.notification).toEqual({ title: "Shopping", body: "Sam added milk" });
    expect(body.message.data).toEqual({ url: "/lists/?id=1", circle: "h1" });
    expect(body.message.android.notification.channel_id).toBe(ANDROID_CHANNEL);
    expect(Object.values(body.message.data).every((v) => typeof v === "string")).toBe(true);
  });

  it("forgets a phone Google no longer knows", () => {
    expect(fcmOutcome(200, {})).toBe("sent");
    expect(fcmOutcome(404, { error: { status: "NOT_FOUND", details: [{ errorCode: "UNREGISTERED" }] } })).toBe("gone");
    expect(fcmOutcome(400, { error: { status: "INVALID_ARGUMENT", details: [{ errorCode: "UNREGISTERED" }] } })).toBe("gone");
    expect(fcmOutcome(400, { error: { status: "INVALID_ARGUMENT" } })).toBe("failed");
    expect(fcmOutcome(503, null)).toBe("failed");
  });
});
