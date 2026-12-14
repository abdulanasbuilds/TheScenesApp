import { useState, type FormEvent } from "react";
import { ImagePlus, Loader2, Plus, Save, Trash2 } from "lucide-react";
import { Button, Card, Field, Input, Textarea } from "@/components/ui";
import {
  ACCEPTED_IMAGE_ACCEPT,
  readImageFile,
  validateImageFile,
} from "@/features/shared/image-upload";
import { useToast } from "@/store/app-store";
import {
  addMembershipQuestion,
  deleteCommunityLevelReward,
  deleteCommunityLink,
  deleteMembershipQuestion,
  updateCommunityProfile,
  updateCommunityRules,
  upsertCommunityLink,
  setCommunityLevelReward,
} from "@/features/community/community.functions";
import { uploadCommunityBrandingImage } from "./creator.functions";
import type { CreatorCommunity } from "./contracts";
import type { MembershipQuestion } from "@/features/community/community-wire";

type BrandingKey = "coverUrl" | "iconUrl" | "logoUrl";

/**
 * Community branding: the three images a community can show, its About copy, discovery keywords and
 * the welcome message sent into the member's first session. Every value is saved to the community
 * record itself, so what the studio shows is exactly what members receive.
 */
export function CommunityBrandingPanel({ community }: { community: CreatorCommunity }) {
  const { toast } = useToast();
  const [coverUrl, setCoverUrl] = useState(community.coverUrl ?? "");
  const [iconUrl, setIconUrl] = useState(community.iconUrl ?? "");
  const [logoUrl, setLogoUrl] = useState(community.logoUrl ?? "");
  const [aboutBody, setAboutBody] = useState(community.aboutBody ?? "");
  const [groupColor, setGroupColor] = useState(community.groupColor ?? "#4338ca");
  const [keywords, setKeywords] = useState((community.keywords ?? []).join(", "));
  const [welcomeMessage, setWelcomeMessage] = useState(community.welcomeMessage ?? "");
  const [welcomeEnabled, setWelcomeEnabled] = useState(community.welcomeEnabled ?? false);
  const [rules, setRules] = useState(community.rules ?? "");
  const [busy, setBusy] = useState<BrandingKey | "save" | null>(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  const upload = async (key: BrandingKey, file: File) => {
    const problem = validateImageFile(file);
    if (problem) {
      toast("Choose a different image", problem);
      return;
    }
    setBusy(key);
    try {
      const payload = await readImageFile(file);
      const result = await uploadCommunityBrandingImage({
        data: { communityId: community.id, ...payload },
      });
      if (!result.ok) {
        toast("Upload failed", result.error.message);
        return;
      }
      if (key === "coverUrl") setCoverUrl(result.data.url);
      if (key === "iconUrl") setIconUrl(result.data.url);
      if (key === "logoUrl") setLogoUrl(result.data.url);
      toast("Image uploaded", "Save changes to publish it on your community page.");
    } catch (uploadError) {
      toast(
        "Upload failed",
        uploadError instanceof Error ? uploadError.message : "Please try again.",
      );
    } finally {
      setBusy(null);
    }
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setSaved(false);
    const parsedKeywords = keywords
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    if (parsedKeywords.length > 8) {
      setError("Use at most eight keywords.");
      return;
    }
    setBusy("save");
    const result = await updateCommunityProfile({
      data: {
        communityId: community.id,
        coverUrl: coverUrl || null,
        iconUrl: iconUrl || null,
        logoUrl: logoUrl || null,
        aboutBody,
        groupColor,
        keywords: parsedKeywords,
        welcomeMessage,
        welcomeEnabled,
      },
    });
    if (!result.ok) {
      setBusy(null);
      setError(result.error.message);
      return;
    }
    const rulesResult = await updateCommunityRules({
      data: { communityId: community.id, rules },
    });
    setBusy(null);
    if (!rulesResult.ok) {
      setError(rulesResult.error.message);
      return;
    }
    setSaved(true);
    toast("Branding saved", "Your community page and invitations now use these details.");
  };

  return (
    <Card className="p-5 sm:p-6">
      <h2 className="font-display text-lg font-extrabold text-slate-900">Branding and About</h2>
      <p className="mt-1 text-sm text-slate-600">
        Cover, icon and logo images, the About page copy members read before joining, and the
        welcome message they receive on their first visit.
      </p>
      <form onSubmit={save} className="mt-5 space-y-5" noValidate>
        <div className="grid gap-4 sm:grid-cols-3">
          <BrandImageField
            id="community-cover"
            label="Cover image"
            value={coverUrl}
            busy={busy === "coverUrl"}
            onChoose={(file) => void upload("coverUrl", file)}
            onClear={() => setCoverUrl("")}
          />
          <BrandImageField
            id="community-icon"
            label="Icon"
            value={iconUrl}
            busy={busy === "iconUrl"}
            onChoose={(file) => void upload("iconUrl", file)}
            onClear={() => setIconUrl("")}
          />
          <BrandImageField
            id="community-logo"
            label="Logo"
            value={logoUrl}
            busy={busy === "logoUrl"}
            onChoose={(file) => void upload("logoUrl", file)}
            onClear={() => setLogoUrl("")}
          />
        </div>
        <Field
          label="About page"
          htmlFor="community-about"
          hint="Who this community is for, what happens inside and how to get the most from it."
        >
          <Textarea
            id="community-about"
            value={aboutBody}
            onChange={(event) => setAboutBody(event.target.value)}
            maxLength={6000}
            className="min-h-40"
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Group colour"
            htmlFor="community-colour"
            hint="Used for accents and invites."
          >
            <div className="flex items-center gap-2">
              <input
                id="community-colour"
                type="color"
                value={/^#[0-9a-fA-F]{6}$/.test(groupColor) ? groupColor : "#4338ca"}
                onChange={(event) => setGroupColor(event.target.value)}
                className="h-10 w-14 cursor-pointer rounded-lg border border-slate-300 bg-white p-1"
                aria-label="Group colour"
              />
              <Input
                value={groupColor}
                onChange={(event) => setGroupColor(event.target.value)}
                maxLength={7}
                aria-label="Group colour hex value"
              />
            </div>
          </Field>
          <Field
            label="Discovery keywords"
            htmlFor="community-keywords"
            hint="Comma separated, up to eight."
          >
            <Input
              id="community-keywords"
              value={keywords}
              onChange={(event) => setKeywords(event.target.value)}
              placeholder="filmmaking, sound design, editing"
            />
          </Field>
        </div>
        <div className="rounded-xl border border-slate-200 p-4">
          <label className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <input
              type="checkbox"
              checked={welcomeEnabled}
              onChange={(event) => setWelcomeEnabled(event.target.checked)}
            />
            Show a welcome message to new members
          </label>
          <Field
            label="Welcome message"
            htmlFor="community-welcome"
            hint="Shown after someone joins. Keep it to one useful next step."
            className="mt-3"
          >
            <Textarea
              id="community-welcome"
              value={welcomeMessage}
              onChange={(event) => setWelcomeMessage(event.target.value)}
              maxLength={1000}
              className="min-h-24"
            />
          </Field>
        </div>
        <Field
          label="Community rules and guidelines"
          htmlFor="community-rules"
          hint="One rule per line. Shown on your public community page before people join."
        >
          <Textarea
            id="community-rules"
            value={rules}
            onChange={(event) => setRules(event.target.value)}
            maxLength={4000}
            className="min-h-32"
          />
        </Field>

        {error ? (
          <p role="alert" className="text-sm font-semibold text-rose-700">
            {error}
          </p>
        ) : null}
        {saved ? (
          <p role="status" className="text-sm font-semibold text-emerald-700">
            Branding saved.
          </p>
        ) : null}
        <div className="flex justify-end border-t border-slate-200 pt-4">
          <Button type="submit" disabled={busy !== null}>
            {busy === "save" ? "Saving..." : "Save branding"}
            <Save className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </form>
    </Card>
  );
}

function BrandImageField({
  id,
  label,
  value,
  busy,
  onChoose,
  onClear,
}: {
  id: string;
  label: string;
  value: string;
  busy: boolean;
  onChoose: (file: File) => void;
  onClear: () => void;
}) {
  return (
    <div>
      <span className="text-xs font-bold text-slate-700">{label}</span>
      <div className="mt-1.5 overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
        {value ? (
          <img src={value} alt="" className="h-24 w-full object-cover" loading="lazy" />
        ) : (
          <div className="flex h-24 items-center justify-center text-slate-400">
            <ImagePlus className="h-6 w-6" aria-hidden="true" />
          </div>
        )}
      </div>
      <div className="mt-1.5 flex items-center gap-1.5">
        <label
          htmlFor={id}
          className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          {busy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {busy ? "Uploading" : "Upload"}
        </label>
        <input
          id={id}
          type="file"
          accept={ACCEPTED_IMAGE_ACCEPT}
          disabled={busy}
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) onChoose(file);
          }}
        />
        {value ? (
          <Button type="button" variant="ghost" size="sm" onClick={onClear}>
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="sr-only">Remove {label}</span>
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------- membership questions */

export function MembershipQuestionsPanel({
  communityId,
  questions,
  onChanged,
}: {
  communityId: string;
  questions: MembershipQuestion[];
  onChanged: () => void;
}) {
  const { toast } = useToast();
  const [prompt, setPrompt] = useState("");
  const [kind, setKind] = useState<"text" | "multiple_choice">("text");
  const [options, setOptions] = useState("");
  const [required, setRequired] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const add = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    const parsedOptions = options
      .split("\n")
      .map((item) => item.trim())
      .filter(Boolean);
    if (kind === "multiple_choice" && parsedOptions.length < 2) {
      setError("Add at least two choices, one per line.");
      return;
    }
    setBusy(true);
    const result = await addMembershipQuestion({
      data: { communityId, prompt, kind, options: parsedOptions, required },
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    setPrompt("");
    setOptions("");
    setRequired(true);
    toast("Question added", "New members must answer it before joining.");
    onChanged();
  };

  const remove = async (id: string) => {
    const result = await deleteMembershipQuestion({ data: { questionId: id } });
    if (!result.ok) {
      toast("Question was not removed", result.error.message);
      return;
    }
    onChanged();
  };

  return (
    <Card className="p-5 sm:p-6">
      <h2 className="font-display text-lg font-extrabold text-slate-900">Membership questions</h2>
      <p className="mt-1 text-sm text-slate-600">
        Ask people why they want to join. Required answers block the join until they are filled in.
      </p>

      {questions.length ? (
        <ol className="mt-4 space-y-2">
          {questions.map((question, index) => (
            <li
              key={question.id}
              className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 p-3"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900">
                  {index + 1}. {question.prompt}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {question.kind === "multiple_choice"
                    ? `Choice: ${question.options.join(" / ")}`
                    : "Free text"}
                  {question.required ? " · required" : " · optional"}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => void remove(question.id)}
                title="Remove question"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="sr-only">Remove question</span>
              </Button>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-4 rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-500">
          No questions yet. Members join immediately.
        </p>
      )}

      <form onSubmit={add} className="mt-5 space-y-3 border-t border-slate-200 pt-4" noValidate>
        <Field label="Question" htmlFor="question-prompt">
          <Input
            id="question-prompt"
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            maxLength={200}
            placeholder="What are you building right now?"
          />
        </Field>
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-xs font-semibold text-slate-700" htmlFor="question-kind">
            Answer type
          </label>
          <select
            id="question-kind"
            value={kind}
            onChange={(event) => setKind(event.target.value as "text" | "multiple_choice")}
            className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold"
          >
            <option value="text">Free text</option>
            <option value="multiple_choice">Multiple choice</option>
          </select>
          <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={required}
              onChange={(event) => setRequired(event.target.checked)}
            />
            Required
          </label>
        </div>
        {kind === "multiple_choice" ? (
          <Field label="Choices" htmlFor="question-options" hint="One choice per line.">
            <Textarea
              id="question-options"
              value={options}
              onChange={(event) => setOptions(event.target.value)}
              className="min-h-24"
            />
          </Field>
        ) : null}
        {error ? (
          <p role="alert" className="text-xs font-semibold text-rose-700">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end">
          <Button type="submit" size="sm" disabled={busy || prompt.trim().length < 2}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />{" "}
            {busy ? "Adding..." : "Add question"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
