"use client";

import { Check, Pencil, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useCategories, useCategoryMutations } from "@/hooks/use-products";
import { getErrorMessage } from "@/lib/errors";
import { CATEGORY_NAME_MAX, categoryNameSchema } from "@/lib/schemas/product";

interface CategoryManagerDialogProps {
  projectId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CategoryManagerDialog({ projectId, open, onOpenChange }: CategoryManagerDialogProps) {
  const { data: categories = [] } = useCategories(projectId);
  const { create, rename, remove } = useCategoryMutations(projectId);

  const [newName, setNewName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");

  async function run(action: () => Promise<unknown>, success?: string) {
    try {
      await action();
      if (success) toast.success(success);
      return true;
    } catch (error) {
      toast.error(getErrorMessage(error));
      return false;
    }
  }

  function validate(value: string): string | null {
    const result = categoryNameSchema.safeParse(value);
    if (result.success) return result.data;
    toast.error(result.error.issues[0]?.message ?? "Enter a valid name");
    return null;
  }

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    const name = validate(newName);
    if (name && (await run(() => create.mutateAsync(name)))) setNewName("");
  }

  async function handleRename(id: string) {
    const name = validate(editingName);
    if (name && (await run(() => rename.mutateAsync({ id, name })))) setEditingId(null);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Categories</DialogTitle>
          <DialogDescription>Group products so they&apos;re easy to find and filter.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleCreate} className="flex gap-2">
          <Input
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            placeholder="New category, e.g. Sofas"
            aria-label="New category name"
            maxLength={CATEGORY_NAME_MAX}
            autoComplete="off"
          />
          <Button type="submit" disabled={create.isPending || newName.trim() === ""}>
            <Plus /> Add
          </Button>
        </form>

        {categories.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">No categories yet.</p>
        ) : (
          <ul className="max-h-72 divide-y overflow-y-auto rounded-xl border">
            {categories.map((category) => (
              <li key={category.id} className="flex items-center gap-2 px-3 py-2">
                {editingId === category.id ? (
                  <>
                    <Input
                      value={editingName}
                      onChange={(event) => setEditingName(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") void handleRename(category.id);
                        if (event.key === "Escape") setEditingId(null);
                      }}
                      aria-label={`Rename ${category.name}`}
                      maxLength={CATEGORY_NAME_MAX}
                      className="h-8"
                      autoFocus
                    />
                    <Button variant="ghost" size="icon-sm" aria-label="Save name" onClick={() => handleRename(category.id)}>
                      <Check />
                    </Button>
                    <Button variant="ghost" size="icon-sm" aria-label="Cancel" onClick={() => setEditingId(null)}>
                      <X />
                    </Button>
                  </>
                ) : (
                  <>
                    <span className="min-w-0 flex-1 truncate text-sm">{category.name}</span>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Rename ${category.name}`}
                      onClick={() => {
                        setEditingId(category.id);
                        setEditingName(category.name);
                      }}
                    >
                      <Pencil />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Delete ${category.name}`}
                      onClick={() => run(() => remove.mutateAsync(category.id), `“${category.name}” deleted`)}
                    >
                      <Trash2 />
                    </Button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-muted-foreground">Deleting a category keeps its products — they just become uncategorised.</p>
      </DialogContent>
    </Dialog>
  );
}
