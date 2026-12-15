import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { detectChatbotVideoIntent, stripUnwantedSalamGreeting } from "./chatbotHelpers";
import { evaluateAppUpdateState } from "./appUpdateGate";

describe("chatbotHelpers", () => {
  it("strips repetitive Assalam-o-Alaikum / Wa-Alaikum-Assalam when user did not say Salam", () => {
    const cleaned = stripUnwantedSalamGreeting(
      "Wa-Alaikum-Assalam! Here is your TikTok automation strategy.",
      "Give me 3 viral TikTok ideas"
    );
    assert.equal(cleaned, "Here is your TikTok automation strategy.");

    const cleanedUrdu = stripUnwantedSalamGreeting(
      "السلام علیکم! جی بالکل، آپ یہ ویڈیو بنا سکتے ہیں۔",
      "مجھے ویڈیو آئیڈیاز دو"
    );
    assert.equal(cleanedUrdu, "جی بالکل، آپ یہ ویڈیو بنا سکتے ہیں۔");
  });

  it("preserves Wa-Alaikum-Assalam when the user explicitly greeted with Salam", () => {
    const kept = stripUnwantedSalamGreeting(
      "Wa-Alaikum-Assalam! How can I help you today?",
      "Assalam o Alaikum bhai"
    );
    assert.equal(kept, "Wa-Alaikum-Assalam! How can I help you today?");
  });

  it("detects video generation intent in Urdu, Roman Urdu, English, and slash command", () => {
    const urduReq = detectChatbotVideoIntent("مجھے AI مستقبل پر ایک شارٹ ویڈیو بنا دو");
    assert.equal(urduReq.isVideoRequest, true);
    assert.equal(urduReq.videoFormat, "short");

    const romanLong = detectChatbotVideoIntent(
      "Bhai mujhe Deep Sea Mysteries par English mein long video bana ke do"
    );
    assert.equal(romanLong.isVideoRequest, true);
    assert.equal(romanLong.videoFormat, "long");
    assert.equal(romanLong.language, "English");
    assert.equal(romanLong.aspectRatio, "16:9");

    const normalQ = detectChatbotVideoIntent("What is the best time to upload on YouTube?");
    assert.equal(normalQ.isVideoRequest, false);
  });
});

describe("appUpdateGate", () => {
  it("stays unlocked when client matches server release and version", () => {
    const res = evaluateAppUpdateState({
      clientSeenVersion: "0.2",
      clientSeenReleaseId: "rel_2",
      serverVersion: "0.2",
      serverReleaseId: "rel_2",
      forceUpdateRequired: true,
      isAdmin: false,
    });
    assert.equal(res.hasAppUpdate, false);
    assert.equal(res.isMandatoryLock, false);
  });

  it("locks active non-admin user when mandatory update is pushed", () => {
    const res = evaluateAppUpdateState({
      clientSeenVersion: "0.1",
      clientSeenReleaseId: "rel_1",
      serverVersion: "0.2",
      serverReleaseId: "rel_2",
      forceUpdateRequired: true,
      isAdmin: false,
    });
    assert.equal(res.hasAppUpdate, true);
    assert.equal(res.isMandatoryLock, true);
    assert.equal(res.updateReason, "mandatory_release");
  });

  it("notifies Admin without locking Admin out of App Updater", () => {
    const res = evaluateAppUpdateState({
      clientSeenVersion: "0.1",
      clientSeenReleaseId: "rel_1",
      serverVersion: "0.2",
      serverReleaseId: "rel_2",
      forceUpdateRequired: true,
      isAdmin: true,
    });
    assert.equal(res.hasAppUpdate, true);
    assert.equal(res.isMandatoryLock, false);
  });
});
