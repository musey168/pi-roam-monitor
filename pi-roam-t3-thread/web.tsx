import { bool, defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { Components, componentOf, plugin, useMessages, useMessageText, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { RailView, type RailModel } from "@earendil-works/pi-roam/v1/web/coding";
import { messages } from "./messages.ts";
import { NewSession } from "./new.tsx";
import { Threads } from "./threads.tsx";
import s from "./rail.module.css";

const page = plugin("xingkaixin.t3-thread");
const projects = page.pageSlot("projects", { initial: false, stored: { version: 1, schema: bool() } });
export default defineFacet((_host, self) => {
  self.contribute(Translations, messages.translations);
  self.contribute(Components, [componentOf(RailView, Rail, { replaces: true })]);
});

function Rail({ model }: { model: RailModel }) {
  const { root, sections } = model;
  const [tree, showTree] = usePageSlot(projects, root);
  const { t } = useMessages(messages);
  const text = useMessageText();
  return <nav className={s.rail} data-coding-rail={root} aria-label={t(tree ? "projects" : "threads")}>
    <div className={s.tools} data-coding-rail-actions="">
      {sections.map(({ part, slot, component: Section }) => slot === "header" &&
        <Section key={part} root={root} model={model} />)}
      <NewSession model={model} />
    </div>
    <div className={s.tabs}>
      <button aria-pressed={!tree} onClick={() => showTree(false)}>{t("threads")}</button>
      <button aria-pressed={tree} onClick={() => showTree(true)}>{t("projects")}</button>
    </div>
    {/* Coding's Pinned section also enables native Pin/Unpin and command-menu actions. */}
    <div hidden={!tree} data-coding-browse="">
      {sections.map(({ part, slot, component: Section, title }) => slot === "body" && (tree || part === "pi.coding.pinned-section") &&
        <section key={part} data-coding-section={part}>
          {title && <h3>{text(title)}</h3>}
          <Section root={root} model={model} />
        </section>)}
    </div>
    {!tree && <Threads key={root} model={model} />}
  </nav>;
}
