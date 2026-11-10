
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "analyses": {
                  Row: {
                    "created_at": string,"failure_code": string | null,"hidden": boolean,"id": string,"investigation_id": string,"origin": string,"position": number,"provenance": Json | null,"reasons": Json | null,"result": Json | null,"result_hash": string | null,"spec": NonNullable<Json>,"spec_hash": string,"status": string,"version_ids": (string)[],"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"failure_code"?: string | null,"hidden"?: boolean,"id"?: string,"investigation_id": string,"origin": string,"position": number,"provenance"?: Json | null,"reasons"?: Json | null,"result"?: Json | null,"result_hash"?: string | null,"spec": NonNullable<Json>,"spec_hash": string,"status": string,"version_ids": (string)[],"workspace_id": string
                  }
                  Update: {
                    "created_at"?: string,"failure_code"?: string | null,"hidden"?: boolean,"id"?: string,"investigation_id"?: string,"origin"?: string,"position"?: number,"provenance"?: Json | null,"reasons"?: Json | null,"result"?: Json | null,"result_hash"?: string | null,"spec"?: NonNullable<Json>,"spec_hash"?: string,"status"?: string,"version_ids"?: (string)[],"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "analyses_investigation_fk"
      columns: ["workspace_id","investigation_id"]
isOneToOne: false
      referencedRelation: "investigations"
      referencedColumns: ["workspace_id","id"]
    }
                  ]
                },"conclusions": {
                  Row: {
                    "analysis_ids": (string)[],"body": string,"created_at": string,"id": string,"investigation_id": string,"position": number,"updated_at": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "analysis_ids": (string)[],"body": string,"created_at"?: string,"id"?: string,"investigation_id": string,"position": number,"updated_at"?: string,"workspace_id": string
                  }
                  Update: {
                    "analysis_ids"?: (string)[],"body"?: string,"created_at"?: string,"id"?: string,"investigation_id"?: string,"position"?: number,"updated_at"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "conclusions_investigation_fk"
      columns: ["workspace_id","investigation_id"]
isOneToOne: false
      referencedRelation: "investigations"
      referencedColumns: ["workspace_id","id"]
    }
                  ]
                },"dataset_terms": {
                  Row: {
                    "created_at": string,"dataset_id": string,"id": string,"kind": string,"target": NonNullable<Json>,"term": string,"term_norm": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"dataset_id": string,"id"?: string,"kind": string,"target": NonNullable<Json>,"term": string,"term_norm": string,"workspace_id": string
                  }
                  Update: {
                    "created_at"?: string,"dataset_id"?: string,"id"?: string,"kind"?: string,"target"?: NonNullable<Json>,"term"?: string,"term_norm"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "dataset_terms_dataset_fk"
      columns: ["workspace_id","dataset_id"]
isOneToOne: false
      referencedRelation: "datasets"
      referencedColumns: ["workspace_id","id"]
    }
                  ]
                },"dataset_versions": {
                  Row: {
                    "column_count": number | null,"created_at": string,"created_by": string | null,"dataset_id": string,"deleted_at": string | null,"engine_version": string | null,"expires_at": string | null,"failure_reason": string | null,"id": string,"normalized_path": string | null,"normalized_sha256": string | null,"normalized_size": number | null,"original_filename": string,"original_format": string,"original_path": string | null,"original_sha256": string,"original_size": number,"parse_settings": Json | null,"parser_version": string | null,"preview": Json | null,"quality": Json | null,"ready_at": string | null,"row_count": number | null,"schema": Json | null,"status": string,"version_number": number,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "column_count"?: number | null,"created_at"?: string,"created_by"?: string | null,"dataset_id": string,"deleted_at"?: string | null,"engine_version"?: string | null,"expires_at"?: string | null,"failure_reason"?: string | null,"id"?: string,"normalized_path"?: string | null,"normalized_sha256"?: string | null,"normalized_size"?: number | null,"original_filename": string,"original_format": string,"original_path"?: string | null,"original_sha256": string,"original_size": number,"parse_settings"?: Json | null,"parser_version"?: string | null,"preview"?: Json | null,"quality"?: Json | null,"ready_at"?: string | null,"row_count"?: number | null,"schema"?: Json | null,"status": string,"version_number": number,"workspace_id": string
                  }
                  Update: {
                    "column_count"?: number | null,"created_at"?: string,"created_by"?: string | null,"dataset_id"?: string,"deleted_at"?: string | null,"engine_version"?: string | null,"expires_at"?: string | null,"failure_reason"?: string | null,"id"?: string,"normalized_path"?: string | null,"normalized_sha256"?: string | null,"normalized_size"?: number | null,"original_filename"?: string,"original_format"?: string,"original_path"?: string | null,"original_sha256"?: string,"original_size"?: number,"parse_settings"?: Json | null,"parser_version"?: string | null,"preview"?: Json | null,"quality"?: Json | null,"ready_at"?: string | null,"row_count"?: number | null,"schema"?: Json | null,"status"?: string,"version_number"?: number,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "dataset_versions_dataset_fk"
      columns: ["workspace_id","dataset_id"]
isOneToOne: false
      referencedRelation: "datasets"
      referencedColumns: ["workspace_id","id"]
    }
                  ]
                },"datasets": {
                  Row: {
                    "created_at": string,"deleted_at": string | null,"id": string,"name": string,"sample_key": string | null,"source": string,"updated_at": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"deleted_at"?: string | null,"id"?: string,"name": string,"sample_key"?: string | null,"source"?: string,"updated_at"?: string,"workspace_id": string
                  }
                  Update: {
                    "created_at"?: string,"deleted_at"?: string | null,"id"?: string,"name"?: string,"sample_key"?: string | null,"source"?: string,"updated_at"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "datasets_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"investigations": {
                  Row: {
                    "created_at": string,"dataset_id": string,"id": string,"locale": string,"question": string,"updated_at": string,"version_id": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"dataset_id": string,"id"?: string,"locale"?: string,"question": string,"updated_at"?: string,"version_id": string,"workspace_id": string
                  }
                  Update: {
                    "created_at"?: string,"dataset_id"?: string,"id"?: string,"locale"?: string,"question"?: string,"updated_at"?: string,"version_id"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "investigations_dataset_fk"
      columns: ["workspace_id","dataset_id"]
isOneToOne: false
      referencedRelation: "datasets"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "investigations_version_fk"
      columns: ["workspace_id","version_id"]
isOneToOne: false
      referencedRelation: "dataset_versions"
      referencedColumns: ["workspace_id","id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"display_name": string | null,"locale": string,"terms_accepted_at": string | null,"terms_version": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"display_name"?: string | null,"locale"?: string,"terms_accepted_at"?: string | null,"terms_version"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"display_name"?: string | null,"locale"?: string,"terms_accepted_at"?: string | null,"terms_version"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"reports": {
                  Row: {
                    "author_locale": string,"id": string,"investigation_id": string | null,"published_at": string,"schema_version": number,"share_enabled": boolean,"share_token": string | null,"share_updated_at": string | null,"snapshot": NonNullable<Json>,"source_version_ids": (string)[],"title": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_locale": string,"id"?: string,"investigation_id"?: string | null,"published_at"?: string,"schema_version"?: number,"share_enabled"?: boolean,"share_token"?: string | null,"share_updated_at"?: string | null,"snapshot": NonNullable<Json>,"source_version_ids": (string)[],"title": string,"workspace_id": string
                  }
                  Update: {
                    "author_locale"?: string,"id"?: string,"investigation_id"?: string | null,"published_at"?: string,"schema_version"?: number,"share_enabled"?: boolean,"share_token"?: string | null,"share_updated_at"?: string | null,"snapshot"?: NonNullable<Json>,"source_version_ids"?: (string)[],"title"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reports_investigation_fk"
      columns: ["workspace_id","investigation_id"]
isOneToOne: false
      referencedRelation: "investigations"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "reports_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"storage_deletions": {
                  Row: {
                    "done_at": string | null,"enqueued_at": string,"id": number,"object_path": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "done_at"?: string | null,"enqueued_at"?: string,"id"?: never,"object_path": string,"workspace_id": string
                  }
                  Update: {
                    "done_at"?: string | null,"enqueued_at"?: string,"id"?: never,"object_path"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"unrecognized_questions": {
                  Row: {
                    "column_names": (string)[],"created_at": string,"id": number,"locale": string,"question": string,"workspace_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "column_names"?: (string)[],"created_at"?: string,"id"?: never,"locale": string,"question": string,"workspace_id"?: string | null
                  }
                  Update: {
                    "column_names"?: (string)[],"created_at"?: string,"id"?: never,"locale"?: string,"question"?: string,"workspace_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "unrecognized_questions_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"workspace_members": {
                  Row: {
                    "created_at": string,"role": string,"user_id": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"role"?: string,"user_id": string,"workspace_id": string
                  }
                  Update: {
                    "created_at"?: string,"role"?: string,"user_id"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "workspace_members_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"workspaces": {
                  Row: {
                    "created_at": string,"id": string,"is_demo": boolean,"name": string,"owner_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"is_demo"?: boolean,"name": string,"owner_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"is_demo"?: boolean,"name"?: string,"owner_id"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "accept_terms":
{ Args: { "p_version": string }; Returns: undefined
                           },
"admin_stats":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"complete_storage_deletions":
{ Args: { "p_paths": (string)[] }; Returns: number
                           },
"create_dataset":
{ Args: { "p_name": string,"p_sample_key"?: string,"p_source"?: string }; Returns: string
                           },
"create_investigation":
{ Args: { "p_locale"?: string,"p_question": string,"p_version_id": string }; Returns: string
                           },
"delete_dataset":
{ Args: { "p_dataset_id": string }; Returns: undefined
                           },
"delete_investigation":
{ Args: { "p_investigation_id": string }; Returns: undefined
                           },
"delete_my_account":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"delete_report":
{ Args: { "p_report_id": string }; Returns: undefined
                           },
"delete_term":
{ Args: { "p_term_id": string }; Returns: undefined
                           },
"delete_version":
{ Args: { "p_version_id": string }; Returns: undefined
                           },
"fail_version":
{ Args: { "p_reason": string,"p_version_id": string }; Returns: undefined
                           },
"finalize_version":
{ Args: { "p_column_count": number,"p_engine_version": string,"p_parse_settings": Json,"p_parser_version": string,"p_preview": Json,"p_quality": Json,"p_row_count": number,"p_schema": Json,"p_version_id": string }; Returns: undefined
                           },
"get_shared_report":
{ Args: { "p_token": string }; Returns: Json
                           },
"get_usage":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"has_password":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"hide_analysis":
{ Args: { "p_analysis_id": string,"p_hidden"?: boolean }; Returns: undefined
                           },
"publish_report":
{ Args: { "p_investigation_id": string,"p_title"?: string }; Returns: string
                           },
"purge_expired":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"record_unrecognized_question":
{ Args: { "p_columns": (string)[],"p_locale": string,"p_question": string }; Returns: undefined
                           },
"rename_dataset":
{ Args: { "p_dataset_id": string,"p_name": string }; Returns: undefined
                           },
"reserve_version":
{ Args: { "p_dataset_id": string,"p_filename": string,"p_format": string,"p_normalized_sha256": string,"p_normalized_size": number,"p_original_sha256": string,"p_original_size": number }; Returns: Json
                           },
"save_analysis":
{ Args: { "p_failure_code"?: string,"p_investigation_id": string,"p_origin": string,"p_provenance": Json,"p_reasons": Json,"p_result": Json,"p_result_hash": string,"p_spec": Json,"p_spec_hash": string,"p_status": string,"p_version_ids": (string)[] }; Returns: string
                           },
"save_conclusions":
{ Args: { "p_investigation_id": string,"p_items": Json }; Returns: undefined
                           },
"set_report_share":
{ Args: { "p_enabled": boolean,"p_report_id": string }; Returns: string
                           },
"update_investigation_question":
{ Args: { "p_investigation_id": string,"p_question": string }; Returns: undefined
                           },
"update_profile":
{ Args: { "p_display_name"?: string,"p_locale"?: string }; Returns: undefined
                           },
"upsert_term":
{ Args: { "p_dataset_id": string,"p_kind": string,"p_target": Json,"p_term": string,"p_term_norm": string }; Returns: string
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
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
