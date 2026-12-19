"use client";

import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useRestoreSite, useTakeDownSite } from "@/hooks/use-admin";
import { PUBLIC_ROUTES } from "@/lib/constants";
import { siteState, type AdminSiteSummary } from "@/types/admin";
import { ConfirmDialog } from "./admin-ui";

/** Open, take down or restore one project's public links (product pages, embeds, catalogue). */
export function SiteModeration({ site }: { site: AdminSiteSummary }) {
  const takeDown = useTakeDownSite();
  const restore = useRestoreSite();
  const [dialog, setDialog] = useState<"take_down" | "restore" | null>(null);
  const state = siteState(site);
  // The collection's links live under its brand's address.
  const address = site.brandSlug ? `/p/${site.brandSlug} (${site.slug})` : site.slug;

  return (
    <div className="flex flex-wrap justify-end gap-2">
      {state === "live" && (
        <Button
          variant="ghost"
          size="sm"
          nativeButton={false}
          render={<a href={site.brandSlug ? PUBLIC_ROUTES.brand(site.brandSlug) : "#"} target="_blank" rel="noreferrer" />}
        >
          <ExternalLink /> Open
        </Button>
      )}
      {state === "taken_down" ? (
        <Button variant="outline" size="sm" onClick={() => setDialog("restore")}>
          Restore
        </Button>
      ) : (
        <Button variant="outline" size="sm" className="text-destructive" onClick={() => setDialog("take_down")}>
          Take down
        </Button>
      )}

      <ConfirmDialog
        open={dialog === "take_down"}
        onOpenChange={(open) => setDialog(open ? "take_down" : null)}
        title={`Take down ${address}?`}
        description="Every public link, embed and catalogue of this collection stops working immediately. The owner sees your reason and can't republish until an admin restores it. Their projects and files are not touched."
        confirmLabel="Take down links"
        destructive
        reasonLabel="Reason"
        reasonPlaceholder="e.g. Sells counterfeit products, which our terms don't allow."
        onConfirm={async (reason) => {
          await takeDown.mutateAsync({ siteId: site.id, reason });
          toast.success("Public links taken down");
        }}
      />
      <ConfirmDialog
        open={dialog === "restore"}
        onOpenChange={(open) => setDialog(open ? "restore" : null)}
        title={`Restore ${address}?`}
        description={
          site.isPublished
            ? "The public links work again right away."
            : "The takedown is lifted. The site stays offline until its owner publishes it again."
        }
        confirmLabel="Restore links"
        onConfirm={async () => {
          await restore.mutateAsync(site.id);
          toast.success("Public links restored");
        }}
      />
    </div>
  );
}
