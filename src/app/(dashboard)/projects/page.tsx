import { redirect } from "next/navigation";

import { ROUTES } from "@/lib/constants";

/** Collections live inside brands now. */
export default function ProjectsPage() {
  redirect(ROUTES.brands);
}
