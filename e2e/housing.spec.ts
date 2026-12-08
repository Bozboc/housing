import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";

// See docs/TEST_PLAN.md for the scenario IDs used in the test names.
const ts = Date.now();
const PASSWORD = "Test#12345";
const SOCIETY = `ZZ E2E ${ts}`;
const users = {
  admin: { name: "E2E Admin", email: `e2e-admin-${ts}@example.com` },
  owner: { name: "E2E Owner", email: `e2e-owner-${ts}@example.com` },
  tenant: { name: "E2E Tenant", email: `e2e-tenant-${ts}@example.com` },
  care: { name: "E2E Caretaker", email: `e2e-care-${ts}@example.com` },
};

test.describe.configure({ mode: "serial" });

let browser: Browser;
const ctx: Record<string, BrowserContext> = {};
const pg: Record<string, Page> = {};
let ownerLink = "", usedLink = "";

test.beforeAll(async ({ browser: b }) => {
  browser = b;
  for (const k of Object.keys(users)) {
    ctx[k] = await browser.newContext();
    pg[k] = await ctx[k].newPage();
  }
});
test.afterAll(async () => { for (const c of Object.values(ctx)) await c.close(); });

async function signUpViaInvite(page: Page, link: string, u: { name: string; email: string }) {
  await page.goto(link);
  await expect(page.getByText("You're invited")).toBeVisible();
  await field(page, "Full name").fill(u.name);
  await field(page, "Phone").fill("9876543210");
  await field(page, "Email").fill(u.email);
  await field(page, "Password").fill(PASSWORD);
  await page.getByRole("button", { name: /create account & join/i }).click();
}
// Form labels sit directly before their inputs (not linked by id), so find the input that follows.
const field = (p: Page, text: string) => p.locator("label", { hasText: new RegExp(`^${text}$`) }).locator("+ input").first();
const flatRow = (p: Page, n: string) => p.getByRole("row").filter({ has: p.getByRole("cell", { name: n, exact: true }) });

test.describe("A. Access control", () => {
  test("A1 logged-out users are sent to login", async ({ page }) => {
    for (const path of ["/dashboard", "/admin"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login/);
    }
  });
  test("A2 wrong password shows an error", async ({ page }) => {
    await page.goto("/login");
    await field(page, "Email").fill("nobody@example.com");
    await field(page, "Password").fill("wrong-pass");
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page.getByText(/invalid login credentials/i)).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });
  test("A3 bogus invite token is rejected", async ({ page }) => {
    await page.goto("/join/not-a-real-token");
    await expect(page.getByText(/not valid/i)).toBeVisible();
    await expect(field(page, "Password")).toHaveCount(0);
  });
});

