import type { RepoInsight } from "../types/github";

function translate(text: string) {
  return text
    .replace(/^(\d+) open security alerts need attention\.$/, "Открытых оповещений безопасности — $1.")
    .replace(/^(\d+) stale issues need attention\.$/, "Задач без обновлений более 30 дней — $1.")
    .replace(/^No push for (\d+) days while issues remain open\.$/, "Есть открытые задачи. Дней с последнего push — $1.")
    .replace("Traffic is active but the release cadence is cold.", "Репозиторий посещают, но свежих релизов нет.")
    .replace("Downloads are healthy, but maintenance debt is building up.", "Проект скачивают, но часть задач давно без обновлений.")
    .replace("Momentum is growing; this repo could use a stronger release push.", "Интерес к проекту растёт. Стоит подготовить релиз.")
    .replace("This repo gets attention without any formal releases.", "Репозиторий посещают, хотя релизов ещё нет.")
    .replace("Healthy adoption with low support load; a good candidate for promotion.", "Проект скачивают, открытых задач нет. Можно рассказать о нём шире.")
    .replace("Recent release activity overlaps with active repository traffic.", "После недавнего релиза у репозитория есть просмотры.");
}

export function localInsight(row: RepoInsight, language: string) {
  if (language !== "ru") return row;
  return { ...row, alerts: row.alerts.map(translate), opportunities: row.opportunities.map(translate),
    correlations: row.correlations.map(translate) };
}
