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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      mp_events: {
        Row: {
          code: string
          created_at: string
          data: NonNullable<Json>
          seq: number
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          data: NonNullable<Json>
          seq: number
        }
        Update: {
          code?: string
          created_at?: string
          data?: NonNullable<Json>
          seq?: number
        }
        Relationships: [
          {
            foreignKeyName: "mp_events_code_fkey"
            columns: ["code"]
            isOneToOne: false
            referencedRelation: "mp_rooms"
            referencedColumns: ["code"]
          },
        ]
      }
      mp_rooms: {
        Row: {
          code: string
          state: NonNullable<Json>
          updated_at: string
          version: number
          world_log: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          code: string
          state: NonNullable<Json>
          updated_at?: string
          version?: number
          world_log?: NonNullable<Json>
        }
        Update: {
          code?: string
          state?: NonNullable<Json>
          updated_at?: string
          version?: number
          world_log?: NonNullable<Json>
        }
        Relationships: []
      }
      players: {
        Row: {
          created_at: string
          deaths: number
          email: string | null
          email_key: string | null
          failed_logins: number
          id: string
          is_guest: boolean
          kills: number
          last_seen_at: string
          locked_until: string | null
          password_hash: string | null
          username: string
          username_key: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deaths?: number
          email?: string | null
          email_key?: string | null
          failed_logins?: number
          id?: string
          is_guest?: boolean
          kills?: number
          last_seen_at?: string
          locked_until?: string | null
          password_hash?: string | null
          username: string
          username_key: string
        }
        Update: {
          created_at?: string
          deaths?: number
          email?: string | null
          email_key?: string | null
          failed_logins?: number
          id?: string
          is_guest?: boolean
          kills?: number
          last_seen_at?: string
          locked_until?: string | null
          password_hash?: string | null
          username?: string
          username_key?: string
        }
        Relationships: []
      }
      sessions: {
        Row: {
          created_at: string
          expires_at: string
          last_seen_at: string
          player_id: string
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at: string
          last_seen_at?: string
          player_id: string
          token_hash: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          last_seen_at?: string
          player_id?: string
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "sessions_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      sd_login_failed: {
        Args: { _lock_ms: number; _max: number; _player: string }
        Returns: undefined
      }
      sd_login_success: {
        Args: { _account: string; _guest: string; _old_token: string }
        Returns: {
          created_at: string
          deaths: number
          email: string | null
          email_key: string | null
          failed_logins: number
          id: string
          is_guest: boolean
          kills: number
          last_seen_at: string
          locked_until: string | null
          password_hash: string | null
          username: string
          username_key: string
        }[]
        SetofOptions: {
          from: "*"
          to: "players"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      sd_mp_save: {
        Args: {
          _code: string
          _events: Json
          _log: Json
          _mode: string
          _prune: boolean
          _state: Json
          _version: number
        }
        Returns: boolean
      }
      sd_record_stat: {
        Args: { _deaths: number; _kills: number; _player: string }
        Returns: undefined
      }
      sd_rooms_with_user: {
        Args: { _keep: string; _user: string }
        Returns: string[]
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
