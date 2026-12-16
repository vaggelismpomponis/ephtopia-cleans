import {
  CLEANING_PRIORITY_CONFIG,
  formatClientInfo,
  formatFloor,
  formatPropertyTitle,
  hasAccessPin,
  type CleaningRecord,
} from '@/lib/types/cleanings';
import { formatGreekFullDate, formatGreekShortDate } from './athensTime';

export interface CleaningDigestEmail {
  subject: string;
  html: string;
  text: string;
}

const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Escapes HTML special characters for safe interpolation inside email markup. */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => HTML_ESCAPE_MAP[char] ?? char);
}

/** Returns a new array sorted by scheduled time ascending (blank times last), then category and property name. */
export function sortCleaningsForDigest(cleanings: readonly CleaningRecord[]): CleaningRecord[] {
  return [...cleanings].sort((a, b) => {
    const aTime = (a.scheduled_time ?? '').trim();
    const bTime = (b.scheduled_time ?? '').trim();

    if (aTime && !bTime) return -1;
    if (!aTime && bTime) return 1;
    if (aTime !== bTime) return aTime.localeCompare(bTime, 'el');

    if (a.category !== b.category) {
      return a.category === 'airbnb' ? -1 : 1;
    }

    return (a.property_name ?? '').localeCompare(b.property_name ?? '', 'el');
  });
}

function normalizeBaseUrl(siteUrl: string): string {
  const cleaned = siteUrl.trim().replace(/\/+$/, '');
  return /^https?:\/\//i.test(cleaned) ? cleaned : 'https://www.ephtopia-cleans.gr';
}

function renderDetailRow(label: string, valueHtml: string): string {
  return `
    <tr>
      <td style="padding:5px 12px 5px 0;width:130px;vertical-align:top;font-size:12px;font-weight:600;color:#5F6B7A;text-transform:uppercase;letter-spacing:0.04em;">
        ${escapeHtml(label)}
      </td>
      <td style="padding:5px 0;vertical-align:top;font-size:14px;line-height:1.45;color:#0C1926;">
        ${valueHtml}
      </td>
    </tr>`;
}

