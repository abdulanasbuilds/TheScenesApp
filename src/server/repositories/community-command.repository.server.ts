import "@tanstack/react-start/server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "../../../db/database.types";

type Client = SupabaseClient<Database>;

export type CommandResult = Readonly<{
  ok: boolean;
  changed: boolean;
  code?: string;
  postId?: string;
  active?: boolean;
  completed?: boolean;
  status?: string;
}>;

type RpcEnvelope = {
  ok?: boolean;
  changed?: boolean;
  code?: string;
  active?: boolean;
  completed?: boolean;
  isPinned?: boolean;
  post?: { id?: string };
  status?: string;
};

function unwrap(data: Json | null): RpcEnvelope {
  return (data ?? { ok: false, code: "unavailable" }) as unknown as RpcEnvelope;
}

function toResult(data: Json | null): CommandResult {
  const value = unwrap(data);
  return {
    ok: value.ok === true,
    changed: value.changed === true,
    ...(typeof value.code === "string" ? { code: value.code } : {}),
    ...(typeof value.post?.id === "string" ? { postId: value.post.id } : {}),
    ...(typeof value.active === "boolean" ? { active: value.active } : {}),
    ...(typeof value.completed === "boolean" ? { completed: value.completed } : {}),
    ...(typeof value.status === "string" ? { status: value.status } : {}),
  };
}

/**
 * Writes for the community surface. Every method delegates to a SECURITY DEFINER command function
 * that re-derives the caller from auth.uid(); the client never chooses who it acts as.
 */
export class CommunityCommandRepository {
  constructor(private readonly client: Client) {}

