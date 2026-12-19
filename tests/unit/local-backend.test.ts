import { brandId } from "./helpers/brand";
import { describe, expect, it } from "vitest";

import { createLocalAuth } from "@/lib/data/local/auth";
import { createLocalProjects } from "@/lib/data/local/projects";
import { AppError } from "@/lib/errors";

const alex = { fullName: "Alex Morgan", email: "alex@example.com", password: "passw0rd!" };
const sam = { fullName: "Sam Lee", email: "sam@example.com", password: "passw0rd!" };

async function setup() {
  const auth = createLocalAuth();
  const projects = createLocalProjects();
  await auth.signUp(alex);
  return { auth, projects };
}

describe("local auth", () => {
  it("signs a user up and in", async () => {
    const { auth } = await setup();
    expect((await auth.getCurrentUser())?.email).toBe(alex.email);

    await auth.signOut();
    expect(await auth.getCurrentUser()).toBeNull();

    await auth.signIn({ email: "ALEX@example.com", password: alex.password });
    expect((await auth.getCurrentUser())?.fullName).toBe("Alex Morgan");
  });

  it("rejects a wrong password and unknown email with the same message", async () => {
    const { auth } = await setup();
    await auth.signOut();

    const wrong = await auth.signIn({ email: alex.email, password: "nope-nope1" }).catch((e) => e);
    const unknown = await auth.signIn({ email: "x@y.co", password: "nope-nope1" }).catch((e) => e);

    expect(wrong).toBeInstanceOf(AppError);
    expect(wrong.code).toBe("invalid_credentials");
    expect(unknown.message).toBe(wrong.message);
  });

  it("rejects duplicate emails", async () => {
    const { auth } = await setup();
    await expect(auth.signUp(alex)).rejects.toMatchObject({ code: "email_taken" });
  });

  it("changes the password", async () => {
    const { auth } = await setup();
    await auth.updatePassword("brand-new-1");
    await auth.signOut();
    await expect(auth.signIn({ email: alex.email, password: alex.password })).rejects.toBeInstanceOf(AppError);
    await expect(auth.signIn({ email: alex.email, password: "brand-new-1" })).resolves.toBeUndefined();
  });

  it("updates the profile", async () => {
    const { auth } = await setup();
    const updated = await auth.updateProfile({ fullName: "  Alexandra M  " });
    expect(updated.fullName).toBe("Alexandra M");
  });
});

describe("local projects", () => {
  it("requires authentication", async () => {
    const projects = createLocalProjects();
    await expect(projects.list()).rejects.toMatchObject({ code: "unauthorized" });
  });

  it("creates projects with unique slugs", async () => {
    const { projects } = await setup();
    const a = await projects.create({ brandId: await brandId(), name: "Furniture Collection", description: "" });
    const b = await projects.create({ brandId: await brandId(), name: "Furniture Collection", description: "" });
    expect(a.slug).toBe("furniture-collection");
    expect(b.slug).toBe("furniture-collection-2");
    expect(a.status).toBe("draft");
  });

  it("lists most recently updated first", async () => {
    const { projects } = await setup();
    const first = await projects.create({ brandId: await brandId(), name: "First", description: "" });
    await new Promise((r) => setTimeout(r, 5));
    await projects.create({ brandId: await brandId(), name: "Second", description: "" });
    await new Promise((r) => setTimeout(r, 5));
    await projects.update(first.id, { description: "touched" });

    const names = (await projects.list()).map((p) => p.name);
    expect(names).toEqual(["First", "Second"]);
  });

  it("renames, keeps the slug stable and logs activity", async () => {
    const { projects } = await setup();
    const created = await projects.create({ brandId: await brandId(), name: "Old name", description: "" });
    const renamed = await projects.update(created.id, { name: "New name" });

    expect(renamed.name).toBe("New name");
    expect(renamed.slug).toBe(created.slug);
    const actions = (await projects.recentActivity(10)).map((a) => a.action);
    expect(actions).toEqual(["project.renamed", "project.created"]);
  });

  it("duplicates as a draft copy", async () => {
    const { projects } = await setup();
    const source = await projects.create({ brandId: await brandId(), name: "Shop", description: "desc" });
    const copy = await projects.duplicate(source.id);

    expect(copy.id).not.toBe(source.id);
    expect(copy.name).toBe("Shop (copy)");
    expect(copy.description).toBe("desc");
    expect(copy.slug).toBe("shop-copy");
    expect(copy.status).toBe("draft");
  });

  it("deletes a project but keeps its activity entry", async () => {
    const { projects } = await setup();
    const created = await projects.create({ brandId: await brandId(), name: "Temp", description: "" });
    await projects.remove(created.id);

    expect(await projects.get(created.id)).toBeNull();
    const [latest] = await projects.recentActivity(5);
    expect(latest).toMatchObject({ action: "project.deleted", projectId: null, projectName: "Temp" });
  });

  it("reports not_found for unknown ids", async () => {
    const { projects } = await setup();
    await expect(projects.update("missing", { name: "x" })).rejects.toMatchObject({ code: "not_found" });
    await expect(projects.remove("missing")).rejects.toMatchObject({ code: "not_found" });
  });

  it("isolates data between users", async () => {
    const { auth, projects } = await setup();
    const mine = await projects.create({ brandId: await brandId(), name: "Alex only", description: "" });
    await projects.remove((await projects.create({ brandId: await brandId(), name: "Gone", description: "" })).id);

    await auth.signOut();
    await auth.signUp(sam);

    expect(await projects.list()).toEqual([]);
    expect(await projects.get(mine.id)).toBeNull();
    await expect(projects.update(mine.id, { name: "hijack" })).rejects.toMatchObject({ code: "not_found" });
    await expect(projects.remove(mine.id)).rejects.toMatchObject({ code: "not_found" });
    expect(await projects.recentActivity(10)).toEqual([]);
  });
});
