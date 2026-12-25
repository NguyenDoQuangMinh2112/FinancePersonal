import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { envSchema, type AppEnv } from '../../../config/env';
import { LlmGatewayService } from '../llm/llm-gateway.service';
import { runLane, type LaneReport } from './eval-llm';

/**
 * `pnpm --filter @finmate/api eval:llm [provider…]`: the fixed questions against each provider
 * with a key in `.env`. Run by hand only: it calls the real providers and spends their quota.
 */
const LANES: Record<string, (env: Partial<AppEnv>) => Partial<AppEnv> | null> = {
  groq: (env) => (env.GROQ_CLOUD_API_KEY ? { MILO_LLM_PROVIDER: 'groq' } : null),
  cloudflare: (env) =>
    env.CLOUDFLARE_API_TOKEN && env.CLOUDFLARE_ACCOUNT_ID
      ? { MILO_LLM_PROVIDER: 'cloudflare' }
      : null,
  'cloudflare-reasoning': (env) =>
    env.CLOUDFLARE_API_TOKEN && env.CLOUDFLARE_ACCOUNT_ID
      ? {
          MILO_LLM_PROVIDER: 'cloudflare',
          CLOUDFLARE_CHAT_MODEL: env.CLOUDFLARE_REASONING_MODEL,
        }
      : null,
  mistral: (env) => (env.MISTRAL_API_KEY ? { MILO_LLM_PROVIDER: 'mistral' } : null),
  gemini: (env) => (env.GEMINI_API_KEY ? { MILO_LLM_PROVIDER: 'gemini' } : null),
};

const percent = (part: number, whole: number) =>
  whole === 0 ? '—' : `${Math.round((part / whole) * 100)}%`;

function row(report: LaneReport) {
  const answered = report.cases - report.unanswered;
  return {
    'Trả lời': `${answered}/${report.cases}`,
    'Đúng công cụ': percent(report.correctTools, answered),
    'Qua kiểm ngay': percent(report.verifiedFirstTime, report.verified),
    'Đúng ví/danh mục': percent(report.entityBound, report.verified),
    'Nguồn router': Object.entries(report.routerSources)
      .map(([source, count]) => `${source} ×${count}`)
      .join(', '),
    'TB (ms)': answered === 0 ? '—' : Math.round(report.latencyMs / answered),
    'Token vào': report.promptTokens,
    'Token ra': report.completionTokens,
    'Neuron (ước tính)': report.estimatedNeurons?.toFixed(1) ?? '—',
    'Lỗi 429/fallback':
      Object.entries(report.errors)
        .map(([reason, count]) => `${reason} ×${count}`)
        .join(', ') || '0',
  };
}

async function main(): Promise<void> {
  // The gateway's per-call log lines would bury the table.
  Logger.overrideLogger(false);
  if (existsSync('../../.env')) process.loadEnvFile('../../.env');
  // Everything but what only the server needs. Not `.partial()`: it drops the defaults.
  const env: Partial<AppEnv> = envSchema
    .omit({ DATABASE_URL: true, JWT_ACCESS_SECRET: true, WEB_ORIGIN: true })
    .parse(process.env);

  const wanted = process.argv.slice(2);
  const unknown = wanted.filter((name) => !Object.hasOwn(LANES, name));
  if (unknown.length > 0) {
    throw new Error(`Không có làn ${unknown.join(', ')}. Chọn: ${Object.keys(LANES).join(', ')}.`);
  }
  const lanes = Object.entries(LANES).flatMap(([name, configure]) => {
    if (wanted.length > 0 && !wanted.includes(name)) return [];
    const overrides = configure(env);
    if (!overrides) console.log(`Bỏ qua ${name}: chưa cấu hình key.`);
    return overrides ? [{ name, values: { ...env, ...overrides } }] : [];
  });
  if (lanes.length === 0) return;

  console.log(
    `Đang chạy ${lanes.map((lane) => lane.name).join(', ')}; gói free có thể mất vài phút…`,
  );
  // Providers have separate quotas, so they run side by side. The two Cloudflare ones share the
  // daily neurons, not a per-minute limit this script could reach.
  const reports = await Promise.all(
    lanes.map(async ({ name, values }) => {
      const config = { get: (key: keyof AppEnv) => values[key] };
      const gateway = new LlmGatewayService(config as unknown as ConfigService<AppEnv, true>);
      return [name, await runLane(gateway)] as const;
    }),
  );
  console.table(Object.fromEntries(reports.map(([name, report]) => [name, row(report)])));
  for (const [name, { mistakes }] of reports) {
    if (mistakes.length > 0) console.log(`\n${name}, sai công cụ:\n- ${mistakes.join('\n- ')}`);
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
