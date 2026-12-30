import { useI18n } from "../../i18n/I18nProvider";
import { calendarMonth, shiftMonth, type MilestoneRows } from "../../utils/milestones";
import "./MilestoneCalendar.css";

interface Props {
  rows: MilestoneRows;
  today: string;
  month: string;
  setMonth: (month: string) => void;
}

export function MilestoneCalendar({ rows, today, month, setMonth }: Props) {
  const { t, language } = useI18n();
  const { days, offset, empty } = calendarMonth(month, rows);
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(language, { ...options, timeZone: "UTC" });
  const label = format({ month: "long", year: "numeric" });
  const date = format({ dateStyle: "medium" });
  const weekday = format({ weekday: "short", day: "numeric" });

  function event(row: MilestoneRows[number]) {
    return <a key={row.repo + "#" + row.number} href={row.html_url} target="_blank" rel="noreferrer">
      <small>{row.repo}</small> {row.title} · {row.ratio === null ? t("ms.empty") : Math.floor(row.ratio * 100) + "%"}
    </a>;
  }

  return <section className="ms-calendar">
    <div className="ms-controls">
      <button className="btn ghost" aria-label={t("ms.previous")} onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
      <strong aria-live="polite">{label.format(new Date(month + "-01"))} UTC</strong>
      <button className="btn ghost" aria-label={t("ms.next")} onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
      <button className="btn" onClick={() => setMonth(today.slice(0, 7))}>{t("ms.today")}</button>
    </div>
    {empty && <p role="status">{t("ms.emptyMonth")}</p>}
    <div className="ms-days">
      {days.map(({ day, events }, index) =>
        <div className="stat" key={day} style={{ gridColumnStart: index ? undefined : offset + 1 }}>
          <time dateTime={day} aria-current={day === today ? "date" : undefined}>
            {weekday.format(new Date(day))}{day === today && " · " + t("ms.today")}
          </time>
          {events.map(event)}
        </div>)}
    </div>
    {(["overdue", "today", "future", "undated"] as const).map(status => {
      const entries = rows.filter(row => row.status === status);
      return <section key={status}>
        <h3>{t(`ms.${status}`)} ({entries.length})</h3>
        {entries.map(row => <div key={row.repo + "#" + row.number}>
          {row.day && <time dateTime={row.day}>{date.format(new Date(row.day))} UTC · </time>}
          {event(row)}
        </div>)}
      </section>;
    })}
  </section>;
}
