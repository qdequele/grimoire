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
      ai_usage: {
        Row: {
          created_at: string
          id: string
          input_tokens: number | null
          kind: string
          output_tokens: number | null
          owner_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          input_tokens?: number | null
          kind: string
          output_tokens?: number | null
          owner_id: string
        }
        Update: {
          created_at?: string
          id?: string
          input_tokens?: number | null
          kind?: string
          output_tokens?: number | null
          owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_usage_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      campaigns: {
        Row: {
          created_at: string
          id: string
          owner_id: string
          title: string
        }
        Insert: {
          created_at?: string
          id?: string
          owner_id?: string
          title: string
        }
        Update: {
          created_at?: string
          id?: string
          owner_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaigns_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      character_items: {
        Row: {
          card: Json
          catalog_id: string | null
          character_id: string
          condition: string
          created_at: string
          id: string
          owner_id: string
          position: number
          story_id: string | null
          story_item: string | null
          updated_at: string
          uses: number | null
        }
        Insert: {
          card: Json
          catalog_id?: string | null
          character_id: string
          condition?: string
          created_at?: string
          id?: string
          owner_id?: string
          position?: number
          story_id?: string | null
          story_item?: string | null
          updated_at?: string
          uses?: number | null
        }
        Update: {
          card?: Json
          catalog_id?: string | null
          character_id?: string
          condition?: string
          created_at?: string
          id?: string
          owner_id?: string
          position?: number
          story_id?: string | null
          story_item?: string | null
          updated_at?: string
          uses?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "character_items_character_fkey"
            columns: ["character_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "characters"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "character_items_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "character_items_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
        ]
      }
      character_notes: {
        Row: {
          body: string
          character_id: string
          created_at: string
          id: string
          owner_id: string
          updated_at: string
        }
        Insert: {
          body: string
          character_id: string
          created_at?: string
          id?: string
          owner_id?: string
          updated_at?: string
        }
        Update: {
          body?: string
          character_id?: string
          created_at?: string
          id?: string
          owner_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "character_notes_character_fkey"
            columns: ["character_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "characters"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "character_notes_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      characters: {
        Row: {
          created_at: string
          data: Json
          id: string
          name: string | null
          owner_id: string
          photo: string | null
          player_id: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          data: Json
          id?: string
          name?: never
          owner_id?: string
          photo?: string | null
          player_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          data?: Json
          id?: string
          name?: never
          owner_id?: string
          photo?: string | null
          player_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "characters_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "characters_player_fkey"
            columns: ["player_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      feedback: {
        Row: {
          contact_ok: boolean
          created_at: string
          id: string
          kind: string
          lang: string | null
          message: string
          owner_id: string
          page: string | null
          status: string
          user_agent: string | null
        }
        Insert: {
          contact_ok?: boolean
          created_at?: string
          id?: string
          kind: string
          lang?: string | null
          message: string
          owner_id?: string
          page?: string | null
          status?: string
          user_agent?: string | null
        }
        Update: {
          contact_ok?: boolean
          created_at?: string
          id?: string
          kind?: string
          lang?: string | null
          message?: string
          owner_id?: string
          page?: string | null
          status?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "feedback_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      game_documents: {
        Row: {
          body: string | null
          created_at: string
          game_id: string
          id: string
          image: Json | null
          key: string
          owner_id: string
          title: string
          updated_at: string
        }
        Insert: {
          body?: string | null
          created_at?: string
          game_id: string
          id?: string
          image?: Json | null
          key: string
          owner_id?: string
          title?: string
          updated_at?: string
        }
        Update: {
          body?: string | null
          created_at?: string
          game_id?: string
          id?: string
          image?: Json | null
          key?: string
          owner_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "game_documents_game_fkey"
            columns: ["game_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "game_documents_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      game_points: {
        Row: {
          chance: number | null
          character_id: string
          checks: string[]
          game_id: string
          owner_id: string
          pm: number | null
          pv: number | null
          san: number | null
          source: string
          updated_at: string
        }
        Insert: {
          chance?: number | null
          character_id: string
          checks?: string[]
          game_id: string
          owner_id?: string
          pm?: number | null
          pv?: number | null
          san?: number | null
          source: string
          updated_at?: string
        }
        Update: {
          chance?: number | null
          character_id?: string
          checks?: string[]
          game_id?: string
          owner_id?: string
          pm?: number | null
          pv?: number | null
          san?: number | null
          source?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "game_points_character_fkey"
            columns: ["character_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "characters"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "game_points_game_fkey"
            columns: ["game_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "game_points_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      game_rolls: {
        Row: {
          character_id: string
          created_at: string
          dice: Json
          effect: Json | null
          game_id: string
          id: string
          kind: string
          level: string | null
          net: number
          owner_id: string
          result: number
          source: string
          subject: string | null
          target: number | null
          companion_roll_json: Json | null
        }
        ComputedFields: "companion_roll_json"
        Insert: {
          character_id: string
          created_at?: string
          dice: Json
          effect?: Json | null
          game_id: string
          id?: string
          kind: string
          level?: string | null
          net?: number
          owner_id: string
          result: number
          source?: string
          subject?: string | null
          target?: number | null
        }
        Update: {
          character_id?: string
          created_at?: string
          dice?: Json
          effect?: Json | null
          game_id?: string
          id?: string
          kind?: string
          level?: string | null
          net?: number
          owner_id?: string
          result?: number
          source?: string
          subject?: string | null
          target?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "game_rolls_character_fkey"
            columns: ["character_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "characters"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "game_rolls_game_fkey"
            columns: ["game_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "game_rolls_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      games: {
        Row: {
          campaign_id: string | null
          channel: string
          created_at: string
          finished_at: string | null
          id: string
          keeper_notes: string
          owner_id: string
          recap: string
          screen: Json | null
          screen_channel: string
          state: Json
          story_id: string
          updated_at: string
        }
        Insert: {
          campaign_id?: string | null
          channel?: string
          created_at?: string
          finished_at?: string | null
          id?: string
          keeper_notes?: string
          owner_id?: string
          recap?: string
          screen?: Json | null
          screen_channel?: string
          state?: Json
          story_id: string
          updated_at?: string
        }
        Update: {
          campaign_id?: string | null
          channel?: string
          created_at?: string
          finished_at?: string | null
          id?: string
          keeper_notes?: string
          owner_id?: string
          recap?: string
          screen?: Json | null
          screen_channel?: string
          state?: Json
          story_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "games_campaign_fkey"
            columns: ["campaign_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "games_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "games_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
        ]
      }
      keeper_creations: {
        Row: {
          body: Json
          id: string
          kind: string
          owner_id: string
          revision: number
        }
        Insert: {
          body: Json
          id?: string
          kind: string
          owner_id?: string
          revision?: number
        }
        Update: {
          body?: Json
          id?: string
          kind?: string
          owner_id?: string
          revision?: number
        }
        Relationships: [
          {
            foreignKeyName: "keeper_creations_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      keeper_preparations: {
        Row: {
          draft: Json
          game_id: string | null
          id: string
          owner_id: string
          revision: number
          story_id: string
          updated_at: string
        }
        Insert: {
          draft: Json
          game_id?: string | null
          id?: string
          owner_id?: string
          revision?: number
          story_id: string
          updated_at?: string
        }
        Update: {
          draft?: Json
          game_id?: string | null
          id?: string
          owner_id?: string
          revision?: number
          story_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "keeper_preparations_game_id_owner_id_fkey"
            columns: ["game_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "keeper_preparations_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "keeper_preparations_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
        ]
      }
      players: {
        Row: {
          created_at: string
          id: string
          name: string
          owner_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          owner_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "players_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string
          id: string
          is_admin: boolean
          photo: string | null
        }
        Insert: {
          created_at?: string
          display_name?: string
          id: string
          is_admin?: boolean
          photo?: string | null
        }
        Update: {
          created_at?: string
          display_name?: string
          id?: string
          is_admin?: boolean
          photo?: string | null
        }
        Relationships: []
      }
      roll_requests: {
        Row: {
          character_id: string
          created_at: string
          difficulty: number
          game_id: string
          id: string
          loss_fail: string
          loss_ok: string
          net: number
          note: string
          owner_id: string
          roll: Json | null
          subject: string
          target: number
        }
        Insert: {
          character_id: string
          created_at?: string
          difficulty?: number
          game_id: string
          id?: string
          loss_fail?: string
          loss_ok?: string
          net?: number
          note?: string
          owner_id?: string
          roll?: Json | null
          subject: string
          target: number
        }
        Update: {
          character_id?: string
          created_at?: string
          difficulty?: number
          game_id?: string
          id?: string
          loss_fail?: string
          loss_ok?: string
          net?: number
          note?: string
          owner_id?: string
          roll?: Json | null
          subject?: string
          target?: number
        }
        Relationships: [
          {
            foreignKeyName: "roll_requests_character_id_owner_id_fkey"
            columns: ["character_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "characters"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "roll_requests_game_id_owner_id_fkey"
            columns: ["game_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "roll_requests_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      screen_links: {
        Row: {
          created_at: string
          game_id: string
          id: string
          owner_id: string
          revoked_at: string | null
          token: string
        }
        Insert: {
          created_at?: string
          game_id: string
          id?: string
          owner_id?: string
          revoked_at?: string | null
          token?: string
        }
        Update: {
          created_at?: string
          game_id?: string
          id?: string
          owner_id?: string
          revoked_at?: string | null
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "screen_links_game_fkey"
            columns: ["game_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "screen_links_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      stories: {
        Row: {
          content: Json
          copied_from: string | null
          created_at: string
          id: string
          lang: string | null
          owner_id: string | null
          pack_files: string[]
          pack_revision: string | null
          published_at: string | null
          summary: string | null
          title: string | null
          updated_at: string
          visibility: Database["public"]["Enums"]["story_visibility"]
        }
        Insert: {
          content: Json
          copied_from?: string | null
          created_at?: string
          id?: string
          lang?: never
          owner_id?: string | null
          pack_files?: string[]
          pack_revision?: string | null
          published_at?: string | null
          summary?: never
          title?: never
          updated_at?: string
          visibility?: Database["public"]["Enums"]["story_visibility"]
        }
        Update: {
          content?: Json
          copied_from?: string | null
          created_at?: string
          id?: string
          lang?: never
          owner_id?: string | null
          pack_files?: string[]
          pack_revision?: string | null
          published_at?: string | null
          summary?: never
          title?: never
          updated_at?: string
          visibility?: Database["public"]["Enums"]["story_visibility"]
        }
        Relationships: [
          {
            foreignKeyName: "stories_copied_from_fkey"
            columns: ["copied_from"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stories_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      story_creations: {
        Row: {
          brief: Json
          created_at: string
          details_count: number
          draft: Json | null
          error: string | null
          finished_at: string | null
          id: string
          input_tokens: number
          map_attempts: number
          outline: Json | null
          outline_count: number
          output_tokens: number
          owner_id: string
          source: string
          status: string
          story_id: string | null
          updated_at: string
        }
        Insert: {
          brief: Json
          created_at?: string
          details_count?: number
          draft?: Json | null
          error?: string | null
          finished_at?: string | null
          id?: string
          input_tokens?: number
          map_attempts?: number
          outline?: Json | null
          outline_count?: number
          output_tokens?: number
          owner_id: string
          source?: string
          status?: string
          story_id?: string | null
          updated_at?: string
        }
        Update: {
          brief?: Json
          created_at?: string
          details_count?: number
          draft?: Json | null
          error?: string | null
          finished_at?: string | null
          id?: string
          input_tokens?: number
          map_attempts?: number
          outline?: Json | null
          outline_count?: number
          output_tokens?: number
          owner_id?: string
          source?: string
          status?: string
          story_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "story_creations_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_creations_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
        ]
      }
      story_import_batches: {
        Row: {
          active: boolean
          created_at: string
          id: string
          import_id: string | null
          owner_id: string
          pages: number
          saved: boolean
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          import_id?: string | null
          owner_id: string
          pages: number
          saved?: boolean
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          import_id?: string | null
          owner_id?: string
          pages?: number
          saved?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "story_import_batches_import_id_fkey"
            columns: ["import_id"]
            isOneToOne: false
            referencedRelation: "story_imports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_import_batches_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      story_imports: {
        Row: {
          created_at: string
          draft: Json | null
          error: string | null
          finished_at: string | null
          id: string
          input_tokens: number | null
          output_tokens: number | null
          owner_id: string
          page_count: number
          status: Database["public"]["Enums"]["import_status"]
          story_id: string | null
        }
        Insert: {
          created_at?: string
          draft?: Json | null
          error?: string | null
          finished_at?: string | null
          id?: string
          input_tokens?: number | null
          output_tokens?: number | null
          owner_id: string
          page_count?: number
          status?: Database["public"]["Enums"]["import_status"]
          story_id?: string | null
        }
        Update: {
          created_at?: string
          draft?: Json | null
          error?: string | null
          finished_at?: string | null
          id?: string
          input_tokens?: number | null
          output_tokens?: number | null
          owner_id?: string
          page_count?: number
          status?: Database["public"]["Enums"]["import_status"]
          story_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "story_imports_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_imports_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
        ]
      }
      table_links: {
        Row: {
          allow_creation: boolean
          character_id: string | null
          created_at: string
          game_id: string
          id: string
          owner_id: string
          revoked_at: string | null
          token: string
        }
        Insert: {
          allow_creation?: boolean
          character_id?: string | null
          created_at?: string
          game_id: string
          id?: string
          owner_id?: string
          revoked_at?: string | null
          token?: string
        }
        Update: {
          allow_creation?: boolean
          character_id?: string | null
          created_at?: string
          game_id?: string
          id?: string
          owner_id?: string
          revoked_at?: string | null
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "table_links_character_fkey"
            columns: ["character_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "characters"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "table_links_game_fkey"
            columns: ["game_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "table_links_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      table_messages: {
        Row: {
          body: string
          character_id: string
          created_at: string
          game_id: string
          id: string
          owner_id: string
          read_at: string | null
          title: string
        }
        Insert: {
          body: string
          character_id: string
          created_at?: string
          game_id: string
          id?: string
          owner_id?: string
          read_at?: string | null
          title: string
        }
        Update: {
          body?: string
          character_id?: string
          created_at?: string
          game_id?: string
          id?: string
          owner_id?: string
          read_at?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "table_messages_character_id_owner_id_fkey"
            columns: ["character_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "characters"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "table_messages_game_id_owner_id_fkey"
            columns: ["game_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "table_messages_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      active_games: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          investigators: number
          title: string
          updated_at: string
        }[]
      }
      adopt_edition: {
        Args: { p_game: string; p_replace?: Json; p_version?: string }
        Returns: Json
      }
      calendar_poll: {
        Args: {
          p_action?: string
          p_data?: Json
          p_device: string
          p_token: string
        }
        Returns: Json
      }
      character_photo_ok: { Args: { p: string }; Returns: boolean }
      chronicle: { Args: { p_action?: string; p_data?: Json }; Returns: Json }
      claim_import_batch: {
        Args: {
          p_import: string
          p_offset: number
          p_owner: string
          p_pages: number
        }
        Returns: string
      }
      community: { Args: { p_action?: string; p_data?: Json }; Returns: Json }
      companion_add_note: {
        Args: { p_body: string; p_character: string; p_token: string }
        Returns: string
      }
      companion_answer_request: {
        Args: { p_request: string; p_token: string }
        Returns: Json
      }
      companion_broadcast: {
        Args: { p_channel: string; p_event: string; p_payload: Json }
        Returns: undefined
      }
      companion_clean_character: { Args: { p_data: Json }; Returns: Json }
      companion_clean_creation: { Args: { p: Json }; Returns: Json }
      companion_create_character: {
        Args: { p_data: Json; p_player_name: string; p_token: string }
        Returns: string
      }
      companion_d10: { Args: Record<PropertyKey, never>; Returns: number }
      companion_has_markup: { Args: { p: string }; Returns: boolean }
      companion_inbox: {
        Args: { p_character: string; p_token: string }
        Returns: Json
      }
      companion_int: {
        Args: { p: Json; p_hi: number; p_lo: number }
        Returns: number
      }
      companion_item: {
        Args: { p_item: string; p_token: string }
        Returns: {
          card: Json
          catalog_id: string | null
          character_id: string
          condition: string
          created_at: string
          id: string
          owner_id: string
          position: number
          story_id: string | null
          story_item: string | null
          updated_at: string
          uses: number | null
        }
        SetofOptions: {
          from: "*"
          to: "character_items"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      companion_link: {
        Args: { p_token: string }
        Returns: {
          allow_creation: boolean
          character_id: string | null
          created_at: string
          game_id: string
          id: string
          owner_id: string
          revoked_at: string | null
          token: string
        }
        SetofOptions: {
          from: "*"
          to: "table_links"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      companion_open: { Args: { p_token: string }; Returns: Json }
      companion_owner: { Args: { p_token: string }; Returns: string }
      companion_party: { Args: { p_game: string }; Returns: string[] }
      companion_read_message: {
        Args: { p_message: string; p_token: string }
        Returns: undefined
      }
      companion_register: {
        Args: { p_data: Json; p_player_name: string; p_token: string }
        Returns: string
      }
      companion_reload_item: {
        Args: { p_token: string; p_weapon: string }
        Returns: number
      }
      companion_roll_character: {
        Args: { p_character: string; p_game: string; p_link_character: string }
        Returns: undefined
      }
      companion_roll_check: {
        Args: {
          p_character: string
          p_net: number
          p_subject: string
          p_target: number
          p_token: string
        }
        Returns: Json
      }
      companion_roll_dice: {
        Args: {
          p_character: string
          p_count: number
          p_modifier: number
          p_sides: number
          p_token: string
        }
        Returns: Json
      }
      companion_roll_json: {
        Args: {
          r: Omit<
            Database["public"]["Tables"]["game_rolls"]["Row"],
            Database["public"]["Tables"]["game_rolls"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      companion_roll_loss: { Args: { p_formula: string }; Returns: number }
      companion_roll_prune: { Args: { p_game: string }; Returns: undefined }
      companion_roll_san: {
        Args: {
          p_character: string
          p_loss_fail: string
          p_loss_ok: string
          p_token: string
        }
        Returns: Json
      }
      companion_set_photo: {
        Args: { p_character: string; p_photo: string; p_token: string }
        Returns: undefined
      }
      companion_set_point: {
        Args: {
          p_character: string
          p_expected: number
          p_field: string
          p_token: string
          p_value: number
        }
        Returns: undefined
      }
      companion_sheet_int: {
        Args: { p: Json; p_default: number }
        Returns: number
      }
      companion_skill_id: { Args: { p: Json }; Returns: string }
      companion_table: { Args: { p_token: string }; Returns: Json }
      companion_text: { Args: { p: Json; p_max: number }; Returns: string }
      companion_use_item: {
        Args: { p_delta: number; p_item: string; p_token: string }
        Returns: number
      }
      discord_delivery: {
        Args: {
          p_action: string
          p_actor?: string
          p_data?: Json
          p_game?: string
        }
        Returns: Json
      }
      expired_import_pages: {
        Args: Record<PropertyKey, never>
        Returns: {
          path: string
        }[]
      }
      feedback_inbox: {
        Args: { p_kind?: string; p_limit?: number; p_status?: string }
        Returns: {
          contact_ok: boolean
          created_at: string
          display_name: string
          email: string
          id: string
          kind: string
          lang: string
          message: string
          owner_id: string
          page: string
          status: string
          user_agent: string
        }[]
      }
      fieldwork: {
        Args: { p_action?: string; p_data?: Json; p_game: string }
        Returns: Json
      }
      finish_import_batch: {
        Args: {
          p_batch: string
          p_content: Json
          p_draft: Json
          p_import: string
          p_input: number
          p_offset: number
          p_output: number
          p_owner: string
        }
        Returns: string
      }
      game_edition: { Args: { p_game: string }; Returns: Json }
      import_pages_used: { Args: { p_owner: string }; Returns: number }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      item_add_uses: {
        Args: { p_delta: number; p_item: string; p_owner: string }
        Returns: number
      }
      item_card_ok: { Args: { c: Json }; Returns: boolean }
      item_reload: {
        Args: { p_owner: string; p_weapon: string }
        Returns: number
      }
      keeper_session: {
        Args: { p_action?: string; p_data?: Json; p_game: string }
        Returns: Json
      }
      play_together: {
        Args: {
          p_action: string
          p_code?: string
          p_data: Json
          p_device?: string
          p_session: string
        }
        Returns: Json
      }
      played_review: {
        Args: {
          p_action?: string
          p_code: string
          p_data?: Json
          p_device: string
        }
        Returns: Json
      }
      read_recap: { Args: { p_token: string }; Returns: Json }
      recap_review: {
        Args: { p_action?: string; p_data?: Json; p_session: string }
        Returns: Json
      }
      referenced_pack_paths: { Args: { p_folder: string }; Returns: string[] }
      reload_item: { Args: { p_weapon: string }; Returns: number }
      reserve_ai_usage: {
        Args: {
          p_kind: string
          p_limit?: number
          p_owner: string
          p_since: string
        }
        Returns: string
      }
      reserve_story_creation: {
        Args: {
          p_brief: Json
          p_limit?: number
          p_owner: string
          p_since: string
        }
        Returns: string
      }
      revoke_screen_link: { Args: { p_link: string }; Returns: undefined }
      revoke_table_link: { Args: { p_link: string }; Returns: undefined }
      save_character_progress: {
        Args: { p_character: string; p_progress: Json }
        Returns: undefined
      }
      save_game_state: {
        Args: {
          p_game: string
          p_op?: string
          p_removed: string[]
          p_state: Json
        }
        Returns: number
      }
      save_keeper_points: {
        Args: {
          p_before: Json
          p_character: string
          p_game: string
          p_patch: Json
        }
        Returns: undefined
      }
      save_play_progress: {
        Args: {
          p_before: Json
          p_character: string
          p_game?: string
          p_progress: Json
        }
        Returns: undefined
      }
      schedule_evening: {
        Args: { p_action?: string; p_campaign: string; p_data?: Json }
        Returns: Json
      }
      screen_open: { Args: { p_token: string }; Returns: Json }
      seat_session: {
        Args: {
          p_action?: string
          p_code: string
          p_data?: Json
          p_device: string
        }
        Returns: Json
      }
      session_development: { Args: { p_session: string }; Returns: Json }
      session_image: {
        Args: {
          p_actor?: string
          p_card: string
          p_code?: string
          p_device?: string
        }
        Returns: string
      }
      session_updates: {
        Args: { p_identity: Json; p_since?: Json }
        Returns: Json
      }
      start_prepared_game: {
        Args: {
          p_id: string
          p_pregens: Json
          p_revision: number
          p_story_updated_at: string
        }
        Returns: string
      }
      use_item: { Args: { p_delta: number; p_item: string }; Returns: number }
      watch_table: { Args: { p_display: string }; Returns: Json }
      workshop: { Args: { p_action: string; p_data?: Json }; Returns: Json }
      writing_reminders: { Args: { p_id: string }; Returns: Json }
    }
    Enums: {
      import_status: "running" | "succeeded" | "failed"
      story_visibility: "private" | "marketplace"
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      import_status: ["running", "succeeded", "failed"],
      story_visibility: ["private", "marketplace"],
    },
  },
} as const
