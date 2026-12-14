import "@tanstack/react-start/server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../../db/database.types";

type Client = SupabaseClient<Database>;

import type {
  CommunityBranding,
  CommunityFeed,
  CommunityFeedCategory,
  CommunityFeedPost,
  CommunityLink,
  CommunityPostComment,
  CommunityPostThread,
  FeedReaction,
  LevelReward,
  MembershipQuestion,
  MembershipRequest,
  MyMembership,
} from "../../features/community/community-wire";
import {
  membershipRequestListSchema,
  myMembershipResultSchema,
} from "../../features/community/contracts";

export type {
  CommunityBranding,
  CommunityFeed,
  CommunityFeedCategory,
  CommunityFeedPost,
  CommunityLink,
  CommunityPostComment,
  CommunityPostThread,
  FeedReaction,
  LevelReward,
  MembershipQuestion,
  MembershipRequest,
  MyMembership,
};

const POST_COLUMNS =
  "id, community_id, author_id, title, body, image_url, category_id, is_pinned, is_action, action_prompt, created_at, updated_at";

const PROFILE_COLUMNS = "id, display_name, handle, avatar_url";

/**
 * Reads for the member-facing community surface. Row visibility is decided by RLS; every query
 * here runs with the caller's own Supabase client, so a hidden row never reaches the UI.
 */
export class CommunityContentRepository {
  constructor(private readonly client: Client) {}

  /** The caller's own membership state for a community (null when they have no row). */
  async getMyMembership(communityId: string): Promise<MyMembership> {
    const { data, error } = await this.client.rpc("get_my_community_membership", {
      p_community_id: communityId,
    });
    if (error) throw error;
    const parsed = myMembershipResultSchema.safeParse(data ?? null);
    if (!parsed.success) return { status: null, role: null };
    return { status: parsed.data.status, role: parsed.data.role ?? null };
  }

  /** Pending membership requests for a community the caller moderates. */
  async listMembershipRequests(communityId: string): Promise<MembershipRequest[]> {
    const { data, error } = await this.client.rpc("creator_list_membership_requests", {
      p_community_id: communityId,
    });
    if (error) throw error;
    const parsed = membershipRequestListSchema.safeParse(data ?? null);
    if (!parsed.success) return [];
    return parsed.data.requests;
  }

  async findFeed(communityId: string, viewerId: string, limit = 30): Promise<CommunityFeed> {
    const [membershipResult, categoryResult, postResult] = await Promise.all([
      this.client
        .from("community_memberships")
        .select("role, status")
        .eq("community_id", communityId)
        .eq("user_id", viewerId)
        .maybeSingle(),
      this.client
        .from("community_post_categories")
        .select("id, name, slug, emoji, posting_permission, position")
        .eq("community_id", communityId)
        .order("position", { ascending: true }),
      this.client
        .from("community_posts")
        .select(POST_COLUMNS)
        .eq("community_id", communityId)
        .order("is_pinned", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(limit),
    ]);
    if (membershipResult.error) throw membershipResult.error;
    if (categoryResult.error) throw categoryResult.error;
    if (postResult.error) throw postResult.error;

    const membership = membershipResult.data;
    const role = (membership?.role ?? null) as CommunityFeed["viewerRole"];
    const activeMember = membership?.status === "active";
    const canModerate = activeMember && (role === "moderator" || role === "manager");

    const categories: CommunityFeedCategory[] = (categoryResult.data ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      emoji: row.emoji,
      postingPermission: row.posting_permission === "admins" ? "admins" : "anyone",
      position: row.position,
    }));

    const rows = postResult.data ?? [];
    if (!rows.length) {
      return {
        communityId,
        viewerId,
        viewerRole: activeMember ? role : null,
        canModerate,
        canPost: activeMember,
        categories,
        posts: [],
      };
    }

    const postIds = rows.map((row) => row.id);
    const [commentResult, reactionResult, completionResult] = await Promise.all([
      this.client
        .from("community_post_comments")
        .select("post_id")
        .in("post_id", postIds)
        .limit(1000),
      this.client
        .from("community_post_reactions")
        .select("post_id, user_id, emoji")
        .in("post_id", postIds)
        .limit(1000),
      this.client
        .from("community_post_action_completions")
        .select("post_id")
        .eq("user_id", viewerId)
        .in("post_id", postIds)
        .limit(500),
    ]);
    if (commentResult.error) throw commentResult.error;
    if (reactionResult.error) throw reactionResult.error;
    if (completionResult.error) throw completionResult.error;

