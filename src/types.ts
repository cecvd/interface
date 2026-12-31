export interface EdgeReport {
  edge_id: string;
  queue_len: number;
  cpu_util: number;
  ts: number;
}

export type EdgePhase = "healthy" | "overloaded" | "crashed" | "restarting";

export interface EdgeState {
  url: string;
  alive: boolean;
  report: EdgeReport | null;
  phase?: EdgePhase;
  restarts?: number;
}

export type ControllerState = Record<string, EdgeState>;

export type LoadKey = "normal" | "busy" | "overloaded" | "empty";

export interface LoadInfo {
  key: LoadKey;
  label: string;
}

export type LogLevel = "DEBUG" | "INFO" | "WARN" | "ERROR";

export interface LogEntry {
  id?: string;
  edge_id: string;
  level: string;
  msg: string;
  ts: number | string;
  fields?: Record<string, unknown>;
}

export const MAX_QUEUE = 100;
export const QUEUE_BUSY = 60;
export const QUEUE_OVERLOAD = 80;
export const CPU_BUSY = 65;
export const CPU_OVERLOAD = 85;
export const POLL_MS = 1000;
export const LOG_LIMIT = 200;