function renderCleaningCard(cleaning: CleaningRecord, index: number, baseUrl: string): string {
  const title = formatPropertyTitle(cleaning.property_name, cleaning.address);
  const categoryLabel = cleaning.category === 'hotel' ? 'Ξενοδοχείο' : 'Airbnb';
  const timeLabel = cleaning.scheduled_time?.trim() || 'Χωρίς ορισμένη ώρα';
  const fullAddress = cleaning.area?.trim()
    ? `${cleaning.address}, ${cleaning.area.trim()}`
    : cleaning.address;
  const floorLabel = formatFloor(cleaning.floor);
  const clientInfo = formatClientInfo(cleaning.client_name, cleaning.client_phone);
  const cleanerName = cleaning.cleaner_name?.trim();
  const driverName = cleaning.driver_name?.trim();
  const hasPin = hasAccessPin(cleaning.access_code);
  const priorityCfg = CLEANING_PRIORITY_CONFIG[cleaning.priority] ?? CLEANING_PRIORITY_CONFIG.normal;
  const isElevatedPriority = cleaning.priority === 'high' || cleaning.priority === 'urgent';
  const printUrl = `${baseUrl}/admin/cleanings/${encodeURIComponent(cleaning.id)}/print`;

  const priorityHtml = isElevatedPriority
    ? `<span style="display:inline-block;margin-left:8px;padding:2px 8px;border-radius:4px;font-size:11px;font-weight:700;background-color:${
        cleaning.priority === 'urgent' ? '#FFE4E6' : '#FEF3C7'
      };color:${cleaning.priority === 'urgent' ? '#9F1239' : '#92400E'};">${escapeHtml(priorityCfg.label)}</span>`
    : '';

  const cleanerHtml = cleanerName
    ? `<strong>${escapeHtml(cleanerName)}</strong>`
    : `<span style="color:#B45309;font-weight:700;">Δεν έχει οριστεί</span>`;

  const driverHtml = driverName
    ? escapeHtml(driverName)
    : `<span style="color:#5F6B7A;">Δεν έχει οριστεί</span>`;

  const rows: string[] = [
    renderDetailRow('Ώρα', `<strong style="color:#059669;">${escapeHtml(timeLabel)}</strong>`),
    renderDetailRow(
      'Διεύθυνση',
      `${escapeHtml(fullAddress)}<br><span style="font-size:12px;color:#5F6B7A;">Όροφος: ${escapeHtml(floorLabel)}</span>`
    ),
  ];

  if (hasPin && cleaning.access_code) {
    rows.push(
      renderDetailRow(
        'Κωδικός Εισόδου',
        `<span style="font-family:Consolas,Monaco,monospace;font-weight:700;background-color:#F8FAFC;border:1px solid #E2E4E8;padding:2px 6px;border-radius:4px;">${escapeHtml(
          cleaning.access_code.trim()
        )}</span>`
      )
    );
  }

  rows.push(renderDetailRow('Πελάτης', escapeHtml(clientInfo)));
  rows.push(renderDetailRow('Συνεργείο', cleanerHtml));
  rows.push(renderDetailRow('Οδηγός', driverHtml));

  if (cleaning.linen_requirements?.trim()) {
    rows.push(renderDetailRow('Λευκά Είδη', escapeHtml(cleaning.linen_requirements.trim())));
  }
  if (cleaning.entry_instructions?.trim()) {
    rows.push(renderDetailRow('Οδηγίες Εισόδου', escapeHtml(cleaning.entry_instructions.trim())));
  }
  if (cleaning.cleaning_instructions?.trim()) {
    rows.push(renderDetailRow('Οδηγίες Καθαρισμού', escapeHtml(cleaning.cleaning_instructions.trim())));
  }
  if (cleaning.special_notes?.trim()) {
    rows.push(
      renderDetailRow(
        'Σημειώσεις',
        `<span style="color:#92400E;font-weight:600;">${escapeHtml(cleaning.special_notes.trim())}</span>`
      )
    );
  }

  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:14px;background-color:#FFFFFF;border:1px solid #E2E4E8;border-radius:8px;border-collapse:separate;">
      <tr>
        <td style="padding:14px 16px;border-bottom:1px solid #E2E4E8;background-color:#F8FAFC;border-radius:8px 8px 0 0;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td style="vertical-align:middle;">
                <span style="font-size:12px;font-weight:700;color:#5F6B7A;margin-right:6px;">#${index + 1}</span>
                <span style="font-size:16px;font-weight:700;color:#0C1926;">${escapeHtml(title)}</span>
                ${priorityHtml}
              </td>
              <td align="right" style="vertical-align:middle;white-space:nowrap;">
                <span style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#059669;">${escapeHtml(
                  categoryLabel
                )}</span>
              </td>
            </tr>
          </table>
        </td>
      </tr>
      <tr>
        <td style="padding:14px 16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
            ${rows.join('')}
          </table>
          <div style="margin-top:10px;padding-top:10px;border-top:1px solid #E2E4E8;text-align:right;">
            <a href="${escapeHtml(printUrl)}" style="font-size:12px;font-weight:600;color:#059669;text-decoration:none;">
              Εκτύπωση Δελτίου Αποστολής &rarr;
            </a>
          </div>
        </td>
      </tr>
    </table>`;
}

function buildPlainTextDigest(
  sorted: readonly CleaningRecord[],
  fullDate: string,
  baseUrl: string,
  ctaUrl: string,
  airbnbCount: number,
  hotelCount: number,
  urgentOrHighCount: number,
  unassignedCleanerCount: number
): string {
  const lines: string[] = [
    'EPHTOPIA CLEANS — ΑΥΡΙΑΝΟ ΠΡΟΓΡΑΜΜΑ ΚΑΘΑΡΙΣΜΩΝ',
    `Ημερομηνία: ${fullDate}`,
    `Σύνολο: ${sorted.length} (Airbnb: ${airbnbCount}, Ξενοδοχεία: ${hotelCount})`,
  ];

  if (urgentOrHighCount > 0) {
    lines.push(`Υψηλή / Επείγουσα προτεραιότητα: ${urgentOrHighCount}`);
  }
  if (unassignedCleanerCount > 0) {
    lines.push(`Χωρίς ανάθεση συνεργείου: ${unassignedCleanerCount}`);
  }

  lines.push('');

  sorted.forEach((c, idx) => {
    const title = formatPropertyTitle(c.property_name, c.address);
    const categoryLabel = c.category === 'hotel' ? 'Ξενοδοχείο' : 'Airbnb';
    const timeLabel = c.scheduled_time?.trim() || 'Χωρίς ορισμένη ώρα';
    const fullAddress = c.area?.trim() ? `${c.address}, ${c.area.trim()}` : c.address;
    const priorityCfg = CLEANING_PRIORITY_CONFIG[c.priority] ?? CLEANING_PRIORITY_CONFIG.normal;

    lines.push(`#${idx + 1} [${categoryLabel}] ${title}`);
    if (c.priority === 'high' || c.priority === 'urgent') {
      lines.push(`  Προτεραιότητα: ${priorityCfg.label}`);
    }
    lines.push(`  Ώρα: ${timeLabel}`);
    lines.push(`  Διεύθυνση: ${fullAddress} (Όροφος: ${formatFloor(c.floor)})`);
    if (hasAccessPin(c.access_code) && c.access_code) {
      lines.push(`  Κωδικός Εισόδου: ${c.access_code.trim()}`);
    }
    lines.push(`  Πελάτης: ${formatClientInfo(c.client_name, c.client_phone)}`);
    lines.push(`  Συνεργείο: ${c.cleaner_name?.trim() || 'Δεν έχει οριστεί'}`);
    lines.push(`  Οδηγός: ${c.driver_name?.trim() || 'Δεν έχει οριστεί'}`);
    if (c.linen_requirements?.trim()) {
      lines.push(`  Λευκά Είδη: ${c.linen_requirements.trim()}`);
    }
    if (c.entry_instructions?.trim()) {
      lines.push(`  Οδηγίες Εισόδου: ${c.entry_instructions.trim()}`);
    }
    if (c.cleaning_instructions?.trim()) {
      lines.push(`  Οδηγίες Καθαρισμού: ${c.cleaning_instructions.trim()}`);
    }
    if (c.special_notes?.trim()) {
      lines.push(`  Σημειώσεις: ${c.special_notes.trim()}`);
    }
    lines.push(`  Δελτίο: ${baseUrl}/admin/cleanings/${encodeURIComponent(c.id)}/print`);
    lines.push('');
  });

  lines.push(`Άνοιγμα Διαχειριστικού: ${ctaUrl}`);
  lines.push('Αυτόματη ειδοποίηση Ephtopia Cleans (22:30 ώρα Ελλάδος, 1 ημέρα πριν).');

  return lines.join('\n');
}