test.describe("B. Admin setup", () => {
  test("B1 register a society and become admin", async () => {
    const p = pg.admin;
    await p.goto("/login");
    await p.getByRole("button", { name: "Register it" }).click();
    await field(p, "Full name").fill(users.admin.name);
    await field(p, "Email").fill(users.admin.email);
    await field(p, "Password").fill(PASSWORD);
    await p.getByRole("button", { name: /continue/i }).click();
    await expect(p).toHaveURL(/\/onboarding/);
    await field(p, "Society name").fill(SOCIETY);
    await field(p, "Address").fill("Test Street");
    await p.getByRole("button", { name: "Create society" }).click();
    await expect(p).toHaveURL(/\/admin\/flats/);
  });

  test("B2 bulk generate flats", async () => {
    const p = pg.admin;
    await p.getByPlaceholder("Floors").fill("2");
    await p.getByPlaceholder("Flats/floor").fill("2");
    await p.getByRole("button", { name: "Generate" }).click();
    for (const n of ["101", "102", "201", "202"]) await expect(flatRow(p, n)).toBeVisible();
  });

  test("B3 edit a flat's number, block and floor", async () => {
    const p = pg.admin;
    await flatRow(p, "202").getByRole("button", { name: "Edit" }).click();
    const row = p.getByRole("row").filter({ has: p.locator("input") }).first();
    const inputs = p.locator("tr.bg-soft input");
    await inputs.nth(0).fill("203");
    await inputs.nth(1).fill("B");
    await inputs.nth(2).fill("3");
    await p.locator("tr.bg-soft").getByRole("button", { name: "Save" }).click();
    await expect(flatRow(p, "203")).toContainText("B");
    await expect(flatRow(p, "202")).toHaveCount(0);
    void row;
  });

  test("B4 edit society details in settings", async () => {
    const p = pg.admin;
    await p.goto("/admin/settings");
    await expect(field(p, "Name")).toHaveValue(SOCIETY); // wait until the form has loaded
    await field(p, "Address").fill("Updated Street 5");
    await p.getByRole("button", { name: "Save details" }).click();
    await expect(p.getByText("Society details saved.")).toBeVisible();
    await p.reload();
    await expect(field(p, "Address")).toHaveValue("Updated Street 5");
  });

  test("B5 admin can log out and back in", async () => {
    const p = pg.admin;
    await p.goto("/admin");
    await p.getByRole("button", { name: /log out/i }).first().click();
    await expect(p).toHaveURL(/\/login/);
    await field(p, "Email").fill(users.admin.email);
    await field(p, "Password").fill(PASSWORD);
    await p.getByRole("button", { name: "Log in" }).click();
    await expect(p).toHaveURL(/\/admin/);
    await expect(p.getByText(SOCIETY).first()).toBeVisible();
  });
});

test.describe("C. Invites", () => {
  test("C1 admin creates an owner invite", async () => {
    const p = pg.admin;
    await p.goto("/admin/flats");
    await flatRow(p, "101").getByRole("button", { name: "Invite" }).click();
    await p.getByRole("button", { name: "Create invite link" }).click();
    ownerLink = await p.locator("input[readonly]").inputValue();
    expect(ownerLink).toContain("/join/");
    await p.goto("/admin/approvals");
    await expect(p.getByText("Flat 101 · Owner")).toBeVisible();
  });

  test("C2 owner joins through the link, no approval needed", async () => {
    const p = pg.owner;
    await signUpViaInvite(p, ownerLink, users.owner);
    await expect(p).toHaveURL(/\/dashboard/);
    await expect(p.getByText(/Hi E2E/)).toBeVisible();
    await expect(p.getByText(/Waiting for approval/i)).toHaveCount(0);
    usedLink = ownerLink;
  });

  test("C3 a used link cannot be reused", async ({ page }) => {
    await page.goto(usedLink);
    await expect(page.getByText(/already been used/i)).toBeVisible();
  });

  test("C4 a cancelled invite is rejected", async ({ page }) => {
    const p = pg.admin;
    await p.goto("/admin/flats");
    await flatRow(p, "201").getByRole("button", { name: "Invite" }).click();
    await p.getByRole("button", { name: "Create invite link" }).click();
    const link = await p.locator("input[readonly]").inputValue();
    await p.goto("/admin/approvals");
    await p.locator(".row", { hasText: "Flat 201" }).getByRole("button", { name: "Cancel" }).click();
    await expect(p.locator(".row", { hasText: "Flat 201" })).toHaveCount(0);
    await page.goto(link);
    await expect(page.getByText(/cancelled/i)).toBeVisible();
  });

  test("C5 tenant invite joins as tenant", async () => {
    const a = pg.admin;
    await a.goto("/admin/flats");
    await flatRow(a, "102").getByRole("button", { name: "Invite" }).click();
    await a.getByRole("button", { name: "Tenant", exact: true }).click();
    await a.getByRole("button", { name: "Create invite link" }).click();
    const link = await a.locator("input[readonly]").inputValue();
    await signUpViaInvite(pg.tenant, link, users.tenant);
    await expect(pg.tenant).toHaveURL(/\/dashboard/);
    await pg.tenant.goto("/profile");
    await expect(pg.tenant.getByText(/tenant/i).first()).toBeVisible();
  });

  test("C6 caretaker invite lands on the admin area", async () => {
    const a = pg.admin;
    await a.goto("/admin/approvals");
    await a.getByRole("button", { name: "Invite caretaker" }).click();
    const link = await a.locator("input[readonly]").inputValue();
    await signUpViaInvite(pg.care, link, users.care);
    await expect(pg.care).toHaveURL(/\/admin/);
    await expect(pg.care.getByText("Caretaker").first()).toBeVisible();
  });
});

