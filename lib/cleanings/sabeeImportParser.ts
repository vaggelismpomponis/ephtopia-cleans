import * as XLSX from 'xlsx';
import { extractTextItems, type StructuredTextItem } from 'unpdf';
import type { CleaningCategory, CleaningClient, CleaningPriority, CleaningProperty } from '@/lib/types/cleanings';
import type {
  ImportFileType,
  ImportMatchConfidence,
  ParsedCleaningDraft,
  ParsedCleaningImportResult,
} from '@/lib/types/cleaningImport';

type ColumnKey =
  | 'roomStatus'
  | 'propertyName'
  | 'date'
  | 'info'
  | 'cleanerName'
  | 'comment'
  | 'clientName'
  | 'address'
  | 'area'
  | 'floor'
  | 'scheduledTime'
  | 'accessCode'
  | 'clientPhone'
  | 'linenRequirements'
  | 'price';

const COLUMN_ALIASES: Record<ColumnKey, string[]> = {
  roomStatus: ['room status', 'hk status', 'housekeeping status', 'status', 'κατασταση', 'κατάσταση'],
  propertyName: [
    'room number',
    'room name',
    'room',
    'unit',
    'apartment',
    'property name',
    'property',
    'accommodation',
    'δωματιο',
    'δωμάτιο',
    'καταλυμα',
    'κατάλυμα',
    'ακινητο',
    'ακίνητο',
    'μοναδα',
    'μονάδα',
  ],
  date: ['date', 'cleaning date', 'departure', 'check-out date', 'checkout date', 'ημερομηνια', 'ημερομηνία'],
  info: ['info', 'next check-in', 'next checkin', 'arrival', 'check-in', 'checkin', 'booking info', 'πληροφοριες', 'πληροφορίες'],
  cleanerName: [
    'assigned housekeeper',
    'housekeeper',
    'cleaner',
    'assigned to',
    'staff',
    'maid',
    'καθαριστρια',
    'καθαρίστρια',
    'συνεργειο',
    'συνεργείο',
  ],
  comment: ['comment', 'comments', 'notes', 'note', 'remarks', 'special notes', 'σχολια', 'σχόλια', 'σημειωσεις', 'σημειώσεις'],
  clientName: ['client', 'client name', 'owner', 'hotel', 'property group', 'account', 'πελατης', 'πελάτης'],
  address: ['address', 'street', 'διευθυνση', 'διεύθυνση'],
  area: ['area', 'city', 'district', 'περιοχη', 'περιοχή'],
  floor: ['floor', 'οροφος', 'όροφος'],
  scheduledTime: ['time', 'hours', 'window', 'ωρα', 'ώρα', 'ωραριο', 'ωράριο'],
  accessCode: ['access code', 'pin', 'lockbox', 'κωδικος', 'κωδικός'],
  clientPhone: ['phone', 'tel', 'mobile', 'τηλεφωνο', 'τηλέφωνο'],
  linenRequirements: ['linen', 'linens', 'λευκα ειδη', 'λευκά είδη'],
  price: ['price', 'cost', 'amount', 'τιμη', 'τιμή', 'ποσο', 'ποσό'],
};

const CLEAN_SKIP_STATUSES = new Set(['clean', 'inspected', 'ok', 'ready', 'καθαρο', 'καθαρό']);

