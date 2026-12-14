import "@tanstack/react-start/server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "../../../db/database.types";
import {
  connectedLessonBlockSchema,
  type ConnectedLesson,
} from "../../features/learning/contracts";
import {
  creatorCommunityMemberSchema,
  type CreatorCategory,
  type CreatorCommunity,
  type CreatorCommunityMember,
  type CreatorCommunityMembers,
  type CreatorCourse,
  type CreatorLesson,
  type CreatorModule,
  type CreatorPost,
  type CreatorPostComment,
  type CreatorPosts,
  type CreatorWorkspaceSnapshot,
} from "../../features/creator/contracts";

type RpcValue = {
  ok: boolean;
  changed?: boolean;
  code?: string;
  workspace?: { id: string; name: string; slug: string };
  community?: { id: string; slug: string; name?: string; status?: string };
  course?: { id: string; slug: string; status?: string };
  module?: { id: string };
  lesson?: { id: string };
  resource?: { id: string };
  post?: { id: string; communityId?: string };
};

function unwrap(data: Json | null): RpcValue {
  return (data ?? { ok: false, code: "unavailable" }) as unknown as RpcValue;
}

type MembersRpcValue = {
  ok: boolean;
  code?: string;
  count: number;
  members: CreatorCommunityMember[];
};

function unwrapMembers(data: Json | null): MembersRpcValue {
  const value = (data ?? { ok: false, code: "unavailable" }) as unknown as {
    ok?: boolean;
    code?: string;
    count?: number;
    members?: unknown;
  };
  const parsed = Array.isArray(value.members)
    ? creatorCommunityMemberSchema.array().safeParse(value.members)
    : null;
  return {
    ok: value.ok === true,
    ...(typeof value.code === "string" ? { code: value.code } : {}),
    count: typeof value.count === "number" ? value.count : 0,
    members: parsed?.success ? parsed.data : [],
  };
}

function parseBody(value: Json): ConnectedLesson["body"] {
  const parsed = connectedLessonBlockSchema.array().safeParse(value);
  return parsed.success ? parsed.data : [];
}

export class CreatorRepository {
  constructor(private readonly client: SupabaseClient<Database>) {}

  async ensureWorkspace(name: string, requestId: string) {
    const { data, error } = await this.client.rpc("creator_ensure_workspace", {
      p_name: name,
      p_request_id: requestId,
    });
    if (error) throw error;
    return unwrap(data);
  }

  async createCommunity(
    input: {
      workspaceId: string;
      name: string;
      tagline: string;
      description: string;
      privacy: string;
      joinPolicy: string;
      accentHue: number;
      languages: string[];
      categoryId: string | null;
    },
    requestId: string,
  ) {
    const { data, error } = await this.client.rpc("creator_create_community", {
      p_workspace_id: input.workspaceId,
      p_name: input.name,
      p_tagline: input.tagline,
      p_description: input.description,
      p_privacy: input.privacy,
      p_join_policy: input.joinPolicy,
      p_accent_hue: input.accentHue,
      p_languages: input.languages,
      p_category_id: input.categoryId,
      p_request_id: requestId,
    });
    if (error) throw error;
    return unwrap(data);
  }

  async updateCommunity(input: Record<string, unknown>, requestId: string) {
    const { data, error } = await this.client.rpc("creator_update_community", {
      p_community_id: input.communityId as string,
      p_tagline: input.tagline as string,
      p_description: input.description as string,
      p_privacy: input.privacy as string,
      p_join_policy: input.joinPolicy as string,
      p_accent_hue: input.accentHue as number,
      p_languages: input.languages as string[],
      p_category_id: (input.categoryId as string | null | undefined) ?? null,
      p_request_id: requestId,
    });
    if (error) throw error;
    return unwrap(data);
  }

  async setCommunityStatus(communityId: string, status: string, requestId: string) {
    const { data, error } = await this.client.rpc("creator_set_community_status", {
      p_community_id: communityId,
      p_status: status,
      p_request_id: requestId,
    });
    if (error) throw error;
    return unwrap(data);
  }

  async createCourse(input: Record<string, unknown>, requestId: string) {
    const { data, error } = await this.client.rpc("creator_create_course", {
      p_community_id: input.communityId as string,
      p_title: input.title as string,
      p_subtitle: input.subtitle as string,
      p_description: input.description as string,
      p_level: input.level as string,
      p_request_id: requestId,
    });
    if (error) throw error;
    return unwrap(data);
  }

