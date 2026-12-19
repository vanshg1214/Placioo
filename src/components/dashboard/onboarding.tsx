import { Box, Check, Globe, Sparkles, Wand2, type LucideIcon } from "lucide-react";

import { CreateProjectButton } from "@/components/projects/create-project-button";
import { cn } from "@/lib/utils";

interface Step {
  title: string;
  description: string;
  icon: LucideIcon;
  done: boolean;
}

function buildSteps(hasProject: boolean): Step[] {
  return [
    {
      title: "Add a brand and a collection",
      description: "One brand per client; collections group its products.",
      icon: Sparkles,
      done: hasProject,
    },
    {
      title: "Upload 3D models",
      description: "Add GLB or GLTF files and turn them into products.",
      icon: Box,
      done: false,
    },
    {
      title: "Polish them in the 3D editor",
      description: "Adjust lighting, materials and camera, then save the look.",
      icon: Wand2,
      done: false,
    },
    {
      title: "Share it in AR",
      description: "Get a link, a QR code and embed codes for your website.",
      icon: Globe,
      done: false,
    },
  ];
}

export function Onboarding({ hasProject }: { hasProject: boolean }) {
  const steps = buildSteps(hasProject);
  const doneCount = steps.filter((step) => step.done).length;

  return (
    <section
      aria-labelledby="onboarding-heading"
      className="overflow-hidden rounded-xl border bg-white"
    >
      <div className="grid lg:grid-cols-[1.05fr_1fr]">
        <div className="border-b p-8 sm:p-10 lg:border-r lg:border-b-0">
          <p className="text-sm font-medium text-muted-foreground">Getting started</p>
          <h2 id="onboarding-heading" className="mt-3 max-w-md text-[1.75rem] leading-[1.2] font-semibold tracking-[-0.025em]">
            Put your first product in AR
          </h2>
          <p className="mt-3 max-w-md text-[0.9375rem] leading-relaxed text-muted-foreground">
            Start with a brand for your client. Its collections, products and links all live inside it.
          </p>
          <div className="mt-8">
            <CreateProjectButton size="lg" label="Create your first collection" />
          </div>
        </div>

        <div className="p-6 sm:p-8">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold">Setup guide</p>
            <p className="text-xs font-medium text-muted-foreground tabular-nums">
              {doneCount} of {steps.length} done
            </p>
          </div>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-brand transition-[width]"
              style={{ width: `${(doneCount / steps.length) * 100}%` }}
            />
          </div>

          <ol className="mt-5 space-y-1">
            {steps.map((step, index) => {
              const Icon = step.icon;
              return (
                <li key={step.title} className="flex gap-4 rounded-xl p-3 transition-colors hover:bg-[#f7f7f8]">
                  <span
                    className={cn(
                      "flex size-9 shrink-0 items-center justify-center rounded-lg",
                      step.done ? "bg-success text-white" : "border bg-white text-muted-foreground",
                    )}
                  >
                    {step.done ? <Check className="size-4" aria-label="Completed" /> : <Icon className="size-4" aria-hidden />}
                  </span>
                  <div className="min-w-0">
                    <p className={cn("text-sm font-semibold", step.done && "text-muted-foreground line-through")}>
                      <span className="sr-only">Step {index + 1}: </span>
                      {step.title}
                    </p>
                    <p className="mt-0.5 text-sm text-muted-foreground">{step.description}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </section>
  );
}
