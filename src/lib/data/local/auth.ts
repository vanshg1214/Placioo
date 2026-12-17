import { AppError } from "@/lib/errors";
import type { AppUser } from "@/types/domain";
import type { AuthService } from "../types";
import { newId, readDb, updateDb, type LocalUserRecord } from "./store";

async function hashPassword(password: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function toLocalAppUser(record: LocalUserRecord): AppUser {
  return {
    id: record.id,
    email: record.email,
    fullName: record.fullName,
    avatarUrl: null,
    companyName: record.companyName ?? null,
    role: record.role ?? "user",
    status: record.status ?? "active",
    suspendedReason: record.suspendedReason ?? null,
  };
}

const toAppUser = toLocalAppUser;

function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function createLocalAuth(): AuthService {
  const listeners = new Set<(user: AppUser | null) => void>();

  const currentUser = (): AppUser | null => {
    const db = readDb();
    const record = db.users.find((u) => u.id === db.sessionUserId);
    return record ? toAppUser(record) : null;
  };

  const emit = () => {
    const user = currentUser();
    listeners.forEach((listener) => listener(user));
  };

  const requireUserRecord = (): LocalUserRecord => {
    const db = readDb();
    const record = db.users.find((u) => u.id === db.sessionUserId);
    if (!record) throw new AppError("unauthorized", "Please sign in to continue.");
    return record;
  };

  return {
    async getCurrentUser() {
      return currentUser();
    },

    onAuthChange(listener) {
      listeners.add(listener);
      // Keep multiple tabs in sync.
      const onStorage = () => listener(currentUser());
      window.addEventListener("storage", onStorage);
      return () => {
        listeners.delete(listener);
        window.removeEventListener("storage", onStorage);
      };
    },

    async signUp({ fullName, email, password, companyName }) {
      const normalised = normaliseEmail(email);
      const salt = newId();
      const passwordHash = await hashPassword(password, salt);

      updateDb((db) => {
        if (db.users.some((u) => u.email === normalised)) {
          throw new AppError("email_taken", "An account with this email already exists.");
        }
        const now = new Date().toISOString();
        const record: LocalUserRecord = {
          id: newId(),
          email: normalised,
          fullName: fullName.trim(),
          companyName: companyName?.trim() || null,
          salt,
          passwordHash,
          createdAt: now,
          // Local dev mode only: the first account is the admin so the admin
          // panel can be tried without Supabase. Real admins are set in SQL.
          role: db.users.length === 0 ? "admin" : "user",
          status: "active",
          lastSignInAt: now,
        };
        db.users.push(record);
        db.sessionUserId = record.id;
      });

      emit();
      return { needsEmailConfirmation: false };
    },

    async signIn({ email, password }) {
      const db = readDb();
      const record = db.users.find((u) => u.email === normaliseEmail(email));
      const hash = record ? await hashPassword(password, record.salt) : null;

      if (!record || hash !== record.passwordHash) {
        throw new AppError("invalid_credentials", "Incorrect email or password.");
      }

      updateDb((next) => {
        next.sessionUserId = record.id;
        const target = next.users.find((u) => u.id === record.id);
        if (target) target.lastSignInAt = new Date().toISOString();
      });
      emit();
    },

    async signInWithGoogle() {
      throw new AppError("unknown", "Google sign-in needs the Supabase backend. Use email and password in local dev mode.");
    },

    async resendConfirmation() {
      // Local mode has no mailer and no email confirmation.
    },

    async signOut() {
      updateDb((db) => {
        db.sessionUserId = null;
      });
      emit();
    },

    async requestPasswordReset(email) {
      // Local mode has no mailer. Succeed silently (like production, which
      // never reveals whether an account exists); the UI explains local mode.
      void normaliseEmail(email);
    },

    async updatePassword(password) {
      const record = requireUserRecord();
      const salt = newId();
      const passwordHash = await hashPassword(password, salt);
      updateDb((db) => {
        const target = db.users.find((u) => u.id === record.id);
        if (target) {
          target.salt = salt;
          target.passwordHash = passwordHash;
        }
      });
    },

    async updateProfile({ fullName, companyName }) {
      const record = requireUserRecord();
      if (record.status === "suspended") throw new AppError("suspended", "Your account is suspended.");
      updateDb((db) => {
        const target = db.users.find((u) => u.id === record.id);
        if (target) {
          target.fullName = fullName.trim();
          target.companyName = companyName?.trim() || null;
        }
      });
      emit();
      const user = currentUser();
      if (!user) throw new AppError("unauthorized", "Please sign in to continue.");
      return user;
    },
  };
}
