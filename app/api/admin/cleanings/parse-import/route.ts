import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { getClients } from '@/app/actions/cleanings';
import { parseCleaningImportFile } from '@/lib/cleanings/sabeeImportParser';
import type { CleaningCategory } from '@/lib/types/cleanings';

const MAX_FILE_BYTES = 15 * 1024 * 1024; // 15 MB

export async function POST(request: Request) {
  const user = await getSession();
  if (!user) {
    return NextResponse.json({ error: 'Απαιτείται σύνδεση διαχειριστή.' }, { status: 401 });
  }

  try {
    const formData = await request.formData();
    const file = formData.get('file');
    const rawCategory = formData.get('category');
    const category: CleaningCategory = rawCategory === 'hotel' ? 'hotel' : 'airbnb';

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Δεν παραλήφθηκε αρχείο.' }, { status: 400 });
    }

    if (file.size === 0) {
      return NextResponse.json({ error: 'Το αρχείο είναι κενό.' }, { status: 400 });
    }

    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json({ error: 'Το αρχείο υπερβαίνει το όριο των 15MB.' }, { status: 400 });
    }

    const buffer = new Uint8Array(await file.arrayBuffer());
    const clients = await getClients();
    const result = await parseCleaningImportFile(buffer, file.name, clients, category);

    return NextResponse.json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Σφάλμα κατά την ανάγνωση του αρχείου.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