  async publishPost(input: {
    communityId: string;
    title: string | null;
    body: string;
    categoryId: string | null;
    isAction: boolean;
    actionPrompt: string | null;
    isPinned: boolean;
    requestId: string;
  }): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("publish_community_post", {
      p_community_id: input.communityId,
      p_title: input.title,
      p_body: input.body,
      p_category_id: input.categoryId,
      p_is_action: input.isAction,
      p_action_prompt: input.actionPrompt,
      p_is_pinned: input.isPinned,
      p_request_id: input.requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  async updatePost(input: {
    postId: string;
    title: string | null;
    body: string;
    categoryId: string | null;
    actionPrompt: string | null;
    requestId: string;
  }): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("update_community_post_details", {
      p_post_id: input.postId,
      p_title: input.title,
      p_body: input.body,
      p_category_id: input.categoryId,
      p_action_prompt: input.actionPrompt,
      p_request_id: input.requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  async deletePost(postId: string, requestId: string): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("delete_community_post", {
      p_post_id: postId,
      p_request_id: requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  async setPinned(postId: string, pinned: boolean, requestId: string): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("set_community_post_pinned", {
      p_post_id: postId,
      p_pinned: pinned,
      p_request_id: requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  async toggleReaction(postId: string, emoji: string, requestId: string): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("toggle_community_post_reaction", {
      p_post_id: postId,
      p_emoji: emoji,
      p_request_id: requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  async setActionCompletion(
    postId: string,
    completed: boolean,
    requestId: string,
  ): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("set_community_post_action_completion", {
      p_post_id: postId,
      p_completed: completed,
      p_request_id: requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  async joinWithAnswers(
    communityId: string,
    answers: Record<string, string>,
    requestId: string,
  ): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("join_community_with_answers", {
      p_community_id: communityId,
      p_answers: answers as Json,
      p_request_id: requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  async requestMembership(input: {
    communityId: string;
    answers: Record<string, string>;
    message: string | null;
    requestId: string;
  }): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("request_community_membership", {
      p_community_id: input.communityId,
      p_answers: input.answers as Json,
      p_message: input.message,
      p_request_id: input.requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  async decideMembershipRequest(
    membershipId: string,
    approve: boolean,
    requestId: string,
  ): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("creator_decide_membership_request", {
      p_membership_id: membershipId,
      p_approve: approve,
      p_request_id: requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  async updateProfile(input: {
    communityId: string;
    coverUrl: string | null;
    iconUrl: string | null;
    logoUrl: string | null;
    aboutBody: string;
    groupColor: string;
    keywords: string[];
    welcomeMessage: string;
    welcomeEnabled: boolean;
    requestId: string;
  }): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("creator_update_community_profile", {
      p_community_id: input.communityId,
      p_cover_url: input.coverUrl,
      p_icon_url: input.iconUrl,
      p_logo_url: input.logoUrl,
      p_about_body: input.aboutBody,
      p_group_color: input.groupColor,
      p_keywords: input.keywords,
      p_welcome_message: input.welcomeMessage,
      p_welcome_enabled: input.welcomeEnabled,
      p_request_id: input.requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  async updateRules(input: {
    communityId: string;
    rules: string;
    requestId: string;
  }): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("creator_update_community_rules", {
      p_community_id: input.communityId,
      p_rules: input.rules,
      p_request_id: input.requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  async createCategory(input: {
    communityId: string;
    name: string;
    emoji: string;
    postingPermission: "anyone" | "admins";
    requestId: string;
  }): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("creator_create_post_category", {
      p_community_id: input.communityId,
      p_name: input.name,
      p_emoji: input.emoji,
      p_posting_permission: input.postingPermission,
      p_request_id: input.requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  async updateCategory(input: {
    categoryId: string;
    name: string;
    emoji: string;
    postingPermission: "anyone" | "admins";
    requestId: string;
  }): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("creator_update_post_category", {
      p_category_id: input.categoryId,
      p_name: input.name,
      p_emoji: input.emoji,
      p_posting_permission: input.postingPermission,
      p_request_id: input.requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  async deleteCategory(categoryId: string, requestId: string): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("creator_delete_post_category", {
      p_category_id: categoryId,
      p_request_id: requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  async addQuestion(input: {
    communityId: string;
    prompt: string;
    kind: "text" | "multiple_choice";
    options: string[];
    required: boolean;
    requestId: string;
  }): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("creator_add_membership_question", {
      p_community_id: input.communityId,
      p_prompt: input.prompt,
      p_kind: input.kind,
      p_options: input.options,
      p_required: input.required,
      p_request_id: input.requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  async updateQuestion(input: {
    questionId: string;
    prompt: string;
    kind: "text" | "multiple_choice";
    options: string[];
    required: boolean;
    requestId: string;
  }): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("creator_update_membership_question", {
      p_question_id: input.questionId,
      p_prompt: input.prompt,
      p_kind: input.kind,
      p_options: input.options,
      p_required: input.required,
      p_request_id: input.requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  async deleteQuestion(questionId: string, requestId: string): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("creator_delete_membership_question", {
      p_question_id: questionId,
      p_request_id: requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  async upsertLink(input: {
    communityId: string;
    linkId: string | null;
    label: string;
    url: string;
    visibility: "public" | "members";
    position: number | null;
    requestId: string;
  }): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("creator_upsert_community_link", {
      p_community_id: input.communityId,
      p_link_id: input.linkId,
      p_label: input.label,
      p_url: input.url,
      p_visibility: input.visibility,
      p_position: input.position,
      p_request_id: input.requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  async deleteLink(linkId: string, requestId: string): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("creator_delete_community_link", {
      p_link_id: linkId,
      p_request_id: requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  async setLevelReward(input: {
    communityId: string;
    level: number;
    reward: string;
    requestId: string;
  }): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("creator_set_community_level_reward", {
      p_community_id: input.communityId,
      p_level: input.level,
      p_reward: input.reward,
      p_request_id: input.requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  async deleteLevelReward(
    communityId: string,
    level: number,
    requestId: string,
  ): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("creator_delete_community_level_reward", {
      p_community_id: communityId,
      p_level: level,
      p_request_id: requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  async updateCourseBranding(input: {
    courseId: string;
    coverUrl: string | null;
    accessLevel: number;
    requestId: string;
  }): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("creator_update_course_branding", {
      p_course_id: input.courseId,
      p_cover_url: input.coverUrl,
      p_access_level: input.accessLevel,
      p_request_id: input.requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  async setLessonRelease(input: {
    lessonId: string;
    unlockAfterDays: number;
    requestId: string;
  }): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("creator_set_lesson_release", {
      p_lesson_id: input.lessonId,
      p_unlock_after_days: input.unlockAfterDays,
      p_request_id: input.requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  async createComment(postId: string, body: string, requestId: string): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("create_post_comment", {
      p_post_id: postId,
      p_body: body,
      p_request_id: requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  async deleteComment(commentId: string, requestId: string): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("delete_post_comment", {
      p_comment_id: commentId,
      p_request_id: requestId,
    });
    if (error) throw error;
    return toResult(data);
  }
}
