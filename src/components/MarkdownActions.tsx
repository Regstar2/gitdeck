import { useState } from "react";
import { useI18n } from "../i18n/I18nProvider";

export async function deliver(content: string, file: boolean) {
  if (!file) return navigator.clipboard.writeText(content);
  const url = URL.createObjectURL(new Blob([content], { type: "text/markdown;charset=utf-8" }));
  try {
    const link = document.createElement("a");
    link.href = url;
    link.download = "gitdeck-" + new Date().toISOString().slice(0,10) + ".md";
    link.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export function MarkdownActions({ build }: { build: (timestamp: string) => string }) {
  const { t } = useI18n();
  const [message, set] = useState("");
  async function send(file: boolean) {
    try {
      await deliver(build(new Date().toISOString()), file);
      set(t(file ? "report.download" : "auth.copied"));
    } catch {
      set((file ? ".md" : t("digest.copyMarkdown")) + " · " + t("sync.failed"));
    }
  }
  return <>
    <button className="digest-copy-btn" onClick={() => send(false)}>{t("digest.copyMarkdown")}</button>
    <button className="btn" onClick={() => send(true)}>{t("common.export")} .md</button>
    <span role="status">{message}</span>
  </>;
}