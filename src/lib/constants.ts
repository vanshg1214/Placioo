/** Central route table. Never hard-code paths in components. */
export const ROUTES = {
  home: "/",
  login: "/login",
  signup: "/signup",
  forgotPassword: "/forgot-password",
  updatePassword: "/update-password",
  authCallback: "/auth/callback",
  /** Email links (confirm sign-up, reset password, change email) land here. */
  authConfirm: "/auth/confirm",
  terms: "/terms",
  privacy: "/privacy",

  overview: "/overview",
  projects: "/projects",
  models: "/models",
  share: "/share",
  settings: "/settings",

  project: (id: string) => `/projects/${id}`,
  projectSettings: (id: string) => `/projects/${id}/settings`,
  projectProducts: (id: string) => `/projects/${id}/products`,
  projectEditor: (id: string) => `/projects/${id}/editor`,
  projectShare: (id: string) => `/projects/${id}/share`,
  projectCatalog: (id: string) => `/projects/${id}/catalog`,
  projectAr: (id: string) => `/projects/${id}/ar`,
  productAr: (projectId: string, productId: string) => `/projects/${projectId}/ar/${productId}`,
  /** Phone-friendly page the QR code opens: just the product and its AR button. */
  arLaunch: (productId: string) => `/ar/${productId}`,
  editor: (projectId: string, productId: string) => `/projects/${projectId}/editor/${productId}`,
  product: (projectId: string, productId: string) => `/projects/${projectId}/products/${productId}`,

  admin: "/admin",
  adminUsers: "/admin/users",
  adminUser: (userId: string) => `/admin/users/${userId}`,
  adminActivity: "/admin/activity",
  adminAudit: "/admin/audit",
} as const;

/** Public, anonymous pages and files that published products are served from. */
export const PUBLIC_ROUTES = {
  /** The optional catalogue page. */
  catalogue: (site: string) => `/p/${site}`,
  /** One product: 3D view and AR button. Also what QR codes open. */
  product: (site: string, product: string) => `/p/${site}/${product}`,
  /** Bare 3D viewer for an iframe on another website. */
  embedModel: (site: string, product: string) => `/embed/${site}/${product}`,
  /** Data an embedded AR button needs (CORS-enabled). */
  shareData: (site: string, product: string) => `/api/share/${site}/${product}`,
  /** The embed script clients paste onto their website. */
  embedScript: "/embed.js",
} as const;

/** Paths that require an authenticated user. */
export const PROTECTED_PREFIXES = [
  ROUTES.overview,
  ROUTES.projects,
  ROUTES.models,
  ROUTES.share,
  ROUTES.settings,
  "/ar",
  "/admin",
] as const;

/** Paths only meant for signed-out users. */
export const AUTH_ONLY_PATHS = [
  ROUTES.login,
  ROUTES.signup,
  ROUTES.forgotPassword,
] as const;

export const APP_NAME = "Placioo";
