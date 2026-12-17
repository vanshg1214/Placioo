"use client";

import { Check, Copy, Pencil, Trash2, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tooltip } from "@/components/ui/tooltip";
import { useLookPresetMutations, useLookPresets } from "@/hooks/use-editor-data";
import { getErrorMessage } from "@/lib/errors";
import { BUILTIN_LOOKS, instantiateLook } from "@/lib/editor/presets";
import { lookOf, type Look } from "@/lib/editor/schema";
import { categoryNameSchema } from "@/lib/schemas/product";
import { PanelBody, PanelSection } from "../controls";
import { useEditorApi } from "../editor-context";

const NAME_MAX = 40;

export function PresetsPanel() {
  const { store, replace, projectId } = useEditorApi();
  const { data: presets = [], isPending } = useLookPresets(projectId);
  const { create, rename, duplicate, remove } = useLookPresetMutations(projectId);

  const [newName, setNewName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");

  /** Applying a look swaps lights, environment, background, shadows and exposure in one undoable step. */
  function apply(look: Look, label: string) {
    replace({ ...store.getState().config, ...instantiateLook(look) });
    toast.success(`Applied “${label}”`, { description: "Press Undo to go back." });
  }

  async function run(action: () => Promise<unknown>, success?: string): Promise<boolean> {
    try {
      await action();
      if (success) toast.success(success);
      return true;
    } catch (error) {
      toast.error(getErrorMessage(error));
      return false;
    }
  }

  function validName(value: string): string | null {
    const parsed = categoryNameSchema.safeParse(value);
    if (parsed.success) return parsed.data;
    toast.error("Give the look a name (up to 40 characters).");
    return null;
  }

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    const name = validName(newName);
    if (!name) return;
    const look = lookOf(store.getState().config);
    if (await run(() => create.mutateAsync({ name, look }), `Saved “${name}”`)) setNewName("");
  }

  async function handleRename(id: string) {
    const name = validName(editingName);
    if (name && (await run(() => rename.mutateAsync({ id, name })))) setEditingId(null);
  }

  const iconButton =
    "flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-background hover:text-foreground [&_svg]:size-3.5";

  return (
    <PanelBody>
      <PanelSection
        title="Save the current look"
        info="Saves reflections, lights, background, shadow and exposure for reuse on other products. Materials and size belong to each product, so they aren't included."
      >
        <form onSubmit={handleSave} className="flex gap-2">
          <Input
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            placeholder="Name, e.g. Brand studio"
            aria-label="Look name"
            maxLength={NAME_MAX}
            autoComplete="off"
            className="h-8 text-[0.8125rem]"
          />
          <Button type="submit" size="sm" className="h-8 px-3" disabled={create.isPending || newName.trim() === ""}>
            Save
          </Button>
        </form>
      </PanelSection>

      <PanelSection title="Your looks">
        {isPending ? null : presets.length === 0 ? (
          <p className="text-xs leading-relaxed text-muted-foreground">Nothing saved yet. Set up a look you like, then save it above.</p>
        ) : (
          <ul className="-mx-2.5 -my-1 space-y-0.5">
            {presets.map((preset) => (
              <li key={preset.id} className="group flex items-center gap-1 rounded-lg pr-1 hover:bg-muted">
                {editingId === preset.id ? (
                  <>
                    <Input
                      value={editingName}
                      onChange={(event) => setEditingName(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") void handleRename(preset.id);
                        if (event.key === "Escape") setEditingId(null);
                      }}
                      aria-label={`Rename ${preset.name}`}
                      maxLength={NAME_MAX}
                      className="ml-1 h-8 text-[0.8125rem]"
                      autoFocus
                    />
                    <button type="button" className={iconButton} aria-label="Save name" onClick={() => handleRename(preset.id)}>
                      <Check />
                    </button>
                    <button type="button" className={iconButton} aria-label="Cancel" onClick={() => setEditingId(null)}>
                      <X />
                    </button>
                  </>
                ) : (
                  <>
                    <Tooltip content="Apply this look">
                      <button
                        type="button"
                        onClick={() => apply(preset.look, preset.name)}
                        className="h-9 min-w-0 flex-1 truncate rounded-lg px-2.5 text-left text-[0.8125rem] font-medium outline-none focus-visible:ring-2 focus-visible:ring-brand"
                      >
                        {preset.name}
                      </button>
                    </Tooltip>
                    <div className="flex opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
                      <button
                        type="button"
                        className={iconButton}
                        aria-label={`Rename ${preset.name}`}
                        onClick={() => {
                          setEditingId(preset.id);
                          setEditingName(preset.name);
                        }}
                      >
                        <Pencil />
                      </button>
                      <button
                        type="button"
                        className={iconButton}
                        aria-label={`Duplicate ${preset.name}`}
                        onClick={() => run(() => duplicate.mutateAsync(preset.id), "Look duplicated")}
                      >
                        <Copy />
                      </button>
                      <button
                        type="button"
                        className={iconButton}
                        aria-label={`Delete ${preset.name}`}
                        onClick={() => run(() => remove.mutateAsync(preset.id), `“${preset.name}” deleted`)}
                      >
                        <Trash2 />
                      </button>
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </PanelSection>

      <PanelSection title="Built-in looks" info="Good starting points. Apply one, then fine-tune it. You can undo straight afterwards.">
        <ul className="-mx-2.5 -my-1 space-y-0.5">
          {BUILTIN_LOOKS.map((preset) => (
            <li key={preset.id}>
              <button
                type="button"
                onClick={() => apply(preset.look, preset.name)}
                className="w-full rounded-lg px-2.5 py-2 text-left outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-brand"
              >
                <span className="block text-[0.8125rem] font-medium">{preset.name}</span>
                <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">{preset.description}</span>
              </button>
            </li>
          ))}
        </ul>
      </PanelSection>
    </PanelBody>
  );
}
