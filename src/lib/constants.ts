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
  brands: "/brands",
  projects: "/projects",
  models: "/models",
  share: "/share",
  settings: "/settings",

  brand: (id: string) => `/brands/${id}`,
  brandWebsite: (id: string) => `/brands/${id}/website`,
  brandShare: (id: string) => `/brands/${id}/share`,
  /** The brand's QR codes on A4 pages, for printing (no app shell). */
  brandQrCodes: (id: string) => `/brands/${id}/qr-codes`,
  brandSettings: (id: string) => `/brands/${id}/settings`,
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
  /** A brand's client delivery page, by its private code. */
  kit: (token: string) => `/kit/${token}`,
  /** The brand's page: its live collections. */
  brand: (brand: string) => `/p/${brand}`,
  /** A collection's catalogue page (only when the owner made one). */
  collection: (brand: string, collection: string) => `/p/${brand}/collections/${collection}`,
  /** One product: 3D view and AR button. Also what QR codes open. */
  product: (brand: string, product: string) => `/p/${brand}/${product}`,
  /** Bare 3D viewer for an iframe on another website. */
  embedModel: (brand: string, product: string) => `/embed/${brand}/${product}`,
  /** A whole collection as a widget, for an <iframe> on another website. */
  embedCollection: (brand: string, collection: string) => `/embed/${brand}/collections/${collection}`,
  /** Data an embedded AR button needs (CORS-enabled). */
  shareData: (brand: string, product: string) => `/api/share/${brand}/${product}`,
  /** The embed script clients paste onto their website. */
  embedScript: "/embed.js",
} as const;

/** Paths that require an authenticated user. */
export const PROTECTED_PREFIXES = [
  ROUTES.overview,
  ROUTES.brands,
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
