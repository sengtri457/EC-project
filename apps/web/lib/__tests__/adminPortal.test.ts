import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const readWeb = (rel: string) =>
  readFileSync(resolve(process.cwd(), rel), "utf8");

function collectTsFiles(dir: string): string[] {
  const entries = readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectTsFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

describe("admin portal shell and wiring", () => {
  it("redirects /admin to /admin/dashboard in both Next config and page", () => {
    expect(readWeb("next.config.ts")).toContain('destination: "/admin/dashboard"');
    expect(readWeb("app/admin/page.tsx")).toContain('redirect("/admin/dashboard")');
    expect(readWeb("app/admin/login/page.tsx")).toContain("/admin/dashboard");
  });

  it("isolates /admin routes from public storefront chrome", () => {
    const layout = readWeb("app/layout.tsx");
    const shell = readWeb("components/StorefrontShell.tsx");
    expect(layout).toContain("<StorefrontShell>{children}</StorefrontShell>");
    expect(shell).toContain('pathname?.startsWith("/admin")');
    expect(shell).toContain("<Header />");
    expect(shell).toContain("<Footer />");
  });

  it("wires dashboard analytics and live order events cleanly", () => {
    const dashboard = readWeb("app/admin/dashboard/page.tsx");
    expect(dashboard).toContain("adminGetDashboard");
    expect(dashboard).toContain("useAdminAlerts");
    expect(dashboard).toContain("orderEventVersion");
  });

  it("keeps admin portal components and pages free of em dashes", () => {
    const files = [
      resolve(process.cwd(), "components/StorefrontShell.tsx"),
      resolve(process.cwd(), "lib/adminOrders.ts"),
      ...collectTsFiles(resolve(process.cwd(), "components/admin")),
      ...collectTsFiles(resolve(process.cwd(), "app/admin")),
    ];
    expect(files.length).toBeGreaterThan(10);
    for (const file of files) {
      const content = readFileSync(file, "utf8");
      expect(content, file).not.toContain("\u2014");
    }
  });
});
