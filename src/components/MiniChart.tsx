import { formatNumber } from "../utils/format";
import { useI18n } from "../i18n/I18nProvider";

function chartPath(values: (number | null)[], width: number, height: number) {
  if (values.length < 2) return "";
  const known = values.filter((v): v is number => v !== null);
  if (!known.length) return "";
  const max = Math.max(...known, 1);
  const min = Math.min(...known);
  const range = Math.max(max - min, 1);
  return values.map((value, index) => {
    if (value === null) return "";
    const x = (index / (values.length - 1)) * width;
    const y = height - ((value - min) / range) * height;
    return `${index === 0 || values[index - 1] === null ? "M" : "L"} ${x.toFixed(2)} ${y.toFixed(2)}${values[index + 1] == null ? " h 0.5" : ""}`;
  }).join(" ");
}

export function MiniChart({ title, values, history = false, tone = "accent" }: { title: string; history?: boolean; values: (number | null)[]; tone?: "accent" | "purple" | "green" | "amber" }) {
  const { t } = useI18n();
  const width = 240;
  const height = 72;
  const path = chartPath(values, width, height);
  const latest = values.at(-1) ?? 0;
  const first = values[0] ?? latest;
  const delta = latest - first;

  return (
    <div className={`repo-chart tone-${tone}`}>
      <div className="repo-chart-head">
        <span>{title}</span>
        {!history && <strong>{formatNumber(latest)}</strong>}
      </div>
      {path ? (
        <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={title}>
          <path className="repo-chart-baseline" d={`M 0 ${height - 1} H ${width}`} />
          <path className="repo-chart-line" d={path} />
        </svg>
      ) : (
        <div className="repo-chart-empty">{t("repoDetails.notEnoughData")}</div>
      )}
      {!history && <em>{delta === 0 ? t("repoDetails.noChange") : t("repoDetails.inRange", { value: `${delta > 0 ? "+" : ""}${formatNumber(delta)}` })}</em>}
    </div>
  );
}
