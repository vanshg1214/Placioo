import { brandId } from "./helpers/brand";
import { describe, expect, it } from "vitest";

import { accountsToCsv } from "@/lib/admin/csv";
import type { ShareSnapshot } from "@/lib/catalog/snapshot";
import { createLocalAdmin } from "@/lib/data/local/admin";
import { createLocalAuth } from "@/lib/data/local/auth";
import { createLocalProjects } from "@/lib/data/local/projects";
import { createLocalPublish } from "@/lib/data/local/publish";
import { readDb, updateDb } from "@/lib/data/local/store";
import type { AdminAccount } from "@/types/admin";

const password = "passw0rd!";
const owner = { fullName: "Olive Owner", email: "olive@example.com", password, companyName: "Olive Co" };
const shopper = { fullName: "Sam Seller", email: "sam@example.com", password, companyName: "Sam's Shop" };

/** Sam's live collection, as a visitor would load it. */
const samsCollection = (publish: ReturnType<typeof createLocalPublish>) => publish.getBrandCollection(readDb().brands[0].slug, "sams-sofas");

const fakeProduct = () => ({ posterUrl: null, usdzUrl: null, model: { url: "local-blob://published/x/model.glb", sizeBytes: 1 } });

async function setup() {
  const auth = createLocalAuth();
  const admin = createLocalAdmin();
  const projects = createLocalProjects();

  await auth.signUp(owner); // first local account becomes the admin
  const adminId = (await auth.getCurrentUser())!.id;
  await auth.signOut();

  await auth.signUp(shopper);
  const project = await projects.create({ brandId: await brandId(), name: "Sofas", description: "" });
  const samId = (await auth.getCurrentUser())!.id;
  // A live site with two products, as publishing would leave it.
  updateDb((db) => {
    db.sites.push({
      userId: samId,
      projectId: project.id,
      slug: "sams-sofas",
      isPublished: true,
      version: 1,
      publishedAt: new Date().toISOString(),
      snapshot: { site: { slug: "sams-sofas" }, catalogue: null, products: [fakeProduct(), fakeProduct()] } as unknown as ShareSnapshot,
      assetKeys: [],
    });
  });
  await auth.signOut();

  const signInAs = (who: { email: string }) => auth.signIn({ email: who.email, password });
  return { auth, admin, projects, adminId, samId, projectId: project.id, signInAs };
}

describe("local accounts", () => {
  it("makes the first local account the admin and records company and sign-in", async () => {
    const { auth, signInAs } = await setup();
    await signInAs(owner);
    expect(await auth.getCurrentUser()).toMatchObject({ role: "admin", status: "active", companyName: "Olive Co" });
    await signInAs(shopper);
    expect((await auth.getCurrentUser())?.role).toBe("user");
    expect(readDb().users.find((u) => u.email === shopper.email)?.lastSignInAt).toBeTruthy();
  });
});

