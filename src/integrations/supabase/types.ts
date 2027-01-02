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
          item_categories: string[] | null
          item_units: string[] | null
          owner_id: string
          phone: string
          state_id: string | null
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
          item_categories?: string[] | null
          item_units?: string[] | null
          owner_id: string
          phone?: string
          state_id?: string | null
          updated_at?: string
        }
        Update: {
          address?: string
          company_name?: string
          email?: string
          financial_year_start?: number
          gst_enabled?: boolean
          gstin?: string
          item_categories?: string[] | null
          item_units?: string[] | null
          owner_id?: string
          phone?: string
          state_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_settings_state_id_fkey"
            columns: ["state_id"]
            isOneToOne: false
            referencedRelation: "states"
            referencedColumns: ["id"]
          },
        ]
      }
      customers: {
        Row: {
          city_id: string
          created_at: string
          created_by: string
          credit_days: number
          credit_limit: number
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
          credit_limit?: number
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
          credit_limit?: number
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
          colours: NonNullable<Json>
          created_at: string
          created_by: string
          deleted_at: string | null
          deleted_by: string | null
          gst_rate: number
          hsn_code: string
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
          colours?: NonNullable<Json>
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          deleted_by?: string | null
          gst_rate?: number
          hsn_code?: string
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
          colours?: NonNullable<Json>
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          deleted_by?: string | null
          gst_rate?: number
          hsn_code?: string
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
      purchase_charge_additions: {
        Row: {
          allocation_method: string
          amount: number
          charges: NonNullable<Json>
          created_at: string
          created_by: string
          deleted_at: string | null
          deleted_by: string | null
          id: string
          notes: string
          owner_id: string
          purchase_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allocation_method: string
          amount: number
          charges: NonNullable<Json>
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          notes?: string
          owner_id: string
          purchase_id: string
          updated_at?: string
        }
        Update: {
          allocation_method?: string
          amount?: number
          charges?: NonNullable<Json>
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          notes?: string
          owner_id?: string
          purchase_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_charge_additions_purchase_id_fkey"
            columns: ["purchase_id"]
            isOneToOne: false
            referencedRelation: "purchase_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_charge_additions_purchase_id_fkey"
            columns: ["purchase_id"]
            isOneToOne: false
            referencedRelation: "purchases"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_charge_splits: {
        Row: {
          addition_id: string
          amount: number
          id: string
          line_id: string
          owner_id: string
        }
        ComputedFields: never
        Insert: {
          addition_id: string
          amount: number
          id?: string
          line_id: string
          owner_id: string
        }
        Update: {
          addition_id?: string
          amount?: number
          id?: string
          line_id?: string
          owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_charge_splits_addition_id_fkey"
            columns: ["addition_id"]
            isOneToOne: false
            referencedRelation: "purchase_charge_additions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_charge_splits_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "purchase_lines"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_lines: {
        Row: {
          allocated_extra: number
          base_amount: number
          colours: NonNullable<Json>
          created_at: string
          created_by: string
          deleted_at: string | null
          deleted_by: string | null
          id: string
          item_id: string
          item_name: string
          owner_id: string
          position: number
          purchase_id: string
          quantity: number
          rate: number
          unit: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allocated_extra: number
          base_amount: number
          colours?: NonNullable<Json>
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          item_id: string
          item_name: string
          owner_id: string
          position: number
          purchase_id: string
          quantity: number
          rate: number
          unit: string
          updated_at?: string
        }
        Update: {
          allocated_extra?: number
          base_amount?: number
          colours?: NonNullable<Json>
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          item_id?: string
          item_name?: string
          owner_id?: string
          position?: number
          purchase_id?: string
          quantity?: number
          rate?: number
          unit?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_lines_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_lines_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "items_catalogue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_lines_purchase_id_fkey"
            columns: ["purchase_id"]
            isOneToOne: false
            referencedRelation: "purchase_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_lines_purchase_id_fkey"
            columns: ["purchase_id"]
            isOneToOne: false
            referencedRelation: "purchases"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_payments: {
        Row: {
          amount: number
          created_at: string
          created_by: string
          deleted_at: string | null
          deleted_by: string | null
          id: string
          notes: string
          owner_id: string
          payment_date: string
          purchase_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          notes?: string
          owner_id: string
          payment_date: string
          purchase_id: string
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          notes?: string
          owner_id?: string
          payment_date?: string
          purchase_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_payments_purchase_id_fkey"
            columns: ["purchase_id"]
            isOneToOne: false
            referencedRelation: "purchase_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_payments_purchase_id_fkey"
            columns: ["purchase_id"]
            isOneToOne: false
            referencedRelation: "purchases"
            referencedColumns: ["id"]
          },
        ]
      }
      purchases: {
        Row: {
          allocation_method: string
          charges: NonNullable<Json>
          created_at: string
          created_by: string
          currency: string
          deleted_at: string | null
          deleted_by: string | null
          due_date: string | null
          exchange_rate: number
          id: string
          initial_extra: number
          invoice_amount: number
          notes: string
          owner_id: string
          purchase_date: string
          purchase_type: string
          supplier_id: string
          supplier_name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allocation_method: string
          charges?: NonNullable<Json>
          created_at?: string
          created_by?: string
          currency: string
          deleted_at?: string | null
          deleted_by?: string | null
          due_date?: string | null
          exchange_rate: number
          id?: string
          initial_extra?: number
          invoice_amount?: number
          notes?: string
          owner_id?: string
          purchase_date: string
          purchase_type: string
          supplier_id: string
          supplier_name: string
          updated_at?: string
        }
        Update: {
          allocation_method?: string
          charges?: NonNullable<Json>
          created_at?: string
          created_by?: string
          currency?: string
          deleted_at?: string | null
          deleted_by?: string | null
          due_date?: string | null
          exchange_rate?: number
          id?: string
          initial_extra?: number
          invoice_amount?: number
          notes?: string
          owner_id?: string
          purchase_date?: string
          purchase_type?: string
          supplier_id?: string
          supplier_name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchases_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_cost_snapshots: {
        Row: {
          captured_at: string
          entry_id: string
          owner_id: string
          unit_cost: number
        }
        ComputedFields: never
        Insert: {
          captured_at?: string
          entry_id: string
          owner_id: string
          unit_cost: number
        }
        Update: {
          captured_at?: string
          entry_id?: string
          owner_id?: string
          unit_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "sale_cost_snapshots_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: true
            referencedRelation: "trading_entries"
            referencedColumns: ["id"]
          },
        ]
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
          bill_no: string | null
          bilty_no: string
          charge_type: string | null
          colours: NonNullable<Json>
          created_at: string
          created_by: string
          customer_id: string | null
          deleted_at: string | null
          deleted_by: string | null
          direction: string
          entry_date: string
          gst_amount: number
          gst_rate: number
          gst_rate_manual: boolean
          id: string
          is_opening: boolean
          item_id: string | null
          kind: string
          landed_expense: number
          notes: string
          owner_id: string
          payment_amount: number
          quantity: number
          rate: number
          salesman_id: string | null
          supplier_id: string | null
          total_amount: number | null
          transport_name: string
          updated_at: string
          with_gst: boolean
        }
        ComputedFields: never
        Insert: {
          bill_no?: string | null
          bilty_no?: string
          charge_type?: string | null
          colours?: NonNullable<Json>
          created_at?: string
          created_by?: string
          customer_id?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          direction?: string
          entry_date?: string
          gst_amount?: number
          gst_rate?: number
          gst_rate_manual?: boolean
          id?: string
          is_opening?: boolean
          item_id?: string | null
          kind: string
          landed_expense?: number
          notes?: string
          owner_id?: string
          payment_amount?: number
          quantity?: number
          rate?: number
          salesman_id?: string | null
          supplier_id?: string | null
          total_amount?: never
          transport_name?: string
          updated_at?: string
          with_gst?: boolean
        }
        Update: {
          bill_no?: string | null
          bilty_no?: string
          charge_type?: string | null
          colours?: NonNullable<Json>
          created_at?: string
          created_by?: string
          customer_id?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          direction?: string
          entry_date?: string
          gst_amount?: number
          gst_rate?: number
          gst_rate_manual?: boolean
          id?: string
          is_opening?: boolean
          item_id?: string | null
          kind?: string
          landed_expense?: number
          notes?: string
          owner_id?: string
          payment_amount?: number
          quantity?: number
          rate?: number
          salesman_id?: string | null
          supplier_id?: string | null
          total_amount?: never
          transport_name?: string
          updated_at?: string
          with_gst?: boolean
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
            foreignKeyName: "trading_entries_salesman_id_fkey"
            columns: ["salesman_id"]
            isOneToOne: false
            referencedRelation: "salesmen"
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
      purchase_summary: {
        Row: {
          allocation_method: string | null
          amount_paid: number | null
          charges: Json | null
          created_at: string | null
          created_by: string | null
          currency: string | null
          deleted_at: string | null
          deleted_by: string | null
          due_date: string | null
          exchange_rate: number | null
          extra_total: number | null
          id: string | null
          initial_extra: number | null
          invoice_amount: number | null
          notes: string | null
          owner_id: string | null
          pending_amount: number | null
          purchase_date: string | null
          purchase_type: string | null
          supplier_id: string | null
          supplier_name: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          allocation_method?: string | null
          amount_paid?: never
          charges?: Json | null
          created_at?: string | null
          created_by?: string | null
          currency?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          due_date?: string | null
          exchange_rate?: number | null
          extra_total?: never
          id?: string | null
          initial_extra?: number | null
          invoice_amount?: number | null
          notes?: string | null
          owner_id?: string | null
          pending_amount?: never
          purchase_date?: string | null
          purchase_type?: string | null
          supplier_id?: string | null
          supplier_name?: string | null
          updated_at?: string | null
        }
        Update: {
          allocation_method?: string | null
          amount_paid?: never
          charges?: Json | null
          created_at?: string | null
          created_by?: string | null
          currency?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          due_date?: string | null
          exchange_rate?: number | null
          extra_total?: never
          id?: string | null
          initial_extra?: number | null
          invoice_amount?: number | null
          notes?: string | null
          owner_id?: string | null
          pending_amount?: never
          purchase_date?: string | null
          purchase_type?: string | null
          supplier_id?: string | null
          supplier_name?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "purchases_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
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
      stockbook_add_purchase_charges: {
        Args: {
          p_charges: Json
          p_id: string
          p_manual: Json
          p_method: string
          p_notes: string
        }
        Returns: string
      }
      stockbook_archive_purchase: {
        Args: { p_id: string; p_restore?: boolean }
        Returns: undefined
      }
      stockbook_archive_purchase_payment: {
        Args: { p_id: string; p_restore?: boolean }
        Returns: undefined
      }
      stockbook_check_colours: {
        Args: {
          p_colours: Json
          p_item: string
          p_kept: Json
          p_owner: string
          p_quantity: number
        }
        Returns: Json
      }
      stockbook_city_options: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          name: string
          state_id: string
          state_name: string
        }[]
      }
      stockbook_colour_moves: {
        Args: { p_item: string }
        Returns: {
          colour_id: string
          moved: number
        }[]
      }
      stockbook_customer_balances: {
        Args: { p_offset?: number; p_query?: string }
        Returns: {
          id: string
          name: string
          outstanding: number
        }[]
      }
      stockbook_customer_credit: {
        Args: { p_customer: string }
        Returns: {
          credit_days: number
          credit_limit: number
          outstanding: number
        }[]
      }
      stockbook_customer_has_gstin: {
        Args: { p_customer: string }
        Returns: boolean
      }
      stockbook_customer_outstanding: {
        Args: { p_customer: string; p_owner: string }
        Returns: number
      }
      stockbook_customer_salesman: {
        Args: { p_customer: string }
        Returns: string
      }
      stockbook_entry_names: {
        Args: { p_ids: string[] }
        Returns: {
          customer_name: string
          id: string
          item_name: string
          item_unit: string
          salesman_name: string
          supplier_name: string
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
      stockbook_inventory_replay: {
        Args: {
          p_exclude?: string
          p_item: string
          p_owner: string
          p_until?: string
        }
        Returns: {
          average_cost: number
          current_stock: number
          stock_value: number
        }[]
      }
      stockbook_inventory_replay_at: {
        Args: {
          p_exclude?: string
          p_item: string
          p_owner: string
          p_until_at?: string
          p_until_date?: string
        }
        Returns: {
          average_cost: number
          current_stock: number
          stock_value: number
        }[]
      }
      stockbook_invoice_data: { Args: { p_entry: string }; Returns: Json }
      stockbook_is_owner: { Args: Record<PropertyKey, never>; Returns: boolean }
      stockbook_item_colours: {
        Args: { p_ids?: string[] }
        Returns: {
          colours: Json
          id: string
        }[]
      }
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
      stockbook_purchase_access: {
        Args: { p_action: string; p_id: string }
        Returns: {
          allocation_method: string
          charges: NonNullable<Json>
          created_at: string
          created_by: string
          currency: string
          deleted_at: string | null
          deleted_by: string | null
          due_date: string | null
          exchange_rate: number
          id: string
          initial_extra: number
          invoice_amount: number
          notes: string
          owner_id: string
          purchase_date: string
          purchase_type: string
          supplier_id: string
          supplier_name: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "purchases"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      stockbook_purchase_charge_total: {
        Args: { p_charges: Json; p_type: string }
        Returns: number
      }
      stockbook_purchase_payment: {
        Args: {
          p_amount: number
          p_date: string
          p_id: string
          p_notes: string
        }
        Returns: string
      }
      stockbook_purchase_stats: {
        Args: Record<PropertyKey, never>
        Returns: {
          invoice_total: number
          landed_total: number
          overdue_count: number
          paid_total: number
          pending_total: number
        }[]
      }
      stockbook_quick_add_customer: {
        Args: {
          p_city: string
          p_gstin?: string
          p_name: string
          p_phone: string
        }
        Returns: string
      }
      stockbook_read_item_colours: {
        Args: { p_colours: Json; p_item: string }
        Returns: Json
      }
      stockbook_salesman_names: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          name: string
        }[]
      }
      stockbook_save_item: {
        Args: { p_cost: number; p_id: string; p_item: Json }
        Returns: string
      }
      stockbook_save_purchase: {
        Args: { p_data: Json; p_id: string; p_lines: Json }
        Returns: string
      }
      stockbook_save_purchase_colours: {
        Args: { p_data: Json; p_id: string; p_lines: Json }
        Returns: string
      }
      stockbook_set_bill_lr: {
        Args: { p_bilty: string; p_ids: string[] }
        Returns: number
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
      stockbook_supplier_balances: {
        Args: { p_offset?: number; p_query?: string }
        Returns: {
          amount_paid: number
          id: string
          invoice_amount: number
          name: string
          next_due: string
          pending_amount: number
        }[]
      }
      stockbook_supplier_names: {
        Args: { p_offset?: number; p_query?: string }
        Returns: {
          id: string
          name: string
        }[]
      }
      stockbook_team_names: {
        Args: Record<PropertyKey, never>
        Returns: {
          name: string
          role: string
          user_id: string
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
