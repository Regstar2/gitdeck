import { APP_VERSION } from "../version";
import { ProjectLinks } from "./ProjectLinks";
import { useI18n } from "../i18n/I18nProvider";

export function Footer() {
  const { t } = useI18n();
  return (
    <footer className="app-footer">
      <div className="app-footer-inner">
        <span className="app-footer-credit">
          {t("footer.craftedBy")}{" "}
          <a href="https://github.com/Regstar2" target="_blank" rel="noreferrer">Regstar</a>
          <span className="app-footer-sep">·</span>
          <span className="app-footer-version">v{APP_VERSION}</span>
        </span>
        <div className="app-footer-links">
          <ProjectLinks />
        </div>
      </div>
    </footer>
  );
}
