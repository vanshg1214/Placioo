import { redirect } from "next/navigation";

import { ROUTES } from "@/lib/constants";

/** The marketing site is out of scope for the MVP: the root sends visitors into the studio. */
export default function RootPage() {
  redirect(ROUTES.overview);
}