/** Builds the Greek HTML and plain-text daily digest email for tomorrow's cleanings. */
export function buildCleaningDigestEmail(
  cleanings: readonly CleaningRecord[],
  targetDate: string,
  siteUrl: string
): CleaningDigestEmail {
  const sorted = sortCleaningsForDigest(cleanings);
  const baseUrl = normalizeBaseUrl(siteUrl);
  const shortDate = formatGreekShortDate(targetDate);
  const fullDate = formatGreekFullDate(targetDate);

  const count = sorted.length;
  const countWord = count === 1 ? '1 Καθαρισμός' : `${count} Καθαρισμοί`;
  const subject = `Υπενθύμιση: ${countWord} Αύριο (${shortDate}) — Ephtopia Cleans`;

  const airbnbCount = sorted.filter((c) => c.category === 'airbnb').length;
  const hotelCount = sorted.filter((c) => c.category === 'hotel').length;
  const urgentOrHighCount = sorted.filter(
    (c) => c.priority === 'high' || c.priority === 'urgent'
  ).length;
  const unassignedCleanerCount = sorted.filter((c) => !c.cleaner_name?.trim()).length;

  const ctaUrl = hotelCount > 0 ? `${baseUrl}/admin` : `${baseUrl}/admin/cleanings/airbnb`;
  const ctaLabel =
    hotelCount > 0 ? 'Άνοιγμα Κέντρου Επιχειρήσεων' : 'Άνοιγμα Προγράμματος Airbnb';

  const summaryItems: string[] = [
    `<strong style="color:#0C1926;">Σύνολο:</strong> ${count}`,
    `<strong style="color:#0C1926;">Airbnb:</strong> ${airbnbCount}`,
    `<strong style="color:#0C1926;">Ξενοδοχεία:</strong> ${hotelCount}`,
  ];
  if (urgentOrHighCount > 0) {
    summaryItems.push(
      `<strong style="color:#9F1239;">Επείγοντα/Υψηλά:</strong> ${urgentOrHighCount}`
    );
  }
  if (unassignedCleanerCount > 0) {
    summaryItems.push(
      `<strong style="color:#B45309;">Χωρίς συνεργείο:</strong> ${unassignedCleanerCount}`
    );
  }

  const cardsHtml = sorted.map((c, idx) => renderCleaningCard(c, idx, baseUrl)).join('');

  const html = `<!DOCTYPE html>
<html lang="el">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#F8FAFC;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0C1926;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#F8FAFC;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;width:100%;">
          <tr>
            <td style="background-color:#0C1926;padding:24px 24px 22px;border-radius:8px 8px 0 0;">
              <p style="margin:0 0 6px;font-size:11px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#10B981;">
                EPHTOPIA CLEANS
              </p>
              <h1 style="margin:0 0 6px;font-size:22px;line-height:1.25;font-weight:800;color:#FFFFFF;">
                Αυριανό Πρόγραμμα Καθαρισμών
              </h1>
              <p style="margin:0;font-size:14px;color:#CBD5E1;">
                ${escapeHtml(fullDate)}
              </p>
            </td>
          </tr>

          <tr>
            <td style="background-color:#FFFFFF;border-left:1px solid #E2E4E8;border-right:1px solid #E2E4E8;border-bottom:1px solid #E2E4E8;padding:12px 20px;font-size:13px;color:#5F6B7A;line-height:1.6;">
              ${summaryItems.join(' &nbsp;&middot;&nbsp; ')}
            </td>
          </tr>

          <tr>
            <td style="padding:18px 0 6px;">
              ${cardsHtml}
            </td>
          </tr>

          <tr>
            <td align="center" style="padding:12px 0 20px;">
              <a href="${escapeHtml(ctaUrl)}" style="display:inline-block;background-color:#10B981;color:#FFFFFF;font-size:14px;font-weight:700;text-decoration:none;padding:12px 22px;border-radius:8px;">
                ${escapeHtml(ctaLabel)}
              </a>
            </td>
          </tr>

          <tr>
            <td style="padding:0 8px 8px;text-align:center;font-size:12px;line-height:1.5;color:#5F6B7A;">
              Αυτοματοποιημένη υπενθύμιση Ephtopia Cleans — αποστέλλεται στις 22:30 (ώρα Ελλάδος), 1 ημέρα πριν από κάθε προγραμματισμένο καθαρισμό.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = buildPlainTextDigest(
    sorted,
    fullDate,
    baseUrl,
    ctaUrl,
    airbnbCount,
    hotelCount,
    urgentOrHighCount,
    unassignedCleanerCount
  );

  return { subject, html, text };
}