    const authorIds = Array.from(new Set(rows.map((row) => row.author_id)));
    const { data: profileRows, error: profileError } = await this.client
      .from("profiles")
      .select(PROFILE_COLUMNS)
      .in("id", authorIds);
    if (profileError) throw profileError;
    const profileById = new Map((profileRows ?? []).map((profile) => [profile.id, profile]));

    const commentCounts = new Map<string, number>();
    for (const comment of commentResult.data ?? []) {
      commentCounts.set(comment.post_id, (commentCounts.get(comment.post_id) ?? 0) + 1);
    }

    const reactionCounts = new Map<string, Map<string, number>>();
    const viewerReactions = new Map<string, string[]>();
    for (const reaction of reactionResult.data ?? []) {
      const perPost = reactionCounts.get(reaction.post_id) ?? new Map<string, number>();
      perPost.set(reaction.emoji, (perPost.get(reaction.emoji) ?? 0) + 1);
      reactionCounts.set(reaction.post_id, perPost);
      if (reaction.user_id === viewerId) {
        const list = viewerReactions.get(reaction.post_id) ?? [];
        list.push(reaction.emoji);
        viewerReactions.set(reaction.post_id, list);
      }
    }

    const completedPostIds = new Set((completionResult.data ?? []).map((row) => row.post_id));
    const categoryById = new Map(categories.map((category) => [category.id, category]));

