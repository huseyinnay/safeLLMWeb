export type EngineState = 'starting' | 'ready' | 'switching' | 'error';

export interface ModelInfo {
  filename: string;
  name: string;
  architecture?: string;
  size_bytes: number;
  active: boolean;
}

export interface ModelCatalog {
  engine_state: EngineState;
  active_model: string;
  target_model?: string;
  vram_mode?: string;
  error?: string;
  can_switch: boolean;
  models: ModelInfo[];
}
