import { estDocAiCostInr, SarvamError, sarvamRequest, type Tracker } from './client';

export interface DocAiSource {
  page_num?: number;
  filename?: string;
  document_id?: string;
  bbox_norm?: [number, number, number, number];
  region_norm?: [number, number, number, number];
}

export interface DocAiAnnotation {
  confidence?: number;
  sources?: DocAiSource[];
}

export interface DocAiExtractResult {
  result: Record<string, unknown>;
  annotations: Record<string, DocAiAnnotation>;
  usage: { pages_total?: number; pages_processed?: number; pages_succeeded?: number; pages_failed?: number };
  jobId: string;
}

interface JobStatusResponse {
  job_id?: string;
  status?: string;
  message?: string;
  error?: unknown;
}

function statusOf(json: JobStatusResponse): string {
  return (json.status ?? '').toLowerCase();
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Document AI Extract: submits a PDF/image with a JSON schema, polls the job and returns
 * extracted fields with per-field confidence and page/bbox source annotations.
 */
export async function docAiExtract(opts: {
  buffer: Buffer;
  filename: string;
  mime: string;
  schema: Record<string, unknown>;
  instructions?: string;
  language?: string;
  tracker?: Tracker;
  timeoutMs?: number;
  pagesEstimate?: number;
}): Promise<DocAiExtractResult> {
  const fd = new FormData();
  fd.append('file', new Blob([new Uint8Array(opts.buffer)], { type: opts.mime || 'application/octet-stream' }), opts.filename || 'document.pdf');
  fd.append('schema', JSON.stringify(opts.schema));
  if (opts.instructions) fd.append('instructions', opts.instructions);
  if (opts.language) fd.append('language', opts.language);
  fd.append('mode', 'basic');
  fd.append('output_format', 'json');

  const job = await sarvamRequest<{ job_id?: string; status?: string; id?: string }>('/doc-ai/v1/job/extract', {
    service: 'document-ai',
    model: 'document-ai-extract',
    tracker: opts.tracker,
    body: fd,
    timeoutMs: 90_000,
    estCost: () => 0, // recorded on completion once page count is known
    usageOf: () => ({ submitted: 1 }),
  });
  const jobId = job.job_id ?? job.id;
  if (!jobId) throw new Error('Document AI did not return a job id');

  const deadline = Date.now() + (opts.timeoutMs ?? 120_000);
  let delay = 800;
  let lastStatus = 'pending';
  while (Date.now() < deadline) {
    await sleep(delay);
    delay = Math.min(delay + 400, 2500);
    const st = await sarvamRequest<JobStatusResponse>(`/doc-ai/v1/job/${encodeURIComponent(jobId)}/status`, {
      method: 'GET',
      service: 'document-ai',
      model: 'document-ai-extract',
      tracker: opts.tracker,
      body: undefined,
      timeoutMs: 30_000,
    });
    lastStatus = statusOf(st);
    if (lastStatus === 'completed' || lastStatus === 'partially_completed') break;
    if (lastStatus === 'failed' || lastStatus === 'rejected') {
      throw new SarvamError({
        service: 'document-ai',
        status: 422,
        message: `Document AI job ${lastStatus}${st.message ? `: ${st.message}` : ''}`,
      });
    }
  }
  if (lastStatus !== 'completed' && lastStatus !== 'partially_completed') {
    throw new SarvamError({ service: 'document-ai', status: 504, message: 'Document AI job timed out' });
  }

  const results = await sarvamRequest<{
    result?: Record<string, unknown>;
    annotations?: Record<string, DocAiAnnotation>;
    usage?: DocAiExtractResult['usage'];
    data?: { result?: Record<string, unknown>; annotations?: Record<string, DocAiAnnotation>; usage?: DocAiExtractResult['usage'] };
  }>(`/doc-ai/v1/job/${encodeURIComponent(jobId)}/results`, {
    method: 'GET',
    service: 'document-ai',
    model: 'document-ai-extract',
    tracker: opts.tracker,
    body: undefined,
    timeoutMs: 45_000,
    estCost: () => 0,
    usageOf: () => ({ results_fetched: 1 }),
  });

  const body = results.result ? results : results.data ?? results;
  const usage = body.usage ?? {};
  const pages = usage.pages_processed ?? usage.pages_total ?? opts.pagesEstimate ?? 1;

  // Record the real estimated cost as a separate zero-latency accounting entry.
  if (opts.tracker) {
    opts.tracker.calls.push({
      id: `ai_docai_cost_${Date.now().toString(36)}`,
      service: 'document-ai',
      model: 'document-ai-extract',
      at: new Date().toISOString(),
      latencyMs: 0,
      status: 'ok',
      usage: { pages_processed: pages, job_id: jobId },
      estCostInr: estDocAiCostInr(pages),
      requestId: jobId,
    });
  }

  return {
    result: (body.result ?? {}) as Record<string, unknown>,
    annotations: (body.annotations ?? {}) as Record<string, DocAiAnnotation>,
    usage,
    jobId,
  };
}

/** Standard schema for a PG / rental agreement or written offer. */
export const PG_TERMS_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    document_type: {
      type: 'string',
      description: 'Type of document, e.g. Rental Agreement, PG Licence Agreement, Revised Offer Letter, Listing printout. Empty string if unclear.',
    },
    property_name: { type: 'string', description: 'Name of the PG, hostel or property. Empty string if absent.' },
    operator_name: { type: 'string', description: 'Name of the operator/landlord/owner. Empty string if absent.' },
    monthly_rent_rupees: { type: 'number', description: 'Monthly rent in Indian rupees as a number. Use -1 if not stated.' },
    rent_clause_text: { type: 'string', description: 'Exact verbatim sentence/clause stating the monthly rent. Empty string if absent.' },
    security_deposit_rupees: { type: 'number', description: 'Security deposit amount in Indian rupees as a number. Use -1 if not stated.' },
    deposit_clause_text: { type: 'string', description: 'Exact verbatim sentence/clause stating the security deposit. Empty string if absent.' },
    minimum_stay_months: { type: 'number', description: 'Minimum stay or lock-in period in months. Use -1 if not stated.' },
    minimum_stay_clause_text: { type: 'string', description: 'Exact verbatim sentence/clause stating the minimum stay or lock-in. Empty string if absent.' },
    notice_period_days: { type: 'number', description: 'Notice period in days. Use -1 if not stated.' },
    notice_clause_text: { type: 'string', description: 'Exact verbatim sentence/clause stating the notice period. Empty string if absent.' },
    early_exit_clause_text: {
      type: 'string',
      description: 'Exact verbatim wording of the clause about leaving or vacating before the minimum stay / lock-in, including any deposit forfeiture or deduction. Empty string if no such clause exists.',
    },
    early_exit_deduction_type: {
      type: 'string',
      description: 'What happens to the deposit on early exit. One of: "none" (full refund with no condition), "full_deposit" (the clause says the deposit is forfeited / not refunded / lost if the tenant leaves before the lock-in), "fixed_amount" (a specific rupee amount is deducted), "unknown_before_months" (the clause only says the deposit is refunded after completing N months and says nothing about leaving earlier), "unknown" (clause exists but unclear). Empty string if no clause exists. Never use "full_deposit" unless the clause uses forfeiture wording.',
    },
    early_exit_deduction_rupees: {
      type: 'number',
      description: 'If a specific amount is deducted from the deposit on early exit, that amount in rupees. Use 0 for none or full deposit, and -1 if not stated.',
    },
    early_exit_applies_before_months: {
      type: 'number',
      description: 'The lock-in length in months that the early-exit deduction refers to (e.g. "before completing the six (6) month lock-in period" = 6). Do NOT put the length of a stay being offered. Use -1 if not stated.',
    },
    deposit_refund_text: {
      type: 'string',
      description: 'Exact wording about when and how the deposit is refunded. Empty string if absent.',
    },
    other_charges_text: {
      type: 'string',
      description: 'Exact wording about any other charges, maintenance, electricity, one-time fees, or a statement that none apply. Empty string if absent.',
    },
    no_other_charges: {
      type: 'string',
      description: 'YES if the document explicitly says there are no other charges or that all services are included; NO if extra charges are listed; UNCLEAR otherwise.',
    },
    other_charges_rupees: {
      type: 'number',
      description: 'Total of any recurring monthly extra charges in rupees. Use -1 if none or not stated.',
    },
    other_charges_one_time_rupees: {
      type: 'number',
      description: 'Total of any one-time extra charges in rupees. Use -1 if none or not stated.',
    },
    revised_offer_for_stay: {
      type: 'string',
      description: 'If this document is a revised offer limited to particular dates or a duration, state the dates or duration exactly as written. Otherwise empty string.',
    },
    terms_replaced: {
      type: 'string',
      description: 'If this is a revised offer, list which terms it explicitly replaces, chosen from: rent, deposit, early_exit_deduction, minimum_stay, notice_period, other_fees. Comma-separated. Empty string if not a revised offer.',
    },
    effective_from_date: { type: 'string', description: 'Check-in date this document applies to (YYYY-MM-DD) if stated. Empty string if not.' },
    effective_to_date: { type: 'string', description: 'Check-out date this document applies to (YYYY-MM-DD) if stated. Empty string if not.' },
  },
};

export const PG_TERMS_INSTRUCTIONS =
  'This is a PG / rental agreement or written offer from India. Amounts are in Indian rupees (₹). ' +
  'Copy clause wording exactly as printed, including negation words. Do not infer a term that is not printed: use empty string or -1. ' +
  '"Refundable deposit" wording alone does NOT mean there is no early-exit deduction — look for a separate lock-in or forfeiture clause. ' +
  'If the document is a revised offer that replaces one clause for a specific stay, fill revised_offer_for_stay, effective_from_date and effective_to_date exactly as written.';
