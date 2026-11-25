
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "appointments": {
                  Row: {
                    "business_id": string,"created_at": string,"id": string,"lead_id": string,"notes": string,"scheduled_end": string,"scheduled_start": string,"service_id": string,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "business_id": string,"created_at"?: string,"id"?: string,"lead_id": string,"notes"?: string,"scheduled_end": string,"scheduled_start": string,"service_id": string,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "business_id"?: string,"created_at"?: string,"id"?: string,"lead_id"?: string,"notes"?: string,"scheduled_end"?: string,"scheduled_start"?: string,"service_id"?: string,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "appointments_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "appointments_lead_id_business_id_fkey"
      columns: ["lead_id","business_id"]
isOneToOne: false
      referencedRelation: "leads"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "appointments_service_id_business_id_fkey"
      columns: ["service_id","business_id"]
isOneToOne: false
      referencedRelation: "services"
      referencedColumns: ["id","business_id"]
    }
                  ]
                },"businesses": {
                  Row: {
                    "address": string | null,"booking_mode": string,"buffer_minutes": number,"business_hours": NonNullable<Json>,"closed_dates": (string)[],"created_at": string,"description": string,"email": string | null,"id": string,"max_advance_days": number,"min_notice_minutes": number,"name": string,"phone": string | null,"slot_interval_minutes": number,"slug": string,"timezone": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"booking_mode"?: string,"buffer_minutes"?: number,"business_hours"?: NonNullable<Json>,"closed_dates"?: (string)[],"created_at"?: string,"description"?: string,"email"?: string | null,"id"?: string,"max_advance_days"?: number,"min_notice_minutes"?: number,"name": string,"phone"?: string | null,"slot_interval_minutes"?: number,"slug": string,"timezone"?: string,"updated_at"?: string
                  }
                  Update: {
                    "address"?: string | null,"booking_mode"?: string,"buffer_minutes"?: number,"business_hours"?: NonNullable<Json>,"closed_dates"?: (string)[],"created_at"?: string,"description"?: string,"email"?: string | null,"id"?: string,"max_advance_days"?: number,"min_notice_minutes"?: number,"name"?: string,"phone"?: string | null,"slot_interval_minutes"?: number,"slug"?: string,"timezone"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"conversation_leads": {
                  Row: {
                    "business_id": string,"conversation_id": string,"created_at": string,"lead_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "business_id": string,"conversation_id": string,"created_at"?: string,"lead_id": string
                  }
                  Update: {
                    "business_id"?: string,"conversation_id"?: string,"created_at"?: string,"lead_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "conversation_leads_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "conversation_leads_conversation_id_business_id_fkey"
      columns: ["conversation_id","business_id"]
isOneToOne: false
      referencedRelation: "conversations"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "conversation_leads_lead_id_business_id_fkey"
      columns: ["lead_id","business_id"]
isOneToOne: false
      referencedRelation: "leads"
      referencedColumns: ["id","business_id"]
    }
                  ]
                },"conversations": {
                  Row: {
                    "business_id": string,"created_at": string,"id": string,"lead_id": string | null,"locked_until": string | null,"session_id": string,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "business_id": string,"created_at"?: string,"id"?: string,"lead_id"?: string | null,"locked_until"?: string | null,"session_id": string,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "business_id"?: string,"created_at"?: string,"id"?: string,"lead_id"?: string | null,"locked_until"?: string | null,"session_id"?: string,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "conversations_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "conversations_lead_id_business_id_fkey"
      columns: ["lead_id","business_id"]
isOneToOne: false
      referencedRelation: "leads"
      referencedColumns: ["id","business_id"]
    }
                  ]
                },"email_deliveries": {
                  Row: {
                    "attempts": number,"business_id": string,"created_at": string,"dedupe_key": string,"event_id": string | null,"id": string,"last_error": string | null,"locked_until": string | null,"provider_id": string | null,"recipient": string,"sent_at": string | null,"status": string,"template": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"business_id": string,"created_at"?: string,"dedupe_key": string,"event_id"?: string | null,"id"?: string,"last_error"?: string | null,"locked_until"?: string | null,"provider_id"?: string | null,"recipient": string,"sent_at"?: string | null,"status"?: string,"template": string,"updated_at"?: string
                  }
                  Update: {
                    "attempts"?: number,"business_id"?: string,"created_at"?: string,"dedupe_key"?: string,"event_id"?: string | null,"id"?: string,"last_error"?: string | null,"locked_until"?: string | null,"provider_id"?: string | null,"recipient"?: string,"sent_at"?: string | null,"status"?: string,"template"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "email_deliveries_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "email_deliveries_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "outbox_events"
      referencedColumns: ["id"]
    }
                  ]
                },"event_deliveries": {
                  Row: {
                    "attempts": number,"channel": string,"created_at": string,"delivered_at": string | null,"event_id": string,"id": string,"last_error": string | null,"locked_until": string | null,"next_attempt_at": string,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"channel": string,"created_at"?: string,"delivered_at"?: string | null,"event_id": string,"id"?: string,"last_error"?: string | null,"locked_until"?: string | null,"next_attempt_at"?: string,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "attempts"?: number,"channel"?: string,"created_at"?: string,"delivered_at"?: string | null,"event_id"?: string,"id"?: string,"last_error"?: string | null,"locked_until"?: string | null,"next_attempt_at"?: string,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_deliveries_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "outbox_events"
      referencedColumns: ["id"]
    }
                  ]
                },"lead_notes": {
                  Row: {
                    "author_id": string | null,"business_id": string,"content": string,"created_at": string,"id": string,"lead_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id"?: string | null,"business_id": string,"content": string,"created_at"?: string,"id"?: string,"lead_id": string
                  }
                  Update: {
                    "author_id"?: string | null,"business_id"?: string,"content"?: string,"created_at"?: string,"id"?: string,"lead_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "lead_notes_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "lead_notes_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "lead_notes_lead_id_business_id_fkey"
      columns: ["lead_id","business_id"]
isOneToOne: false
      referencedRelation: "leads"
      referencedColumns: ["id","business_id"]
    }
                  ]
                },"leads": {
                  Row: {
                    "address": string | null,"business_id": string,"created_at": string,"customer_name": string,"description": string,"email": string,"id": string,"idempotency_key": string,"phone": string,"qualification_data": NonNullable<Json>,"service_id": string | null,"source": string,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"business_id": string,"created_at"?: string,"customer_name": string,"description": string,"email": string,"id"?: string,"idempotency_key": string,"phone": string,"qualification_data"?: NonNullable<Json>,"service_id"?: string | null,"source"?: string,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "address"?: string | null,"business_id"?: string,"created_at"?: string,"customer_name"?: string,"description"?: string,"email"?: string,"id"?: string,"idempotency_key"?: string,"phone"?: string,"qualification_data"?: NonNullable<Json>,"service_id"?: string | null,"source"?: string,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "leads_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "leads_service_id_business_id_fkey"
      columns: ["service_id","business_id"]
isOneToOne: false
      referencedRelation: "services"
      referencedColumns: ["id","business_id"]
    }
                  ]
                },"messages": {
                  Row: {
                    "client_message_id": string | null,"content": string,"conversation_id": string,"created_at": string,"id": string,"role": string,"seq": number,"tool_input": Json | null,"tool_name": string | null,"tool_result": Json | null,"tool_use_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "client_message_id"?: string | null,"content"?: string,"conversation_id": string,"created_at"?: string,"id"?: string,"role": string,"seq"?: never,"tool_input"?: Json | null,"tool_name"?: string | null,"tool_result"?: Json | null,"tool_use_id"?: string | null
                  }
                  Update: {
                    "client_message_id"?: string | null,"content"?: string,"conversation_id"?: string,"created_at"?: string,"id"?: string,"role"?: string,"seq"?: never,"tool_input"?: Json | null,"tool_name"?: string | null,"tool_result"?: Json | null,"tool_use_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "messages_conversation_id_fkey"
      columns: ["conversation_id"]
isOneToOne: false
      referencedRelation: "conversations"
      referencedColumns: ["id"]
    }
                  ]
                },"outbox_events": {
                  Row: {
                    "aggregate_id": string,"business_id": string,"created_at": string,"event_type": string,"id": string,"payload": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "aggregate_id": string,"business_id": string,"created_at"?: string,"event_type": string,"id"?: string,"payload": NonNullable<Json>
                  }
                  Update: {
                    "aggregate_id"?: string,"business_id"?: string,"created_at"?: string,"event_type"?: string,"id"?: string,"payload"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "outbox_events_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "business_id": string,"created_at": string,"email": string,"full_name": string,"id": string,"role": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "business_id": string,"created_at"?: string,"email": string,"full_name"?: string,"id": string,"role"?: string,"updated_at"?: string
                  }
                  Update: {
                    "business_id"?: string,"created_at"?: string,"email"?: string,"full_name"?: string,"id"?: string,"role"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "profiles_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"rate_limits": {
                  Row: {
                    "count": number,"key": string,"window_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "count": number,"key": string,"window_start": string
                  }
                  Update: {
                    "count"?: number,"key"?: string,"window_start"?: string
                  }
                  Relationships: [
                    
                  ]
                },"services": {
                  Row: {
                    "active": boolean,"business_id": string,"created_at": string,"description": string,"estimated_duration": number,"id": string,"name": string,"price_from": number | null,"price_to": number | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"business_id": string,"created_at"?: string,"description"?: string,"estimated_duration"?: number,"id"?: string,"name": string,"price_from"?: number | null,"price_to"?: number | null,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"business_id"?: string,"created_at"?: string,"description"?: string,"estimated_duration"?: number,"id"?: string,"name"?: string,"price_from"?: number | null,"price_to"?: number | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "services_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"webhook_receipts": {
                  Row: {
                    "created_at": string,"event_id": string,"event_type": string,"last_error": string | null,"locked_until": string | null,"source": string,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_id": string,"event_type": string,"last_error"?: string | null,"locked_until"?: string | null,"source"?: string,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"event_id"?: string,"event_type"?: string,"last_error"?: string | null,"locked_until"?: string | null,"source"?: string,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "book_appointment":
{ Args: { "p_business_id": string,"p_conversation_id"?: string,"p_end": string,"p_lead_id": string,"p_notes"?: string,"p_service_id": string,"p_start": string }; Returns: {
              "appointment_id": string,"appointment_status": string,"duplicate": boolean
            }[]
                           },
"check_rate_limit":
{ Args: { "p_key": string,"p_limit": number,"p_window_seconds": number }; Returns: boolean
                           },
"claim_email":
{ Args: { "p_business_id": string,"p_dedupe_key": string,"p_event_id": string,"p_recipient": string,"p_template": string }; Returns: boolean
                           },
"claim_event_deliveries":
{ Args: { "p_business_id"?: string,"p_lease_seconds"?: number,"p_limit"?: number }; Returns: {
              "attempts": number,"business_id": string,"channel": string,"delivery_id": string,"event_created_at": string,"event_id": string,"event_type": string,"payload": Json
            }[]
                           },
"claim_webhook":
{ Args: { "p_event_id": string,"p_event_type": string }; Returns: string
                           },
"create_business":
{ Args: { "p_full_name": string,"p_name": string,"p_slug": string,"p_timezone": string }; Returns: string
                           },
"create_lead":
{ Args: { "p_address"?: string,"p_business_id": string,"p_conversation_id"?: string,"p_customer_name": string,"p_description": string,"p_email": string,"p_idempotency_key": string,"p_phone": string,"p_qualification"?: Json,"p_service_id"?: string,"p_source"?: string }; Returns: {
              "duplicate": boolean,"lead_id": string
            }[]
                           },
"dashboard_stats":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_available_slots":
{ Args: { "p_business_id": string,"p_date": string,"p_duration_minutes": number }; Returns: {
              "slot_end": string,"slot_start": string
            }[]
                           },
"lock_conversation":
{ Args: { "p_id": string,"p_seconds": number }; Returns: boolean
                           },
"set_appointment_status":
{ Args: { "p_appointment_id": string,"p_status": string }; Returns: string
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

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            
          }
        }
} as const