  async updateCourse(input: Record<string, unknown>, requestId: string) {
    const { data, error } = await this.client.rpc("creator_update_course", {
      p_course_id: input.courseId as string,
      p_title: input.title as string,
      p_subtitle: input.subtitle as string,
      p_description: input.description as string,
      p_level: input.level as string,
      p_request_id: requestId,
    });
    if (error) throw error;
    return unwrap(data);
  }

  async setCourseStatus(courseId: string, status: string, requestId: string) {
    const { data, error } = await this.client.rpc("creator_set_course_status", {
      p_course_id: courseId,
      p_status: status,
      p_request_id: requestId,
    });
    if (error) throw error;
    return unwrap(data);
  }

  async createModule(courseId: string, title: string, requestId: string) {
    const { data, error } = await this.client.rpc("creator_create_module", {
      p_course_id: courseId,
      p_title: title,
      p_request_id: requestId,
    });
    if (error) throw error;
    return unwrap(data);
  }

  async updateModule(moduleId: string, title: string, requestId: string) {
    const { data, error } = await this.client.rpc("creator_update_module", {
      p_module_id: moduleId,
      p_title: title,
      p_request_id: requestId,
    });
    if (error) throw error;
    return unwrap(data);
  }

  async deleteModule(moduleId: string, requestId: string) {
    const { data, error } = await this.client.rpc("creator_delete_module", {
      p_module_id: moduleId,
      p_request_id: requestId,
    });
    if (error) throw error;
    return unwrap(data);
  }

  async createLesson(input: Record<string, unknown>, body: Json | null, requestId: string) {
    const { data, error } = await this.client.rpc("creator_create_lesson", {
      p_module_id: input.moduleId as string,
      p_title: input.title as string,
      p_summary: input.summary as string,
      p_kind: input.kind as string,
      p_duration_minutes: input.durationMinutes as number,
      p_is_preview: input.isPreview as boolean,
      p_body: body,
      p_request_id: requestId,
    });
    if (error) throw error;
    return unwrap(data);
  }

  async updateLesson(input: Record<string, unknown>, body: Json | null, requestId: string) {
    const { data, error } = await this.client.rpc("creator_update_lesson", {
      p_lesson_id: input.lessonId as string,
      p_title: input.title as string,
      p_summary: input.summary as string,
      p_kind: input.kind as string,
      p_duration_minutes: input.durationMinutes as number,
      p_is_preview: input.isPreview as boolean,
      p_body: body,
      p_request_id: requestId,
    });
    if (error) throw error;
    return unwrap(data);
  }

  async deleteLesson(lessonId: string, requestId: string) {
    const { data, error } = await this.client.rpc("creator_delete_lesson", {
      p_lesson_id: lessonId,
      p_request_id: requestId,
    });
    if (error) throw error;
    return unwrap(data);
  }

  async setOutcomes(courseId: string, outcomes: string[], requestId: string) {
    const { data, error } = await this.client.rpc("creator_set_course_outcomes", {
      p_course_id: courseId,
      p_outcomes: outcomes,
      p_request_id: requestId,
    });
    if (error) throw error;
    return unwrap(data);
  }

  async addResource(input: Record<string, unknown>, requestId: string) {
    const { data, error } = await this.client.rpc("creator_add_lesson_resource", {
      p_lesson_id: input.lessonId as string,
      p_label: input.label as string,
      p_kind: input.kind as string,
      p_url: input.url as string,
      p_request_id: requestId,
    });
    if (error) throw error;
    return unwrap(data);
  }

  async deleteResource(resourceId: string, requestId: string) {
    const { data, error } = await this.client.rpc("creator_delete_lesson_resource", {
      p_resource_id: resourceId,
      p_request_id: requestId,
    });
    if (error) throw error;
    return unwrap(data);
  }

  async createPost(
    input: {
      communityId: string;
      title?: string | null;
      body: string;
      imageUrl?: string | null;
    },
    requestId: string,
  ) {
    const { data, error } = await this.client.rpc("create_community_post", {
      p_community_id: input.communityId,
      p_title: input.title ?? null,
      p_body: input.body,
      p_request_id: requestId,
    });
    if (error) throw error;
    const value = unwrap(data);
    // The image is attached through a second author-bound command using the id returned by create.
    // A failed attach is reported instead of being silently dropped.
    if (value.ok && input.imageUrl) {
      const postId = value.post?.id;
      if (postId) {
        const imageValue = await this.setPostImageRpc(postId, input.imageUrl, requestId);
        if (!imageValue.ok) return imageValue;
      }
    }
    return value;
  }

