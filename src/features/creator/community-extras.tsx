import { useState, type FormEvent } from "react";
import { ExternalLink, Plus, Trash2 } from "lucide-react";
import { Button, Card, Field, Input } from "@/components/ui";
import { useToast } from "@/store/app-store";
import type { CommunityLink, LevelReward } from "@/features/community/community-wire";
import {
  deleteCommunityLevelReward,
  deleteCommunityLink,
  setCommunityLevelReward,
  upsertCommunityLink,
} from "@/features/community/community.functions";

/**
 * Community links. Public links appear on the community page for everyone; member links only render
 * for people who have joined. Both are real rows, never hardcoded navigation.
 */
export function CommunityLinksPanel({
  communityId,
  links,
  onChanged,
}: {
  communityId: string;
  links: CommunityLink[];
  onChanged: () => void;
}) {
  const { toast } = useToast();
  const [label, setLabel] = useState("");
  const [url, setUrl] = useState("");
  const [visibility, setVisibility] = useState<"public" | "members">("members");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const add = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    const result = await upsertCommunityLink({
      data: { communityId, label: label.trim(), url: url.trim(), visibility },
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    setLabel("");
    setUrl("");
    toast("Link saved", undefined);
    onChanged();
  };

  const remove = async (id: string) => {
    const result = await deleteCommunityLink({ data: { linkId: id } });
    if (!result.ok) {
      toast("Link was not removed", result.error.message);
      return;
    }
    onChanged();
  };

  return (
    <Card className="p-5 sm:p-6">
      <h2 className="font-display text-lg font-extrabold text-slate-900">Community links</h2>
      <p className="mt-1 text-sm text-slate-600">
        Useful destinations shown in the community. Member-only links stay hidden until someone
        joins.
      </p>

      {links.length ? (
        <ul className="mt-4 space-y-2">
          {links.map((link) => (
            <li
              key={link.id}
              className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900">{link.label}</p>
                <a
                  href={link.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex items-center gap-1 truncate text-xs text-indigo-700 hover:underline"
                >
                  {link.url} <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600 uppercase">
                  {link.visibility === "public" ? "Public" : "Members"}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => void remove(link.id)}
                  title="Remove link"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="sr-only">Remove link</span>
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-500">
          No links yet.
        </p>
      )}

      <form onSubmit={add} className="mt-5 space-y-3 border-t border-slate-200 pt-4" noValidate>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Label" htmlFor="link-label">
            <Input
              id="link-label"
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              maxLength={60}
              placeholder="Weekly call notes"
            />
          </Field>
          <Field label="Address" htmlFor="link-url" hint="Must start with https://">
            <Input
              id="link-url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://example.com/notes"
              inputMode="url"
            />
          </Field>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-xs font-semibold text-slate-700" htmlFor="link-visibility">
            Who can see it
          </label>
          <select
            id="link-visibility"
            value={visibility}
            onChange={(event) => setVisibility(event.target.value as "public" | "members")}
            className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold"
          >
            <option value="members">Members only</option>
            <option value="public">Anyone</option>
          </select>
        </div>
        {error ? (
          <p role="alert" className="text-xs font-semibold text-rose-700">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end">
          <Button type="submit" size="sm" disabled={busy || !label.trim() || !url.trim()}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /> {busy ? "Saving..." : "Add link"}
          </Button>
        </div>
      </form>
    </Card>
  );
}

/**
 * Level rewards. Members see the reward attached to each level they reach; the studio writes the
 * real reward text onto the community record instead of showing a placeholder.
 */
export function LevelRewardsPanel({
  communityId,
  rewards,
  onChanged,
}: {
  communityId: string;
  rewards: LevelReward[];
  onChanged: () => void;
}) {
  const { toast } = useToast();
  const [level, setLevel] = useState("2");
  const [reward, setReward] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    const parsedLevel = Number(level);
    if (!Number.isInteger(parsedLevel) || parsedLevel < 1 || parsedLevel > 100) {
      setError("Use a level between 1 and 100.");
      return;
    }
    setBusy(true);
    const result = await setCommunityLevelReward({
      data: { communityId, level: parsedLevel, reward: reward.trim() },
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    setReward("");
    toast("Reward saved", undefined);
    onChanged();
  };

  const remove = async (target: number) => {
    const result = await deleteCommunityLevelReward({ data: { communityId, level: target } });
    if (!result.ok) {
      toast("Reward was not removed", result.error.message);
      return;
    }
    onChanged();
  };

  return (
    <Card className="p-5 sm:p-6">
      <h2 className="font-display text-lg font-extrabold text-slate-900">Level rewards</h2>
      <p className="mt-1 text-sm text-slate-600">
        Tell members what reaching a level unlocks. Rewards appear on the leaderboard for the level
        they belong to.
      </p>

      {rewards.length ? (
        <ul className="mt-4 space-y-2">
          {rewards.map((item) => (
            <li
              key={item.level}
              className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3"
            >
              <p className="text-sm text-slate-800">
                <span className="mr-2 rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-bold text-indigo-800">
                  Level {item.level}
                </span>
                {item.reward}
              </p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => void remove(item.level)}
                title="Remove reward"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="sr-only">Remove reward</span>
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-500">
          No rewards yet.
        </p>
      )}

      <form onSubmit={save} className="mt-5 space-y-3 border-t border-slate-200 pt-4" noValidate>
        <div className="grid gap-3 sm:grid-cols-[110px_minmax(0,1fr)]">
          <Field label="Level" htmlFor="reward-level">
            <Input
              id="reward-level"
              type="number"
              min={1}
              max={100}
              value={level}
              onChange={(event) => setLevel(event.target.value)}
            />
          </Field>
          <Field label="Reward" htmlFor="reward-text">
            <Input
              id="reward-text"
              value={reward}
              onChange={(event) => setReward(event.target.value)}
              maxLength={200}
              placeholder="Access to the weekly office hours"
            />
          </Field>
        </div>
        {error ? (
          <p role="alert" className="text-xs font-semibold text-rose-700">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end">
          <Button type="submit" size="sm" disabled={busy || !reward.trim()}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /> {busy ? "Saving..." : "Save reward"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
