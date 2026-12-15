import test from "node:test";
import assert from "node:assert/strict";
import {
  VOICEOVER_CHARACTERS,
  buildSyncedSceneTimeline,
  clampVoiceSpeed,
  detectRtlScript,
  extractImageFromToolPayload,
  getSpeechLanguageCode,
  getTargetSceneCountForFormat,
  getVoiceCharactersForLanguage,
  isSafeExternalToolUrl,
  resolveVoiceCharacter,
} from "./videoStudioHelpers";

test("voiceover characters catalog has diverse multi-language voices", () => {
  assert.ok(VOICEOVER_CHARACTERS.length >= 10);
  const urduList = getVoiceCharactersForLanguage("Urdu");
  assert.ok(urduList.length === VOICEOVER_CHARACTERS.length);
  assert.ok(urduList[0].recommendedLanguages.includes("Urdu"));

  const englishList = getVoiceCharactersForLanguage("English");
  assert.ok(englishList[0].recommendedLanguages.includes("English"));

  assert.equal(getSpeechLanguageCode("Urdu"), "ur-PK");
  assert.equal(getSpeechLanguageCode("English"), "en-US");
  assert.equal(getSpeechLanguageCode("Hindi"), "hi-IN");
  assert.equal(resolveVoiceCharacter("nonexistent").id, VOICEOVER_CHARACTERS[0].id);
});

test("short vs long format calculates appropriate scene counts", () => {
  assert.equal(getTargetSceneCountForFormat("short", 0.5), 5);
  assert.equal(getTargetSceneCountForFormat("short", 1), 6);
  assert.equal(getTargetSceneCountForFormat("long", 2), 8);
  assert.equal(getTargetSceneCountForFormat("long", 5), 12);
});

test("buildSyncedSceneTimeline aligns scene durations proportionally to audioDurationSec and speed", () => {
  const scenes = [
    { sceneNumber: 1, visualPrompt: "a", narration: "one", audioDurationSec: 4 },
    { sceneNumber: 2, visualPrompt: "b", narration: "two", audioDurationSec: 8 },
  ];
  const timeline = buildSyncedSceneTimeline(scenes, 12, 1.0);
  assert.equal(timeline.length, 2);
  assert.equal(timeline[0].startSec, 0);
  assert.ok(Math.abs(timeline[0].endSec - 4) < 0.01);
  assert.ok(Math.abs(timeline[1].endSec - 12) < 0.01);

  const fastTimeline = buildSyncedSceneTimeline(scenes, 8, 1.5);
  assert.equal(fastTimeline[1].endSec, 8);
  assert.equal(clampVoiceSpeed(2.5), 1.5);
  assert.equal(clampVoiceSpeed(0.2), 0.7);
});

test("isSafeExternalToolUrl blocks local/private SSRF targets and allows public https", () => {
  assert.equal(isSafeExternalToolUrl("https://example.com/generate-image"), true);
  assert.equal(isSafeExternalToolUrl("http://127.0.0.1:8080/img"), false);
  assert.equal(isSafeExternalToolUrl("http://localhost:3000/api"), false);
  assert.equal(isSafeExternalToolUrl("http://169.254.169.254/latest"), false);
  assert.equal(isSafeExternalToolUrl("http://192.168.1.10/tool"), false);
  assert.equal(isSafeExternalToolUrl("ftp://example.com/a"), false);
});

test("extractImageFromToolPayload supports data URLs, remote URLs, and raw base64", () => {
  const fromDataUrl = extractImageFromToolPayload({
    dataUrl: "data:image/png;base64,iVBORw0KGgo=",
  });
  assert.deepEqual(fromDataUrl, { mimeType: "image/png", base64: "iVBORw0KGgo=" });

  const fromUrl = extractImageFromToolPayload({
    imageUrl: "https://cdn.example.com/scene1.png",
  });
  assert.deepEqual(fromUrl, { remoteUrl: "https://cdn.example.com/scene1.png" });

  assert.equal(detectRtlScript("آج کی کہانی"), true);
  assert.equal(detectRtlScript("Hello world"), false);
});