  async updatePost(
    input: {
      postId: string;
      title?: string | null;
      body: string;
      imageUrl?: string | null;
    },
    requestId: string,
  ) {
    const { data, error } = await this.client.rpc("update_community_post", {
      p_post_id: input.postId,
      p_title: input.title ?? null,
      p_body: input.body,
      p_request_id: requestId,
    });
    if (error) throw error;
    const value = unwrap(data);
    // `null` clears the image; a string replaces it; `undefined` leaves it unchanged.
    if (value.ok && input.imageUrl !== undefined) {
      const imageValue = await this.setPostImageRpc(
        input.postId,
        input.imageUrl ?? null,
        requestId,
      );
      if (!imageValue.ok) return imageValue;
    }
    return value;
  }

  /** Author-only image attach/clear. Returns the raw command envelope for the caller to inspect. */
  private async setPostImageRpc(
    postId: string,
    imageUrl: string | null,
    requestId: string,
  ): Promise<RpcValue> {
    const { data, error } = await this.client.rpc("set_community_post_image", {
      p_post_id: postId,
      p_image_url: imageUrl,
      p_request_id: requestId,
    });
    if (error) throw error;
    return unwrap(data);
  }

  async deletePost(postId: string, requestId: string) {
    const { data, error } = await this.client.rpc("delete_community_post", {
      p_post_id: postId,
      p_request_id: requestId,
    });
    if (error) throw error;
    return unwrap(data);
  }

  async createComment(postId: string, body: string, requestId: string) {
    const { data, error } = await this.client.rpc("create_post_comment", {
      p_post_id: postId,
      p_body: body,
      p_request_id: requestId,
    });
    if (error) throw error;
    return unwrap(data);
  }

  async updateComment(commentId: string, body: string, requestId: string) {
    const { data, error } = await this.client.rpc("update_post_comment", {
      p_comment_id: commentId,
      p_body: body,
      p_request_id: requestId,
    });
    if (error) throw error;
    return unwrap(data);
  }

  async deleteComment(commentId: string, requestId: string) {
    const { data, error } = await this.client.rpc("delete_post_comment", {
      p_comment_id: commentId,
      p_request_id: requestId,
    });
    if (error) throw error;
    return unwrap(data);
  }

  /**
   * Read one community's posts with their comments and author display names. Row visibility is
   * enforced by RLS; this adds no privilege of its own.
   */
  async listCommunityPosts(communityId: string, viewerId: string): Promise<CreatorPosts> {
    const { data: postRows, error: postError } = await this.client
      .from("community_posts")
      .select("id, community_id, author_id, title, body, image_url, created_at, updated_at")
      .eq("community_id", communityId)
      .order("created_at", { ascending: false })
      .limit(100);
    if (postError) throw postError;

    const posts = postRows ?? [];
    if (!posts.length) return { posts: [] };

    const postIds = posts.map((post) => post.id);
    const { data: commentRows, error: commentError } = await this.client
      .from("community_post_comments")
      .select("id, post_id, author_id, body, created_at, updated_at")
      .in("post_id", postIds)
      .order("created_at", { ascending: true })
      .limit(500);
    if (commentError) throw commentError;

    const commentList = commentRows ?? [];
    const authorIds = Array.from(
      new Set([...posts.map((post) => post.author_id), ...commentList.map((c) => c.author_id)]),
    );

    let profiles: Array<{
      id: string;
      display_name: string;
      handle: string;
      avatar_url: string | null;
    }> = [];
    if (authorIds.length) {
      const { data: profileRows, error: profileError } = await this.client
        .from("profiles")
        .select("id, display_name, handle, avatar_url")
        .in("id", authorIds);
      if (profileError) throw profileError;
      profiles = profileRows ?? [];
    }
    const profileById = new Map(profiles.map((profile) => [profile.id, profile]));

    const commentsByPost = new Map<string, CreatorPostComment[]>();
    for (const comment of commentList) {
      const author = profileById.get(comment.author_id);
      const list = commentsByPost.get(comment.post_id) ?? [];
      list.push({
        id: comment.id,
        postId: comment.post_id,
        authorId: comment.author_id,
        authorName: author?.display_name ?? "Community member",
        authorHandle: author?.handle ?? "",
        body: comment.body,
        createdAt: comment.created_at,
        updatedAt: comment.updated_at,
        canEdit: comment.author_id === viewerId,
      });
      commentsByPost.set(comment.post_id, list);
    }

    return {
      posts: posts.map((post) => {
        const author = profileById.get(post.author_id);
        return {
          id: post.id,
          communityId: post.community_id,
          authorId: post.author_id,
          authorName: author?.display_name ?? "Community member",
          authorHandle: author?.handle ?? "",
          authorAvatarUrl: author?.avatar_url ?? null,
          title: post.title,
          body: post.body,
          imageUrl: post.image_url,
          createdAt: post.created_at,
          updatedAt: post.updated_at,
          canEdit: post.author_id === viewerId,
          comments: commentsByPost.get(post.id) ?? [],
        };
      }),
    };
  }

