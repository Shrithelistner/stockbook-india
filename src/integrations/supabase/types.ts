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
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      activity_log: {
        Row: {
          action: string
          actor_id: string
          created_at: string
          created_by: string
          deleted_at: string | null
          deleted_by: string | null
          entity_type: string
          id: string
          new_values: Json | null
          old_values: Json | null
          record_id: string
          record_owner_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          created_at?: string
          created_by: string
          deleted_at?: string | null
          deleted_by?: string | null
          entity_type: string
          id?: string
          new_values?: Json | null
          old_values?: Json | null
          record_id: string
          record_owner_id: string
        }
        Update: {
          action?: string
          actor_id?: string
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          deleted_by?: string | null
          entity_type?: string
          id?: string
          new_values?: Json | null
          old_values?: Json | null
          record_id?: string
          record_owner_id?: string
        }
        Relationships: []
      }
      cities: {
        Row: {
          created_at: string
          created_by: string
          deleted_at: string | null
          deleted_by: string | null
          id: string
          name: string
          state_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          name: string
          state_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          name?: string
          state_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cities_state_id_fkey"
            columns: ["state_id"]
            isOneToOne: false
            referencedRelation: "states"
            referencedColumns: ["id"]
          },
        ]
      }
      company_settings: {
        Row: {
          address: string
          company_name: string
          email: string
          financial_year_start: number
          gst_enabled: boolean
          gstin: string
          owner_id: string
          phone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string
          company_name?: string
          email?: string
          financial_year_start?: number
          gst_enabled?: boolean
          gstin?: string
          owner_id: string
          phone?: string
          updated_at?: string
        }
        Update: {
          address?: string
          company_name?: string
          email?: string
          financial_year_start?: number
          gst_enabled?: boolean
          gstin?: string
          owner_id?: string
          phone?: string
          updated_at?: string
        }
        Relationships: []
      }
      customers: {
        Row: {
          city_id: string
          created_at: string
          created_by: string
          credit_days: number
          default_salesman: string | null
          deleted_at: string | null
          deleted_by: string | null
          gstin: string | null
          id: string
          name: string
          notes: string
          phone: string
          state_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          city_id: string
          created_at?: string
          created_by?: string
          credit_days?: number
          default_salesman?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          gstin?: string | null
          id?: string
          name: string
          notes?: string
          phone?: string
          state_id: string
          updated_at?: string
        }
        Update: {
          city_id?: string
          created_at?: string
          created_by?: string
          credit_days?: number
          default_salesman?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          gstin?: string | null
          id?: string
          name?: string
          notes?: string
          phone?: string
          state_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customers_city_id_state_id_created_by_fkey"
            columns: ["city_id", "state_id", "created_by"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id", "state_id", "created_by"]
          },
          {
            foreignKeyName: "customers_default_salesman_created_by_fkey"
            columns: ["default_salesman", "created_by"]
            isOneToOne: false
            referencedRelation: "salesmen"
            referencedColumns: ["id", "created_by"]
          },
          {
            foreignKeyName: "customers_state_id_fkey"
            columns: ["state_id"]
            isOneToOne: false
            referencedRelation: "states"
            referencedColumns: ["id"]
          },
        ]
      }
      item_costs: {
        Row: {
          item_id: string
          opening_cost: number
          owner_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          item_id: string
          opening_cost?: number
          owner_id: string
          updated_at?: string
        }
        Update: {
          item_id?: string
          opening_cost?: number
          owner_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "item_costs_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: true
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "item_costs_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: true
            referencedRelation: "items_catalogue"
            referencedColumns: ["id"]
          },
        ]
      }
      items: {
        Row: {
          category: string
          created_at: string
          created_by: string
          deleted_at: string | null
          deleted_by: string | null
          id: string
          is_active: boolean
          low_stock_alert: number
          name: string
          opening_cost: number
          opening_stock: number
          selling_price: number | null
          unit: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          is_active?: boolean
          low_stock_alert?: number
          name: string
          opening_cost?: number
          opening_stock?: number
          selling_price?: number | null
          unit?: string
          updated_at?: string
        }
        Update: {
          category?: string
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          is_active?: boolean
          low_stock_alert?: number
          name?: string
          opening_cost?: number
          opening_stock?: number
          selling_price?: number | null
          unit?: string
          updated_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string
          preferences: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name?: string
          preferences?: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          display_name?: string
          preferences?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      salesmen: {
        Row: {
          created_at: string
          created_by: string
          deleted_at: string | null
          deleted_by: string | null
          id: string
          is_active: boolean
          name: string
          phone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          is_active?: boolean
          name: string
          phone?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          is_active?: boolean
          name?: string
          phone?: string
          updated_at?: string
        }
        Relationships: []
      }
      saved_views: {
        Row: {
          created_at: string
          created_by: string
          deleted_at: string | null
          deleted_by: string | null
          entity_type: string
          filters: NonNullable<Json>
          id: string
          name: string
          sort_by: string
          sort_direction: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          deleted_by?: string | null
          entity_type: string
          filters?: NonNullable<Json>
          id?: string
          name: string
          sort_by?: string
          sort_direction?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          deleted_by?: string | null
          entity_type?: string
          filters?: NonNullable<Json>
          id?: string
          name?: string
          sort_by?: string
          sort_direction?: string
          updated_at?: string
        }
        Relationships: []
      }
      states: {
        Row: {
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          id: string
          is_system: boolean
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          is_system?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          is_system?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      suppliers: {
        Row: {
          city_id: string
          created_at: string
          created_by: string
          deleted_at: string | null
          deleted_by: string | null
          gstin: string | null
          id: string
          name: string
          notes: string
          phone: string
          state_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          city_id: string
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          deleted_by?: string | null
          gstin?: string | null
          id?: string
          name: string
          notes?: string
          phone?: string
          state_id: string
          updated_at?: string
        }
        Update: {
          city_id?: string
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          deleted_by?: string | null
          gstin?: string | null
          id?: string
          name?: string
          notes?: string
          phone?: string
          state_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "suppliers_city_id_state_id_created_by_fkey"
            columns: ["city_id", "state_id", "created_by"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id", "state_id", "created_by"]
          },
          {
            foreignKeyName: "suppliers_state_id_fkey"
            columns: ["state_id"]
            isOneToOne: false
            referencedRelation: "states"
            referencedColumns: ["id"]
          },
        ]
      }
      trading_entries: {
        Row: {
          created_at: string
          created_by: string
          customer_id: string | null
          deleted_at: string | null
          deleted_by: string | null
          direction: string
          id: string
          item_id: string | null
          kind: string
          landed_expense: number
          notes: string
          owner_id: string
          payment_amount: number
          quantity: number
          rate: number
          supplier_id: string | null
          total_amount: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          customer_id?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          direction?: string
          id?: string
          item_id?: string | null
          kind: string
          landed_expense?: number
          notes?: string
          owner_id?: string
          payment_amount?: number
          quantity?: number
          rate?: number
          supplier_id?: string | null
          total_amount?: never
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          customer_id?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          direction?: string
          id?: string
          item_id?: string | null
          kind?: string
          landed_expense?: number
          notes?: string
          owner_id?: string
          payment_amount?: number
          quantity?: number
          rate?: number
          supplier_id?: string | null
          total_amount?: never
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "trading_entries_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trading_entries_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trading_entries_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "items_catalogue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trading_entries_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          display_name: string
          email: string
          enabled: boolean
          owner_id: string
          permissions: NonNullable<Json>
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name?: string
          email: string
          enabled?: boolean
          owner_id: string
          permissions?: NonNullable<Json>
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          display_name?: string
          email?: string
          enabled?: boolean
          owner_id?: string
          permissions?: NonNullable<Json>
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      items_catalogue: {
        Row: {
          average_cost: number | null
          category: string | null
          created_at: string | null
          created_by: string | null
          current_stock: number | null
          deleted_at: string | null
          deleted_by: string | null
          id: string | null
          is_active: boolean | null
          is_low_stock: boolean | null
          low_stock_alert: number | null
          name: string | null
          opening_cost: number | null
          opening_stock: number | null
          selling_price: number | null
          stock_value: number | null
          unit: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      stockbook_customer_balances: {
        Args: { p_offset?: number; p_query?: string }
        Returns: {
          id: string
          name: string
          outstanding: number
        }[]
      }
      stockbook_entry_window: {
        Args: {
          p_actor: string
          p_created: string
          p_creator: string
          p_now: string
        }
        Returns: boolean
      }
      stockbook_inventory: {
        Args: { p_item: string }
        Returns: {
          average_cost: number
          current_stock: number
          stock_value: number
        }[]
      }
      stockbook_is_owner: { Args: Record<PropertyKey, never>; Returns: boolean }
      stockbook_item_stats: {
        Args: Record<PropertyKey, never>
        Returns: {
          active_item_count: number
          low_stock_count: number
          opening_inventory_value: number
        }[]
      }
      stockbook_owner_id: { Args: Record<PropertyKey, never>; Returns: string }
      stockbook_permission: { Args: { p_kind: string }; Returns: boolean }
      stockbook_save_item: {
        Args: { p_cost: number; p_id: string; p_item: Json }
        Returns: string
      }
      stockbook_staff_customers: {
        Args: { p_offset?: number; p_query?: string }
        Returns: {
          id: string
          name: string
        }[]
      }
      stockbook_staff_stock: {
        Args: { p_offset?: number; p_query?: string }
        Returns: {
          current_stock: number
          id: string
          name: string
          unit: string
        }[]
      }
      stockbook_stock: {
        Args: { p_offset?: number; p_query?: string }
        Returns: {
          average_cost: number
          current_stock: number
          id: string
          name: string
          stock_value: number
          unit: string
        }[]
      }
      stockbook_supplier_names: {
        Args: { p_offset?: number; p_query?: string }
        Returns: {
          id: string
          name: string
        }[]
      }
    }
    Enums: {
      app_role: "owner" | "staff"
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
    Enums: {
      app_role: ["owner", "staff"],
    },
  },
} as const
