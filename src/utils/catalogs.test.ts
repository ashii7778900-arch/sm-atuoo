import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { CALL_RINGTONE_PRESETS } from "./notificationSounds";

registerHooks({
  load(url, context, nextLoad) {
    if (/\.(?:jpg|jpeg|png|webp|svg)(?:\?.*)?$/i.test(url)) {
      return {
        format: "module",
        shortCircuit: true,
        source: 'export default "/stub-asset.jpg";',
      };
    }
    return nextLoad(url, context);
  },
});

const {
  APP_WALLPAPER_PRESETS,
  APP_FONT_PRESETS,
  APP_ANIMATION_THEMES,
} = await import("./wallpaperCatalog");

describe("wallpaper, font, animation, and ringtone catalogs", () => {
  it("provides exact 50 unique wallpapers", () => {
    assert.equal(APP_WALLPAPER_PRESETS.length, 50);
    const ids = new Set(APP_WALLPAPER_PRESETS.map((w) => w.id));
    assert.equal(ids.size, 50);
  });

  it("provides exact 20 unique fonts including Urdu fonts", () => {
    assert.equal(APP_FONT_PRESETS.length, 20);
    const ids = new Set(APP_FONT_PRESETS.map((f) => f.id));
    assert.equal(ids.size, 20);
    assert.ok(APP_FONT_PRESETS.some((f) => f.id === "noto-nastaliq-urdu"));
  });

  it("provides exact 10 unique animation themes", () => {
    assert.equal(APP_ANIMATION_THEMES.length, 10);
    const ids = new Set(APP_ANIMATION_THEMES.map((a) => a.id));
    assert.equal(ids.size, 10);
  });

  it("includes all 4 requested call ringtones", () => {
    const ids = new Set(CALL_RINGTONE_PRESETS.map((r) => r.id));
    assert.ok(ids.has("meri-zindagi-lofi"));
    assert.ok(ids.has("aisi-dillagi-lofi"));
    assert.ok(ids.has("kaisi-teri-khudgarzi"));
    assert.ok(ids.has("viral-shorts-ringtone"));
  });
});