  /**
   * Read the manager-scoped member directory for one community. The database function derives the
   * caller and rejects anyone who does not manage the community's workspace.
   */
  async listCommunityMembers(communityId: string): Promise<MembersRpcValue> {
    const { data, error } = await this.client.rpc("creator_list_community_members", {
      p_community_id: communityId,
    });
    if (error) throw error;
    return unwrapMembers(data);
  }

  /**
   * Read the caller's creator workspace, including draft content. RLS already limits these rows to
   * workspaces the caller manages; this method adds no privilege of its own.
   */
  async findWorkspaceSnapshot(): Promise<CreatorWorkspaceSnapshot> {
    const [{ data: categories, error: categoriesError }, { data: workspaces, error: wsError }] =
      await Promise.all([
        this.client.from("categories").select("id, slug, name").order("sort_order"),
        this.client
          .from("workspaces")
          .select("id, name, slug")
          .eq("kind", "creator")
          .order("created_at")
          .limit(1),
      ]);
    if (categoriesError) throw categoriesError;
    if (wsError) throw wsError;

    const normalizedCategories: CreatorCategory[] = (categories ?? []).map((row) => ({
      id: row.id,
      slug: row.slug,
      name: row.name,
    }));

    const workspaceRow = (workspaces ?? [])[0];
    if (!workspaceRow) {
      return { workspace: null, categories: normalizedCategories, community: null, courses: [] };
    }

    const [communityResult, courseResult] = await Promise.all([
      this.client
        .from("communities")
        .select(
          "id, slug, name, tagline, description, privacy, join_policy, status, accent_hue, languages, cover_url, icon_url, logo_url, about_body, group_color, keywords, welcome_message, welcome_enabled, rules",
        )
        .eq("workspace_id", workspaceRow.id)
        .order("created_at")
        .limit(1),
      this.client
        .from("courses")
        .select(
          "id, slug, community_id, title, subtitle, description, level, status, cover_url, access_level",
        )
        .eq("workspace_id", workspaceRow.id)
        .order("created_at"),
    ]);
    if (communityResult.error) throw communityResult.error;
    if (courseResult.error) throw courseResult.error;

    const communityRow = (communityResult.data ?? [])[0];
    let community: CreatorCommunity | null = null;
    if (communityRow) {
      const { data: links, error: linkError } = await this.client
        .from("community_categories")
        .select("category_id, is_primary")
        .eq("community_id", communityRow.id)
        .eq("is_primary", true)
        .limit(1);
      if (linkError) throw linkError;
      community = {
        id: communityRow.id,
        slug: communityRow.slug,
        name: communityRow.name,
        tagline: communityRow.tagline,
        description: communityRow.description,
        privacy: communityRow.privacy as CreatorCommunity["privacy"],
        joinPolicy: communityRow.join_policy as CreatorCommunity["joinPolicy"],
        status: communityRow.status as CreatorCommunity["status"],
        accentHue: communityRow.accent_hue,
        languages: communityRow.languages,
        categoryId: (links ?? [])[0]?.category_id ?? null,
        coverUrl: communityRow.cover_url,
        iconUrl: communityRow.icon_url,
        logoUrl: communityRow.logo_url,
        aboutBody: communityRow.about_body ?? "",
        groupColor: communityRow.group_color ?? "#4338ca",
        keywords: communityRow.keywords ?? [],
        welcomeMessage: communityRow.welcome_message ?? "",
        welcomeEnabled: communityRow.welcome_enabled ?? false,
        rules: communityRow.rules ?? "",
      };
    }

    const courseRows = courseResult.data ?? [];
    const courseIds = courseRows.map((row) => row.id);

    let moduleRows: Array<{
      id: string;
      course_id: string;
      title: string;
      position: number;
    }> = [];
    let lessonRows: Array<{
      id: string;
      course_id: string;
      module_id: string;
      title: string;
      summary: string;
      kind: string;
      duration_minutes: number;
      is_preview: boolean;
      position: number;
      unlock_after_days: number;
    }> = [];
    let contents: Array<{ lesson_id: string; body: Json }> = [];
    let resources: Array<{
      id: string;
      lesson_id: string;
      label: string;
      kind: string;
      url: string;
    }> = [];
    let outcomes: Array<{ course_id: string; body: string }> = [];

    if (courseIds.length) {
      const [moduleResult, lessonResult, outcomeResult] = await Promise.all([
        this.client
          .from("course_modules")
          .select("id, course_id, title, position")
          .in("course_id", courseIds)
          .order("position"),
        this.client
          .from("lessons")
          .select(
            "id, course_id, module_id, title, summary, kind, duration_minutes, is_preview, position, unlock_after_days",
          )
          .in("course_id", courseIds)
          .order("position"),
        this.client
          .from("course_outcomes")
          .select("course_id, body")
          .in("course_id", courseIds)
          .order("position"),
      ]);
      if (moduleResult.error) throw moduleResult.error;
      if (lessonResult.error) throw lessonResult.error;
      if (outcomeResult.error) throw outcomeResult.error;
      moduleRows = moduleResult.data ?? [];
      lessonRows = lessonResult.data ?? [];
      outcomes = outcomeResult.data ?? [];

      const lessonIds = lessonRows.map((row) => row.id);
      if (lessonIds.length) {
        const [contentResult, resourceResult] = await Promise.all([
          this.client.from("lesson_contents").select("lesson_id, body").in("lesson_id", lessonIds),
          this.client
            .from("lesson_resources")
            .select("id, lesson_id, label, kind, url")
            .in("lesson_id", lessonIds)
            .order("position"),
        ]);
        if (contentResult.error) throw contentResult.error;
        if (resourceResult.error) throw resourceResult.error;
        contents = contentResult.data ?? [];
        resources = resourceResult.data ?? [];
      }
    }

    const bodyByLesson = new Map(contents.map((row) => [row.lesson_id, parseBody(row.body)]));
    const resourcesByLesson = new Map<string, CreatorLesson["resources"]>();
    for (const resource of resources) {
      const list = resourcesByLesson.get(resource.lesson_id) ?? [];
      resourcesByLesson.set(resource.lesson_id, [
        ...list,
        { id: resource.id, label: resource.label, kind: resource.kind, url: resource.url },
      ]);
    }
    const lessonsByModule = new Map<string, CreatorLesson[]>();
    for (const lesson of lessonRows) {
      const list = lessonsByModule.get(lesson.module_id) ?? [];
      lessonsByModule.set(lesson.module_id, [
        ...list,
        {
          id: lesson.id,
          title: lesson.title,
          summary: lesson.summary,
          kind: lesson.kind as CreatorLesson["kind"],
          durationMinutes: lesson.duration_minutes,
          isPreview: lesson.is_preview,
          position: lesson.position,
          body: bodyByLesson.get(lesson.id) ?? [],
          resources: resourcesByLesson.get(lesson.id) ?? [],
          unlockAfterDays: lesson.unlock_after_days,
        },
      ]);
    }

    const modulesByCourse = new Map<string, CreatorModule[]>();
    for (const module of moduleRows) {
      const list = modulesByCourse.get(module.course_id) ?? [];
      modulesByCourse.set(module.course_id, [
        ...list,
        {
          id: module.id,
          title: module.title,
          position: module.position,
          lessons: lessonsByModule.get(module.id) ?? [],
        },
      ]);
    }

    const outcomesByCourse = new Map<string, string[]>();
    for (const outcome of outcomes) {
      const list = outcomesByCourse.get(outcome.course_id) ?? [];
      outcomesByCourse.set(outcome.course_id, [...list, outcome.body]);
    }

    const courses: CreatorCourse[] = courseRows.map((row) => ({
      id: row.id,
      slug: row.slug,
      communityId: row.community_id,
      title: row.title,
      subtitle: row.subtitle,
      description: row.description,
      level: row.level as CreatorCourse["level"],
      status: row.status as CreatorCourse["status"],
      outcomes: outcomesByCourse.get(row.id) ?? [],
      modules: modulesByCourse.get(row.id) ?? [],
      coverUrl: row.cover_url,
      accessLevel: row.access_level,
    }));

    return {
      workspace: { id: workspaceRow.id, name: workspaceRow.name, slug: workspaceRow.slug },
      categories: normalizedCategories,
      community,
      courses,
    };
  }
}
