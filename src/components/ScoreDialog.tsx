import { useEffect, useRef, useState } from "react";
import type { RepoInsight, RepoCIHealth } from "../types/github";
import { calculate, factors, initial, storageKey, type Settings, type Factor } from "../utils/scoring";

const labels: Record<Factor, [string, string]> = {
  base: ["Базовая оценка", "Starting score"],
  open: ["За открытую задачу (до −18)", "Per open issue (max −18)"],
  stale: ["Дополнительно за задачу без обновлений > 30 дней (до −24)", "Also per issue inactive > 30 days (max −24)"],
  idle: ["За полную неделю после 14 дней без push (до −20)", "Per week after 14 days without a push (max −20)"],
  old: ["Релиз старше 120 дней и > 150 просмотров", "Release older than 120 days and > 150 views"],
  missing: ["Нет релизов при > 150 просмотрах", "No releases and > 150 views"],
  security: ["За открытое оповещение безопасности (до −18)", "Per open security alert (max −18)"],
  active: ["Последний push за 7 дней", "Push in the last 7 days"],
  stars: ["За новую звезду (до +8)", "Per new star (max +8)"],
  forks: ["За новый форк (до +4)", "Per new fork (max +4)"],
  lifetime: ["За каждый порог скачиваний 9, 99, 999… (до +6)", "Per download threshold 9, 99, 999… (max +6)"],
  downloads: ["За 25 скачиваний релизов последних 30 дней (до +10)", "Per 25 downloads of releases from the last 30 days (max +10)"],
  ci: ["CI · вес × (успешные − ошибки) / завершённые", "CI · weight × (passes − failures) / decided runs"],
};

interface Props {
  ru: boolean;
  repo?: RepoInsight;
  ci?: RepoCIHealth;
  settings: Settings;
  save: (settings: Settings) => void;
  close: () => void;
}

export function ScoreDialog({ ru, repo, ci, settings, save, close }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(settings);
  const [failed, setFailed] = useState(false);
  const preview = repo && calculate(repo, draft, ci);
  useEffect(() => {
    const node = ref.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return <dialog ref={ref} className="score-dialog" onCancel={close} aria-labelledby="score-title">
    <form onSubmit={event => {
      event.preventDefault();
      try { localStorage.setItem(storageKey, JSON.stringify(draft)); }
      catch { setFailed(true); return; }
      save(draft);
      close();
    }}>
      <header>
        <strong id="score-title">{repo?.repo ?? (ru ? "Настройка оценки" : "Score settings")}</strong>
        {preview && Number.isFinite(preview.raw) && <b>{preview.raw !== preview.healthScore && <>{preview.raw} → </>}{preview.healthScore} / 100</b>}
        <button type="button" className="btn ghost" aria-label={ru ? "Закрыть" : "Close"} onClick={close}>×</button>
      </header>
      <section>
        <p>{ru ? "Веса общие для всех репозиториев в этом браузере. Ноль отключает фактор. Итог ограничен диапазоном 0–100." : "Weights apply to all repositories in this browser. Zero disables a factor. Scores are limited to 0–100."}</p>
        <p>{ru ? "0–54 · риск  55–79 · требует внимания  80–100 · хорошо" : "0–54 · at risk  55–79 · watch  80–100 · strong"}</p>
        <label><input type="checkbox" checked={draft.ignorePlans} onChange={e => setDraft({...draft, ignorePlans: e.target.checked})} />
          {ru ? " Не штрафовать за плановые задачи" : " Exclude planned issues"} {preview && `(${preview.planned})`}
        </label>
        <p>planned · feature · enhancement · запланировано · улучшение</p>
        {repo?.securityAlertsUnavailable && <p>{ru ? "Данные безопасности неполные. Учтены только известные оповещения." : "Only known alerts are counted. Security data is incomplete."}</p>}
        {draft.weights.ci > 0 && !preview?.runs && <p>{ru ? "CI учитывается после загрузки успешных и неудачных запусков. Без данных вклад равен нулю." : "CI contributes zero until decided runs are available."}</p>}
        <div className="factor"><strong>{ru ? "Фактор" : "Factor"}</strong><strong>{ru ? "Вес" : "Weight"}</strong>{preview && <strong>{ru ? "Баллы" : "Points"}</strong>}</div>
        {factors.map(k => <label key={k} className="factor">
          <span>{labels[k][ru ? 0 : 1]}</span>
          <input type="number" min="0" max="100" required value={Number.isNaN(draft.weights[k]) ? "" : draft.weights[k]}
            onChange={e => setDraft({...draft, weights: {...draft.weights, [k]: e.target.valueAsNumber}})} />
          {preview && Number.isFinite(preview.raw) && <b>{Number.isFinite(preview.points[k]) ? (preview.points[k] > 0 ? "+" : "") + preview.points[k] : "—"}</b>}
        </label>)}
        {failed && <p role="alert">{ru ? "Не удалось сохранить настройки" : "Could not save settings"}</p>}
      </section>
      <footer>
        <button type="button" className="btn ghost" onClick={() => setDraft(initial)}>{ru ? "Сбросить" : "Reset"}</button>
        <button className="btn primary">{ru ? "Сохранить" : "Save"}</button>
      </footer>
    </form>
  </dialog>;
}
