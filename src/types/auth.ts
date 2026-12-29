export type UserRole = 'user' | 'admin';

export interface User {
  id: string;
  username: string;
  display_name: string;
  role: UserRole;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface HealthStatus {
  status: 'ok' | 'degraded';
  auth_db: boolean;
  chat_service: boolean;
  memory_service: boolean;
  prompt_logging: string;
}
