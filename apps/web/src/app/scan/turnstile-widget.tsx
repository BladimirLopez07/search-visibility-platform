"use client";
import { PUBLIC_SCAN_TURNSTILE_ACTION } from "@svp/core";
import { useEffect, useRef, useState } from "react";

type TurnstileApi = { render(el: HTMLElement, opts: Record<string, unknown>): string; reset(id: string): void; remove(id: string): void };
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

/** Loads Cloudflare's script once. Inserted by our own (nonce-trusted) code, so the CSP's 'strict-dynamic' allows it. */
function turnstileReady(): Promise<TurnstileApi> {
  if (!document.querySelector("script[data-turnstile]")) {
    const script = document.createElement("script");
    script.src = SRC;
    script.async = true;
    script.dataset.turnstile = "";
    document.head.appendChild(script);
  }
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const tick = () => {
      if (window.turnstile) return resolve(window.turnstile);
      if (Date.now() - started > 15_000) return reject(new Error("Turnstile didn't load"));
      setTimeout(tick, 100);
    };
    tick();
  });
}

/** Renders the check and puts its token in a hidden "turnstileToken" field. `resetKey` changes after each submit. */
export function TurnstileWidget({ siteKey, resetKey }: { siteKey: string; resetKey: unknown }) {
  const box = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const [token, setToken] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    turnstileReady()
      .then((ts) => {
        if (cancelled || !box.current) return;
        widgetId.current = ts.render(box.current, {
          sitekey: siteKey,
          action: PUBLIC_SCAN_TURNSTILE_ACTION,
          callback: (t: string) => setToken(t),
          "expired-callback": () => setToken(""),
          "error-callback": () => setToken(""),
        });
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
      if (widgetId.current) window.turnstile?.remove(widgetId.current);
      widgetId.current = null;
    };
  }, [siteKey]);

  // Tokens are single use: get a fresh one after every submit.
  useEffect(() => {
    if (widgetId.current) window.turnstile?.reset(widgetId.current);
  }, [resetKey]);

  return (
    <div data-turnstile-widget className="flex flex-col gap-1.5">
      <div ref={box} />
      <input type="hidden" name="turnstileToken" value={token} />
      {failed && <p className="text-xs font-medium text-fail">The security check didn&apos;t load. Allow challenges.cloudflare.com and reload the page.</p>}
    </div>
  );
}
