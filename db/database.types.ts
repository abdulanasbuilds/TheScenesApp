export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      categories: {
        Row: {
          accent_hue: number
          blurb: string
          created_at: string
          id: string
          name: string
          slug: string
          sort_order: number
          status: string
          updated_at: string
        }
        Insert: {
          accent_hue: number
          blurb: string
          created_at?: string
          id?: string
          name: string
          slug: string
          sort_order?: number
          status?: string
          updated_at?: string
        }
        Update: {
          accent_hue?: number
          blurb?: string
          created_at?: string
          id?: string
          name?: string
          slug?: string
          sort_order?: number
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      communities: {
        Row: {
          about_body: string
          accent_hue: number
          cover_url: string | null
          created_at: string
          description: string
          discoverability: string
          group_color: string
          icon_url: string | null
          id: string
          join_policy: string
          keywords: string[]
          languages: string[]
          logo_url: string | null
          name: string
          privacy: string
          published_at: string | null
          rules: string
          slug: string
          status: string
          tagline: string
          updated_at: string
          welcome_enabled: boolean
          welcome_message: string
          workspace_id: string
        }
        Insert: {
          about_body?: string
          accent_hue: number
          cover_url?: string | null
          created_at?: string
          description: string
          discoverability?: string
          group_color?: string
          icon_url?: string | null
          id?: string
          join_policy: string
          keywords?: string[]
          languages: string[]
          logo_url?: string | null
          name: string
          privacy: string
          published_at?: string | null
          rules?: string
          slug: string
          status: string
          tagline: string
          updated_at?: string
          welcome_enabled?: boolean
          welcome_message?: string
          workspace_id: string
        }
        Update: {
          about_body?: string
          accent_hue?: number
          cover_url?: string | null
          created_at?: string
          description?: string
          discoverability?: string
          group_color?: string
          icon_url?: string | null
          id?: string
          join_policy?: string
          keywords?: string[]
          languages?: string[]
          logo_url?: string | null
          name?: string
          privacy?: string
          published_at?: string | null
          rules?: string
          slug?: string
          status?: string
          tagline?: string
          updated_at?: string
          welcome_enabled?: boolean
          welcome_message?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "communities_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      community_categories: {
        Row: {
          category_id: string
          community_id: string
          is_primary: boolean
        }
        Insert: {
          category_id: string
          community_id: string
          is_primary?: boolean
        }
        Update: {
          category_id?: string
          community_id?: string
          is_primary?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "community_categories_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_categories_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
        ]
      }
      community_levels: {
        Row: {
          community_id: string
          created_at: string
          id: string
          level: number
          min_points: number
          name: string
          updated_at: string
        }
        Insert: {
          community_id: string
          created_at?: string
          id?: string
          level: number
          min_points: number
          name: string
          updated_at?: string
        }
        Update: {
          community_id?: string
          created_at?: string
          id?: string
          level?: number
          min_points?: number
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "community_levels_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
        ]
      }
      community_memberships: {
        Row: {
          community_id: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          id: string
          joined_at: string | null
          request_message: string | null
          requested_at: string | null
          role: string
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          community_id: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          joined_at?: string | null
          request_message?: string | null
          requested_at?: string | null
          role?: string
          status: string
          updated_at?: string
          user_id: string
        }
        Update: {
          community_id?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          joined_at?: string | null
          request_message?: string | null
          requested_at?: string | null
          role?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "community_memberships_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_memberships_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      community_post_comments: {
        Row: {
          author_id: string
          body: string
          created_at: string
          id: string
          post_id: string
          updated_at: string
        }
        Insert: {
          author_id: string
          body: string
          created_at?: string
          id?: string
          post_id: string
          updated_at?: string
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          id?: string
          post_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "community_post_comments_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "community_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_post_comments_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      community_posts: {
        Row: {
          action_prompt: string | null
          author_id: string
          body: string
          category_id: string | null
          community_id: string
          created_at: string
          id: string
          image_url: string | null
          is_action: boolean
          is_pinned: boolean
          title: string | null
          updated_at: string
        }
        Insert: {
          action_prompt?: string | null
          author_id: string
          body: string
          category_id?: string | null
          community_id: string
          created_at?: string
          id?: string
          image_url?: string | null
          is_action?: boolean
          is_pinned?: boolean
          title?: string | null
          updated_at?: string
        }
        Update: {
          action_prompt?: string | null
          author_id?: string
          body?: string
          category_id?: string | null
          community_id?: string
          created_at?: string
          id?: string
          image_url?: string | null
          is_action?: boolean
          is_pinned?: boolean
          title?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "community_posts_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_posts_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_posts_category_fk"
            columns: ["community_id", "category_id"]
            isOneToOne: false
            referencedRelation: "community_post_categories"
            referencedColumns: ["community_id", "id"]
          },
        ]
      }
      community_post_categories: {
        Row: {
          community_id: string
          created_at: string
          emoji: string
          id: string
          name: string
          position: number
          posting_permission: string
          slug: string
          updated_at: string
        }
        Insert: {
          community_id: string
          created_at?: string
          emoji?: string
          id?: string
          name: string
          position?: number
          posting_permission?: string
          slug: string
          updated_at?: string
        }
        Update: {
          community_id?: string
          created_at?: string
          emoji?: string
          id?: string
          name?: string
          position?: number
          posting_permission?: string
          slug?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "community_post_categories_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
        ]
      }
      community_post_reactions: {
        Row: {
          created_at: string
          emoji: string
          post_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          emoji: string
          post_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          emoji?: string
          post_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "community_post_reactions_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "community_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_post_reactions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      community_post_action_completions: {
        Row: {
          completed_at: string
          post_id: string
          user_id: string
        }
        Insert: {
          completed_at?: string
          post_id: string
          user_id: string
        }
        Update: {
          completed_at?: string
          post_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "community_post_action_completions_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "community_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_post_action_completions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      community_membership_questions: {
        Row: {
          community_id: string
          created_at: string
          id: string
          kind: string
          options: string[]
          position: number
          prompt: string
          required: boolean
          updated_at: string
        }
        Insert: {
          community_id: string
          created_at?: string
          id?: string
          kind?: string
          options?: string[]
          position?: number
          prompt: string
          required?: boolean
          updated_at?: string
        }
        Update: {
          community_id?: string
          created_at?: string
          id?: string
          kind?: string
          options?: string[]
          position?: number
          prompt?: string
          required?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "community_membership_questions_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
        ]
      }
      community_membership_answers: {
        Row: {
          answer: string
          community_id: string
          created_at: string
          question_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          answer: string
          community_id: string
          created_at?: string
          question_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          answer?: string
          community_id?: string
          created_at?: string
          question_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "community_membership_answers_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "community_membership_questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_membership_answers_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_membership_answers_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      community_links: {
        Row: {
          community_id: string
          created_at: string
          id: string
          label: string
          position: number
          updated_at: string
          url: string
          visibility: string
        }
        Insert: {
          community_id: string
          created_at?: string
          id?: string
          label: string
          position?: number
          updated_at?: string
          url: string
          visibility?: string
        }
        Update: {
          community_id?: string
          created_at?: string
          id?: string
          label?: string
          position?: number
          updated_at?: string
          url?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "community_links_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
        ]
      }
      community_level_rewards: {
        Row: {
          community_id: string
          created_at: string
          level: number
          reward: string
          updated_at: string
        }
        Insert: {
          community_id: string
          created_at?: string
          level: number
          reward: string
          updated_at?: string
        }
        Update: {
          community_id?: string
          created_at?: string
          level?: number
          reward?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "community_level_rewards_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
        ]
      }
      course_enrollments: {
        Row: {
          course_id: string
          created_at: string
          enrolled_at: string
          id: string
          source: string
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          course_id: string
          created_at?: string
          enrolled_at?: string
          id?: string
          source: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          course_id?: string
          created_at?: string
          enrolled_at?: string
          id?: string
          source?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_enrollments_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_enrollments_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      course_modules: {
        Row: {
          course_id: string
          id: string
          position: number
          title: string
        }
        Insert: {
          course_id: string
          id?: string
          position: number
          title: string
        }
        Update: {
          course_id?: string
          id?: string
          position?: number
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_modules_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      course_outcomes: {
        Row: {
          body: string
          course_id: string
          id: string
          position: number
        }
        Insert: {
          body: string
          course_id: string
          id?: string
          position: number
        }
        Update: {
          body?: string
          course_id?: string
          id?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "course_outcomes_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      courses: {
        Row: {
          access: string
          access_level: number
          category_id: string | null
          community_id: string
          cover_url: string | null
          created_at: string
          description: string
          id: string
          instructor_id: string
          level: string
          published_at: string | null
          slug: string
          status: string
          subtitle: string
          title: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          access: string
          access_level?: number
          category_id?: string | null
          community_id: string
          cover_url?: string | null
          created_at?: string
          description: string
          id?: string
          instructor_id: string
          level: string
          published_at?: string | null
          slug: string
          status: string
          subtitle: string
          title: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          access?: string
          access_level?: number
          category_id?: string | null
          community_id?: string
          cover_url?: string | null
          created_at?: string
          description?: string
          id?: string
          instructor_id?: string
          level?: string
          published_at?: string | null
          slug?: string
          status?: string
          subtitle?: string
          title?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "courses_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "courses_community_workspace_fk"
            columns: ["community_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id", "workspace_id"]
          },
          {
            foreignKeyName: "courses_instructor_id_fkey"
            columns: ["instructor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "courses_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      event_rsvps: {
        Row: {
          created_at: string
          event_id: string
          id: string
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          event_id: string
          id?: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          event_id?: string
          id?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_rsvps_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_rsvps_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      events: {
        Row: {
          accent_hue: number
          capacity: number | null
          community_id: string
          created_at: string
          created_by: string | null
          description: string
          duration_minutes: number | null
          end_at: string | null
          host_id: string | null
          id: string
          kind: string
          location: string | null
          meeting_url: string | null
          members_only: boolean
          provider: string
          recording_url: string | null
          recurrence: string | null
          reminder_enabled: boolean
          reminder_offsets: number[]
          registration_required: boolean
          slug: string
          start_at: string
          status: string
          timezone: string
          title: string
          updated_at: string
          visibility: string
        }
        Insert: {
          accent_hue?: number
          capacity?: number | null
          community_id: string
          created_at?: string
          created_by?: string | null
          description?: string
          duration_minutes?: number | null
          end_at?: string | null
          host_id?: string | null
          id?: string
          kind?: string
          location?: string | null
          meeting_url?: string | null
          members_only?: boolean
          provider?: string
          recording_url?: string | null
          recurrence?: string | null
          reminder_enabled?: boolean
          reminder_offsets?: number[]
          registration_required?: boolean
          slug: string
          start_at: string
          status?: string
          timezone?: string
          title: string
          updated_at?: string
          visibility?: string
        }
        Update: {
          accent_hue?: number
          capacity?: number | null
          community_id?: string
          created_at?: string
          created_by?: string | null
          description?: string
          duration_minutes?: number | null
          end_at?: string | null
          host_id?: string | null
          id?: string
          kind?: string
          location?: string | null
          meeting_url?: string | null
          members_only?: boolean
          provider?: string
          recording_url?: string | null
          recurrence?: string | null
          reminder_enabled?: boolean
          reminder_offsets?: number[]
          registration_required?: boolean
          slug?: string
          start_at?: string
          status?: string
          timezone?: string
          title?: string
          updated_at?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "events_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_host_id_fkey"
            columns: ["host_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      lesson_completions: {
        Row: {
          completed_at: string
          course_id: string
          created_at: string
          enrollment_id: string
          id: string
          lesson_id: string
        }
        Insert: {
          completed_at?: string
          course_id: string
          created_at?: string
          enrollment_id: string
          id?: string
          lesson_id: string
        }
        Update: {
          completed_at?: string
          course_id?: string
          created_at?: string
          enrollment_id?: string
          id?: string
          lesson_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lesson_completions_enrollment_course_fk"
            columns: ["enrollment_id", "course_id"]
            isOneToOne: false
            referencedRelation: "course_enrollments"
            referencedColumns: ["id", "course_id"]
          },
          {
            foreignKeyName: "lesson_completions_lesson_course_fk"
            columns: ["lesson_id", "course_id"]
            isOneToOne: false
            referencedRelation: "lessons"
            referencedColumns: ["id", "course_id"]
          },
        ]
      }
      lesson_contents: {
        Row: {
          body: Json
          body_version: number
          created_at: string
          lesson_id: string
          updated_at: string
        }
        Insert: {
          body: Json
          body_version?: number
          created_at?: string
          lesson_id: string
          updated_at?: string
        }
        Update: {
          body?: Json
          body_version?: number
          created_at?: string
          lesson_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lesson_contents_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: true
            referencedRelation: "lessons"
            referencedColumns: ["id"]
          },
        ]
      }
      lesson_resources: {
        Row: {
          created_at: string
          id: string
          kind: string
          label: string
          lesson_id: string
          position: number
          updated_at: string
          url: string
        }
        Insert: {
          created_at?: string
          id?: string
          kind: string
          label: string
          lesson_id: string
          position: number
          updated_at?: string
          url: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          label?: string
          lesson_id?: string
          position?: number
          updated_at?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "lesson_resources_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "lessons"
            referencedColumns: ["id"]
          },
        ]
      }
      lessons: {
        Row: {
          course_id: string
          created_at: string
          duration_minutes: number
          id: string
          is_preview: boolean
          kind: string
          module_id: string
          position: number
          slug: string
          summary: string
          title: string
          unlock_after_days: number
          updated_at: string
        }
        Insert: {
          course_id: string
          created_at?: string
          duration_minutes: number
          id?: string
          is_preview?: boolean
          kind: string
          module_id: string
          position: number
          slug: string
          summary: string
          title: string
          unlock_after_days?: number
          updated_at?: string
        }
        Update: {
          course_id?: string
          created_at?: string
          duration_minutes?: number
          id?: string
          is_preview?: boolean
          kind?: string
          module_id?: string
          position?: number
          slug?: string
          summary?: string
          title?: string
          unlock_after_days?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lessons_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lessons_module_course_fk"
            columns: ["course_id", "module_id"]
            isOneToOne: false
            referencedRelation: "course_modules"
            referencedColumns: ["course_id", "id"]
          },
        ]
      }
      member_points_ledger: {
        Row: {
          action: string
          community_id: string
          created_at: string
          id: string
          points: number
          source_id: string
          source_type: string
          user_id: string
        }
        Insert: {
          action: string
          community_id: string
          created_at?: string
          id?: string
          points: number
          source_id: string
          source_type: string
          user_id: string
        }
        Update: {
          action?: string
          community_id?: string
          created_at?: string
          id?: string
          points?: number
          source_id?: string
          source_type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_points_ledger_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_points_ledger_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_preferences: {
        Row: {
          created_at: string
          email_community: boolean
          email_learning: boolean
          email_product: boolean
          in_app_community: boolean
          in_app_learning: boolean
          in_app_product: boolean
          push_community: boolean
          push_learning: boolean
          push_product: boolean
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          email_community?: boolean
          email_learning?: boolean
          email_product?: boolean
          in_app_community?: boolean
          in_app_learning?: boolean
          in_app_product?: boolean
          push_community?: boolean
          push_learning?: boolean
          push_product?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          email_community?: boolean
          email_learning?: boolean
          email_product?: boolean
          in_app_community?: boolean
          in_app_learning?: boolean
          in_app_product?: boolean
          push_community?: boolean
          push_learning?: boolean
          push_product?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string
          created_at: string
          dedupe_key: string
          href: string | null
          id: string
          read_at: string | null
          title: string
          type: string
          user_id: string
        }
        Insert: {
          body: string
          created_at?: string
          dedupe_key: string
          href?: string | null
          id?: string
          read_at?: string | null
          title: string
          type: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          dedupe_key?: string
          href?: string | null
          id?: string
          read_at?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          bio: string | null
          cover_url: string | null
          created_at: string
          display_name: string
          handle: string
          headline: string | null
          id: string
          location: string | null
          status: string
          updated_at: string
        }
        Insert: {
          avatar_url?: string | null
          bio?: string | null
          cover_url?: string | null
          created_at?: string
          display_name: string
          handle: string
          headline?: string | null
          id: string
          location?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          bio?: string | null
          cover_url?: string | null
          created_at?: string
          display_name?: string
          handle?: string
          headline?: string | null
          id?: string
          location?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      workspace_memberships: {
        Row: {
          created_at: string
          id: string
          role: string
          status: string
          updated_at: string
          user_id: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: string
          status?: string
          updated_at?: string
          user_id: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: string
          status?: string
          updated_at?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_memberships_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_memberships_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspaces: {
        Row: {
          created_at: string
          created_by: string
          id: string
          kind: string
          name: string
          slug: string
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          kind: string
          name: string
          slug: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          kind?: string
          name?: string
          slug?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspaces_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      commerce_entitlements: {
        Row: {
          activation_request_id: string | null
          created_at: string
          id: string
          order_id: string
          product_id: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          activation_request_id?: string | null
          created_at?: string
          id?: string
          order_id: string
          product_id: string
          status?: string
          user_id: string
        }
        Update: {
          activation_request_id?: string | null
          created_at?: string
          id?: string
          order_id?: string
          product_id?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "commerce_entitlements_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "commerce_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commerce_entitlements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "commerce_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commerce_entitlements_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      commerce_orders: {
        Row: {
          amount_minor: number
          buyer_id: string
          created_at: string
          currency: string
          customer_email: string
          customer_name: string
          id: string
          net_minor: number
          paid_at: string | null
          platform_fee_minor: number
          product_id: string
          provider: string
          provider_fee_minor: number | null
          provider_reference: string | null
          reference: string
          refunded_at: string | null
          refunded_minor: number
          settlement_checked_at: string | null
          status: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_minor: number
          buyer_id: string
          created_at?: string
          currency: string
          customer_email: string
          customer_name: string
          id?: string
          net_minor?: number
          paid_at?: string | null
          platform_fee_minor?: number
          product_id: string
          provider: string
          provider_fee_minor?: number | null
          provider_reference?: string | null
          reference: string
          refunded_at?: string | null
          refunded_minor?: number
          settlement_checked_at?: string | null
          status?: string
          workspace_id: string
        }
        Update: {
          amount_minor?: number
          buyer_id?: string
          created_at?: string
          currency?: string
          customer_email?: string
          customer_name?: string
          id?: string
          net_minor?: number
          paid_at?: string | null
          platform_fee_minor?: number
          product_id?: string
          provider?: string
          provider_fee_minor?: number | null
          provider_reference?: string | null
          reference?: string
          refunded_at?: string | null
          refunded_minor?: number
          settlement_checked_at?: string | null
          status?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "commerce_orders_buyer_id_fkey"
            columns: ["buyer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commerce_orders_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "commerce_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commerce_orders_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      commerce_payment_events: {
        Row: {
          amount_minor: number | null
          created_at: string
          event_type: string
          id: string
          order_id: string | null
          payload: NonNullable<Json>
          provider: string
          provider_event_id: string
          reference: string | null
        }
        ComputedFields: never
        Insert: {
          amount_minor?: number | null
          created_at?: string
          event_type: string
          id?: string
          order_id?: string | null
          payload?: NonNullable<Json>
          provider: string
          provider_event_id: string
          reference?: string | null
        }
        Update: {
          amount_minor?: number | null
          created_at?: string
          event_type?: string
          id?: string
          order_id?: string | null
          payload?: NonNullable<Json>
          provider?: string
          provider_event_id?: string
          reference?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "commerce_payment_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "commerce_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      commerce_payouts: {
        Row: {
          amount_minor: number
          attempt: number
          created_at: string
          currency: string
          destination_account: string | null
          destination_bank_code: string | null
          destination_id: string | null
          destination_label: string
          destination_ref: string | null
          destination_type: string
          failed_reason: string | null
          fee_bearer: string
          fee_minor: number
          id: string
          processed_at: string | null
          provider: string
          provider_reference: string | null
          provider_status_checked_at: string | null
          requested_by: string
          schedule_id: string | null
          status: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_minor: number
          attempt?: number
          created_at?: string
          currency: string
          destination_account?: string | null
          destination_bank_code?: string | null
          destination_id?: string | null
          destination_label: string
          destination_ref?: string | null
          destination_type: string
          failed_reason?: string | null
          fee_bearer?: string
          fee_minor?: number
          id?: string
          processed_at?: string | null
          provider: string
          provider_reference?: string | null
          provider_status_checked_at?: string | null
          requested_by: string
          schedule_id?: string | null
          status?: string
          workspace_id: string
        }
        Update: {
          amount_minor?: number
          attempt?: number
          created_at?: string
          currency?: string
          destination_account?: string | null
          destination_bank_code?: string | null
          destination_id?: string | null
          destination_label?: string
          destination_ref?: string | null
          destination_type?: string
          failed_reason?: string | null
          fee_bearer?: string
          fee_minor?: number
          id?: string
          processed_at?: string | null
          provider?: string
          provider_reference?: string | null
          provider_status_checked_at?: string | null
          requested_by?: string
          schedule_id?: string | null
          status?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "commerce_payouts_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commerce_payouts_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      commerce_products: {
        Row: {
          compare_at_minor: number | null
          created_at: string
          created_by: string
          currency: string
          delivery_key: string | null
          delivery_url: string | null
          description: string
          id: string
          includes: string[]
          kind: string
          price_minor: number
          slug: string
          status: string
          title: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          compare_at_minor?: number | null
          created_at?: string
          created_by: string
          currency?: string
          delivery_key?: string | null
          delivery_url?: string | null
          description?: string
          id?: string
          includes?: string[]
          kind: string
          price_minor?: number
          slug: string
          status?: string
          title: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          compare_at_minor?: number | null
          created_at?: string
          created_by?: string
          currency?: string
          delivery_key?: string | null
          delivery_url?: string | null
          description?: string
          id?: string
          includes?: string[]
          kind?: string
          price_minor?: number
          slug?: string
          status?: string
          title?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "commerce_products_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commerce_products_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      conversation_participants: {
        Row: {
          conversation_id: string
          is_muted: boolean
          joined_at: string
          last_read_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          is_muted?: boolean
          joined_at?: string
          last_read_at?: string | null
          user_id: string
        }
        Update: {
          conversation_id?: string
          is_muted?: boolean
          joined_at?: string
          last_read_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_participants_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_participants_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      conversations: {
        Row: {
          conversation_key: string
          created_at: string
          created_by: string
          id: string
          last_message_at: string
        }
        ComputedFields: never
        Insert: {
          conversation_key: string
          created_at?: string
          created_by: string
          id?: string
          last_message_at?: string
        }
        Update: {
          conversation_key?: string
          created_at?: string
          created_by?: string
          id?: string
          last_message_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      direct_messages: {
        Row: {
          body: string
          conversation_id: string
          created_at: string
          edited_at: string | null
          id: string
          sender_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          conversation_id: string
          created_at?: string
          edited_at?: string | null
          id?: string
          sender_id: string
        }
        Update: {
          body?: string
          conversation_id?: string
          created_at?: string
          edited_at?: string | null
          id?: string
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "direct_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "direct_messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_onboarding: {
        Row: {
          avatar_hue: number
          completed_at: string | null
          created_at: string
          current_step: number
          first_course_id: string | null
          focus_areas: string[]
          role: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          avatar_hue?: number
          completed_at?: string | null
          created_at?: string
          current_step?: number
          first_course_id?: string | null
          focus_areas?: string[]
          role?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          avatar_hue?: number
          completed_at?: string | null
          created_at?: string
          current_step?: number
          first_course_id?: string | null
          focus_areas?: string[]
          role?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_onboarding_first_course_id_fkey"
            columns: ["first_course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_onboarding_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_checkout_quotes: {
        Row: {
          base_minor: number
          buyer_id: string
          commission_bps: number
          commission_flat_minor: number
          commission_minor: number
          created_at: string
          creator_net_minor: number
          currency: string
          customer_fee_minor: number
          disclosures: string[]
          expires_at: string
          holding_days: number
          id: string
          issued_at: string
          processing_fee_bps: number
          processing_fee_mode: string
          processing_residual_minor: number
          processor_fee_minor: number
          product_id: string
          provider: string
          quote_key: string
          refund_policy_kind: string
          refund_policy_summary: string
          settlement_method: string
          total_minor: number
          workspace_id: string
        }
        Insert: {
          base_minor: number
          buyer_id: string
          commission_bps: number
          commission_flat_minor: number
          commission_minor: number
          created_at?: string
          creator_net_minor: number
          currency: string
          customer_fee_minor?: number
          disclosures?: string[]
          expires_at: string
          holding_days: number
          id?: string
          issued_at?: string
          processing_fee_bps: number
          processing_fee_mode: string
          processing_residual_minor?: number
          processor_fee_minor: number
          product_id: string
          provider: string
          quote_key: string
          refund_policy_kind: string
          refund_policy_summary: string
          settlement_method: string
          total_minor: number
          workspace_id: string
        }
        Update: {
          base_minor?: number
          buyer_id?: string
          commission_bps?: number
          commission_flat_minor?: number
          commission_minor?: number
          created_at?: string
          creator_net_minor?: number
          currency?: string
          customer_fee_minor?: number
          disclosures?: string[]
          expires_at?: string
          holding_days?: number
          id?: string
          issued_at?: string
          processing_fee_bps?: number
          processing_fee_mode?: string
          processing_residual_minor?: number
          processor_fee_minor?: number
          product_id?: string
          provider?: string
          quote_key?: string
          refund_policy_kind?: string
          refund_policy_summary?: string
          settlement_method?: string
          total_minor?: number
          workspace_id?: string
        }
        Relationships: []
      }
      payment_disputes: {
        Row: {
          amount_minor: number
          created_at: string
          currency: string
          decided_at: string | null
          due_at: string | null
          id: string
          max_responses: number
          opened_at: string
          order_id: string | null
          provider: string
          provider_dispute_id: string
          provider_reference: string | null
          reason: string
          responses_used: number
          self_service: boolean
          state: string
          workspace_id: string | null
        }
        Insert: {
          amount_minor: number
          created_at?: string
          currency: string
          decided_at?: string | null
          due_at?: string | null
          id?: string
          max_responses?: number
          opened_at?: string
          order_id?: string | null
          provider: string
          provider_dispute_id: string
          provider_reference?: string | null
          reason?: string
          responses_used?: number
          self_service?: boolean
          state?: string
          workspace_id?: string | null
        }
        Update: {
          amount_minor?: number
          created_at?: string
          currency?: string
          decided_at?: string | null
          due_at?: string | null
          id?: string
          max_responses?: number
          opened_at?: string
          order_id?: string | null
          provider?: string
          provider_dispute_id?: string
          provider_reference?: string | null
          reason?: string
          responses_used?: number
          self_service?: boolean
          state?: string
          workspace_id?: string | null
        }
        Relationships: []
      }
      payment_ledger_accounts: {
        Row: {
          account_code: string
          account_type: string
          created_at: string
          currency: string
          id: string
          owner_id: string | null
          owner_kind: string
          slug: string
        }
        Insert: {
          account_code: string
          account_type: string
          created_at?: string
          currency: string
          id?: string
          owner_id?: string | null
          owner_kind: string
          slug: string
        }
        Update: {
          account_code?: string
          account_type?: string
          created_at?: string
          currency?: string
          id?: string
          owner_id?: string | null
          owner_kind?: string
          slug?: string
        }
        Relationships: []
      }
      payment_ledger_journals: {
        Row: {
          collections_cleared_at: string | null
          created_at: string
          currency: string
          id: string
          journal_key: string
          posted_at: string
          reversal_of: string | null
          source_id: string
          source_kind: string
          workspace_id: string | null
        }
        Insert: {
          collections_cleared_at?: string | null
          created_at?: string
          currency: string
          id?: string
          journal_key: string
          posted_at?: string
          reversal_of?: string | null
          source_id: string
          source_kind: string
          workspace_id?: string | null
        }
        Update: {
          collections_cleared_at?: string | null
          created_at?: string
          currency?: string
          id?: string
          journal_key?: string
          posted_at?: string
          reversal_of?: string | null
          source_id?: string
          source_kind?: string
          workspace_id?: string | null
        }
        Relationships: []
      }
      payment_ledger_lines: {
        Row: {
          account_id: string
          amount_minor: number
          created_at: string
          id: string
          journal_id: string
          memo: string
          side: string
        }
        Insert: {
          account_id: string
          amount_minor: number
          created_at?: string
          id?: string
          journal_id: string
          memo?: string
          side: string
        }
        Update: {
          account_id?: string
          amount_minor?: number
          created_at?: string
          id?: string
          journal_id?: string
          memo?: string
          side?: string
        }
        Relationships: []
      }
      payment_ledger_restrictions: {
        Row: {
          automatic: boolean
          buyer_id: string | null
          cleared_at: string | null
          cleared_by: string | null
          cleared_note: string
          created_at: string
          detail: string
          expires_at: string | null
          id: string
          reason: string
          scope: string
          workspace_id: string | null
        }
        Insert: {
          automatic?: boolean
          buyer_id?: string | null
          cleared_at?: string | null
          cleared_by?: string | null
          cleared_note?: string
          created_at?: string
          detail?: string
          expires_at?: string | null
          id?: string
          reason: string
          scope?: string
          workspace_id?: string | null
        }
        Update: {
          automatic?: boolean
          buyer_id?: string | null
          cleared_at?: string | null
          cleared_by?: string | null
          cleared_note?: string
          created_at?: string
          detail?: string
          expires_at?: string | null
          id?: string
          reason?: string
          scope?: string
          workspace_id?: string | null
        }
        Relationships: []
      }
      payment_payout_destinations: {
        Row: {
          account_name: string
          account_number: string
          bank_code: string
          created_at: string
          created_by: string | null
          currency: string
          destination_type: string
          id: string
          provider: string
          provider_recipient_code: string | null
          verified: boolean
          verified_at: string | null
          workspace_id: string
        }
        Insert: {
          account_name: string
          account_number: string
          bank_code: string
          created_at?: string
          created_by?: string | null
          currency?: string
          destination_type: string
          id?: string
          provider: string
          provider_recipient_code?: string | null
          verified?: boolean
          verified_at?: string | null
          workspace_id: string
        }
        Update: {
          account_name?: string
          account_number?: string
          bank_code?: string
          created_at?: string
          created_by?: string | null
          currency?: string
          destination_type?: string
          id?: string
          provider?: string
          provider_recipient_code?: string | null
          verified?: boolean
          verified_at?: string | null
          workspace_id?: string
        }
        Relationships: []
      }
      payment_payout_runs: {
        Row: {
          actor_id: string | null
          actor_kind: string
          amount_minor: number
          created_at: string
          id: string
          outcome: string
          payout_id: string | null
          reason: string
          schedule_id: string | null
          window_key: string
          workspace_id: string
        }
        Insert: {
          actor_id?: string | null
          actor_kind?: string
          amount_minor?: number
          created_at?: string
          id?: string
          outcome: string
          payout_id?: string | null
          reason?: string
          schedule_id?: string | null
          window_key: string
          workspace_id: string
        }
        Update: {
          actor_id?: string | null
          actor_kind?: string
          amount_minor?: number
          created_at?: string
          id?: string
          outcome?: string
          payout_id?: string | null
          reason?: string
          schedule_id?: string | null
          window_key?: string
          workspace_id?: string
        }
        Relationships: []
      }
      payment_payout_schedules: {
        Row: {
          active: boolean
          cadence: string
          created_at: string
          created_by: string | null
          day_of_month: number | null
          destination_id: string | null
          id: string
          last_run_at: string | null
          max_attempts: number
          platform_minimum_minor: number
          provider_minimum_minor: number
          requires_admin_approval: boolean
          updated_at: string
          weekday: number | null
          withdrawal_fee_bps: number
          withdrawal_fee_flat_minor: number
          workspace_id: string
        }
        Insert: {
          active?: boolean
          cadence?: string
          created_at?: string
          created_by?: string | null
          day_of_month?: number | null
          destination_id?: string | null
          id?: string
          last_run_at?: string | null
          max_attempts?: number
          platform_minimum_minor?: number
          provider_minimum_minor?: number
          requires_admin_approval?: boolean
          updated_at?: string
          weekday?: number | null
          withdrawal_fee_bps?: number
          withdrawal_fee_flat_minor?: number
          workspace_id: string
        }
        Update: {
          active?: boolean
          cadence?: string
          created_at?: string
          created_by?: string | null
          day_of_month?: number | null
          destination_id?: string | null
          id?: string
          last_run_at?: string | null
          max_attempts?: number
          platform_minimum_minor?: number
          provider_minimum_minor?: number
          requires_admin_approval?: boolean
          updated_at?: string
          weekday?: number | null
          withdrawal_fee_bps?: number
          withdrawal_fee_flat_minor?: number
          workspace_id?: string
        }
        Relationships: []
      }
      payment_provider_accounts: {
        Row: {
          created_at: string
          currency: string
          id: string
          provider: string
          rejected_at: string | null
          resolved_account_name: string | null
          status: string
          status_detail: string
          subaccount_code: string
          updated_at: string
          verified_at: string | null
          workspace_id: string
        }
        Insert: {
          created_at?: string
          currency?: string
          id?: string
          provider: string
          rejected_at?: string | null
          resolved_account_name?: string | null
          status?: string
          status_detail?: string
          subaccount_code: string
          updated_at?: string
          verified_at?: string | null
          workspace_id: string
        }
        Update: {
          created_at?: string
          currency?: string
          id?: string
          provider?: string
          rejected_at?: string | null
          resolved_account_name?: string | null
          status?: string
          status_detail?: string
          subaccount_code?: string
          updated_at?: string
          verified_at?: string | null
          workspace_id?: string
        }
        Relationships: []
      }
      payment_reconciliations: {
        Row: {
          balanced: boolean
          created_at: string
          currency: string
          id: string
          ledger_minor: number
          ledger_records: number
          matched: number
          processor_minor: number
          processor_records: number
          provider: string
          resolution_note: string
          resolved_at: string | null
          resolved_by: string | null
          variances: Json
          window_from: string
          window_to: string
        }
        Insert: {
          balanced?: boolean
          created_at?: string
          currency: string
          id?: string
          ledger_minor?: number
          ledger_records?: number
          matched?: number
          processor_minor?: number
          processor_records?: number
          provider: string
          resolution_note?: string
          resolved_at?: string | null
          resolved_by?: string | null
          variances?: Json
          window_from: string
          window_to: string
        }
        Update: {
          balanced?: boolean
          created_at?: string
          currency?: string
          id?: string
          ledger_minor?: number
          ledger_records?: number
          matched?: number
          processor_minor?: number
          processor_records?: number
          provider?: string
          resolution_note?: string
          resolved_at?: string | null
          resolved_by?: string | null
          variances?: Json
          window_from?: string
          window_to?: string
        }
        Relationships: []
      }
      payment_refunds: {
        Row: {
          amount_minor: number
          buyer_id: string
          commission_reversal_minor: number
          created_at: string
          currency: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string
          id: string
          order_id: string
          policy_kind: string
          processed_at: string | null
          provider: string
          provider_reference: string | null
          reason: string
          requested_at: string
          requested_by: string | null
          state: string
          workspace_id: string
        }
        Insert: {
          amount_minor: number
          buyer_id: string
          commission_reversal_minor?: number
          created_at?: string
          currency: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string
          id?: string
          order_id: string
          policy_kind: string
          processed_at?: string | null
          provider: string
          provider_reference?: string | null
          reason?: string
          requested_at?: string
          requested_by?: string | null
          state?: string
          workspace_id: string
        }
        Update: {
          amount_minor?: number
          buyer_id?: string
          commission_reversal_minor?: number
          created_at?: string
          currency?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string
          id?: string
          order_id?: string
          policy_kind?: string
          processed_at?: string | null
          provider?: string
          provider_reference?: string | null
          reason?: string
          requested_at?: string
          requested_by?: string | null
          state?: string
          workspace_id?: string
        }
        Relationships: []
      }
      payment_settlement_configs: {
        Row: {
          commission_bps: number
          commission_flat_minor: number
          created_at: string
          created_by: string | null
          holding_days: number
          id: string
          instalments: string
          plan_code: string
          processing_fee_bps: number
          processing_fee_cap_minor: number | null
          processing_fee_mode: string
          product_id: string | null
          refund_policy_kind: string
          refund_policy_summary: string
          settlement_method: string
          updated_at: string
          withdrawal_fee_bearer: string
          workspace_id: string | null
        }
        Insert: {
          commission_bps?: number
          commission_flat_minor?: number
          created_at?: string
          created_by?: string | null
          holding_days?: number
          id?: string
          instalments?: string
          plan_code?: string
          processing_fee_bps?: number
          processing_fee_cap_minor?: number | null
          processing_fee_mode?: string
          product_id?: string | null
          refund_policy_kind?: string
          refund_policy_summary?: string
          settlement_method?: string
          updated_at?: string
          withdrawal_fee_bearer?: string
          workspace_id?: string | null
        }
        Update: {
          commission_bps?: number
          commission_flat_minor?: number
          created_at?: string
          created_by?: string | null
          holding_days?: number
          id?: string
          instalments?: string
          plan_code?: string
          processing_fee_bps?: number
          processing_fee_cap_minor?: number | null
          processing_fee_mode?: string
          product_id?: string | null
          refund_policy_kind?: string
          refund_policy_summary?: string
          settlement_method?: string
          updated_at?: string
          withdrawal_fee_bearer?: string
          workspace_id?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      get_public_community_creators: {
        Args: { p_community_ids: string[] }
        Returns: {
          community_id: string
          handle: string
          display_name: string
          headline: string | null
          location: string | null
          avatar_url: string | null
        }[]
      }
      get_public_community_member_counts: {
        Args: { p_community_ids: string[] }
        Returns: {
          community_id: string
          active_member_count: number
        }[]
      }
      get_my_push_subscription_status: {
        Args: { p_endpoint_hash: string | null }
        Returns: { active_count: number; active_for_this_browser: boolean }[]
      }
      register_push_subscription: {
        Args: {
          p_endpoint_hash: string
          p_subscription_ciphertext: string
          p_expires_at?: string | null
        }
        Returns: undefined
      }
      revoke_my_push_subscription: {
        Args: { p_endpoint_hash: string }
        Returns: boolean
      }
      record_push_notification_opened: {
        Args: { p_notification_id: string }
        Returns: boolean
      }
      push_worker_claim_jobs: {
        Args: { p_limit?: number }
        Returns: { notification_id: string; user_id: string; attempt_count: number }[]
      }
      push_worker_list_subscriptions: {
        Args: { p_notification_id: string }
        Returns: { endpoint_hash: string; subscription_ciphertext: string }[]
      }
      push_worker_record_delivery: {
        Args: {
          p_notification_id: string
          p_endpoint_hash: string
          p_outcome: string
          p_response_status?: number | null
        }
        Returns: undefined
      }
      push_worker_finish_job: {
        Args: { p_notification_id: string; p_outcome: string; p_failure_code?: string | null }
        Returns: undefined
      }
      push_worker_retry_job: {
        Args: { p_notification_id: string; p_failure_code: string; p_delay_seconds?: number }
        Returns: undefined
      }
      complete_lesson: {
        Args: { p_lesson_id: string; p_request_id: string }
        Returns: Json
      }
      creator_add_lesson_resource: {
        Args: {
          p_lesson_id: string
          p_label: string
          p_kind: string
          p_url: string
          p_request_id: string
        }
        Returns: Json
      }
      creator_create_community: {
        Args: {
          p_workspace_id: string
          p_name: string
          p_tagline: string
          p_description: string
          p_privacy: string
          p_join_policy: string
          p_accent_hue: number
          p_languages: string[]
          p_category_id: string | null
          p_request_id: string
        }
        Returns: Json
      }
      creator_create_course: {
        Args: {
          p_community_id: string
          p_title: string
          p_subtitle: string
          p_description: string
          p_level: string
          p_request_id: string
        }
        Returns: Json
      }
      creator_create_lesson: {
        Args: {
          p_module_id: string
          p_title: string
          p_summary: string
          p_kind: string
          p_duration_minutes: number
          p_is_preview: boolean
          p_body: Json | null
          p_request_id: string
        }
        Returns: Json
      }
      creator_create_module: {
        Args: { p_course_id: string; p_title: string; p_request_id: string }
        Returns: Json
      }
      creator_delete_lesson: {
        Args: { p_lesson_id: string; p_request_id: string }
        Returns: Json
      }
      creator_delete_lesson_resource: {
        Args: { p_resource_id: string; p_request_id: string }
        Returns: Json
      }
      creator_delete_module: {
        Args: { p_module_id: string; p_request_id: string }
        Returns: Json
      }
      creator_ensure_workspace: {
        Args: { p_name: string; p_request_id: string }
        Returns: Json
      }
      creator_list_community_members: {
        Args: { p_community_id: string }
        Returns: Json
      }
      creator_set_community_status: {
        Args: { p_community_id: string; p_status: string; p_request_id: string }
        Returns: Json
      }
      creator_set_course_outcomes: {
        Args: { p_course_id: string; p_outcomes: string[]; p_request_id: string }
        Returns: Json
      }
      creator_set_course_status: {
        Args: { p_course_id: string; p_status: string; p_request_id: string }
        Returns: Json
      }
      creator_update_community: {
        Args: {
          p_community_id: string
          p_tagline: string
          p_description: string
          p_privacy: string
          p_join_policy: string
          p_accent_hue: number
          p_languages: string[]
          p_category_id: string | null
          p_request_id: string
        }
        Returns: Json
      }
      creator_update_course: {
        Args: {
          p_course_id: string
          p_title: string
          p_subtitle: string
          p_description: string
          p_level: string
          p_request_id: string
        }
        Returns: Json
      }
      creator_update_lesson: {
        Args: {
          p_lesson_id: string
          p_title: string
          p_summary: string
          p_kind: string
          p_duration_minutes: number
          p_is_preview: boolean
          p_body: Json | null
          p_request_id: string
        }
        Returns: Json
      }
      creator_update_module: {
        Args: { p_module_id: string; p_title: string; p_request_id: string }
        Returns: Json
      }
      create_community_post: {
        Args: {
          p_community_id: string
          p_title: string | null
          p_body: string
          p_request_id: string
        }
        Returns: Json
      }
      create_post_comment: {
        Args: { p_post_id: string; p_body: string; p_request_id: string }
        Returns: Json
      }
      set_community_post_image: {
        Args: { p_post_id: string; p_image_url: string | null; p_request_id: string }
        Returns: Json
      }
      can_post_in_community: {
        Args: { p_community_id: string }
        Returns: boolean
      }
      delete_community_post: {
        Args: { p_post_id: string; p_request_id: string }
        Returns: Json
      }
      delete_post_comment: {
        Args: { p_comment_id: string; p_request_id: string }
        Returns: Json
      }
      update_community_post: {
        Args: {
          p_post_id: string
          p_title: string | null
          p_body: string
          p_request_id: string
        }
        Returns: Json
      }
      update_post_comment: {
        Args: { p_comment_id: string; p_body: string; p_request_id: string }
        Returns: Json
      }
      enrol_in_course: {
        Args: { p_course_id: string; p_request_id: string }
        Returns: Json
      }
      get_my_onboarding: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      join_community: {
        Args: { p_community_id: string; p_request_id: string }
        Returns: Json
      }
      leave_community: {
        Args: { p_community_id: string; p_request_id: string }
        Returns: Json
      }
      save_my_onboarding: {
        Args: {
          p_role: string
          p_focus_areas: string[]
          p_avatar_hue: number
          p_first_course_id: string | null
          p_current_step: number
          p_completed: boolean
          p_request_id: string
        }
        Returns: Json
      }
      community_roster: {
        Args: { p_community_id: string; p_limit?: number }
        Returns: Json
      }
      community_leaderboard: {
        Args: { p_community_id: string }
        Returns: Json
      }
      community_leaderboard_window: {
        Args: { p_community_id: string; p_window: string }
        Returns: Json
      }
      create_event: {
        Args: {
          p_community_id: string
          p_title: string
          p_description: string
          p_start_at: string
          p_end_at: string | null
          p_timezone: string
          p_location: string | null
          p_meeting_url: string | null
          p_kind: string
          p_capacity: number | null
          p_recurrence: string | null
          p_reminder_enabled: boolean
          p_request_id: string
        }
        Returns: Json
      }
      update_event: {
        Args: {
          p_event_id: string
          p_title: string
          p_description: string
          p_start_at: string
          p_end_at: string | null
          p_timezone: string
          p_location: string | null
          p_meeting_url: string | null
          p_kind: string
          p_capacity: number | null
          p_recurrence: string | null
          p_reminder_enabled: boolean
          p_request_id: string
        }
        Returns: Json
      }
      set_event_status: {
        Args: { p_event_id: string; p_status: string; p_request_id: string }
        Returns: Json
      }
      delete_event: {
        Args: { p_event_id: string; p_request_id: string }
        Returns: Json
      }
      set_event_rsvp: {
        Args: { p_event_id: string; p_status: string; p_request_id: string }
        Returns: Json
      }
      list_community_events: {
        Args: { p_community_id: string; p_limit?: number }
        Returns: Json
      }
      get_event: {
        Args: { p_event_id: string }
        Returns: Json
      }
      community_public_events: {
        Args: { p_community_id: string; p_limit?: number }
        Returns: Json
      }
      creator_save_live_session: {
        Args: {
          p_session_id: string | null
          p_community_id: string
          p_title: string
          p_description: string
          p_kind: string
          p_provider: string
          p_meeting_url: string | null
          p_start_at: string
          p_end_at: string | null
          p_duration_minutes: number | null
          p_timezone: string
          p_visibility: string
          p_members_only: boolean
          p_registration_required: boolean
          p_capacity: number | null
          p_status: string
          p_reminder_offsets: number[]
          p_request_id: string
        }
        Returns: Json
      }
      creator_set_live_session_status: {
        Args: { p_session_id: string; p_status: string; p_request_id: string }
        Returns: Json
      }
      creator_delete_live_session: {
        Args: { p_session_id: string; p_request_id: string }
        Returns: Json
      }
      creator_update_community_rules: {
        Args: { p_community_id: string; p_rules: string; p_request_id: string }
        Returns: Json
      }
      get_public_community_by_slug: {
        Args: { p_slug: string }
        Returns: Json
      }
      request_community_membership: {
        Args: {
          p_community_id: string
          p_answers: Json
          p_message: string | null
          p_request_id: string
        }
        Returns: Json
      }
      get_my_community_membership: {
        Args: { p_community_id: string }
        Returns: Json
      }
      creator_list_membership_requests: {
        Args: { p_community_id: string }
        Returns: Json
      }
      creator_decide_membership_request: {
        Args: { p_membership_id: string; p_approve: boolean; p_request_id: string }
        Returns: Json
      }
      creator_update_community_profile: {
        Args: {
          p_community_id: string
          p_cover_url: string | null
          p_icon_url: string | null
          p_logo_url: string | null
          p_about_body: string
          p_group_color: string
          p_keywords: string[]
          p_welcome_message: string
          p_welcome_enabled: boolean
          p_request_id: string
        }
        Returns: Json
      }
      creator_create_post_category: {
        Args: {
          p_community_id: string
          p_name: string
          p_emoji: string
          p_posting_permission: string
          p_request_id: string
        }
        Returns: Json
      }
      creator_update_post_category: {
        Args: {
          p_category_id: string
          p_name: string
          p_emoji: string
          p_posting_permission: string
          p_request_id: string
        }
        Returns: Json
      }
      creator_delete_post_category: {
        Args: { p_category_id: string; p_request_id: string }
        Returns: Json
      }
      publish_community_post: {
        Args: {
          p_community_id: string
          p_title: string | null
          p_body: string
          p_category_id: string | null
          p_is_action: boolean
          p_action_prompt: string | null
          p_is_pinned: boolean
          p_request_id: string
        }
        Returns: Json
      }
      update_community_post_details: {
        Args: {
          p_post_id: string
          p_title: string | null
          p_body: string
          p_category_id: string | null
          p_action_prompt: string | null
          p_request_id: string
        }
        Returns: Json
      }
      set_community_post_pinned: {
        Args: { p_post_id: string; p_pinned: boolean; p_request_id: string }
        Returns: Json
      }
      toggle_community_post_reaction: {
        Args: { p_post_id: string; p_emoji: string; p_request_id: string }
        Returns: Json
      }
      set_community_post_action_completion: {
        Args: { p_post_id: string; p_completed: boolean; p_request_id: string }
        Returns: Json
      }
      creator_add_membership_question: {
        Args: {
          p_community_id: string
          p_prompt: string
          p_kind: string
          p_options: string[]
          p_required: boolean
          p_request_id: string
        }
        Returns: Json
      }
      is_community_manager: {
        Args: { p_community_id: string };
        Returns: boolean;
      };
      creator_update_membership_question: {
        Args: {
          p_question_id: string;
          p_prompt: string;
          p_kind: string;
          p_options: string[];
          p_required: boolean;
          p_request_id: string;
        };
        Returns: Json;
      };
      creator_delete_membership_question: {
        Args: { p_question_id: string; p_request_id: string }
        Returns: Json
      }
      join_community_with_answers: {
        Args: {
          p_community_id: string
          p_answers: Json
          p_request_id: string
        }
        Returns: Json
      }
      creator_upsert_community_link: {
        Args: {
          p_community_id: string
          p_link_id: string | null
          p_label: string
          p_url: string
          p_visibility: string
          p_position: number | null
          p_request_id: string
        }
        Returns: Json
      }
      creator_delete_community_link: {
        Args: { p_link_id: string; p_request_id: string }
        Returns: Json
      }
      creator_set_community_level_reward: {
        Args: {
          p_community_id: string
          p_level: number
          p_reward: string
          p_request_id: string
        }
        Returns: Json
      }
      creator_delete_community_level_reward: {
        Args: { p_community_id: string; p_level: number; p_request_id: string }
        Returns: Json
      }
      creator_update_course_branding: {
        Args: {
          p_course_id: string
          p_cover_url: string | null
          p_access_level: number
          p_request_id: string
        }
        Returns: Json
      }
      creator_set_lesson_release: {
        Args: {
          p_lesson_id: string
          p_unlock_after_days: number
          p_request_id: string
        }
        Returns: Json
      }
      begin_commerce_checkout: {
        Args: {
          p_customer_email: string
          p_customer_name: string
          p_product_id: string
          p_provider: string
          p_request_id: string
        }
        Returns: Json
      }
      commerce_apply_refund: {
        Args: {
          p_order_id: string
          p_provider_reference: string
          p_refund_minor: number
        }
        Returns: Json
      }
      commerce_fulfill_order: {
        Args: {
          p_amount_minor: number
          p_order_id: string
          p_provider: string
          p_provider_reference: string
          p_provider_fee_minor?: number | null
        }
        Returns: Json
      }
      commerce_record_payment_event: {
        Args: {
          p_amount_minor: number | null
          p_event_id: string
          p_event_type: string
          p_order_id: string | null
          p_payload: Json
          p_provider: string
          p_reference: string | null
        }
        Returns: Json
      }
      commerce_set_payout_status: {
        Args: {
          p_payout_id: string
          p_provider_reference: string | null
          p_status: string
        }
        Returns: Json
      }
      commerce_workspace_available_minor: {
        Args: { p_workspace_id: string }
        Returns: number
      }
      creator_delete_commerce_product: {
        Args: { p_product_id: string; p_request_id: string }
        Returns: Json
      }
      creator_list_commerce_orders: {
        Args: { p_workspace_id: string }
        Returns: Json
      }
      creator_list_commerce_payouts: {
        Args: { p_workspace_id: string }
        Returns: Json
      }
      creator_list_commerce_products: {
        Args: { p_workspace_id: string }
        Returns: Json
      }
      creator_request_commerce_payout: {
        Args: {
          p_amount_minor: number
          p_currency: string
          p_destination_account: string
          p_destination_bank_code: string
          p_destination_label: string
          p_destination_type: string
          p_provider: string
          p_request_id: string
          p_workspace_id: string
        }
        Returns: Json
      }
      creator_save_commerce_product: {
        Args: {
          p_compare_at_minor: number | null
          p_currency: string
          p_delivery_key: string | null
          p_delivery_url: string | null
          p_description: string
          p_includes: string[]
          p_kind: string
          p_price_minor: number
          p_product_id: string | null
          p_request_id: string
          p_slug: string
          p_status: string
          p_title: string
          p_workspace_id: string
        }
        Returns: Json
      }
      creator_set_commerce_product_status: {
        Args: { p_product_id: string; p_request_id: string; p_status: string }
        Returns: Json
      }
      dispatch_due_notification_jobs: {
        Args: { p_limit?: number }
        Returns: Json
      }
      get_conversation_messages: {
        Args: { p_before?: string; p_conversation_id: string; p_limit?: number }
        Returns: Json
      }
      get_marketplace_product: { Args: { p_product_id: string }; Returns: Json }
      list_marketplace_products: {
        Args: { p_limit?: number; p_offset?: number }
        Returns: Json
      }
      list_my_conversations: { Args: Record<PropertyKey, never>; Returns: Json }
      list_my_entitlements: { Args: Record<PropertyKey, never>; Returns: Json }
      list_my_orders: { Args: Record<PropertyKey, never>; Returns: Json }
      list_workspace_ledger_accounts: {
        Args: { p_workspace_id: string }
        Returns: Json
      }
      list_workspace_ledger_journals: {
        Args: { p_limit?: number; p_workspace_id: string }
        Returns: Json
      }
      mark_conversation_read: {
        Args: { p_conversation_id: string }
        Returns: Json
      }
      payment_clear_restriction: {
        Args: {
          p_note: string
          p_request_id: string
          p_restriction_id: string
        }
        Returns: Json
      }
      payment_create_payout_attempt: {
        Args: {
          p_amount_minor: number
          p_currency: string
          p_destination_id?: string | null
          p_destination_label: string
          p_destination_type: string
          p_fee_bearer?: string
          p_fee_minor?: number
          p_provider: string
          p_reference: string
          p_request_id: string
          p_requested_by: string
          p_schedule_id?: string | null
          p_workspace_id: string
        }
        Returns: Json
      }
      payment_create_restriction: {
        Args: {
          p_automatic?: boolean
          p_buyer_id?: string | null
          p_detail?: string
          p_expires_at?: string | null
          p_reason: string
          p_request_id: string
          p_scope?: string
          p_workspace_id?: string | null
        }
        Returns: Json
      }
      payment_post_journal: {
        Args: {
          p_currency: string
          p_journal_key: string
          p_lines: Json
          p_request_id: string
          p_source_id: string
          p_source_kind: string
          p_workspace_id?: string | null
        }
        Returns: Json
      }
      payment_record_dispute: {
        Args: {
          p_amount_minor: number
          p_currency: string
          p_due_at?: string | null
          p_max_responses?: number
          p_order_id?: string | null
          p_provider: string
          p_provider_dispute_id: string
          p_provider_reference?: string | null
          p_reason?: string
          p_request_id: string
          p_self_service?: boolean
          p_workspace_id?: string | null
        }
        Returns: Json
      }
      payment_record_order_charge: {
        Args: {
          p_amount_minor: number
          p_order_id: string
          p_provider: string
          p_provider_fee_minor: number
          p_provider_reference: string
          p_request_id: string
        }
        Returns: Json
      }
      payment_record_payout_run: {
        Args: {
          p_actor_kind?: string
          p_amount_minor?: number
          p_outcome: string
          p_payout_id?: string | null
          p_reason?: string
          p_request_id: string
          p_schedule_id?: string | null
          p_window_key: string
          p_workspace_id: string
        }
        Returns: Json
      }
      payment_request_refund: {
        Args: {
          p_actor?: string | null
          p_amount_minor: number
          p_commission_reversal_minor?: number
          p_order_id: string
          p_policy_kind: string
          p_reason?: string
          p_request_id: string
        }
        Returns: Json
      }
      payment_save_payout_destination: {
        Args: {
          p_account_name: string
          p_account_number: string
          p_bank_code: string
          p_currency?: string
          p_destination_type: string
          p_provider: string
          p_provider_recipient_code?: string | null
          p_request_id: string
          p_verified?: boolean
          p_workspace_id: string
        }
        Returns: Json
      }
      payment_save_payout_schedule: {
        Args: {
          p_active?: boolean
          p_cadence?: string
          p_day_of_month?: number | null
          p_destination_id?: string | null
          p_max_attempts?: number
          p_platform_minimum_minor?: number
          p_provider_minimum_minor?: number
          p_request_id: string
          p_requires_admin_approval?: boolean
          p_weekday?: number | null
          p_withdrawal_fee_bps?: number
          p_withdrawal_fee_flat_minor?: number
          p_workspace_id: string
        }
        Returns: Json
      }
      payment_save_provider_account: {
        Args: {
          p_currency?: string
          p_provider: string
          p_request_id: string
          p_subaccount_code: string
          p_workspace_id: string
        }
        Returns: Json
      }
      payment_set_payout_state: {
        Args: {
          p_payout_id: string
          p_provider_reference?: string | null
          p_reason?: string
          p_request_id: string
          p_status: string
        }
        Returns: Json
      }
      payment_save_quote: {
        Args: {
          p_base_minor: number
          p_buyer_id: string
          p_commission_bps: number
          p_commission_flat_minor: number
          p_commission_minor: number
          p_creator_net_minor: number
          p_currency: string
          p_customer_fee_minor: number
          p_disclosures: string[]
          p_expires_at: string
          p_holding_days: number
          p_processing_fee_bps: number
          p_processing_fee_mode: string
          p_processing_residual_minor?: number
          p_processor_fee_minor: number
          p_product_id: string
          p_provider: string
          p_quote_key: string
          p_refund_policy_kind: string
          p_refund_policy_summary: string
          p_request_id: string
          p_settlement_method: string
          p_total_minor: number
          p_workspace_id: string
        }
        Returns: Json
      }
      payment_save_reconciliation: {
        Args: {
          p_balanced: boolean
          p_currency: string
          p_ledger_minor: number
          p_ledger_records: number
          p_matched: number
          p_processor_minor: number
          p_processor_records: number
          p_provider: string
          p_request_id: string
          p_variances: Json
          p_window_from: string
          p_window_to: string
        }
        Returns: Json
      }
      payment_save_settlement_config: {
        Args: {
          p_commission_bps: number
          p_commission_flat_minor?: number
          p_holding_days?: number
          p_instalments?: string
          p_plan_code?: string
          p_processing_fee_bps?: number
          p_processing_fee_cap_minor?: number | null
          p_processing_fee_mode?: string
          p_product_id?: string | null
          p_refund_policy_kind?: string
          p_refund_policy_summary?: string
          p_request_id: string
          p_settlement_method?: string
          p_withdrawal_fee_bearer?: string
          p_workspace_id: string
        }
        Returns: Json
      }
      payment_set_dispute_state: {
        Args: {
          p_actor?: string | null
          p_dispute_id: string
          p_note?: string
          p_request_id: string
          p_state: string
        }
        Returns: Json
      }
      payment_set_provider_account_status: {
        Args: {
          p_detail?: string
          p_provider_account_id: string
          p_request_id: string
          p_resolved_account_name?: string | null
          p_status: string
        }
        Returns: Json
      }
      payment_set_refund_state: {
        Args: {
          p_actor?: string | null
          p_note?: string
          p_provider_reference?: string | null
          p_refund_id: string
          p_request_id: string
          p_state: string
        }
        Returns: Json
      }
      send_direct_message: {
        Args: {
          p_body: string
          p_conversation_id: string
          p_request_id: string
        }
        Returns: Json
      }
      start_direct_conversation: {
        Args: { p_participant_id: string; p_request_id: string }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