    return {
      communityId,
      viewerId,
      viewerRole: activeMember ? role : null,
      canModerate,
      canPost: activeMember,
      categories,
      posts: rows.map((row) => {
        const author = profileById.get(row.author_id);
        const category = row.category_id ? categoryById.get(row.category_id) : undefined;
        const counts = reactionCounts.get(row.id);
        return {
          id: row.id,
          authorId: row.author_id,
          authorName: author?.display_name ?? "Community member",
          authorHandle: author?.handle ?? "",
          authorAvatarUrl: author?.avatar_url ?? null,
          title: row.title,
          body: row.body,
          imageUrl: row.image_url,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
          categoryId: row.category_id,
          categoryName: category?.name ?? null,
          categoryEmoji: category?.emoji ?? null,
          isPinned: row.is_pinned,
          isAction: row.is_action,
          actionPrompt: row.action_prompt,
          reactionCounts: counts
            ? Array.from(counts.entries()).map(([emoji, count]) => ({ emoji, count }))
            : [],
          viewerReactions: viewerReactions.get(row.id) ?? [],
          commentCount: commentCounts.get(row.id) ?? 0,
          actionCompleted: completedPostIds.has(row.id),
        };
      }),
    };
  }

  async findPostThread(postId: string, viewerId: string): Promise<CommunityPostThread | null> {
    const { data: row, error } = await this.client
      .from("community_posts")
      .select(POST_COLUMNS)
      .eq("id", postId)
      .maybeSingle();
    if (error) throw error;
    if (!row) return null;

    const { data: membership, error: membershipError } = await this.client
      .from("community_memberships")
      .select("role, status")
      .eq("community_id", row.community_id)
      .eq("user_id", viewerId)
      .maybeSingle();
    if (membershipError) throw membershipError;

    const [commentResult, reactionResult, completionResult, categoryResult] = await Promise.all([
      this.client
        .from("community_post_comments")
        .select("id, author_id, body, created_at, updated_at")
        .eq("post_id", postId)
        .order("created_at", { ascending: true })
        .limit(300),
      this.client.from("community_post_reactions").select("user_id, emoji").eq("post_id", postId),
      this.client
        .from("community_post_action_completions")
        .select("post_id")
        .eq("post_id", postId)
        .eq("user_id", viewerId)
        .maybeSingle(),
      row.category_id
        ? this.client
            .from("community_post_categories")
            .select("id, name, emoji")
            .eq("id", row.category_id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);
    if (commentResult.error) throw commentResult.error;
    if (reactionResult.error) throw reactionResult.error;
    if (completionResult.error) throw completionResult.error;
    if (categoryResult.error) throw categoryResult.error;

    const comments = commentResult.data ?? [];
    const authorIds = Array.from(
      new Set([row.author_id, ...comments.map((comment) => comment.author_id)]),
    );
    const { data: profileRows, error: profileError } = await this.client
      .from("profiles")
      .select(PROFILE_COLUMNS)
      .in("id", authorIds);
    if (profileError) throw profileError;
    const profileById = new Map((profileRows ?? []).map((profile) => [profile.id, profile]));

    const counts = new Map<string, number>();
    const mine: string[] = [];
    for (const reaction of reactionResult.data ?? []) {
      counts.set(reaction.emoji, (counts.get(reaction.emoji) ?? 0) + 1);
      if (reaction.user_id === viewerId) mine.push(reaction.emoji);
    }

    const author = profileById.get(row.author_id);
    const category = categoryResult.data;
    return {
      viewerId,
      canModerate:
        membership?.status === "active" &&
        (membership.role === "moderator" || membership.role === "manager"),
      post: {
        id: row.id,
        authorId: row.author_id,
        authorName: author?.display_name ?? "Community member",
        authorHandle: author?.handle ?? "",
        authorAvatarUrl: author?.avatar_url ?? null,
        title: row.title,
        body: row.body,
        imageUrl: row.image_url,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        categoryId: row.category_id,
        categoryName: category?.name ?? null,
        categoryEmoji: category?.emoji ?? null,
        isPinned: row.is_pinned,
        isAction: row.is_action,
        actionPrompt: row.action_prompt,
        reactionCounts: Array.from(counts.entries()).map(([emoji, count]) => ({ emoji, count })),
        viewerReactions: mine,
        commentCount: comments.length,
        actionCompleted: Boolean(completionResult.data),
      },
      comments: comments.map((comment) => {
        const commentAuthor = profileById.get(comment.author_id);
        return {
          id: comment.id,
          authorId: comment.author_id,
          authorName: commentAuthor?.display_name ?? "Community member",
          authorHandle: commentAuthor?.handle ?? "",
          authorAvatarUrl: commentAuthor?.avatar_url ?? null,
          body: comment.body,
          createdAt: comment.created_at,
          updatedAt: comment.updated_at,
          canEdit: comment.author_id === viewerId,
        };
      }),
    };
  }

  async listMembershipQuestions(communityId: string): Promise<MembershipQuestion[]> {
    const { data, error } = await this.client
      .from("community_membership_questions")
      .select("id, prompt, kind, options, required")
      .eq("community_id", communityId)
      .order("position", { ascending: true });
    if (error) throw error;
    return (data ?? []).map((row) => ({
      id: row.id,
      prompt: row.prompt,
      kind: row.kind === "multiple_choice" ? "multiple_choice" : "text",
      options: row.options ?? [],
      required: row.required,
    }));
  }

  async listLinks(communityId: string): Promise<CommunityLink[]> {
    const { data, error } = await this.client
      .from("community_links")
      .select("id, label, url, visibility, position")
      .eq("community_id", communityId)
      .order("position", { ascending: true });
    if (error) throw error;
    return (data ?? []).map((row) => ({
      id: row.id,
      label: row.label,
      url: row.url,
      visibility: row.visibility === "members" ? "members" : "public",
      position: row.position,
    }));
  }

  async listLevelRewards(communityId: string): Promise<LevelReward[]> {
    const { data, error } = await this.client
      .from("community_level_rewards")
      .select("level, reward")
      .eq("community_id", communityId)
      .order("level", { ascending: true });
    if (error) throw error;
    return (data ?? []).map((row) => ({ level: row.level, reward: row.reward }));
  }

  async findBranding(communityId: string): Promise<CommunityBranding | null> {
    const { data, error } = await this.client
      .from("communities")
      .select(
        "id, name, tagline, description, about_body, cover_url, icon_url, logo_url, group_color, keywords, welcome_message, welcome_enabled",
      )
      .eq("id", communityId)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return {
      id: data.id,
      name: data.name,
      tagline: data.tagline,
      description: data.description,
      aboutBody: data.about_body,
      coverUrl: data.cover_url,
      iconUrl: data.icon_url,
      logoUrl: data.logo_url,
      groupColor: data.group_color,
      keywords: data.keywords ?? [],
      welcomeMessage: data.welcome_message,
      welcomeEnabled: data.welcome_enabled,
    };
  }

  async listPostCategories(communityId: string): Promise<CommunityFeedCategory[]> {
    const { data, error } = await this.client
      .from("community_post_categories")
      .select("id, name, slug, emoji, posting_permission, position")
      .eq("community_id", communityId)
      .order("position", { ascending: true });
    if (error) throw error;
    return (data ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      emoji: row.emoji,
      postingPermission: row.posting_permission === "admins" ? "admins" : "anyone",
      position: row.position,
    }));
  }
}
