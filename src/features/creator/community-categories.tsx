import { useState, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button, Card, Field, Input } from "@/components/ui";
import { useToast } from "@/store/app-store";
import {
  createPostCategory,
  deletePostCategory,
  updatePostCategory,
} from "@/features/community/community.functions";
import type { CommunityFeedCategory } from "@/features/community/community-wire";

/**
 * Conversation categories for the community feed. Each category carries its own posting
 * permission, so a community can keep, for example, announcement posting to moderators while
 * members post freely everywhere else.
 */
export function PostCategoriesPanel({
  communityId,
  categories,
  onChanged,
}: {
  communityId: string;
  categories: CommunityFeedCategory[];
  onChanged: () => void;
}) {
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState("💬");
  const [permission, setPermission] = useState<"anyone" | "admins">("anyone");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const create = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    const result = await createPostCategory({
      data: { communityId, name: name.trim(), emoji, postingPermission: permission },
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    setName("");
    toast("Category created", undefined);
    onChanged();
  };

  const changePermission = async (category: CommunityFeedCategory, next: "anyone" | "admins") => {
    const result = await updatePostCategory({
      data: {
        categoryId: category.id,
        name: category.name,
        emoji: category.emoji,
        postingPermission: next,
      },
    });
    if (!result.ok) {
      toast("Category was not updated", result.error.message);
      return;
    }
    onChanged();
  };

  const rename = async (category: CommunityFeedCategory, nextName: string) => {
    if (!nextName.trim() || nextName.trim() === category.name) return;
    const result = await updatePostCategory({
      data: {
        categoryId: category.id,
        name: nextName.trim(),
        emoji: category.emoji,
        postingPermission: category.postingPermission,
      },
    });
    if (!result.ok) {
      toast("Category was not renamed", result.error.message);
      return;
    }
    onChanged();
  };

  const remove = async (category: CommunityFeedCategory) => {
    const result = await deletePostCategory({ data: { categoryId: category.id } });
    if (!result.ok) {
      toast("Category was not deleted", result.error.message);
      return;
    }
    toast("Category deleted", "Its posts stay in the feed without a category.");
    onChanged();
  };

  return (
    <Card className="p-5 sm:p-6">
      <h2 className="font-display text-lg font-extrabold text-slate-900">Post categories</h2>
      <p className="mt-1 text-sm text-slate-600">
        Organise the feed and decide who can post in each category.
      </p>

      {categories.length ? (
        <ul className="mt-4 space-y-2">
          {categories.map((category) => (
            <li
              key={category.id}
              className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className="text-lg" aria-hidden="true">
                  {category.emoji}
                </span>
                <CategoryNameInput
                  value={category.name}
                  onCommit={(next) => void rename(category, next)}
                  label={`Name for ${category.name}`}
                />
              </div>
              <div className="flex items-center gap-2">
                <label className="sr-only" htmlFor={`permission-${category.id}`}>
                  Who can post in {category.name}
                </label>
                <select
                  id={`permission-${category.id}`}
                  value={category.postingPermission}
                  onChange={(event) =>
                    void changePermission(category, event.target.value as "anyone" | "admins")
                  }
                  className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs font-semibold"
                >
                  <option value="anyone">Anyone can post</option>
                  <option value="admins">Admins only</option>
                </select>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => void remove(category)}
                  title="Delete category"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="sr-only">Delete {category.name}</span>
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-500">
          No categories yet. The feed shows a single stream.
        </p>
      )}

      <form onSubmit={create} className="mt-5 space-y-3 border-t border-slate-200 pt-4" noValidate>
        <div className="grid gap-3 sm:grid-cols-[80px_minmax(0,1fr)]">
          <Field label="Emoji" htmlFor="category-emoji">
            <Input
              id="category-emoji"
              value={emoji}
              onChange={(event) => setEmoji(event.target.value)}
              maxLength={4}
              className="text-center"
            />
          </Field>
          <Field label="Category name" htmlFor="category-name">
            <Input
              id="category-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={40}
              placeholder="Build logs"
            />
          </Field>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
            Who can post
            <select
              value={permission}
              onChange={(event) => setPermission(event.target.value as "anyone" | "admins")}
              className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs font-semibold"
            >
              <option value="anyone">Anyone</option>
              <option value="admins">Admins only</option>
            </select>
          </label>
          <Button type="submit" size="sm" disabled={busy || !name.trim()}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />{" "}
            {busy ? "Creating..." : "Add category"}
          </Button>
        </div>
        {error ? (
          <p role="alert" className="text-xs font-semibold text-rose-700">
            {error}
          </p>
        ) : null}
      </form>
    </Card>
  );
}

function CategoryNameInput({
  value,
  onCommit,
  label,
}: {
  value: string;
  onCommit: (next: string) => void;
  label: string;
}) {
  const [draft, setDraft] = useState(value);
  return (
    <input
      value={draft}
      aria-label={label}
      maxLength={40}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => onCommit(draft)}
      className="h-8 w-40 rounded-md border border-transparent bg-transparent px-1 text-sm font-semibold text-slate-900 hover:border-slate-300 focus:border-indigo-600 focus:bg-white focus:outline-none"
    />
  );
}
