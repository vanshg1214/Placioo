import { describe, expect, it } from "vitest";

import { emailLinkDestination, oauthErrorCode, parseEmailLinkType } from "@/lib/auth/email-link";
import { ROUTES } from "@/lib/constants";
import { AppError } from "@/lib/errors";
import { toAppError } from "@/lib/supabase/errors";

describe("email links", () => {
  it("accepts only the link types Supabase sends", () => {
    expect(parseEmailLinkType("recovery")).toBe("recovery");
    expect(parseEmailLinkType("email")).toBe("email");
    expect(parseEmailLinkType("admin")).toBeNull();
    expect(parseEmailLinkType(null)).toBeNull();
  });

  it("sends each link type to its natural page", () => {
    expect(emailLinkDestination("recovery", null)).toBe(ROUTES.updatePassword);
    expect(emailLinkDestination("email_change", null)).toBe(ROUTES.settings);
    expect(emailLinkDestination("email", null)).toBe(ROUTES.overview);
  });

  it("honours a safe next and refuses an open redirect", () => {
    expect(emailLinkDestination("email", "/projects")).toBe("/projects");
    expect(emailLinkDestination("email", "https://evil.example")).toBe(ROUTES.overview);
    expect(emailLinkDestination("recovery", "//evil.example")).toBe(ROUTES.updatePassword);
  });

  it("maps provider errors for the login page", () => {
    expect(oauthErrorCode("access_denied")).toBe("oauth_cancelled");
    expect(oauthErrorCode("server_error")).toBe("oauth_failed");
  });
});

describe("auth and admin error messages", () => {
  const map = (error: object) => toAppError(error);

  it("recognises an unconfirmed email", () => {
    expect(map({ code: "email_not_confirmed", message: "Email not confirmed" }).code).toBe("email_not_confirmed");
  });

  it("recognises a failed CAPTCHA", () => {
    expect(map({ code: "captcha_failed", message: "captcha protection: request disallowed" }).code).toBe("captcha_failed");
  });

  it.each([
    ["cannot_change_self", "forbidden"],
    ["admin_must_be_demoted", "forbidden"],
    ["reason_required", "invalid_input"],
    ["account_not_found", "not_found"],
    ["site_not_found", "not_found"],
    ["forbidden", "forbidden"],
  ])("maps the database refusal %s", (marker, code) => {
    const error = map({ code: "P0001", message: marker });
    expect(error).toBeInstanceOf(AppError);
    expect(error.code).toBe(code);
  });

  it("explains a suspended account's refused write", () => {
    const error = map({ code: "42501", message: 'new row violates row-level security policy "projects: account must be active" for table "projects"' });
    expect(error.code).toBe("suspended");
  });
});
