import { describe, expect, it } from "vitest";

import { loginSchema, signUpSchema, updatePasswordSchema } from "@/lib/schemas/auth";
import { createProjectSchema, updateProjectSchema } from "@/lib/schemas/project";

describe("auth schemas", () => {
  it("trims and validates email on login", () => {
    const result = loginSchema.safeParse({ email: "  a@b.co  ", password: "x" });
    expect(result.success && result.data.email).toBe("a@b.co");
  });

  it("rejects malformed email", () => {
    expect(loginSchema.safeParse({ email: "nope", password: "x" }).success).toBe(false);
  });

  it.each([
    ["too short", "a1"],
    ["no number", "abcdefgh"],
    ["no letter", "12345678"],
  ])("rejects a weak password (%s)", (_label, password) => {
    const result = signUpSchema.safeParse({ fullName: "Alex", email: "a@b.co", password });
    expect(result.success).toBe(false);
  });

  const validSignUp = { fullName: "Alex Morgan", email: "a@b.co", password: "passw0rd!", acceptTerms: true };

  it("accepts a valid sign-up", () => {
    expect(signUpSchema.safeParse(validSignUp).success).toBe(true);
  });

  it("requires accepting the terms", () => {
    const result = signUpSchema.safeParse({ ...validSignUp, acceptTerms: false });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["acceptTerms"]);
  });

  it("treats a blank company as none and trims a given one", () => {
    const blank = signUpSchema.safeParse({ ...validSignUp, companyName: "   " });
    expect(blank.success && blank.data.companyName).toBeUndefined();
    const given = signUpSchema.safeParse({ ...validSignUp, companyName: "  Oak & Co  " });
    expect(given.success && given.data.companyName).toBe("Oak & Co");
    expect(signUpSchema.safeParse({ ...validSignUp, companyName: "x".repeat(101) }).success).toBe(false);
  });

  it("requires matching password confirmation", () => {
    const result = updatePasswordSchema.safeParse({
      password: "passw0rd!",
      confirmPassword: "different1",
    });
    expect(result.success).toBe(false);
  });
});

describe("project schemas", () => {
  it("requires a name and trims it", () => {
    expect(createProjectSchema.safeParse({ name: "   ", description: "" }).success).toBe(false);
    const ok = createProjectSchema.safeParse({ name: "  Shop ", description: "" });
    expect(ok.success && ok.data.name).toBe("Shop");
  });

  it("enforces length limits", () => {
    expect(createProjectSchema.safeParse({ name: "a".repeat(81), description: "" }).success).toBe(false);
    expect(createProjectSchema.safeParse({ name: "ok", description: "a".repeat(501) }).success).toBe(false);
  });

  it("rejects an empty update", () => {
    expect(updateProjectSchema.safeParse({}).success).toBe(false);
    expect(updateProjectSchema.safeParse({ description: "" }).success).toBe(true);
  });
});
