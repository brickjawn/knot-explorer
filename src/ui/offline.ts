// Offline app: service worker registration, the update notice and
// installing. The worker (public/sw.js, generated at build) precaches the whole
// app. A new version waits until the user taps Reload: the page is never reloaded
// under someone in the middle of an edit.

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export interface Offline {
  installState: () => "prompt" | "installed" | "ios" | null;
  install: () => void;
  storageNote: () => Promise<string>;
}

export function initOffline(opts: { notice: HTMLElement; onInstallChange: () => void }): Offline {
  let deferred: InstallPromptEvent | null = null;
  const standalone = () =>
    matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // offer it from Settings instead of the browser's own banner
    deferred = e as InstallPromptEvent;
    opts.onInstallChange();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    opts.onInstallChange();
  });

  const notice = opts.notice;
  function showUpdate(waiting: ServiceWorker) {
    notice.innerHTML = `<span>A new version is ready.</span><button type="button" data-reload>Reload</button><button type="button" class="x" data-later aria-label="Later">Later</button>`;
    notice.hidden = false;
    notice.querySelector("[data-reload]")!.addEventListener("click", () => {
      userAskedReload = true;
      waiting.postMessage("skip-waiting");
      // a worker that has already taken over will not fire controllerchange again
      setTimeout(() => location.reload(), 3000);
    });
    notice.querySelector("[data-later]")!.addEventListener("click", () => (notice.hidden = true));
  }

  let userAskedReload = false;
  // only a real deploy registers the worker; dev and the single-file demo don't
  if (__PWA__ && import.meta.env.PROD && "serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (userAskedReload) location.reload();
    });
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL })
      .then((reg) => {
        const watch = (w: ServiceWorker | null) => {
          if (!w) return;
          w.addEventListener("statechange", () => {
            if (w.state === "installed" && navigator.serviceWorker.controller) showUpdate(w);
          });
        };
        if (reg.waiting && navigator.serviceWorker.controller) showUpdate(reg.waiting);
        watch(reg.installing);
        reg.addEventListener("updatefound", () => watch(reg.installing));
        // check again whenever the app comes back to the foreground
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible") reg.update().catch(() => {});
        });
      })
      .catch(() => {
        /* offline support is an extra; the app works without it */
      });
  }

  return {
    installState: () => (standalone() ? "installed" : deferred ? "prompt" : ios ? "ios" : null),
    install: () => {
      const d = deferred;
      if (!d) return;
      d.prompt()
        .then(() => d.userChoice)
        .finally(() => {
          deferred = null;
          opts.onInstallChange();
        });
    },
    storageNote: async () => {
      try {
        localStorage.getItem("x");
      } catch {
        return "Saving isn't available in this window.";
      }
      try {
        if (navigator.storage?.persisted && (await navigator.storage.persisted())) {
          return "Your saved knots and settings are protected from the browser's automatic clean-up. They still stay on this device only, so export a backup now and then.";
        }
      } catch {
        /* fall through */
      }
      return ios && !standalone()
        ? "Safari may delete saved data after about 7 days without a visit unless the app is on your Home Screen. Export to keep a backup."
        : "The browser may clear saved data if it runs low on space, or if you clear site data. Export to keep a backup.";
    },
  };
}