test.describe("D. Role boundaries", () => {
  test("D1 a resident is kept out of /admin", async () => {
    await pg.owner.goto("/admin");
    await expect(pg.owner).toHaveURL(/\/dashboard/);
  });

  test("D2 caretaker only sees limited admin features", async () => {
    const p = pg.care;
    await p.goto("/admin");
    const nav = p.locator("aside nav");
    for (const l of ["Overview", "Water", "Bills", "Profile"]) await expect(nav.getByRole("link", { name: l })).toBeVisible();
    for (const l of ["Approvals", "Flats", "Settings"]) await expect(nav.getByRole("link", { name: l })).toHaveCount(0);
    await p.goto("/admin/flats");
    await expect(p.getByText("Admins only.")).toBeVisible();
    await p.goto("/admin/settings");
    await expect(p.getByText("Admins only.")).toBeVisible();
  });
});

test.describe("E. Water weeks", () => {
  let weekUrl = "";

  test("E1 admin adds a week", async () => {
    const p = pg.admin;
    await p.goto("/admin/water");
    await p.getByLabel("New week starting").fill("2026-03-02");
    await p.getByRole("button", { name: /add week/i }).click();
    await expect(p.getByText("Week 1")).toBeVisible();
    await p.getByRole("link", { name: /Week 1/ }).click();
    await expect(p.getByRole("heading", { name: "Week 1" })).toBeVisible();
    weekUrl = new URL(p.url()).pathname;
    await expect(p.getByText("4 unreported")).toBeVisible();
  });

  test("E4 locking with zero heads and a tanker cost is blocked", async () => {
    const c = pg.care;
    await c.goto(weekUrl);
    await c.getByRole("button", { name: "Add" }).click();
    await c.locator('input[type="date"]').fill("2026-03-03");
    await c.getByPlaceholder("Cost (₹)").fill("1000.50");
    await c.getByPlaceholder("Vendor").fill("E2E Tankers");
    await c.getByRole("button", { name: "Save tanker" }).click();
    await expect(c.getByText("E2E Tankers")).toBeVisible();
    // caretaker has no lock button (E6)
    await expect(c.getByRole("button", { name: /lock week/i })).toHaveCount(0);

    const a = pg.admin;
    await a.goto(weekUrl);
    a.once("dialog", (d) => d.accept());
    await a.getByRole("button", { name: /lock week/i }).click();
    await expect(a.getByText(/total headcount is 0/i)).toBeVisible();
  });

  test("E2 resident sets own flat headcount with the stepper", async () => {
    const p = pg.owner;
    await p.goto("/dashboard");
    await p.getByRole("button", { name: "More" }).click();
    await p.getByRole("button", { name: "More" }).click();
    await expect(p.locator("output")).toHaveText("2");
    await expect(p.getByText(/Saved/)).toBeVisible();
    await p.reload();
    await expect(p.locator("output")).toHaveText("2");
  });

  test("E3 caretaker fills other flats and the live preview updates", async () => {
    const c = pg.care;
    await c.goto(weekUrl);
    const chip = (n: string) => c.locator("label.chip", { hasText: n }).locator("input");
    await chip("102").fill("3");
    await chip("102").blur();
    await expect(c.getByText("3 unreported").or(c.getByText("2 unreported"))).toBeVisible();
    await chip("201").fill("0");
    await chip("201").blur();
    await expect(c.getByText("1 unreported")).toBeVisible();
    await expect(c.getByText("Live preview")).toBeVisible();
    await expect(c.getByText("₹200.20")).toBeVisible(); // ceil(1001/5*100)/100
  });

  test("E5 admin locks the week; numbers are frozen and correct", async () => {
    const a = pg.admin;
    await a.goto(weekUrl);
    a.once("dialog", (d) => d.accept()); // 1 unreported flat billed as 0
    await a.getByRole("button", { name: /lock week/i }).click();
    await expect(a.getByText("Week locked.")).toBeVisible();
    await expect(a.getByText("Frozen calculation")).toBeVisible();
    const aside = a.locator("aside.card");
    await expect(aside).toContainText("₹1,001.00");  // net, rounded up
    await expect(aside).toContainText("₹200.20");    // per head
    await expect(aside).toContainText("₹0.50");      // carry-forward
  });

  test("E7 a locked week no longer accepts headcount edits", async () => {
    const p = pg.owner;
    await p.goto("/dashboard");
    await expect(p.getByText(/No weeks are open/)).toBeVisible();
    await pg.care.goto(weekUrl);
    await expect(pg.care.locator("label.chip input").first()).toBeDisabled();
  });
});

