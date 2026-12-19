import crypto from 'crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { isValidIsoDate } from '@/lib/email/athensTime';
import { runCleaningReminders } from '@/lib/email/runCleaningReminders';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function sha256(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

function isAuthorized(authHeader: string | null, expectedSecret: string): boolean {
  if (!authHeader) return false;
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match) return false;
  const providedSecret = match[1].trim();
  if (!providedSecret) return false;

  return crypto.timingSafeEqual(sha256(providedSecret), sha256(expectedSecret));
}

function parseBooleanValue(value: unknown): boolean | undefined {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') return true;
    if (normalized === 'false' || normalized === '0') return false;
  }
  return undefined;
}

function parseStringValue(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

async function handleRequest(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) {
    console.error('[cron/cleaning-reminders] Missing required env var: CRON_SECRET');
    return NextResponse.json(
      { ok: false, error: 'Missing required env var: CRON_SECRET' },
      { status: 500 }
    );
  }

  if (!isAuthorized(request.headers.get('authorization'), cronSecret)) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const searchParams = request.nextUrl.searchParams;
  let targetDate = parseStringValue(searchParams.get('date'));
  let force = parseBooleanValue(searchParams.get('force')) ?? false;
  let dryRun = parseBooleanValue(searchParams.get('dryRun')) ?? false;
  const source = searchParams.get('source') === 'vercel-cron' ? 'vercel-cron' : undefined;

  if (request.method === 'POST') {
    const rawBody = await request.text();
    if (rawBody.trim()) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(rawBody);
      } catch {
        return NextResponse.json(
          { ok: false, error: 'Invalid JSON request body.' },
          { status: 400 }
        );
      }

      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        return NextResponse.json(
          { ok: false, error: 'Request body must be a JSON object.' },
          { status: 400 }
        );
      }

      const body = parsed as Record<string, unknown>;
      if ('date' in body) {
        const bodyDate = parseStringValue(body.date);
        if (body.date !== null && body.date !== undefined && typeof body.date !== 'string') {
          return NextResponse.json(
            { ok: false, error: 'Invalid date format. Expected YYYY-MM-DD.' },
            { status: 400 }
          );
        }
        targetDate = bodyDate;
      }

      if ('force' in body) {
        const bodyForce = parseBooleanValue(body.force);
        if (bodyForce !== undefined) force = bodyForce;
      }

      if ('dryRun' in body) {
        const bodyDryRun = parseBooleanValue(body.dryRun);
        if (bodyDryRun !== undefined) dryRun = bodyDryRun;
      }
    }
  }

  if (targetDate !== undefined && !isValidIsoDate(targetDate)) {
    return NextResponse.json(
      { ok: false, error: 'Invalid date format. Expected YYYY-MM-DD.' },
      { status: 400 }
    );
  }

  try {
    const result = await runCleaningReminders({ targetDate, force, dryRun, source });
    return NextResponse.json(result, { status: 200 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Internal server error';
    console.error('[cron/cleaning-reminders] Execution failed:', message);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  return handleRequest(request);
}

export async function GET(request: NextRequest) {
  return handleRequest(request);
}
