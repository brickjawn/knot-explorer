// The Settings dialog. Four sections plus the app's own status.
// Every control writes straight through SettingsStore, which clamps and saves.

import { RANGES, Settings, SettingsStore } from "./settings";

export interface AppStatus {
  /** "prompt": the browser offers installing; "installed": running as an app; "ios": show the how-to; null: nothing to offer. */
  install: () => "prompt" | "installed" | "ios" | null;
  onInstall: () => void;
  storage: () => Promise<string>;
  version: string;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const mega = (x: number) => `${Math.round(x / 1e6)} M`;

function seg(name: keyof Settings, options: Array<[string, string]>): string {
  return `<div class="seg" role="group" data-seg="${name}">${options
    .map(([v, label]) => `<button type="button" data-v="${v}" aria-pressed="false">${label}</button>`)
    .join("")}</div>`;
}

function range(name: keyof typeof RANGES, label: string, sub: string, fmt: string): string {
  const [lo, hi, step] = RANGES[name];
  return `<label class="opt"><span>${label}</span><output data-out="${name}" data-fmt="${fmt}"></output>
    <input type="range" data-range="${name}" min="${lo}" max="${hi}" step="${step}">
    ${sub ? `<span class="sub">${sub}</span>` : ""}</label>`;
}

export class SettingsView {
  readonly dialog: HTMLDialogElement;

  constructor(private settings: SettingsStore, private app: AppStatus) {
    const d = document.createElement("dialog");
    d.id = "settings";
    d.setAttribute("aria-labelledby", "settings-title");
    d.innerHTML = `
      <div class="head"><h2 id="settings-title">Settings</h2><button class="iconbtn" data-close aria-label="Close settings">Done</button></div>
      <div class="body">
        <fieldset><legend>Appearance</legend>
          <div class="opt"><span>Theme</span>${seg("theme", [["light", "Light"], ["dark", "Dark"], ["contrast", "High contrast"]])}</div>
          <div class="opt"><span>Colours</span>${seg("palette", [["standard", "Standard"], ["colorblind", "Colourblind-safe"]])}
            <span class="sub">For links with several components. In 2D each component also has its own dash pattern.</span></div>
        </fieldset>
        <fieldset><legend>Text</legend>
          ${range("textScale", "Text size", "Scales the controls, the readout and the 2D crossing labels.", "pct")}
        </fieldset>
        <fieldset><legend>Performance</legend>
          <div class="opt"><span>3D quality</span>${seg("quality", [["high", "High"], ["balanced", "Balanced"], ["low", "Low"]])}
            <span class="sub">Lower quality uses fewer tube sides and a lower resolution. Try it on an older phone.</span></div>
          <label class="opt"><span>Shadows</span><input type="checkbox" data-check="shadows"></label>
          ${range("relaxSteps", "Settling steps", "How long a new knot keeps settling in 3D. Fewer steps finish sooner but look less smooth. The guard that stops strands passing through each other is never loosened.", "int")}
        </fieldset>
        <fieldset><legend>Math limits</legend>
          <details><summary>Advanced</summary>
            ${range("jonesBudget", "Jones budget", "Above this estimated cost the Jones polynomial is skipped. Higher values can be slow on phones; a 4 second cutoff still applies.", "mega")}
            ${range("signatureMax", "Signature size", "Largest Seifert matrix whose signature is computed.", "int")}
            ${range("maxStrands", "Max strands", "Caps what you can build here. Shared links and table knots still open.", "int")}
            ${range("maxCrossings", "Max crossings", "", "int")}
          </details>
        </fieldset>
        <fieldset><legend>App</legend>
          <div class="opt" id="install-row"></div>
          <p class="sub" id="storage-row"></p>
          <div class="lib-row"><button type="button" class="btn ghost" data-reset>Reset all settings</button></div>
          <p class="sub">Version ${app.version}. Settings and saved knots stay in this browser and are never uploaded.</p>
        </fieldset>
      </div>`;
    document.body.appendChild(d);
    this.dialog = d;
    this.wire();
    settings.subscribe(() => this.sync());
    this.sync();
  }

  open(): void {
    this.sync();
    this.syncApp();
    if (typeof this.dialog.showModal === "function") this.dialog.showModal();
    else this.dialog.setAttribute("open", "");
  }

  private wire(): void {
    const d = this.dialog;
    d.querySelector("[data-close]")!.addEventListener("click", () => d.close());
    d.addEventListener("click", (e) => {
      if (e.target === d) d.close(); // a click on the backdrop
    });
    d.querySelectorAll<HTMLElement>("[data-seg]").forEach((g) =>
      g.addEventListener("click", (e) => {
        const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-v]");
        if (b) this.settings.update({ [g.dataset.seg!]: b.dataset.v } as Partial<Settings>);
      }),
    );
    d.querySelectorAll<HTMLInputElement>("[data-range]").forEach((inp) =>
      inp.addEventListener("input", () => this.settings.update({ [inp.dataset.range!]: Number(inp.value) } as Partial<Settings>)),
    );
    d.querySelectorAll<HTMLInputElement>("[data-check]").forEach((inp) =>
      inp.addEventListener("change", () => this.settings.update({ [inp.dataset.check!]: inp.checked } as Partial<Settings>)),
    );
    d.querySelector("[data-reset]")!.addEventListener("click", () => this.settings.reset());
    d.querySelector("#install-row")!.addEventListener("click", (e) => {
      if ((e.target as HTMLElement).closest("[data-install]")) this.app.onInstall();
    });
  }

  sync(): void {
    const s = this.settings.value;
    const d = this.dialog;
    d.querySelectorAll<HTMLElement>("[data-seg]").forEach((g) => {
      const v = String(s[g.dataset.seg as keyof Settings]);
      g.querySelectorAll<HTMLButtonElement>("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === v)));
    });
    d.querySelectorAll<HTMLInputElement>("[data-range]").forEach((inp) => {
      const v = s[inp.dataset.range as keyof Settings] as number;
      if (document.activeElement !== inp) inp.value = String(v);
    });
    d.querySelectorAll<HTMLOutputElement>("[data-out]").forEach((o) => {
      const v = s[o.dataset.out as keyof Settings] as number;
      o.textContent = o.dataset.fmt === "pct" ? pct(v) : o.dataset.fmt === "mega" ? mega(v) : String(v);
    });
    d.querySelectorAll<HTMLInputElement>("[data-check]").forEach((inp) => (inp.checked = Boolean(s[inp.dataset.check as keyof Settings])));
  }

  syncApp(): void {
    const row = this.dialog.querySelector<HTMLElement>("#install-row")!;
    const st = this.app.install();
    row.innerHTML =
      st === "prompt"
        ? `<span>Install as an app</span><button type="button" class="btn" data-install>Install</button><span class="sub">Opens in its own window and works offline.</span>`
        : st === "installed"
          ? `<span>Installed as an app</span><span class="sub">Works offline.</span>`
          : st === "ios"
            ? `<span>Install on iPhone or iPad</span><span class="sub">In Safari, tap Share, then Add to Home Screen. It then opens like an app and works offline.</span>`
            : `<span>Works offline</span><span class="sub">After the first visit this page loads without a connection. Your browser doesn't offer installing it as an app.</span>`;
    const sr = this.dialog.querySelector<HTMLElement>("#storage-row")!;
    this.app.storage().then((t) => (sr.textContent = t));
  }
}
