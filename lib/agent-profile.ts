import { z } from 'zod';

export const BUILTIN_RUNTIME = 'builtin-agent';
export const STATION_RUNTIME = 'coze-studio';
export const EXTERNAL_RUNTIMES = ['coze-agent', 'agentverse-link'] as const;

export function isExternalRuntime(runtime?: string | null) {
  return runtime === 'coze-agent' || runtime === 'agentverse-link';
}

/** 新的站内智能体统一走 Coze 工作台，通过 bot_id 绑定。 */
export function isStationRuntime(runtime?: string | null) {
  return runtime === STATION_RUNTIME;
}

/** 历史轻量智能体：保留只读兼容，不再允许新作品选择。 */
export function isLegacyBuiltin(runtime?: string | null) {
  return runtime === BUILTIN_RUNTIME;
}

export const agentProfileSchema = z.object({
  instructions: z.string().trim().min(20, '人设与指令至少需要 20 个字').max(6000),
  greeting: z.string().trim().max(500).default(''),
  temperature: z.number().min(0).max(1.5).default(0.6),
  maxTokens: z.number().int().min(100).max(2000).default(800),
});

export type AgentProfileInput = z.infer<typeof agentProfileSchema>;

export type AgentProfileRow = {
  instructions: string;
  greeting: string;
  temperature: number;
  max_tokens: number;
};

export function isAgentReady(
  profile?: { instructions?: string | null } | null,
  connection?: { base_url?: string | null; model?: string | null } | null,
) {
  return !!profile?.instructions?.trim() && !!connection?.base_url?.trim() && !!connection?.model?.trim();
}
