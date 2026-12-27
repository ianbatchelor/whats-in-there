// Android phones get notifications through Google's Firebase Cloud Messaging (FCM, HTTP v1).
// Kept apart from index.ts so the app's tests can check the message shape (tests/unit/notifications.test.ts).

import type { Message } from "./message.ts";

/** An iPhone's address from Apple is hex; anything else came from Google. */
export const isAppleToken = (token: string) => /^[0-9a-f]{64,200}$/.test(token);

/** The Android app makes this channel (lib/notifications.ts) so messages show as a banner. */
export const ANDROID_CHANNEL = "updates";

/** The body of one FCM v1 send. FCM's data values must all be strings. */
export function fcmMessage(token: string, m: Message) {
  return {
    message: {
      token,
      notification: { title: m.title, body: m.body },
      data: { url: m.url, ...(m.circle ? { circle: m.circle } : {}) },
      android: {
        priority: "high",
        notification: { channel_id: ANDROID_CHANNEL, sound: "default", color: "#183f32" },
      },
    },
  };
}

/** What FCM's answer means for the phone: gone means forget it. */
export function fcmOutcome(status: number, body: unknown): "sent" | "gone" | "failed" {
  if (status >= 200 && status < 300) return "sent";
  const err = (body as { error?: { status?: string; details?: { errorCode?: string }[] } } | null)?.error;
  const codes = [err?.status, ...(err?.details ?? []).map((d) => d.errorCode)];
  if (status === 404 || codes.includes("UNREGISTERED")) return "gone";
  return "failed";
}
