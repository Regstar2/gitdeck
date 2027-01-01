import { useI18n } from "../i18n/I18nProvider";

export function ProjectLinks() {
  const { t } = useI18n();
  return (
    <>
      <a className="app-footer-link" href="https://github.com/Regstar2/gitdeck" target="_blank" rel="noreferrer">
        <GithubIcon />
        GitHub
      </a>
      <a className="app-footer-link" href="https://github.com/debba/gitdeck" target="_blank" rel="noreferrer">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M14 4h6v6M20 4 10 14M10 5H4v15h15v-6" />
        </svg>
        {t("project.original")}
      </a>
      <a className="app-footer-link app-footer-support" href="https://boosty.to/regstar/donate" target="_blank" rel="noreferrer">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
          <path d="M20.8 4.7a5.5 5.5 0 0 0-7.8 0L12 5.8l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.5a5.5 5.5 0 0 0 0-7.8Z" />
        </svg>
        {t("project.donate")}
      </a>
    </>
  );
}

function GithubIcon() {
  return (
    <svg width={14} height={14} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.36-3.88-1.36-.53-1.34-1.3-1.7-1.3-1.7-1.06-.72.08-.7.08-.7 1.18.08 1.8 1.21 1.8 1.21 1.05 1.79 2.75 1.27 3.42.97.1-.76.41-1.27.74-1.56-2.55-.29-5.24-1.28-5.24-5.7 0-1.26.45-2.29 1.2-3.1-.12-.3-.52-1.49.12-3.1 0 0 .98-.31 3.21 1.18.93-.26 1.93-.39 2.92-.39s1.99.13 2.92.39c2.23-1.49 3.21-1.18 3.21-1.18.64 1.61.24 2.8.12 3.1.75.81 1.2 1.84 1.2 3.1 0 4.43-2.7 5.4-5.27 5.69.42.36.79 1.07.79 2.16v3.2c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z" />
    </svg>
  );
}
