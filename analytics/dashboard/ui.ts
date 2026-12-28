type Child = Node | string | null | undefined | false;
type Props = Record<string, unknown>;

/** Creates an element. Text is always text, so recorded values can never become markup. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false || v === null) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v as EventListener);
    else if (k === "class") el.className = String(v);
    else if (k in el && !k.includes("-")) (el as unknown as Props)[k] = v;
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  el.append(...children.filter((c): c is Node | string => c !== null && c !== undefined && c !== false));
  return el;
}
export const select = <T extends string>(name: string, options: ReadonlyArray<readonly [T, string]>, value: T, change: (v: T) => void) =>
  h("label", { class: "field" }, h("span", {}, name),
    h("select", { onchange: (e: Event) => change((e.target as HTMLSelectElement).value as T) },
      ...options.map(([v, text]) => h("option", { value: v, selected: v === value }, text))));
export const toggle = (name: string, on: boolean, change: (on: boolean) => void) =>
  h("label", { class: "check" }, h("input", { type: "checkbox", checked: on, onchange: (e: Event) => change((e.target as HTMLInputElement).checked) }), name);
export const slider = (name: string, o: { min: number; max: number; step: number; value: number; unit(v: number): string }, change: (v: number) => void) => {
  const out = h("output", {}, o.unit(o.value));
  return h("label", { class: "field" }, h("span", {}, name, " ", out),
    h("input", {
      type: "range", min: String(o.min), max: String(o.max), step: String(o.step), value: String(o.value),
      oninput: (e: Event) => {
        const v = Number((e.target as HTMLInputElement).value);
        out.textContent = o.unit(v);
        change(v);
      },
    }));
};
export const button = (text: string, click: () => void, props: Props = {}) => h("button", { type: "button", onclick: click, ...props }, text);

export const duration = (ms: number) => {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  return s < 3600 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
};
export const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
export const count = (n: number) => Math.round(n).toLocaleString("en-US");
export const compact = (n: number) => new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(n);
export const percent = (n: number) => `${Math.round(n * 100)}%`;
export const when = (ms: number) =>
  new Date(ms).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
