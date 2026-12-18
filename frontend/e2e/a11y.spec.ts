import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { open } from "./helpers";

const PAGES = ["/", "/suppliers", "/lots", "/lots?tab=pick", "/lots?tab=expiring", "/humidity", "/orders", "/whatif", "/whatif?tab=hold", "/whatif?tab=delay", "/whatif?tab=shortage", "/whatif?tab=trucks", "/whatif?tab=buying", "/issues", "/activity", "/production", "/api"];

for (const scheme of ["light", "dark"] as const) {
  test.describe(`accessibility, ${scheme} theme`, () => {
    test.use({ colorScheme: scheme });
    for (const route of PAGES) {
      test(`${route} has no serious violations`, async ({ page }) => {
        await open(page, route);
        const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
        const bad = result.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
        expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`)).toEqual([]);
      });
    }
  });
}
