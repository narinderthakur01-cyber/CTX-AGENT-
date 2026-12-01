export interface User {
  id: string;
  email: string;
  full_name: string;
  preferred_theme: "light" | "dark";
  created_at: string;
}

export interface AuthTokensResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  user: User;
}

export interface GuestSessionResponse {
  session_id: string;
  guest_token?: string;
  workspace_id: string;
  document_count: number;
  message_count: number;
  max_documents: number;
  max_messages: number;
  expires_at: string;
}

export interface Workspace {
  id: string;
  name: string;
  description: string | null;
  document_count: number;
  created_at: string;
  updated_at: string;
}

export interface DocumentItem {
  id: string;
  workspace_id: string;
  title: string;
  source_type: string;
  source_url: string | null;
  original_filename: string | null;
  char_count: number;
  token_estimate: number;
  chunk_count: number;
  embedding_model?: string | null;
  status: "pending" | "processing" | "completed" | "failed";
  error_message: string | null;
  metadata_json: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface DocumentPreview {
  id: string;
  title: string;
  source_type: string;
  source_url: string | null;
  extracted_text: string;
  char_count: number;
  preview_note: string;
}

export interface Citation {
  id: string;
  document_id: string | null;
  chunk_id: string | null;
  citation_label: string;
  document_title: string;
  page_number: number | null;
  section_title: string | null;
  paragraph_index: number | null;
  source_url: string | null;
  excerpt: string;
  source_deleted: boolean;
}

export type GroundingStatus =
  | "ANSWERED"
  | "PARTIALLY_ANSWERED"
  | "INSUFFICIENT_EVIDENCE"
  | "OUT_OF_CONTEXT"
  | "NEEDS_CLARIFICATION"
  | "CONFLICTING_EVIDENCE"
  | "ERROR";

export interface Message {
  id: string;
  conversation_id: string;
  role: "user" | "assistant";
  content: string;
  status: GroundingStatus | null;
  routing_mode: string | null;
  intent: string | null;
  calculations_json: Array<Record<string, unknown>>;
  suggested_followups_json: string[];
  latency_ms: number | null;
  citations: Citation[];
  created_at: string;
}

export interface ConversationSummary {
  id: string;
  workspace_id: string;
  title: string;
  scope_mode: "single" | "selected" | "workspace";
  selected_document_ids: string[];
  created_at: string;
  updated_at: string;
}

export interface ConversationDetail extends ConversationSummary {
  messages: Message[];
}

export interface AskResponse {
  conversation_id: string;
  user_message: Message;
  assistant_message: Message;
}

export type OrbState =
  | "idle"
  | "typing"
  | "processing"
  | "answered"
  | "insufficient"
  | "error";
