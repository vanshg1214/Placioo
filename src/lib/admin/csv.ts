import type { AdminAccount } from "@/types/admin";

/** One CSV cell; quotes when needed, and neutralises spreadsheet formulas. */
function csvCell(value: string | number | null): string {
  let text = value === null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function accountsToCsv(accounts: AdminAccount[]): string {
  const header = [
    "Email", "Name", "Company", "Role", "Status", "Signed up with", "Joined", "Last sign-in", "Email confirmed",
    "Projects", "Products", "Active products", "AR-ready", "Live websites", "Published products", "Storage (bytes)",
  ];
  const rows = accounts.map((a) => [
    a.email, a.fullName, a.companyName, a.role, a.status, a.signupProvider, a.createdAt, a.lastSignInAt, a.emailConfirmedAt,
    a.stats.projects, a.stats.products, a.stats.activeProducts, a.stats.arReady, a.stats.liveSites, a.stats.publishedProducts, a.stats.storageBytes,
  ]);
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
}