function stripDiacritics(input: string): string {
  return input.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function normalizeHeader(input: string): string {
  return stripDiacritics(input)
    .toLowerCase()
    .replace(/[_:/\\]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeMatchText(input: string): string {
  return stripDiacritics(input)
    .toLowerCase()
    .replace(/[#\-_/.,()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getTodayAthensIso(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Athens' });
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function isValidYmd(y: number, m: number, d: number): boolean {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function normalizeDateValue(raw: unknown): string | null {
  if (raw == null) return null;

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const m = raw.getMonth() + 1;
    const d = raw.getDate();
    if (isValidYmd(y, m, d)) return `${y}-${pad2(m)}-${pad2(d)}`;
  }

  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 25000 && raw < 80000) {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && isValidYmd(parsed.y, parsed.m, parsed.d)) {
      return `${parsed.y}-${pad2(parsed.m)}-${pad2(parsed.d)}`;
    }
  }

  const str = String(raw).trim();
  if (!str) return null;

  // YYYY-MM-DD or YYYY/MM/DD or YYYY.MM.DD
  const isoMatch = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:\b|T|\s)/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (isValidYmd(y, m, d)) return `${y}-${pad2(m)}-${pad2(d)}`;
  }

  // DD-MM-YYYY or DD/MM/YYYY or DD.MM.YYYY (SabeeApp standard)
  const euMatch = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?:\b|\s)/);
  if (euMatch) {
    const d = Number(euMatch[1]);
    const m = Number(euMatch[2]);
    let y = Number(euMatch[3]);
    if (y < 100) y += 2000;
    if (isValidYmd(y, m, d)) return `${y}-${pad2(m)}-${pad2(d)}`;
  }

  return null;
}

