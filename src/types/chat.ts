export interface ChatSession {
  session_id: string;
  user_id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export type MessageRole = 'user' | 'assistant';

export interface ChatMessage {
  id: number;
  session_id: string;
  user_id: string;
  role: MessageRole;
  content: string;
  created_at: string;
  streaming?: boolean;
}

export type MemoryCategory = 'profile' | 'work' | 'preference' | 'goal' | 'general' | string;

export interface MemoryItem {
  id: number;
  user_id: string;
  category: MemoryCategory;
  fact: string;
  created_at: string;
  updated_at: string;
}

export interface TokenUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
}

export interface StreamMetaPayload {
  type: 'meta';
  session_id: string;
  memories_used?: number;
  history_messages_used?: number;
}

export interface StreamDonePayload {
  type: 'done';
  session_id: string;
  memories_used?: number;
  history_messages_used?: number;
  model?: string;
  usage?: TokenUsage;
}

export interface StreamChatOptions {
  sessionId?: string;
  message: string;
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  onMeta?: (meta: StreamMetaPayload) => void;
  onDelta?: (delta: string) => void;
  onDone?: (done: StreamDonePayload) => void;
}
