export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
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
  public: {
    Tables: {
      activity_events: {
        Row: {
          actor: string | null
          artifact: Json | null
          campaign_id: string | null
          created_at: string
          id: string
          kind: string
          recipients: Json
          text: string | null
          workspace_id: string
        }
        Insert: {
          actor?: string | null
          artifact?: Json | null
          campaign_id?: string | null
          created_at?: string
          id?: string
          kind?: string
          recipients?: Json
          text?: string | null
          workspace_id: string
        }
        Update: {
          actor?: string | null
          artifact?: Json | null
          campaign_id?: string | null
          created_at?: string
          id?: string
          kind?: string
          recipients?: Json
          text?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "activity_events_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_skills: {
        Row: {
          agent_id: string
          created_at: string
          skill_id: string
          workspace_id: string
        }
        Insert: {
          agent_id: string
          created_at?: string
          skill_id: string
          workspace_id: string
        }
        Update: {
          agent_id?: string
          created_at?: string
          skill_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_skills_workspace_id_agent_id_fkey"
            columns: ["workspace_id", "agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "agent_skills_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_tools: {
        Row: {
          agent_id: string
          created_at: string
          description: string | null
          id: string
          name: string
          risk: string | null
          server: string | null
          workspace_id: string
        }
        Insert: {
          agent_id: string
          created_at?: string
          description?: string | null
          id?: string
          name: string
          risk?: string | null
          server?: string | null
          workspace_id: string
        }
        Update: {
          agent_id?: string
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          risk?: string | null
          server?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_tools_workspace_id_agent_id_fkey"
            columns: ["workspace_id", "agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "agent_tools_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      agents: {
        Row: {
          budget_per_day: number
          color: string | null
          created_at: string
          effort: string | null
          id: string
          kind: string | null
          model: string | null
          name: string
          needs_approval: Json
          provider: string | null
          role: string | null
          runtime: string | null
          tagline: string | null
          updated_at: string
          workspace_id: string
        }
        Insert: {
          budget_per_day?: number
          color?: string | null
          created_at?: string
          effort?: string | null
          id: string
          kind?: string | null
          model?: string | null
          name: string
          needs_approval?: Json
          provider?: string | null
          role?: string | null
          runtime?: string | null
          tagline?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          budget_per_day?: number
          color?: string | null
          created_at?: string
          effort?: string | null
          id?: string
          kind?: string | null
          model?: string | null
          name?: string
          needs_approval?: Json
          provider?: string | null
          role?: string | null
          runtime?: string | null
          tagline?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agents_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      connections: {
        Row: {
          auth_method: string
          avatar_url: string | null
          capabilities: string[]
          connected_by: string | null
          created_at: string
          display_name: string | null
          expires_at: string | null
          external_account_id: string
          granted_by_account_id: string | null
          handle: string | null
          id: string
          kind: string
          last_checked_at: string | null
          meta: Json
          provider: string
          revoked_at: string | null
          scopes: string[]
          status: string
          status_reason: string | null
          updated_at: string
          workspace_id: string
        }
        Insert: {
          auth_method?: string
          avatar_url?: string | null
          capabilities?: string[]
          connected_by?: string | null
          created_at?: string
          display_name?: string | null
          expires_at?: string | null
          external_account_id: string
          granted_by_account_id?: string | null
          handle?: string | null
          id?: string
          kind?: string
          last_checked_at?: string | null
          meta?: Json
          provider: string
          revoked_at?: string | null
          scopes?: string[]
          status?: string
          status_reason?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          auth_method?: string
          avatar_url?: string | null
          capabilities?: string[]
          connected_by?: string | null
          created_at?: string
          display_name?: string | null
          expires_at?: string | null
          external_account_id?: string
          granted_by_account_id?: string | null
          handle?: string | null
          id?: string
          kind?: string
          last_checked_at?: string | null
          meta?: Json
          provider?: string
          revoked_at?: string | null
          scopes?: string[]
          status?: string
          status_reason?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "connections_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      /** Posting calendar: one row per item synced to the workspace's "Revenues Rocket" Google calendar. Members read; the worker writes. */
      calendar_events: {
        Row: {
          calendar_id: string
          connection_id: string | null
          created_at: string
          event_id: string
          id: string
          part: number
          signature: string
          source: string
          source_id: string
          start_at: string
          synced_at: string
          workspace_id: string
        }
        Insert: {
          calendar_id: string
          connection_id?: string | null
          created_at?: string
          event_id: string
          id?: string
          part?: number
          signature: string
          source: string
          source_id: string
          start_at: string
          synced_at?: string
          workspace_id: string
        }
        Update: {
          calendar_id?: string
          connection_id?: string | null
          created_at?: string
          event_id?: string
          id?: string
          part?: number
          signature?: string
          source?: string
          source_id?: string
          start_at?: string
          synced_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      /** Service role only (RLS on, no policy). Tokens are pgcrypto-encrypted. */
      connection_secrets: {
        Row: {
          access_token_enc: string
          connection_id: string
          key_version: number
          refresh_token_enc: string | null
          updated_at: string
          workspace_id: string
        }
        Insert: {
          access_token_enc: string
          connection_id: string
          key_version?: number
          refresh_token_enc?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          access_token_enc?: string
          connection_id?: string
          key_version?: number
          refresh_token_enc?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      /** Service role only: a workspace's own app keys / pasted Page token, encrypted. */
      connection_credentials: {
        Row: {
          created_at: string
          id: string
          key_version: number
          kind: string
          payload_enc: string
          provider: string
          saved_by: string | null
          saved_by_name: string | null
          updated_at: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          key_version?: number
          kind: string
          payload_enc: string
          provider: string
          saved_by?: string | null
          saved_by_name?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          key_version?: number
          kind?: string
          payload_enc?: string
          provider?: string
          saved_by?: string | null
          saved_by_name?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      /** Service role only: OAuth state (CSRF) + PKCE verifier, 10 minutes. */
      oauth_states: {
        Row: {
          capabilities: string[]
          code_verifier: string | null
          created_at: string
          expires_at: string
          provider: string
          /** Where the OAuth round trip lands: 'connections' (default) or 'onboarding'. */
          return_to: string
          state: string
          user_id: string
          workspace_id: string
        }
        Insert: {
          capabilities?: string[]
          code_verifier?: string | null
          created_at?: string
          expires_at?: string
          provider: string
          return_to?: string
          state: string
          user_id: string
          workspace_id: string
        }
        Update: {
          capabilities?: string[]
          code_verifier?: string | null
          created_at?: string
          expires_at?: string
          provider?: string
          return_to?: string
          state?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: []
      }
      campaign_channels: {
        Row: {
          cadence: string | null
          campaign_id: string
          category: string
          created_at: string
          handle: string | null
          id: string
          jobs: Json
          kind: string
          name: string
          next: string | null
          role: string | null
          server: string | null
          share: number
          status: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          cadence?: string | null
          campaign_id: string
          category?: string
          created_at?: string
          handle?: string | null
          id?: string
          jobs?: Json
          kind: string
          name: string
          next?: string | null
          role?: string | null
          server?: string | null
          share?: number
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          cadence?: string | null
          campaign_id?: string
          category?: string
          created_at?: string
          handle?: string | null
          id?: string
          jobs?: Json
          kind?: string
          name?: string
          next?: string | null
          role?: string | null
          server?: string | null
          share?: number
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_channels_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_channels_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      campaigns: {
        Row: {
          budget_per_day: number
          created_at: string
          end_date: string | null
          goal: string | null
          id: string
          metrics: Json
          name: string
          phase: string
          plan: Json
          reply_mode: string
          start_date: string | null
          status: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          budget_per_day?: number
          created_at?: string
          end_date?: string | null
          goal?: string | null
          id?: string
          metrics?: Json
          name: string
          phase?: string
          plan?: Json
          reply_mode?: string
          start_date?: string | null
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          budget_per_day?: number
          created_at?: string
          end_date?: string | null
          goal?: string | null
          id?: string
          metrics?: Json
          name?: string
          phase?: string
          plan?: Json
          reply_mode?: string
          start_date?: string | null
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaigns_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_participants: {
        Row: {
          agent_id: string
          chat_id: string
          joined_at: string
          workspace_id: string
        }
        Insert: {
          agent_id: string
          chat_id: string
          joined_at?: string
          workspace_id: string
        }
        Update: {
          agent_id?: string
          chat_id?: string
          joined_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_participants_chat_id_fkey"
            columns: ["chat_id"]
            isOneToOne: false
            referencedRelation: "chats"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_participants_workspace_id_agent_id_fkey"
            columns: ["workspace_id", "agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "chat_participants_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      chats: {
        Row: {
          campaign_id: string | null
          created_at: string
          id: string
          is_campaign: boolean
          preview: string | null
          title: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          campaign_id?: string | null
          created_at?: string
          id?: string
          is_campaign?: boolean
          preview?: string | null
          title: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          campaign_id?: string | null
          created_at?: string
          id?: string
          is_campaign?: boolean
          preview?: string | null
          title?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chats_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chats_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      content_items: {
        Row: {
          author: string | null
          body: string | null
          campaign_id: string
          channel_id: string | null
          created_at: string
          error: string | null
          external_id: string | null
          id: string
          kind: string
          meta: Json
          permalink: string | null
          published_at: string | null
          scheduled_at: string | null
          status: string
          title: string | null
          updated_at: string
          workspace_id: string
        }
        Insert: {
          author?: string | null
          body?: string | null
          campaign_id: string
          channel_id?: string | null
          created_at?: string
          error?: string | null
          external_id?: string | null
          id?: string
          kind?: string
          meta?: Json
          permalink?: string | null
          published_at?: string | null
          scheduled_at?: string | null
          status?: string
          title?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          author?: string | null
          body?: string | null
          campaign_id?: string
          channel_id?: string | null
          created_at?: string
          error?: string | null
          external_id?: string | null
          id?: string
          kind?: string
          meta?: Json
          permalink?: string | null
          published_at?: string | null
          scheduled_at?: string | null
          status?: string
          title?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "content_items_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_items_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "campaign_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_items_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      brain_changes: {
        Row: {
          applied_at: string | null
          attempts: number
          context: Json
          created_at: string
          decided_at: string | null
          decided_by: string | null
          error: string | null
          id: string
          kind: string
          plan: Json | null
          planned_at: string | null
          reply_due: boolean
          request: string
          requested_by: string
          status: string
          summary: string | null
          workspace_id: string
        }
        Insert: {
          reply_due?: boolean
          applied_at?: string | null
          attempts?: number
          context?: Json
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          error?: string | null
          id?: string
          kind?: string
          plan?: Json | null
          planned_at?: string | null
          request: string
          requested_by?: string
          status?: string
          summary?: string | null
          workspace_id: string
        }
        Update: {
          reply_due?: boolean
          applied_at?: string | null
          attempts?: number
          context?: Json
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          error?: string | null
          id?: string
          kind?: string
          plan?: Json | null
          planned_at?: string | null
          request?: string
          requested_by?: string
          status?: string
          summary?: string | null
          workspace_id?: string
        }
        Relationships: []
      }
      brain_chunks: {
        Row: {
          content: string
          heading: string
          id: string
          item_id: string
          ord: number
          search: string | null
          tokens: number
          workspace_id: string
        }
        Insert: {
          content: string
          heading?: string
          id?: string
          item_id: string
          ord: number
          search?: string | null
          tokens: number
          workspace_id: string
        }
        Update: {
          content?: string
          heading?: string
          id?: string
          item_id?: string
          ord?: number
          search?: string | null
          tokens?: number
          workspace_id?: string
        }
        Relationships: []
      }
      brain_items: {
        Row: {
          agent_id: string | null
          applies_to: string[]
          asks: string[]
          body: string
          category_id: string | null
          created_at: string
          created_by: string | null
          id: string
          kind: string
          last_used_at: string | null
          source: string
          source_ref: string | null
          status: string
          tags: string[]
          title: string
          updated_at: string
          use_count: number
          version: number
          website_lineage_id: string | null
          workspace_id: string
        }
        Insert: {
          agent_id?: string | null
          applies_to?: string[]
          asks?: string[]
          body: string
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          kind: string
          last_used_at?: string | null
          source?: string
          source_ref?: string | null
          status?: string
          tags?: string[]
          title: string
          updated_at?: string
          use_count?: number
          version?: number
          website_lineage_id?: string | null
          workspace_id: string
        }
        Update: {
          agent_id?: string | null
          applies_to?: string[]
          asks?: string[]
          body?: string
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          last_used_at?: string | null
          source?: string
          source_ref?: string | null
          status?: string
          tags?: string[]
          title?: string
          updated_at?: string
          use_count?: number
          version?: number
          website_lineage_id?: string | null
          workspace_id?: string
        }
        Relationships: []
      }
      brain_messages: {
        Row: { change_id: string; created_at: string; id: string; role: string; text: string; workspace_id: string }
        Insert: { change_id: string; created_at?: string; id?: string; role: string; text: string; workspace_id: string }
        Update: { change_id?: string; created_at?: string; id?: string; role?: string; text?: string; workspace_id?: string }
        Relationships: []
      }
      brain_revisions: {
        Row: {
          applies_to: string[]
          body: string
          change_id: string | null
          created_at: string
          created_by: string | null
          id: string
          item_id: string
          status: string
          tags: string[]
          title: string
          version: number
          workspace_id: string
        }
        Insert: {
          applies_to?: string[]
          body: string
          change_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          item_id: string
          status: string
          tags?: string[]
          title: string
          version: number
          workspace_id: string
        }
        Update: {
          applies_to?: string[]
          body?: string
          change_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          item_id?: string
          status?: string
          tags?: string[]
          title?: string
          version?: number
          workspace_id?: string
        }
        Relationships: []
      }
      chat_widgets: {
        Row: {
          accent: string
          agent_id: string | null
          allowed_origins: string[]
          allowed_patterns: string[]
          avatar_url: string | null
          created_at: string
          daily_cost_cap_usd: number | null
          enabled: boolean
          greeting: string
          id: string
          launcher_icon: string
          launcher_label: string
          name: string
          reactions_enabled: boolean
          chat_links: Json | null
          panel_style: Json | null
          greeting_rules: Json
          greeting_seconds: number
          suggested_questions: string[]
          updated_at: string
          workspace_id: string
        }
        Insert: {
          accent?: string
          agent_id?: string | null
          allowed_origins?: string[]
          allowed_patterns?: string[]
          avatar_url?: string | null
          created_at?: string
          daily_cost_cap_usd?: number | null
          enabled?: boolean
          greeting?: string
          id?: string
          launcher_icon?: string
          launcher_label?: string
          name?: string
          reactions_enabled?: boolean
          chat_links?: Json | null
          panel_style?: Json | null
          greeting_rules?: Json
          greeting_seconds?: number
          suggested_questions?: string[]
          updated_at?: string
          workspace_id: string
        }
        Update: {
          accent?: string
          agent_id?: string | null
          allowed_origins?: string[]
          allowed_patterns?: string[]
          avatar_url?: string | null
          created_at?: string
          daily_cost_cap_usd?: number | null
          enabled?: boolean
          greeting?: string
          id?: string
          launcher_icon?: string
          launcher_label?: string
          name?: string
          reactions_enabled?: boolean
          chat_links?: Json | null
          panel_style?: Json | null
          greeting_rules?: Json
          greeting_seconds?: number
          suggested_questions?: string[]
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      widget_install_observations: {
        Row: {
          widget_id: string
          workspace_id: string
          origin: string
          seen_at: string
        }
        Insert: Database["public"]["Tables"]["widget_install_observations"]["Row"]
        Update: Partial<Database["public"]["Tables"]["widget_install_observations"]["Row"]>
        Relationships: [{
          foreignKeyName: "widget_install_observations_widget_id_fkey"
          columns: ["widget_id"]
          isOneToOne: false
          referencedRelation: "chat_widgets"
          referencedColumns: ["id"]
        }]
      }
      widget_conversations: {
        Row: {
          agent_id: string | null
          agent_name: string | null
          created_at: string
          id: string
          last_message_at: string
          needs_person_at: string | null
          page_url: string | null
          seen_at: string | null
          session_info: Json | null
          seen_by: string | null
          spam_at: string | null
          spam_by: string | null
          taken_over_at: string | null
          taken_over_by: string | null
          status: string
          unanswered_at: string | null
          unanswered_count: number
          visitor_email: string | null
          visitor_id: string
          visitor_name: string | null
          widget_id: string
          workspace_id: string
        }
        Insert: {
          agent_id?: string | null
          agent_name?: string | null
          created_at?: string
          id?: string
          last_message_at?: string
          needs_person_at?: string | null
          page_url?: string | null
          seen_at?: string | null
          session_info?: Json | null
          seen_by?: string | null
          spam_at?: string | null
          spam_by?: string | null
          taken_over_at?: string | null
          taken_over_by?: string | null
          status?: string
          unanswered_at?: string | null
          unanswered_count?: number
          visitor_email?: string | null
          visitor_id: string
          visitor_name?: string | null
          widget_id: string
          workspace_id: string
        }
        Update: {
          agent_id?: string | null
          agent_name?: string | null
          created_at?: string
          id?: string
          last_message_at?: string
          needs_person_at?: string | null
          page_url?: string | null
          seen_at?: string | null
          session_info?: Json | null
          seen_by?: string | null
          spam_at?: string | null
          spam_by?: string | null
          taken_over_at?: string | null
          taken_over_by?: string | null
          status?: string
          unanswered_at?: string | null
          unanswered_count?: number
          visitor_email?: string | null
          visitor_id?: string
          visitor_name?: string | null
          widget_id?: string
          workspace_id?: string
        }
        Relationships: []
      }
      widget_messages: {
        Row: {
          body: string
          check_failures: Json
          cited_ids: string[]
          confidence: number | null
          conversation_id: string
          created_at: string
          handed_off: boolean
          id: string
          note: string | null
          reply_to_visitor_id: string | null
          sender: string
          sources: Json
          status: string
          workspace_id: string
        }
        Insert: {
          body: string
          check_failures?: Json
          cited_ids?: string[]
          confidence?: number | null
          conversation_id: string
          created_at?: string
          handed_off?: boolean
          id?: string
          note?: string | null
          reply_to_visitor_id?: string | null
          sender: string
          sources?: Json
          status?: string
          workspace_id: string
        }
        Update: {
          body?: string
          check_failures?: Json
          cited_ids?: string[]
          confidence?: number | null
          conversation_id?: string
          created_at?: string
          handed_off?: boolean
          id?: string
          note?: string | null
          reply_to_visitor_id?: string | null
          sender?: string
          sources?: Json
          status?: string
          workspace_id?: string
        }
        Relationships: []
      }
      widget_message_reactions: {
        Row: { message_id: string; actor: string; reaction: string }
        Insert: Database["public"]["Tables"]["widget_message_reactions"]["Row"]
        Update: Partial<Database["public"]["Tables"]["widget_message_reactions"]["Row"]>
        Relationships: [{
          foreignKeyName: "widget_message_reactions_message_id_fkey"
          columns: ["message_id"]
          isOneToOne: false
          referencedRelation: "widget_messages"
          referencedColumns: ["id"]
        }]
      }
      widget_operator_notes: {
        Row: { id: string; conversation_id: string; author_id: string | null; body: string; created_at: string }
        Insert: { id: string; conversation_id: string; author_id?: string | null; body: string; created_at?: string }
        Update: Partial<Database["public"]["Tables"]["widget_operator_notes"]["Insert"]>
        Relationships: [{
          foreignKeyName: "widget_operator_notes_conversation_id_fkey"
          columns: ["conversation_id"]
          isOneToOne: false
          referencedRelation: "widget_conversations"
          referencedColumns: ["id"]
        }]
      }
      website_agent_lessons: {
        Row: {
          id: string
          workspace_id: string
          agent_id: string
          widget_id: string
          conversation_id: string
          author_id: string | null
          author_name: string
          title: string
          body: string
          state: "proposed" | "applied" | "dismissed"
          revision: string
          created_at: string
          reviewed_at: string | null
          reviewed_by: string | null
          expected_live_version_id: string | null
          expected_draft_revision: string | null
          applied_version_id: string | null
          applied_draft_revision: string | null
          brain_item_id: string | null
        }
        Insert: Pick<Database["public"]["Tables"]["website_agent_lessons"]["Row"],
          "id" | "workspace_id" | "agent_id" | "widget_id" | "conversation_id" | "author_name" | "title" | "body"
        > & Partial<Database["public"]["Tables"]["website_agent_lessons"]["Row"]>
        Update: Partial<Database["public"]["Tables"]["website_agent_lessons"]["Row"]>
        Relationships: []
      }
      website_agent_tests: {
        Row: {
          id: string
          workspace_id: string
          agent_id: string
          question: string
          expectation: string
          created_by: string | null
          created_at: string
          knowledge_id: string | null
          generated_hash: string | null
          knowledge_review: string | null
          knowledge_version: string | null
          seed_key: string | null
          chain: Json | null
          tags: string[]
        }
        Insert: Pick<Database["public"]["Tables"]["website_agent_tests"]["Row"], "workspace_id" | "agent_id" | "question" | "expectation">
          & Partial<Database["public"]["Tables"]["website_agent_tests"]["Row"]>
        Update: Partial<Database["public"]["Tables"]["website_agent_tests"]["Row"]>
        Relationships: []
      }
      website_agent_test_runs: {
        Row: {
          id: string
          workspace_id: string
          agent_id: string
          target: "draft" | "live"
          version_id: string
          version_number: number
          revision: string
          cases: Json
          started_by: string | null
          started_at: string
          finished_at: string | null
          outcome: "done" | "stopped" | "unavailable" | null
        }
        Insert: Pick<Database["public"]["Tables"]["website_agent_test_runs"]["Row"],
          "workspace_id" | "agent_id" | "target" | "version_id" | "version_number" | "revision" | "cases"
        > & Partial<Database["public"]["Tables"]["website_agent_test_runs"]["Row"]>
        Update: Partial<Database["public"]["Tables"]["website_agent_test_runs"]["Row"]>
        Relationships: []
      }
      website_agent_test_results: {
        Row: {
          run_id: string
          test_key: string
          workspace_id: string
          agent_id: string
          status: "pass" | "fail" | "error"
          answer: string | null
          reason: string
          details: Json
          created_at: string
        }
        Insert: Pick<Database["public"]["Tables"]["website_agent_test_results"]["Row"],
          "run_id" | "test_key" | "workspace_id" | "agent_id" | "status" | "reason"
        > & Partial<Database["public"]["Tables"]["website_agent_test_results"]["Row"]>
        Update: Partial<Database["public"]["Tables"]["website_agent_test_results"]["Row"]>
        Relationships: []
      }
      website_agent_uploads: {
        Row: {
          id: string
          workspace_id: string
          agent_id: string
          file_name: string
          size_bytes: number
          mime: string
          file_kind: "md" | "txt" | "pdf" | "docx"
          storage_path: string
          status: "queued" | "reading" | "converting" | "ready" | "failed" | "accepted" | "discarded"
          error: string | null
          preview: Json
          warnings: Json
          converter: "model" | "fallback" | "mixed" | null
          items_created: number
          accepted_version_id: string | null
          created_by: string | null
          created_by_name: string | null
          created_at: string
          updated_at: string
        }
        Insert: Pick<Database["public"]["Tables"]["website_agent_uploads"]["Row"],
          "workspace_id" | "agent_id" | "file_name" | "size_bytes" | "file_kind" | "storage_path"
        > & Partial<Database["public"]["Tables"]["website_agent_uploads"]["Row"]>
        Update: Partial<Database["public"]["Tables"]["website_agent_uploads"]["Row"]>
        Relationships: []
      }
      widget_rate_limits: {
        Row: {
          action: string
          bucket_key: string
          expires_at: string
          hits: number
          scope: string
          widget_id: string
        }
        Insert: Database["public"]["Tables"]["widget_rate_limits"]["Row"]
        Update: Partial<Database["public"]["Tables"]["widget_rate_limits"]["Row"]>
        Relationships: []
      }
      widget_usage_daily: {
        Row: {
          cost_usd: number
          created_at: string
          day: string
          id: string
          messages: number
          tokens_in: number
          tokens_out: number
          updated_at: string
          widget_id: string
          workspace_id: string
        }
        Insert: {
          cost_usd?: number
          created_at?: string
          day: string
          id?: string
          messages?: number
          tokens_in?: number
          tokens_out?: number
          updated_at?: string
          widget_id: string
          workspace_id: string
        }
        Update: {
          cost_usd?: number
          created_at?: string
          day?: string
          id?: string
          messages?: number
          tokens_in?: number
          tokens_out?: number
          updated_at?: string
          widget_id?: string
          workspace_id?: string
        }
        Relationships: []
      }
      files: {
        Row: {
          campaign_id: string | null
          chat_id: string | null
          created_at: string
          created_by: string | null
          id: string
          kind: string | null
          mime_type: string | null
          name: string
          path: string
          size: number | null
          task_id: string | null
          workspace_id: string
        }
        Insert: {
          campaign_id?: string | null
          chat_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string | null
          mime_type?: string | null
          name: string
          path: string
          size?: number | null
          task_id?: string | null
          workspace_id: string
        }
        Update: {
          campaign_id?: string | null
          chat_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string | null
          mime_type?: string | null
          name?: string
          path?: string
          size?: number | null
          task_id?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "files_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "files_chat_id_fkey"
            columns: ["chat_id"]
            isOneToOne: false
            referencedRelation: "chats"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "files_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      inbox_items: {
        Row: {
          agent_id: string | null
          campaign_id: string | null
          created_at: string
          detail: string | null
          due: string | null
          id: string
          kind: string
          options: Json
          payload: Json
          resolved_at: string | null
          status: string
          task_id: string | null
          title: string
          urgency: string
          workspace_id: string
        }
        Insert: {
          agent_id?: string | null
          campaign_id?: string | null
          created_at?: string
          detail?: string | null
          due?: string | null
          id?: string
          kind: string
          options?: Json
          payload?: Json
          resolved_at?: string | null
          status?: string
          task_id?: string | null
          title: string
          urgency?: string
          workspace_id: string
        }
        Update: {
          agent_id?: string | null
          campaign_id?: string | null
          created_at?: string
          detail?: string | null
          due?: string | null
          id?: string
          kind?: string
          options?: Json
          payload?: Json
          resolved_at?: string | null
          status?: string
          task_id?: string | null
          title?: string
          urgency?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inbox_items_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inbox_items_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inbox_items_workspace_id_agent_id_fkey"
            columns: ["workspace_id", "agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "inbox_items_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      knowledge_categories: {
        Row: {
          agent_id: string
          created_at: string
          id: string
          name: string
          position: number
          workspace_id: string
        }
        Insert: {
          agent_id: string
          created_at?: string
          id?: string
          name: string
          position?: number
          workspace_id: string
        }
        Update: {
          agent_id?: string
          created_at?: string
          id?: string
          name?: string
          position?: number
          workspace_id?: string
        }
        Relationships: []
      }
      leads: {
        Row: {
          agent_id: string | null
          campaign_id: string | null
          channel_id: string | null
          conversation_id: string | null
          consent_at: string | null
          content_item_id: string | null
          closer_note: string | null
          created_at: string
          email: string | null
          id: string
          last_inbound_at: string | null
          name: string | null
          persona: string | null
          psid: string | null
          score: number
          source: string | null
          stage: string
          tags: string[]
          step: number
          widget_id: string | null
          utm: Json
          workspace_id: string
        }
        Insert: {
          agent_id?: string | null
          campaign_id?: string | null
          channel_id?: string | null
          conversation_id?: string | null
          consent_at?: string | null
          content_item_id?: string | null
          closer_note?: string | null
          created_at?: string
          email?: string | null
          id?: string
          last_inbound_at?: string | null
          name?: string | null
          persona?: string | null
          psid?: string | null
          score?: number
          source?: string | null
          stage?: string
          tags?: string[]
          step?: number
          widget_id?: string | null
          utm?: Json
          workspace_id: string
        }
        Update: {
          agent_id?: string | null
          campaign_id?: string | null
          channel_id?: string | null
          conversation_id?: string | null
          consent_at?: string | null
          content_item_id?: string | null
          closer_note?: string | null
          created_at?: string
          email?: string | null
          id?: string
          last_inbound_at?: string | null
          name?: string | null
          persona?: string | null
          psid?: string | null
          score?: number
          source?: string | null
          stage?: string
          tags?: string[]
          step?: number
          widget_id?: string | null
          utm?: Json
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "leads_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "campaign_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_content_item_id_fkey"
            columns: ["content_item_id"]
            isOneToOne: false
            referencedRelation: "content_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      members: {
        Row: {
          created_at: string
          id: string
          role: string
          user_id: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role?: string
          user_id: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "members_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      mcp_calls: {
        Row: {
          agent_id: string | null
          created_at: string
          duration_ms: number | null
          error: string | null
          id: string
          request: Json
          response: Json | null
          status: string
          token_id: string | null
          tool: string
          workspace_id: string
        }
        Insert: {
          agent_id?: string | null
          created_at?: string
          duration_ms?: number | null
          error?: string | null
          id?: string
          request?: Json
          response?: Json | null
          status?: string
          token_id?: string | null
          tool: string
          workspace_id: string
        }
        Update: {
          agent_id?: string | null
          created_at?: string
          duration_ms?: number | null
          error?: string | null
          id?: string
          request?: Json
          response?: Json | null
          status?: string
          token_id?: string | null
          tool?: string
          workspace_id?: string
        }
        Relationships: []
      }
      mcp_oauth_grants: {
        Row: {
          client_id: string
          refresh_expires_at: string
          resource: string
          token_id: string
          user_id: string
        }
        Insert: {
          client_id: string
          refresh_expires_at?: string
          resource: string
          token_id: string
          user_id: string
        }
        Update: {
          client_id?: string
          refresh_expires_at?: string
          resource?: string
          token_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mcp_oauth_grants_token_id_fkey"
            columns: ["token_id"]
            isOneToOne: true
            referencedRelation: "mcp_tokens"
            referencedColumns: ["id"]
          },
        ]
      }
      mcp_tokens: {
        Row: {
          agent_id: string | null
          created_at: string
          created_by: string | null
          expires_at: string | null
          id: string
          is_oauth: boolean
          last_used_at: string | null
          name: string
          revoked_at: string | null
          token_hash: string
          token_hint: string
          workspace_id: string
        }
        Insert: {
          agent_id?: string | null
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          is_oauth?: boolean
          last_used_at?: string | null
          name?: string
          revoked_at?: string | null
          token_hash: string
          token_hint?: string
          workspace_id: string
        }
        Update: {
          agent_id?: string | null
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          is_oauth?: boolean
          last_used_at?: string | null
          name?: string
          revoked_at?: string | null
          token_hash?: string
          token_hint?: string
          workspace_id?: string
        }
        Relationships: []
      }
      messages: {
        Row: {
          attachments: Json
          body: string | null
          chat_id: string | null
          context: Json | null
          created_at: string
          deleted_at: string | null
          id: string
          kind: string
          reactions: Json
          reasoning: string | null
          reasoning_ms: number | null
          reply_to: string | null
          sender: string
          task_id: string | null
          workspace_id: string
        }
        Insert: {
          attachments?: Json
          body?: string | null
          chat_id?: string | null
          context?: Json | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          kind?: string
          reactions?: Json
          reasoning?: string | null
          reasoning_ms?: number | null
          reply_to?: string | null
          sender: string
          task_id?: string | null
          workspace_id: string
        }
        Update: {
          attachments?: Json
          body?: string | null
          chat_id?: string | null
          context?: Json | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          kind?: string
          reactions?: Json
          reasoning?: string | null
          reasoning_ms?: number | null
          reply_to?: string | null
          sender?: string
          task_id?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_chat_id_fkey"
            columns: ["chat_id"]
            isOneToOne: false
            referencedRelation: "chats"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_reply_to_fkey"
            columns: ["reply_to"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      metrics_daily: {
        Row: {
          campaign_id: string
          channel_id: string | null
          created_at: string
          day: string
          engagement: number
          id: string
          meta: Json
          reach: number
          signups: number
          spend: number
          workspace_id: string
        }
        Insert: {
          campaign_id: string
          channel_id?: string | null
          created_at?: string
          day: string
          engagement?: number
          id?: string
          meta?: Json
          reach?: number
          signups?: number
          spend?: number
          workspace_id: string
        }
        Update: {
          campaign_id?: string
          channel_id?: string | null
          created_at?: string
          day?: string
          engagement?: number
          id?: string
          meta?: Json
          reach?: number
          signups?: number
          spend?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "metrics_daily_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "metrics_daily_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "campaign_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "metrics_daily_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      schedules: {
        Row: {
          campaign_id: string
          created_at: string
          created_by: string
          enabled: boolean
          every_minutes: number
          id: string
          last_run_at: string | null
          name: string
          next_run_at: string
          runs: number
          steps: Json
          workspace_id: string
        }
        Insert: {
          campaign_id: string
          created_at?: string
          created_by?: string
          enabled?: boolean
          every_minutes: number
          id?: string
          last_run_at?: string | null
          name: string
          next_run_at: string
          runs?: number
          steps: Json
          workspace_id: string
        }
        Update: {
          campaign_id?: string
          created_at?: string
          created_by?: string
          enabled?: boolean
          every_minutes?: number
          id?: string
          last_run_at?: string | null
          name?: string
          next_run_at?: string
          runs?: number
          steps?: Json
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "schedules_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedules_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      task_runs: {
        Row: {
          agent_id: string | null
          created_at: string
          error: string | null
          finished_at: string | null
          id: string
          revision: number
          started_at: string | null
          state: string
          task_id: string
          workspace_id: string
        }
        Insert: {
          agent_id?: string | null
          created_at?: string
          error?: string | null
          finished_at?: string | null
          id?: string
          revision?: number
          started_at?: string | null
          state?: string
          task_id: string
          workspace_id: string
        }
        Update: {
          agent_id?: string | null
          created_at?: string
          error?: string | null
          finished_at?: string | null
          id?: string
          revision?: number
          started_at?: string | null
          state?: string
          task_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_runs_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_runs_workspace_id_agent_id_fkey"
            columns: ["workspace_id", "agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "task_runs_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      tasks: {
        Row: {
          agent_id: string
          campaign_id: string
          code: string
          created_at: string
          depends_on: Json
          id: string
          meta: Json
          output: string | null
          revision_count: number
          state: string
          title: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          agent_id: string
          campaign_id: string
          code: string
          created_at?: string
          depends_on?: Json
          id?: string
          meta?: Json
          output?: string | null
          revision_count?: number
          state?: string
          title: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          agent_id?: string
          campaign_id?: string
          code?: string
          created_at?: string
          depends_on?: Json
          id?: string
          meta?: Json
          output?: string | null
          revision_count?: number
          state?: string
          title?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_workspace_id_agent_id_fkey"
            columns: ["workspace_id", "agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "tasks_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      website_context_checkpoints: {
        Row: {
          scope_key: string
          generation: string
          workspace_id: string
          agent_id: string
          widget_id: string
          surface: string
          conversation_id: string | null
          run_id: string | null
          author_id: string | null
          version_id: string
          revision: string
          payload: Json
        }
        Insert: Omit<Database["public"]["Tables"]["website_context_checkpoints"]["Row"], "generation">
        Update: Partial<Database["public"]["Tables"]["website_context_checkpoints"]["Insert"]>
        Relationships: []
      }
      website_agent_qa_runs: {
        Row: {
          id: string
          workspace_id: string
          agent_id: string
          version_id: string
          version_number: number
          revision: string
          target: string
          author_id: string
          turns: Json
          checks: string[]
          pending_id: string | null
          pending_lease: string | null
          pending_until: string | null
          saved_at: string | null
          updated_at: string
        }
        Insert: never
        Update: never
        Relationships: []
      }
      website_agent_qa_run_provenance: {
        Row: {
          run_id: string
          workspace_id: string
          agent_id: string
          widget_id: string
          version_id: string
          revision: string
          target: string
          suite: string
          case_id: string | null
          scenario_id: string | null
          created_at: string
        }
        Insert: never
        Update: never
        Relationships: []
      }
      website_agent_versions: {
        Row: {
          agent_id: string
          created_at: string
          id: string
          number: number
          publish_reason: string | null
          published_at: string | null
          published_by: string | null
          revision: string
          snapshot: Json
          source: string
          state: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          agent_id: string
          created_at?: string
          id?: string
          number: number
          publish_reason?: string | null
          published_at?: string | null
          published_by?: string | null
          revision?: string
          snapshot?: Json
          source?: string
          state?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          agent_id?: string
          created_at?: string
          id?: string
          number?: number
          publish_reason?: string | null
          published_at?: string | null
          published_by?: string | null
          revision?: string
          snapshot?: Json
          source?: string
          state?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      website_agents: {
        Row: {
          create_request_id: string
          created_at: string
          id: string
          live_version_id: string | null
          name: string
          persona: string
          setup_locale: string
          tests_seeded_at: string | null
          updated_at: string
          workspace_id: string
        }
        Insert: {
          create_request_id?: string
          created_at?: string
          id?: string
          live_version_id?: string | null
          name: string
          persona?: string
          setup_locale?: string
          tests_seeded_at?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          create_request_id?: string
          created_at?: string
          id?: string
          live_version_id?: string | null
          name?: string
          persona?: string
          setup_locale?: string
          tests_seeded_at?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      workspaces: {
        Row: {
          created_at: string
          id: string
          name: string
          slug: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          slug?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          slug?: string | null
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      is_workspace_member: { Args: { ws: string }; Returns: boolean }
      add_leads: {
        Args: { p_workspace_id: string; p_leads: Json; p_source: string }
        Returns: Json
      }
      sync_knowledge_tests: {
        Args: { p_workspace_id: string; p_agent_id: string; p_actor_id: string; p_revision: string; p_items: Json }
        Returns: Json
      }
      set_knowledge_category: {
        Args: { p_workspace_id: string; p_agent_id: string; p_item_id: string; p_category_id: string | null }
        Returns: number
      }
      lead_tag_counts: {
        Args: { p_workspace_id: string }
        Returns: { tag: string; leads: number }[]
      }
      update_website_agent_qa_run: {
        Args: {
          p_workspace_id: string
          p_agent_id: string
          p_run_id: string
          p_actor_id: string
          p_target: string
          p_version_id: string
          p_revision: string
          p_operation: string
          p_turn_id?: string
          p_lease?: string
          p_result?: Json
          p_checks?: string[]
          p_turn_count?: number
        }
        Returns: Database["public"]["Tables"]["website_agent_qa_runs"]["Row"][]
      }
      seed_website_agent_tests: {
        Args: { p_workspace_id: string; p_agent_id: string; p_tests: Json }
        Returns: number
      }
      tag_website_agent_tests: {
        Args: { p_workspace_id: string; p_agent_id: string; p_test_ids: string[]; p_add: string[]; p_remove: string[] }
        Returns: { id: string; tags: string[] }[]
      }
      start_website_agent_test_run: {
        Args: {
          p_workspace_id: string
          p_agent_id: string
          p_actor_id: string
          p_target: string
          p_version_id: string
          p_version_number: number
          p_revision: string
          p_cases: Json
          p_hourly_limit?: number
        }
        Returns: Database["public"]["Tables"]["website_agent_test_runs"]["Row"][]
      }
      update_website_agent_qa_run_with_provenance: {
        Args: {
          p_workspace_id: string
          p_agent_id: string
          p_run_id: string
          p_actor_id: string
          p_target: string
          p_version_id: string
          p_revision: string
          p_operation: string
          p_turn_id?: string
          p_lease?: string
          p_result?: Json
          p_checks?: string[]
          p_turn_count?: number
          p_suite?: string
          p_case_id?: string
          p_scenario_id?: string
          p_widget_id?: string
        }
        Returns: Database["public"]["Tables"]["website_agent_qa_runs"]["Row"][]
      }
      save_website_agent_draft: {
        Args: {
          p_workspace_id: string
          p_agent_id: string
          p_live_version_id: string | null
          p_draft_revision: string | null
          p_snapshot: Json
          p_source: string
          p_brain_revisions: Json
        }
        Returns: Database["public"]["Tables"]["website_agent_versions"]["Row"][]
      }
      save_website_agent_knowledge: {
        Args: {
          p_workspace_id: string
          p_agent_id: string
          p_actor_id: string
          p_actor_name: string
          p_live_version_id: string | null
          p_draft_revision: string | null
          p_snapshot: Json
          p_brain_revisions: Json
          p_upload_id?: string | null
          p_items_created?: number
        }
        Returns: Database["public"]["Tables"]["website_agent_versions"]["Row"][]
      }
      change_website_agent_version: {
        Args: {
          p_workspace_id: string
          p_agent_id: string
          p_version_id: string
          p_live_version_id: string | null
          p_draft_revision: string | null
          p_actor_id: string
          p_actor_name: string
          p_action: string
          p_make_live: boolean
          p_override_qa: boolean
          p_reason: string | null
        }
        Returns: Database["public"]["Tables"]["website_agent_versions"]["Row"][]
      }
      create_website_agent: {
        Args: {
          p_workspace_id: string
          p_actor_id: string
          p_request_id: string
          p_name: string
          p_template: string
          p_setup_locale: string
          p_persona: string
          p_snapshot: Json
        }
        Returns: {
          agent_id: string
          version_id: string
          created: boolean
        }[]
      }
      duplicate_website_agent: {
        Args: {
          p_workspace_id: string
          p_actor_id: string
          p_request_id: string
          p_name: string
          p_source_agent_id: string
          p_source_version_id: string
          p_source_revision: string
          p_setup_locale: string
          p_persona: string
          p_snapshot: Json
          p_brain_revisions: Json
        }
        Returns: {
          agent_id: string
          version_id: string
          created: boolean
        }[]
      }
      bind_website_agent_widget: {
        Args: {
          p_workspace_id: string
          p_agent_id: string
          p_actor_id: string
          p_widget_id: string | null
          p_new_name: string
          p_origins: string[]
          p_patterns: string[]
        }
        Returns: Database["public"]["Tables"]["chat_widgets"]["Row"][]
      }
      valid_host_pattern: { Args: { pattern: string }; Returns: boolean }
      valid_host_patterns: { Args: { patterns: string[] }; Returns: boolean }
      observe_widget_installation: {
        Args: { p_workspace_id: string; p_widget_id: string; p_agent_id: string; p_origin: string }
        Returns: undefined
      }
      start_widget_conversation: {
        Args: {
          p_body: string
          p_conversation_id: string
          p_page_url?: string
          p_session_info?: Json
          p_visitor_id: string
          p_widget_id: string
          p_workspace_id: string
        }
        Returns: {
          body: string
          created_at: string
          id: string
          sender: string
        }[]
      }
      set_widget_visitor_reaction: {
        Args: {
          p_widget_id: string
          p_workspace_id: string
          p_visitor_id: string
          p_conversation_id: string
          p_message_id: string
          p_reaction: string | null
        }
        Returns: string
      }
      read_widget_reactions: {
        Args: {
          p_widget_id: string
          p_workspace_id: string
          p_visitor_id: string
          p_conversation_id: string
          p_message_ids: string[]
        }
        Returns: Json
      }
      mark_conversation: {
        Args: { p_conversation_id: string; p_action: string }
        Returns: undefined
      }
      mark_all_conversations_seen: {
        Args: { p_workspace_id: string }
        Returns: number
      }
      requeue_held_visitor_message: {
        Args: { p_actor_id: string; p_workspace_id: string; p_widget_id: string; p_conversation_id: string }
        Returns: { result: string; message_id: string | null; visitor_id: string | null }[]
      }
      set_project_logo: {
        Args: { p_url: string | null }
        Returns: undefined
      }
      operate_website_conversation: {
        Args: {
          p_actor_id: string
          p_workspace_id: string
          p_agent_id: string
          p_widget_id: string
          p_conversation_id: string
          p_action: string
          p_request_id?: string
          p_body?: string
        }
        Returns: string
      }
      review_website_agent_lesson: {
        Args: {
          p_actor_id: string
          p_workspace_id: string
          p_agent_id: string
          p_widget_id: string
          p_lesson_id: string
          p_action: string
          p_conversation_id?: string
          p_author_name?: string
          p_title?: string
          p_body?: string
          p_lesson_revision?: string
          p_live_version_id?: string | null
          p_draft_revision?: string | null
        }
        Returns: string
      }
      append_widget_visitor_message: {
        Args: {
          p_workspace_id: string
          p_widget_id: string
          p_conversation_id: string
          p_visitor_id: string
          p_message_id: string
          p_body: string
        }
        Returns: {
          id: string
          sender: string
          body: string
          created_at: string
          status: string
          conversation_status: string
        }[]
      }
      claim_website_visitor_turn: {
        Args: {
          p_workspace_id: string
          p_widget_id: string
          p_agent_id: string
          p_conversation_id: string
          p_message_id: string
          p_visitor_id: string
        }
        Returns: Database["public"]["Tables"]["widget_messages"]["Row"][]
      }
      finish_widget_agent_reply: {
        Args: {
          p_widget_id: string
          p_workspace_id: string
          p_agent_id: string
          p_visitor_id: string
          p_conversation_id: string
          p_message_id: string
          p_body: string
          p_sources: Json
          p_cited_ids: string[]
          p_confidence: number | null
          p_checks: Json
          p_handoff: boolean
          p_note: string | null
          p_acknowledgment: string | null
          p_unanswered?: boolean
        }
        Returns: { id: string; sender: string; body: string; created_at: string; sources: Json }[]
      }
      consume_widget_limit: {
        Args: {
          p_widget_id: string
          p_action: string
          p_ip_key: string
          p_visitor_id: string | null
          p_challenge_enabled: boolean
          p_suspected_bot: boolean
          p_challenge_passed: boolean
        }
        Returns: string
      }
      record_widget_cost: {
        Args: {
          p_widget_id: string
          p_day: string
          p_tokens_in: number
          p_tokens_out: number
          p_cost_usd: number
        }
        Returns: undefined
      }
      connection_secret_put: {
        Args: { p_connection_id: string; p_access_token: string; p_refresh_token: string | null; p_key: string; p_key_version?: number }
        Returns: undefined
      }
      connection_secret_get: {
        Args: { p_connection_id: string; p_key: string }
        Returns: { access_token: string; refresh_token: string | null }[]
      }
      connection_credential_put: {
        Args: {
          p_workspace_id: string
          p_provider: string
          p_kind: string
          p_payload: Json
          p_saved_by: string | null
          p_saved_by_name: string | null
          p_key: string
          p_key_version?: number
        }
        Returns: undefined
      }
      connection_credential_get: {
        Args: { p_workspace_id: string; p_provider: string; p_kind: string; p_key: string }
        Returns: Json
      }
      connection_credentials_status: {
        Args: { ws: string }
        Returns: { provider: string; kind: string; saved_at: string; saved_by_name: string | null }[]
      }
      facebook_page_token: {
        Args: { ws: string; p_key: string }
        Returns: { page_id: string; access_token: string; source: string }[]
      }
      linkedin_member_token: {
        Args: { ws: string; p_key: string }
        Returns: { connection_id: string; person_id: string; access_token: string; expires_at: string | null; status: string }[]
      }
      google_drive_token: {
        Args: { ws: string; p_key: string }
        Returns: { connection_id: string; access_token: string; refresh_token: string | null; token_updated_at: string; status: string }[]
      }
      google_calendar_token: {
        Args: { ws: string; p_key: string }
        Returns: { connection_id: string; access_token: string; refresh_token: string | null; token_updated_at: string; status: string; meta: Json }[]
      }
      set_google_calendar_sync: { Args: { p_connection_id: string; p_on: boolean }; Returns: Json }
      set_primary_facebook_page: { Args: { p_connection_id: string }; Returns: Json }
      set_schedule: { Args: { p_id: string; p_enabled: boolean; p_run_now?: boolean }; Returns: Json }
      enqueue_due_schedules: { Args: { p_queue?: string }; Returns: number }
      brain_search: {
        Args: { ws: string; q: string; kinds?: string[] | null; agent?: string | null; max_rows?: number }
        Returns: {
          chunk_id: string
          item_id: string
          kind: string
          title: string
          heading: string
          content: string
          tokens: number
          rank: number
          updated_at: string
        }[]
      }
      decide_brain_change: { Args: { change_id: string; approve: boolean }; Returns: string }
      brain_chat_start: { Args: { ws: string; message: string; item_ids?: string[] }; Returns: string }
      brain_chat_send: { Args: { change_id: string; message: string }; Returns: string }
      list_projects: {
        Args: Record<PropertyKey, never>
        Returns: { id: string; name: string; slug: string; meta: Json; active: boolean; created_at: string }[]
      }
      set_active_project: { Args: { ws: string }; Returns: undefined }
      /** Onboarding step 1: a first project gets the template crew; idempotent per client_request_id. */
      create_project: { Args: { project_name: string; project_meta?: Json; client_request_id?: string | null }; Returns: string }
      request_brand_kit: { Args: Record<PropertyKey, never>; Returns: undefined }
      update_project_meta: { Args: { patch: Json }; Returns: undefined }
      /** { state: no_project|profile_pending|connect_pending|ready, workspace_id, workspace_name, step, role, connect_skipped, checklist_dismissed, completed } */
      onboarding_state: { Args: Record<PropertyKey, never>; Returns: Json }
      /** Moves the active project's onboarding forward (never back); flags: connect_skipped, checklist_dismissed, continue_anyway. */
      update_onboarding: { Args: { next_step?: string | null; flags?: Json }; Returns: Json }
      complete_onboarding: { Args: Record<PropertyKey, never>; Returns: Json }
      /** Account page: deletes the caller's own account unless they are the only owner of a project. { deleted: true } | { deleted: false, sole_owner_of: string[] } */
      delete_my_account: { Args: { p_check_only?: boolean }; Returns: Json }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const

