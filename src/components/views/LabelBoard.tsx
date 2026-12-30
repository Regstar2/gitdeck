import { useState } from "react";
import type { GhIssue } from "../../types/github";
import { useI18n } from "../../i18n/I18nProvider";
import { classify, defaults, readMapping } from "../../utils/labelBoard";
import { IssueList } from "./IssueList";
import "./LabelBoard.css";

export function LabelBoard({ issues, scope }: { issues: GhIssue[]; scope: string }) {
  const { t } = useI18n();
  const [mapping, setMapping] = useState(() => readMapping(scope));
  const [failed, setFailed] = useState(false);
  const titles = [t("lb.backlog"), t("lb.ready"), t("lb.progress"), t("lb.review"), t("lb.other")];

  function save(next: string[]) {
    setMapping(next);
    try {
      localStorage.setItem("gitdeck.labelBoard:" + scope, JSON.stringify(next));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }

  return (
    <>
      <p>{t("lb.coverage")}</p>
      <details>
        <summary>{t("lb.settings")}</summary>
        <p>{t("lb.priority")}</p>
        <div className="lb-settings">
          {mapping.map((value, i) => (
            <label key={i}>{titles[i]}
              <input value={value} onChange={event => save(mapping.map((name, j) => i === j ? event.target.value : name))} />
            </label>
          ))}
          <button className="btn ghost" onClick={() => save(defaults)}>{t("lb.reset")}</button>
        </div>
      </details>
      {failed && <p role="alert">{t("lb.failed")}</p>}
      <div className="lb-columns">
        {classify(issues, mapping).map((cards, i) => (
          <section key={i}>
            <h3>{titles[i]} · {cards.length}</h3>
            {cards.length > 0 && <IssueList issues={cards} />}
          </section>
        ))}
      </div>
    </>
  );
}
