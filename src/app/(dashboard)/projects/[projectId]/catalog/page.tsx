import { redirect } from "next/navigation";

import { ROUTES } from "@/lib/constants";

/** The catalogue is now part of a project's Share page. */
export default async function ProjectCatalogPage({ params }: PageProps<"/projects/[projectId]/catalog">) {
  const { projectId } = await params;
  redirect(ROUTES.projectShare(projectId));
}
