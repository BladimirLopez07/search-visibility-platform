import { test as base, expect } from "@playwright/test";

/** Every e2e test fails if the browser reports a Content-Security-Policy violation. */
export const test = base.extend<{ cspGuard: void }>({
  cspGuard: [
    async ({ page }, use) => {
      const violations: string[] = [];
      page.on("console", (msg) => {
        if (msg.type() === "error" && /Content Security Policy|Refused to (load|execute|apply|connect|frame)/i.test(msg.text())) {
          violations.push(msg.text());
        }
      });
      await use();
      expect(violations, "CSP violations").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
