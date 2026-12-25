import type { ComparisonResult, OperatorReply, SessionData } from '@/lib/engine/types';

/** Shape returned by /api/sessions/[id] and mutation endpoints. */
export interface SessionViewData {
  session: SessionData;
  comparison: ComparisonResult;
  replies: OperatorReply[];
  canGenerateQuestion: boolean;
  aiSummary: { calls: number; estCostInr: number; latencyMs: number };
}
