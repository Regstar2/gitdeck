import { translations } from "../../src/i18n/translations";
import { describe, expect, it } from "vitest";
import {
  LANGUAGE_STORAGE_KEY,
  detectLanguage,
  isSupportedLanguage,
  normalizeLanguage,
  persistLanguage,
  readPersistedLanguage,
  translate,
} from "../../src/utils/i18n";

describe("i18n utilities", () => {
  it("detects the first supported browser language", () => {
    expect(detectLanguage(["fr-FR", "it-IT", "en-US"])).toBe("fr");
    expect(detectLanguage(["pt-BR", "fr-FR", "en-US"])).toBe("fr");
    expect(detectLanguage(["es-ES", "de-DE"])).toBe("es");
    expect(detectLanguage(["zh-CN", "en-US"])).toBe("zh");
    expect(detectLanguage(["de-DE", "en-GB"])).toBe("de");
    expect(detectLanguage(["pt-BR"])).toBe("en");
  });

  it("normalizes supported languages", () => {
    expect(normalizeLanguage("it-IT")).toBe("it");
    expect(normalizeLanguage("EN-us")).toBe("en");
    expect(normalizeLanguage("fr-FR")).toBe("fr");
    expect(normalizeLanguage("es-MX")).toBe("es");
    expect(normalizeLanguage("de-DE")).toBe("de");
    expect(normalizeLanguage("zh-Hans-CN")).toBe("zh");
    expect(normalizeLanguage("pt-BR")).toBeNull();
    expect(isSupportedLanguage("it")).toBe(true);
  });

  it("persists and reads the language preference", () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    };

    persistLanguage(storage, "it");

    expect(values.get(LANGUAGE_STORAGE_KEY)).toBe("it");
    expect(readPersistedLanguage(storage)).toBe("it");
  });

  it("covers every English key and preserves placeholders in Russian", () => {
    const tokens = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
    expect(Object.keys(translations.ru).sort()).toEqual(Object.keys(translations.en).sort());
    for (const [key, source] of Object.entries(translations.en)) {
      const value = translations.ru[key as keyof typeof translations.en];
      expect(value.trim(), key).not.toBe("");
      expect(tokens(value), key).toEqual(tokens(source));
    }
  });

  it("switches to Russian, restores it and switches back", () => {
    let saved = "";
    const storage = {
      getItem: () => saved,
      setItem: (_key: string, value: string) => { saved = value; },
    };
    expect(detectLanguage(["ru-RU", "en"])).toBe("ru");
    persistLanguage(storage, "ru");
    expect(readPersistedLanguage(storage)).toBe("ru");
    expect(translate("ru", "summary.repos", { count: 3 })).toBe("Репозиториев: 3");
    persistLanguage(storage, "en");
    expect(readPersistedLanguage(storage)).toBe("en");
  });

  it.each([
    [1, "уведомление"], [2, "уведомления"], [5, "уведомлений"],
    [11, "уведомлений"], [21, "уведомление"],
  ] as const)("inflects %i notifications in Russian", (count, noun) => {
    expect(translate("ru", "confirm.markAllRead", { count, plural: "s" })).toContain(count + " " + noun);
  });

  it("interpolates translations", () => {
    expect(translate("it", "summary.repos", { count: 3 })).toBe("3 repo");
    expect(translate("en", "summary.repos", { count: 3 })).toBe("3 repos");
  });
});
