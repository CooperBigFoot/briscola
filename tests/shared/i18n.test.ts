import { describe, expect, it } from "vitest";
import { detectLocale, getDictionary, t } from "../../src/shared/i18n";

describe("i18n dictionaries", () => {
  it("keeps identical keys across Italian and English", () => {
    const itKeys = Object.keys(getDictionary("it")).sort();
    const enKeys = Object.keys(getDictionary("en")).sort();
    expect(itKeys).toEqual(enKeys);
  });

  it("auto-detects Italian browser locales and falls back to English", () => {
    expect(detectLocale("it-IT")).toBe("it");
    expect(detectLocale("it")).toBe("it");
    expect(detectLocale("en-US")).toBe("en");
    expect(detectLocale("fr-FR")).toBe("en");
    expect(detectLocale(undefined)).toBe("it");
  });

  it("interpolates template variables", () => {
    expect(t("en", "leaderboard.progress", { done: 2, total: 3 })).toContain("2");
    expect(t("it", "turn.opponent", { name: "Gino" })).toContain("Gino");
  });
});