describe("local admin", () => {
  it("refuses non-admins", async () => {
    const { admin, signInAs } = await setup();
    await signInAs(shopper);
    await expect(admin.overview()).rejects.toMatchObject({ code: "forbidden" });
    await expect(admin.listAccounts({})).rejects.toMatchObject({ code: "forbidden" });
  });

  it("lists accounts with their numbers, and searches and sorts them", async () => {
    const { admin, signInAs } = await setup();
    await signInAs(owner);

    const all = await admin.listAccounts({ sort: "most_published" });
    expect(all.total).toBe(2);
    expect(all.items[0]).toMatchObject({ email: shopper.email, stats: { projects: 1, liveSites: 1, publishedProducts: 2 } });

    expect((await admin.listAccounts({ search: "sam's" })).items.map((a) => a.email)).toEqual([shopper.email]);
    expect((await admin.listAccounts({ filter: "admin" })).items.map((a) => a.email)).toEqual([owner.email]);

    const overview = await admin.overview();
    expect(overview.users).toMatchObject({ total: 2, admins: 1, suspended: 0 });
    expect(overview.content).toMatchObject({ projects: 1, liveSites: 1, publishedProducts: 2 });
    expect(overview.signupsByDay).toHaveLength(30);
    expect(overview.signupsByDay.at(-1)?.count).toBe(2);
  });

  it("shows one account with its projects and site", async () => {
    const { admin, samId, signInAs } = await setup();
    await signInAs(owner);
    const detail = await admin.getAccount(samId);
    expect(detail?.projects).toHaveLength(1);
    expect(detail?.projects[0].site).toMatchObject({ slug: "sams-sofas", products: 2, takenDownAt: null });
    expect(await admin.getAccount("missing")).toBeNull();
  });

  it("suspends an account: its data and site go offline until reactivated", async () => {
    const { admin, projects, samId, signInAs } = await setup();
    const publish = createLocalPublish();
    await signInAs(owner);
    await expect(admin.setAccountStatus(samId, "suspended", "  ")).rejects.toMatchObject({ code: "invalid_input" });
    await admin.setAccountStatus(samId, "suspended", "Fraud");
    expect(await samsCollection(publish)).toBeNull();

    await signInAs(shopper);
    await expect(projects.list()).rejects.toMatchObject({ code: "suspended" });

    await signInAs(owner);
    await admin.setAccountStatus(samId, "active");
    expect(await samsCollection(publish)).not.toBeNull();
    await signInAs(shopper);
    expect(await projects.list()).toHaveLength(1);
  });

  it("keeps admins from changing themselves and requires demotion before suspension", async () => {
    const { admin, adminId, samId, signInAs } = await setup();
    await signInAs(owner);
    await expect(admin.setAccountStatus(adminId, "suspended", "x")).rejects.toMatchObject({ code: "forbidden" });
    await expect(admin.setAccountRole(adminId, "user")).rejects.toMatchObject({ code: "forbidden" });

    await admin.setAccountRole(samId, "admin");
    await expect(admin.setAccountStatus(samId, "suspended", "x")).rejects.toMatchObject({ code: "forbidden" });
    await admin.setAccountRole(samId, "user");
    await expect(admin.setAccountStatus(samId, "suspended", "x")).resolves.toBeUndefined();
  });

  it("takes a site down and restores it, logging both", async () => {
    const { admin, projectId, signInAs } = await setup();
    const publish = createLocalPublish();
    await signInAs(owner);

    await admin.takeDownSite(projectId, "Counterfeit goods");
    expect(await samsCollection(publish)).toBeNull();
    expect((await admin.listSites({ status: "taken_down" })).items[0]).toMatchObject({ slug: "sams-sofas", takenDownReason: "Counterfeit goods" });

    await admin.restoreSite(projectId);
    expect(await samsCollection(publish)).not.toBeNull();

    const log = await admin.listActions({});
    expect(log.items.map((a) => a.action)).toEqual(["site.restore", "site.take_down"]);
    expect(log.items[1]).toMatchObject({ adminEmail: owner.email, targetEmail: shopper.email, reason: "Counterfeit goods" });

    const events = await admin.listEvents({ action: "site" });
    expect(events.items.map((e) => e.action)).toEqual(["site.restored", "site.taken_down"]);
  });

  it("pages the activity feed", async () => {
    const { admin, signInAs } = await setup();
    await signInAs(owner);
    const first = await admin.listEvents({ limit: 2 });
    expect(first.items).toHaveLength(2);
    expect(first.nextBefore).not.toBeNull();
    const second = await admin.listEvents({ limit: 2, before: first.nextBefore! });
    expect(second.items[0].id).toBeLessThan(first.items[1].id);
  });
});

describe("accounts CSV", () => {
  it("quotes cells and neutralises spreadsheet formulas", () => {
    const account = {
      email: "a@b.co",
      fullName: '=HYPERLINK("x")',
      companyName: "Oak, Pine & Co",
      role: "user",
      status: "active",
      signupProvider: "email",
      createdAt: "2026-12-01T00:00:00Z",
      lastSignInAt: null,
      emailConfirmedAt: null,
      stats: { projects: 1, products: 2, activeProducts: 1, arReady: 1, liveSites: 0, publishedProducts: 0, storageBytes: 10 },
    } as unknown as AdminAccount;
    const [header, row] = accountsToCsv([account]).split("\r\n");
    expect(header.startsWith("Email,Name,Company")).toBe(true);
    expect(row).toContain(`"'=HYPERLINK(""x"")"`);
    expect(row).toContain('"Oak, Pine & Co"');
  });
});