function formatIsoToGreek(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

export function extractFilenameHints(fileName: string): {
  clientNameHint?: string;
  fallbackDate?: string;
} {
  const baseName = fileName.replace(/\.[^.]+$/, '').trim();

  // Pattern like: Unspoiled-Athens-urban-habitat-01-12-2026-housekeeping
  const euDateMatch = baseName.match(/^(.*?)[-_ ](\d{2}[-/.]\d{2}[-/.]\d{4})(?:[-_ ]housekeeping.*)?$/i);
  if (euDateMatch) {
    const rawPrefix = euDateMatch[1].replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
    const parsedDate = normalizeDateValue(euDateMatch[2]);
    return {
      clientNameHint: rawPrefix || undefined,
      fallbackDate: parsedDate || undefined,
    };
  }

  const isoDateMatch = baseName.match(/^(.*?)[-_ ](\d{4}[-/.]\d{2}[-/.]\d{2})(?:[-_ ]housekeeping.*)?$/i);
  if (isoDateMatch) {
    const rawPrefix = isoDateMatch[1].replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
    const parsedDate = normalizeDateValue(isoDateMatch[2]);
    return {
      clientNameHint: rawPrefix || undefined,
      fallbackDate: parsedDate || undefined,
    };
  }

  const cleaned = baseName
    .replace(/[-_ ]housekeeping$/i, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    clientNameHint: cleaned || undefined,
    fallbackDate: undefined,
  };
}

function mapHeaderCellToColumnKey(cell: string): ColumnKey | null {
  const normalized = normalizeHeader(cell);
  if (!normalized) return null;

  for (const [key, aliases] of Object.entries(COLUMN_ALIASES) as [ColumnKey, string[]][]) {
    if (aliases.some((alias) => normalized === normalizeHeader(alias))) {
      return key;
    }
  }

  for (const [key, aliases] of Object.entries(COLUMN_ALIASES) as [ColumnKey, string[]][]) {
    if (aliases.some((alias) => normalized.includes(normalizeHeader(alias)))) {
      return key;
    }
  }

  return null;
}

function detectHeaderRow(grid: string[][]): {
  headerIndex: number;
  columnMap: Partial<Record<ColumnKey, number>>;
} | null {
  const maxScan = Math.min(grid.length, 15);
  let bestMatch: { headerIndex: number; columnMap: Partial<Record<ColumnKey, number>>; score: number } | null = null;

  for (let i = 0; i < maxScan; i++) {
    const row = grid[i];
    const columnMap: Partial<Record<ColumnKey, number>> = {};
    let score = 0;

    row.forEach((cell, colIdx) => {
      const key = mapHeaderCellToColumnKey(cell);
      if (key && columnMap[key] === undefined) {
        columnMap[key] = colIdx;
        score += key === 'propertyName' || key === 'roomStatus' || key === 'date' ? 2 : 1;
      }
    });

    if (columnMap.propertyName !== undefined && score >= 2) {
      if (!bestMatch || score > bestMatch.score) {
        bestMatch = { headerIndex: i, columnMap, score };
      }
    }
  }

  return bestMatch ? { headerIndex: bestMatch.headerIndex, columnMap: bestMatch.columnMap } : null;
}

function isRepeatedHeaderRow(row: string[], columnMap: Partial<Record<ColumnKey, number>>): boolean {
  let hits = 0;
  for (const [key, colIdx] of Object.entries(columnMap) as [ColumnKey, number][]) {
    const cell = row[colIdx];
    if (cell && mapHeaderCellToColumnKey(cell) === key) {
      hits += 1;
    }
  }
  return hits >= 2;
}

function tokenOverlapScore(a: string, b: string): number {
  const tokensA = normalizeMatchText(a).split(' ').filter(Boolean);
  const tokensB = normalizeMatchText(b).split(' ').filter(Boolean);
  if (tokensA.length === 0 || tokensB.length === 0) return 0;

  const setB = new Set(tokensB);
  const matches = tokensA.filter((t) => setB.has(t)).length;
  return matches / Math.max(tokensA.length, tokensB.length);
}

function findBestClientMatch(
  hint: string | undefined,
  clients: CleaningClient[],
  preferredCategory: CleaningCategory
): CleaningClient | null {
  if (!hint) return null;
  const normHint = normalizeMatchText(hint);
  if (!normHint) return null;

  let best: { client: CleaningClient; score: number } | null = null;

  for (const client of clients) {
    const normName = normalizeMatchText(client.name);
    let score = 0;

    if (normName === normHint) {
      score = 1.0;
    } else if (normName.includes(normHint) || normHint.includes(normName)) {
      score = 0.85;
    } else {
      score = tokenOverlapScore(normHint, normName);
    }

    if (client.category === preferredCategory) {
      score += 0.05;
    }

    if (score >= 0.55 && (!best || score > best.score)) {
      best = { client, score };
    }
  }

  return best?.client ?? null;
}

function findBestPropertyMatch(
  propertyName: string,
  clients: CleaningClient[],
  hintedClientId: string | null,
  preferredCategory: CleaningCategory
): { client: CleaningClient; property: CleaningProperty; confidence: 'exact' | 'fuzzy' } | null {
  const normTarget = normalizeMatchText(propertyName);
  if (!normTarget) return null;

  let best: {
    client: CleaningClient;
    property: CleaningProperty;
    confidence: 'exact' | 'fuzzy';
    score: number;
  } | null = null;

  for (const client of clients) {
    for (const prop of client.properties ?? []) {
      const normProp = normalizeMatchText(prop.name);
      if (!normProp) continue;

      let baseScore = 0;
      let confidence: 'exact' | 'fuzzy' = 'fuzzy';

      if (normProp === normTarget) {
        baseScore = 1.0;
        confidence = 'exact';
      } else if (normProp.includes(normTarget) || normTarget.includes(normProp)) {
        baseScore = 0.82;
      } else {
        baseScore = tokenOverlapScore(normTarget, normProp);
      }

      if (baseScore < 0.65) continue;

      let weighted = baseScore;
      if (hintedClientId && client.id === hintedClientId) weighted += 0.1;
      if (client.category === preferredCategory) weighted += 0.04;

      if (!best || weighted > best.score) {
        best = { client, property: prop, confidence, score: weighted };
      }
    }
  }

  return best ? { client: best.client, property: best.property, confidence: best.confidence } : null;
}

function buildSpecialNotesAndPriority(params: {
  scheduledDate: string;
  nextCheckInInfo?: string;
  comment?: string;
}): { specialNotes?: string; priority: CleaningPriority } {
  const parts: string[] = [];
  let priority: CleaningPriority = 'normal';

  const infoRaw = params.nextCheckInInfo?.trim();
  if (infoRaw) {
    const infoDate = normalizeDateValue(infoRaw);
    if (infoDate) {
      if (infoDate === params.scheduledDate) {
        priority = 'high';
        parts.push(`Επόμενο Check-in: ${formatIsoToGreek(infoDate)} (Ίδια ημέρα - Άμεσο turnover)`);
      } else {
        parts.push(`Επόμενο Check-in: ${formatIsoToGreek(infoDate)}`);
      }
    } else {
      parts.push(`Info SabeeApp: ${infoRaw}`);
      if (/same[\s-]*day|urgent|vip|early/i.test(infoRaw)) {
        priority = 'high';
      }
    }
  }

  const commentRaw = params.comment?.trim();
  if (commentRaw) {
    parts.push(commentRaw);
  }

  return {
    specialNotes: parts.length > 0 ? parts.join(' | ') : undefined,
    priority,
  };
}

export function applyClientAndPropertyMatching(
  drafts: ParsedCleaningDraft[],
  clients: CleaningClient[],
  preferredCategory: CleaningCategory,
  fileClientHint?: string
): ParsedCleaningDraft[] {
  const fileMatchedClient = findBestClientMatch(fileClientHint, clients, preferredCategory);

  return drafts.map((draft) => {
    const rowClient = draft.clientNameHint
      ? findBestClientMatch(draft.clientNameHint, clients, preferredCategory)
      : fileMatchedClient;

    const propMatch = findBestPropertyMatch(
      draft.propertyName,
      clients,
      rowClient?.id ?? null,
      preferredCategory
    );

    if (propMatch) {
      return {
        ...draft,
        propertyName: propMatch.property.name,
        matchedClientId: propMatch.client.id,
        matchedPropertyId: propMatch.property.id,
        matchConfidence: propMatch.confidence,
        clientNameHint: propMatch.client.name,
        clientPhone: draft.clientPhone || propMatch.client.phone || '',
        address: draft.address || propMatch.property.address || '',
        area: draft.area || propMatch.property.area || '',
        floor: draft.floor || propMatch.property.floor || '',
        accessCode: draft.accessCode || propMatch.property.access_code || '',
        entryInstructions: draft.entryInstructions || propMatch.property.entry_instructions || '',
        cleaningInstructions: draft.cleaningInstructions || propMatch.property.cleaning_instructions || '',
      };
    }

    if (rowClient) {
      return {
        ...draft,
        matchedClientId: rowClient.id,
        matchedPropertyId: null,
        matchConfidence: 'client_only' as ImportMatchConfidence,
        clientNameHint: rowClient.name,
        clientPhone: draft.clientPhone || rowClient.phone || '',
      };
    }

    return {
      ...draft,
      matchedClientId: null,
      matchedPropertyId: null,
      matchConfidence: 'none' as ImportMatchConfidence,
    };
  });
}

function buildDraftsFromGrid(
  grid: string[][],
  fileName: string,
  fileType: ImportFileType,
  clients: CleaningClient[],
  preferredCategory: CleaningCategory
): ParsedCleaningImportResult {
  const warnings: string[] = [];
  const { clientNameHint: fileClientHint, fallbackDate } = extractFilenameHints(fileName);
  const todayIso = getTodayAthensIso();

  const nonEmptyGrid = grid.filter((row) => row.some((cell) => cell.trim().length > 0));
  if (nonEmptyGrid.length === 0) {
    return {
      fileName,
      fileType,
      detectedFormat: 'generic_table',
      clientNameHint: fileClientHint,
      fallbackDate,
      rows: [],
      warnings: ['Το αρχείο δεν περιέχει αναγνώσιμες γραμμές.'],
    };
  }

  const detectedHeader = detectHeaderRow(nonEmptyGrid);
  if (!detectedHeader) {
    warnings.push(
      'Δεν εντοπίστηκαν τυπικές στήλες SabeeApp (π.χ. Room number, Date). Έγινε αυτόματη εξαγωγή γραμμών για έλεγχο.'
    );
    const fallbackDrafts: ParsedCleaningDraft[] = [];
    nonEmptyGrid.forEach((row, idx) => {
      const joined = row.map((c) => c.trim()).filter(Boolean);
      if (joined.length === 0) return;

      let foundDate: string | null = null;
      const textParts: string[] = [];
      for (const cell of joined) {
        const d = normalizeDateValue(cell);
        if (!foundDate && d) {
          foundDate = d;
        } else {
          textParts.push(cell);
        }
      }
      const propName = textParts[0];
      if (!propName || /^page\s+\d+/i.test(propName)) return;

      fallbackDrafts.push({
        tempId: `import-row-${idx + 1}`,
        selected: true,
        propertyName: propName,
        scheduledDate: foundDate || fallbackDate || todayIso,
        clientNameHint: fileClientHint,
        address: '',
        scheduledTime: '11:00 - 14:00',
        priority: 'normal',
        specialNotes: textParts.slice(1).join(' · ') || undefined,
        matchConfidence: 'none',
      });
    });

    return {
      fileName,
      fileType,
      detectedFormat: fileType === 'pdf' ? 'pdf_text' : 'generic_table',
      clientNameHint: fileClientHint,
      fallbackDate,
      rows: applyClientAndPropertyMatching(fallbackDrafts, clients, preferredCategory, fileClientHint),
      warnings,
    };
  }

  const { headerIndex, columnMap } = detectedHeader;
  const isSabeeApp =
    columnMap.roomStatus !== undefined ||
    columnMap.info !== undefined ||
    columnMap.cleanerName !== undefined ||
    /housekeeping/i.test(fileName);

  const drafts: ParsedCleaningDraft[] = [];
  for (let i = headerIndex + 1; i < nonEmptyGrid.length; i++) {
    const row = nonEmptyGrid[i];
    if (isRepeatedHeaderRow(row, columnMap)) continue;

    const get = (key: ColumnKey): string => {
      const idx = columnMap[key];
      return idx !== undefined ? (row[idx] ?? '').trim() : '';
    };

    const propertyName = get('propertyName');
    if (!propertyName) continue;
    if (/^(total|summary|page\s+\d+)/i.test(propertyName)) continue;

    const roomStatus = get('roomStatus') || undefined;
    const rawDate = get('date');
    const scheduledDate = normalizeDateValue(rawDate) || fallbackDate || todayIso;
    const nextCheckInInfo = get('info') || undefined;
    const cleanerName = get('cleanerName') || undefined;
    const comment = get('comment') || undefined;
    const rawPrice = get('price');
    const parsedPrice = rawPrice ? Number(rawPrice.replace(',', '.').replace(/[^\d.]/g, '')) : NaN;

    const { specialNotes, priority } = buildSpecialNotesAndPriority({
      scheduledDate,
      nextCheckInInfo,
      comment,
    });

    const isCleanStatus = roomStatus ? CLEAN_SKIP_STATUSES.has(normalizeHeader(roomStatus)) : false;

    drafts.push({
      tempId: `import-row-${i + 1}`,
      selected: !isCleanStatus,
      roomStatus,
      propertyName,
      scheduledDate,
      nextCheckInInfo,
      cleanerName,
      comment,
      clientNameHint: get('clientName') || fileClientHint,
      clientPhone: get('clientPhone') || undefined,
      address: get('address') || '',
      area: get('area') || undefined,
      floor: get('floor') || undefined,
      scheduledTime: get('scheduledTime') || '11:00 - 14:00',
      accessCode: get('accessCode') || undefined,
      linenRequirements: get('linenRequirements') || undefined,
      priority,
      specialNotes,
      price: Number.isFinite(parsedPrice) && parsedPrice > 0 ? parsedPrice : null,
      matchConfidence: 'none',
    });
  }

  const matched = applyClientAndPropertyMatching(drafts, clients, preferredCategory, fileClientHint);

  const cleanSkippedCount = matched.filter((d) => !d.selected).length;
  if (cleanSkippedCount > 0) {
    warnings.push(
      `${cleanSkippedCount} εγγραφή(ές) με κατάσταση "Clean/Inspected" αποεπιλέχθηκαν αυτόματα (μπορείτε να τις επιλέξετε χειροκίνητα).`
    );
  }

  return {
    fileName,
    fileType,
    detectedFormat: isSabeeApp ? 'sabeeapp_housekeeping' : 'generic_table',
    clientNameHint: fileClientHint,
    fallbackDate,
    rows: matched,
    warnings,
  };
}

function sheetToGrid(sheet: XLSX.WorkSheet): string[][] {
  const ref = sheet['!ref'];
  if (!ref) return [];
  const range = XLSX.utils.decode_range(ref);
  const rows: string[][] = [];

  for (let r = range.s.r; r <= range.e.r; r++) {
    const row: string[] = [];
    for (let c = range.s.c; c <= range.e.c; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = sheet[addr];
      if (!cell) {
        row.push('');
        continue;
      }

      if (cell.t === 'd' && cell.v instanceof Date) {
        row.push(normalizeDateValue(cell.v) || cell.w || '');
      } else if (cell.t === 'n' && typeof cell.v === 'number') {
        const looksLikeDateFmt = typeof cell.z === 'string' && /[dmy]/i.test(cell.z) && !/[#0]\.0/.test(cell.z);
        if (looksLikeDateFmt) {
          row.push(normalizeDateValue(cell.v) || cell.w || String(cell.v));
        } else {
          row.push((cell.w ?? String(cell.v)).trim());
        }
      } else {
        row.push(String(cell.w ?? cell.v ?? '').trim());
      }
    }
    rows.push(row);
  }

  return rows;
}

export function parseSpreadsheetBuffer(
  buffer: Uint8Array,
  fileName: string,
  clients: CleaningClient[],
  preferredCategory: CleaningCategory
): ParsedCleaningImportResult {
  const isCsv = /\.csv$/i.test(fileName);
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: false, codepage: 65001 });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    return {
      fileName,
      fileType: isCsv ? 'csv' : 'excel',
      detectedFormat: 'generic_table',
      rows: [],
      warnings: ['Το αρχείο δεν περιέχει κανένα φύλλο εργασίας.'],
    };
  }

  const grid = sheetToGrid(workbook.Sheets[firstSheetName]);
  return buildDraftsFromGrid(grid, fileName, isCsv ? 'csv' : 'excel', clients, preferredCategory);
}