test.describe("F. Billing statements", () => {
  let cycleUrl = "";

  test("F1 admin publishes a statement", async () => {
    const a = pg.admin;
    await a.goto("/admin/statements");
    await a.getByRole("checkbox").first().check();
    await a.getByPlaceholder(/Label/).fill("March E2E");
    await a.getByRole("button", { name: "Publish statement" }).click();
    await a.getByRole("link", { name: /March E2E/ }).click();
    await expect(a.getByRole("heading", { name: "March E2E" })).toBeVisible();
    cycleUrl = new URL(a.url()).pathname; // read only after navigation has finished
    await expect(flatRow(a, "101")).toContainText("400.40"); // 2 heads x 200.20
    await expect(flatRow(a, "102")).toContainText("600.60"); // 3 heads x 200.20
    await expect(a.getByRole("button", { name: "CSV" })).toBeVisible(); // F4
  });

  test("F2 resident sees only their own flat's bill", async () => {
    const p = pg.owner;
    await p.goto(cycleUrl.replace("/admin", ""));
    await expect(p.getByText(/Flat 101/)).toBeVisible();
    await expect(p.getByText("₹400.40").first()).toBeVisible();
    await expect(p.getByText(/Flat 102/)).toHaveCount(0);
    await expect(p.getByText("600.60")).toHaveCount(0);
  });

  test("F3 admin marks the invoice paid and the resident sees it", async () => {
    const a = pg.admin;
    await a.goto(cycleUrl);
    await flatRow(a, "101").locator("select").selectOption("PAID");
    await expect(flatRow(a, "101").locator("select")).toHaveValue("PAID");
    await pg.owner.goto("/dashboard");
    await expect(pg.owner.getByText("Paid")).toBeVisible();
  });
});

test.describe("G. Profile and member management", () => {
  test("G1 resident edits their profile", async () => {
    const p = pg.owner;
    await p.goto("/profile");
    await field(p, "Full name").fill("E2E Owner Renamed");
    await p.getByRole("button", { name: "Save profile" }).click();
    await expect(p.getByText("Profile saved.")).toBeVisible();
    await p.reload();
    await expect(field(p, "Full name")).toHaveValue("E2E Owner Renamed");
  });

  test("D3 admin changes a role and revokes a member", async () => {
    const a = pg.admin;
    await a.goto("/admin/approvals");
    const row = a.locator(".row", { hasText: users.tenant.name });
    await row.locator("select").selectOption("CARETAKER");
    await expect(row.locator("select")).toHaveValue("CARETAKER");
    await row.locator("select").selectOption("RESIDENT");
    await expect(row.locator("select")).toHaveValue("RESIDENT");
    await row.getByRole("button", { name: "Revoke" }).click();
    await expect(a.locator(".row", { hasText: users.tenant.name }).getByText("revoked")).toBeVisible();
    await pg.tenant.goto("/dashboard");
    await expect(pg.tenant.getByText("Get started")).toBeVisible();
  });
});
