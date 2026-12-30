import { createContext, useContext, useState, type Dispatch, type SetStateAction } from "react";
import { useI18n } from "../i18n/I18nProvider";
import { encode, readViews, saveViews, unavailable, type Entry, type Options, type View } from "../utils/savedViews";

export const ViewContext = createContext<[Options, Dispatch<SetStateAction<Options>>] | null>(null);

export function useChoice<K extends keyof Options>(key: K, initial: Options[K]) {
  const context = useContext(ViewContext);
  const local = useState(initial);
  if (!context) return local;
  const [values, set] = context;
  return [values[key], (value: Options[K]) => set(prev => ({ ...prev, [key]: value }))] as const;
}

type Props = {
  storageKey: string;
  current: View;
  apply: (next: View) => void;
  options: Record<string, Iterable<string>>;
};

export function SavedViews({ storageKey, current, apply, options }: Props) {
  const { t } = useI18n();
  const [entries, setEntries] = useState(() => {
    try { return readViews(storageKey, current); } catch { return null; }
  });
  const [active, select] = useState("");
  const [name, edit] = useState("");
  const [failed, fail] = useState(false);
  if (!entries) return <p role="alert">{t("views.error")}</p>;
  const selected = entries.find(e => e.name === active);
  const dirty = selected && encode(current) !== encode(selected.view);
  const missing = unavailable(current, options);
  const title = name.trim();
  const duplicate = entries.some(e => e.name.toLowerCase() === title.toLowerCase());

  function commit(next: Entry[], chosen: string) {
    try {
      saveViews(storageKey, next, current);
      setEntries(next);
      select(chosen);
      edit(chosen);
      fail(false);
    } catch { fail(true); }
  }

  return <details>
    <summary>{t("views.title")} {active} {dirty && t("views.changed")}</summary>
    <div className="toolbar" style={{ flexWrap: "wrap" }}>
      <select className="sort" aria-label={t("views.title")} value={active} onChange={event => {
        const entry = entries.find(e => e.name === event.target.value);
        select(event.target.value);
        edit(event.target.value);
        if (entry) apply(entry.view);
      }}>
        <option value="">—</option>
        {entries.map(e => <option key={e.name} value={e.name}>{e.name}</option>)}
      </select>
      <input className="sort" aria-label={t("views.name")} placeholder={t("views.name")}
        value={name} maxLength={80} onChange={e => edit(e.target.value)} />
      <button className="btn ghost" disabled={!title || duplicate || !!missing.length}
        onClick={() => commit([...entries, { name: title, view: current }], title)}>{t("views.new")}</button>
      {selected && <>
        <button className="btn ghost" disabled={!dirty || !!missing.length}
          onClick={() => commit(entries.map(e => e === selected ? { name: active, view: current } : e), active)}>{t("views.update")}</button>
        <button className="btn ghost" disabled={!title || duplicate}
          onClick={() => commit(entries.map(e => e === selected ? { ...e, name: title } : e), title)}>{t("views.rename")}</button>
        <button className="btn ghost" onClick={() => commit(entries.filter(e => e !== selected), "")}>{t("views.delete")}</button>
      </>}
      {failed && <span role="alert">{t("views.error")}</span>}
    </div>
  </details>;
}