interface PdfCellSegment {
  x: number;
  endX: number;
  text: string;
  fontSize: number;
}

function pdfItemsToGrid(pageItemsList: StructuredTextItem[][]): string[][] {
  const allRows: PdfCellSegment[][] = [];

  for (const pageItems of pageItemsList) {
    const valid = pageItems.filter((item) => item.str && item.str.trim().length > 0);
    if (valid.length === 0) continue;

    // Sort top-to-bottom (higher y first in PDF coordinate space), then left-to-right
    const sorted = [...valid].sort((a, b) => {
      const yDiff = b.y - a.y;
      if (Math.abs(yDiff) > Math.max(3, Math.min(a.fontSize, b.fontSize) * 0.4)) {
        return yDiff;
      }
      return a.x - b.x;
    });

    const lines: { y: number; items: StructuredTextItem[] }[] = [];
    for (const item of sorted) {
      const tol = Math.max(3, (item.fontSize || 10) * 0.45);
      const existingLine = lines.find((line) => Math.abs(line.y - item.y) <= tol);
      if (existingLine) {
        existingLine.items.push(item);
      } else {
        lines.push({ y: item.y, items: [item] });
      }
    }

    for (const line of lines) {
      line.items.sort((a, b) => a.x - b.x);
      const segments: PdfCellSegment[] = [];

      for (const item of line.items) {
        const text = item.str.trim();
        if (!text) continue;
        const fontSize = item.fontSize || 10;
        const width = item.width > 0 ? item.width : text.length * fontSize * 0.5;
        const prev = segments[segments.length - 1];

        if (prev && item.x - prev.endX <= Math.max(4, fontSize * 0.65)) {
          prev.text = `${prev.text} ${text}`;
          prev.endX = Math.max(prev.endX, item.x + width);
        } else {
          segments.push({ x: item.x, endX: item.x + width, text, fontSize });
        }
      }

      if (segments.length > 0) {
        allRows.push(segments);
      }
    }
  }

  if (allRows.length === 0) return [];

  // Look for a header row among the first 15 rows to anchor column X boundaries
  let headerRowIdx = -1;
  let headerSegments: PdfCellSegment[] = [];
  for (let i = 0; i < Math.min(allRows.length, 15); i++) {
    const segs = allRows[i];
    const matches = segs.filter((s) => mapHeaderCellToColumnKey(s.text) !== null).length;
    if (matches >= 2 && segs.length >= 2) {
      headerRowIdx = i;
      headerSegments = segs;
      break;
    }
  }

  if (headerRowIdx === -1) {
    return allRows.map((segs) => segs.map((s) => s.text));
  }

  // Build X column buckets from header segments so empty columns don't shift later columns
  const colStarts = headerSegments.map((s) => s.x);
  const grid: string[][] = [];

  for (let i = headerRowIdx; i < allRows.length; i++) {
    const segs = allRows[i];
    const rowCells = new Array<string>(colStarts.length).fill('');

    for (const seg of segs) {
      // Find column whose start X is closest (or within column range)
      let bestCol = 0;
      let bestDist = Infinity;
      for (let c = 0; c < colStarts.length; c++) {
        const nextStart = c + 1 < colStarts.length ? colStarts[c + 1] : Infinity;
        if (seg.x >= colStarts[c] - 18 && seg.x < nextStart - 12) {
          bestCol = c;
          bestDist = 0;
          break;
        }
        const dist = Math.abs(seg.x - colStarts[c]);
        if (dist < bestDist) {
          bestDist = dist;
          bestCol = c;
        }
      }

      rowCells[bestCol] = rowCells[bestCol] ? `${rowCells[bestCol]} ${seg.text}` : seg.text;
    }

    grid.push(rowCells);
  }

  return grid;
}

