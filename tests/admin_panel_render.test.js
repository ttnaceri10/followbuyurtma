import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const appSource = readFileSync(new URL("../miniapp/app.js", import.meta.url), "utf8");

function getFunctionSource(name) {
  const start = appSource.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name} exists in the Mini App`);
  const end = appSource.indexOf("\nfunction ", start + 1);
  assert.notEqual(end, -1, `${name} is followed by another top-level function`);
  return appSource.slice(start, end);
}

test("super-admin navigation renders its sections", () => {
  const context = {
    profile: { admin_role: "super_admin" },
    hasAdminPermission: () => true,
  };
  vm.runInNewContext(
    `${getFunctionSource("adminSectionNav")}\nglobalThis.result = adminSectionNav("overview");`,
    context,
  );

  assert.match(context.result, /data-admin-section="ai"/);
  assert.match(context.result, /data-admin-section="overview"/);
});

test("super-admin dashboard renders the AI shortcut after loading", () => {
  const context = {
    profile: { admin_role: "super_admin" },
    adminError: null,
    adminSection: "overview",
    adminData: {
      totals: { users: 1, online_users: 0, orders: 0, events: 0, contests: 0, stars: 0 },
      user_chart: [],
    },
    hasAdminPermission: () => true,
    adminSectionNav: () => "",
    adminPageHeader: () => "",
    metric: () => "",
    escapeHtml: value => String(value),
  };
  vm.runInNewContext(
    `${getFunctionSource("renderAdminPanel")}\nglobalThis.result = renderAdminPanel();`,
    context,
  );

  assert.match(context.result, /data-admin-section="ai"/);
});
