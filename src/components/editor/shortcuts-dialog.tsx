"use client";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const GROUPS: ReadonlyArray<{ title: string; items: ReadonlyArray<[string, string]> }> = [
  {
    title: "Viewport",
    items: [
      ["Orbit", "Drag"],
      ["Pan", "Right-drag"],
      ["Zoom", "Scroll"],
      ["Select a part", "Click"],
      ["Clear selection", "Esc"],
      ["Fit model to view", "F"],
      ["Show or hide grid", "G"],
    ],
  },
  {
    title: "Editing",
    items: [
      ["Ask the assistant", "/"],
      ["Open a tool", "1 – 5"],
      ["Undo", "Ctrl Z"],
      ["Redo", "Ctrl ⇧ Z"],
      ["Save now", "Ctrl S"],
      ["Show shortcuts", "?"],
    ],
  },
];

export function ShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>Single-key shortcuts work when you aren&apos;t typing in a field.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-6 pt-1 sm:grid-cols-2">
          {GROUPS.map((group) => (
            <section key={group.title}>
              <h3 className="mb-2 text-xs font-medium text-muted-foreground">{group.title}</h3>
              <dl className="space-y-1.5">
                {group.items.map(([action, keys]) => (
                  <div key={action} className="flex items-center justify-between gap-3 text-[0.8125rem]">
                    <dt>{action}</dt>
                    <dd>
                      <kbd className="rounded border bg-muted px-1.5 py-0.5 font-sans text-[0.6875rem] font-medium text-muted-foreground">
                        {keys}
                      </kbd>
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