export async function parsePdfBuffer(
  buffer: Uint8Array,
  fileName: string,
  clients: CleaningClient[],
  preferredCategory: CleaningCategory
): Promise<ParsedCleaningImportResult> {
  const { items } = await extractTextItems(buffer);
  const grid = pdfItemsToGrid(items);

  const result = buildDraftsFromGrid(grid, fileName, 'pdf', clients, preferredCategory);
  if (result.rows.length === 0 && !result.warnings.length) {
    result.warnings.push('Δεν βρέθηκαν δεδομένα κειμένου στο PDF. Αν είναι σαρωμένη εικόνα (scan), μετατρέψτε το σε Excel/CSV.');
  }
  return result;
}

export async function parseCleaningImportFile(
  buffer: Uint8Array,
  fileName: string,
  clients: CleaningClient[],
  preferredCategory: CleaningCategory
): Promise<ParsedCleaningImportResult> {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.pdf')) {
    return parsePdfBuffer(buffer, fileName, clients, preferredCategory);
  }
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.xlsm') || lower.endsWith('.ods') || lower.endsWith('.csv')) {
    return parseSpreadsheetBuffer(buffer, fileName, clients, preferredCategory);
  }

  throw new Error('Μη υποστηριζόμενος τύπος αρχείου. Υποστηρίζονται Excel (.xlsx, .xls), CSV και PDF.');
}
