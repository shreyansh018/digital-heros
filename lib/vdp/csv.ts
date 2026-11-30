import { parse } from 'csv-parse/sync';
import { VDP_LIMITS, type VdpRow } from './shared';

export type { VdpRow } from './shared';

export class VdpCsvError extends Error {
  readonly status = 422;

  constructor(message: string, readonly code = 'invalid_csv') {
    super(message);
    this.name = 'VdpCsvError';
  }
}

/**
 * Prefix spreadsheet formula prefixes when a value is exported to CSV later.
 * VDP itself never evaluates cells: parsed values are only rendered as text.
 */
export function escapeCsvFormula(value: unknown): string {
  const text = value == null ? '' : String(value);
  return /^(?:\s*[=+\-@]|[\t\r])/.test(text) ? `'${text}` : text;
}

function literalValue(value: unknown): string {
  // NUL is not supported by the renderer. Other whitespace is user content and
  // is deliberately preserved; in particular, formula-looking text stays text.
  const text = (value == null ? '' : String(value)).replace(/\0/g, '');
  if (text.length > VDP_LIMITS.maxValueLength) {
    throw new VdpCsvError(
      `CSV values cannot exceed ${VDP_LIMITS.maxValueLength} characters`,
      'value_too_long',
    );
  }
  return text;
}

function normalizeHeaders(headers: string[]): string[] {
  if (headers.length > VDP_LIMITS.maxColumns) {
    throw new VdpCsvError(
      `CSV exceeds the ${VDP_LIMITS.maxColumns}-column limit`,
      'too_many_columns',
    );
  }

  const seen = new Set<string>();
  return headers.map((header, index) => {
    const key = String(header ?? '').trim();
    if (!key) throw new VdpCsvError(`CSV column ${index + 1} has an empty header`, 'empty_header');
    if (key.length > VDP_LIMITS.maxHeaderLength) {
      throw new VdpCsvError(
        `CSV header "${key.slice(0, 40)}…" exceeds ${VDP_LIMITS.maxHeaderLength} characters`,
        'header_too_long',
      );
    }
    if (seen.has(key)) throw new VdpCsvError(`CSV has a duplicate "${key}" header`, 'duplicate_header');
    seen.add(key);
    return key;
  });
}

export function parseVdpCsv(input: Buffer | string): VdpRow[] {
  const byteLength = Buffer.isBuffer(input) ? input.byteLength : Buffer.byteLength(input, 'utf8');
  if (byteLength > VDP_LIMITS.maxCsvBytes) {
    throw new VdpCsvError(
      `CSV exceeds the ${Math.floor(VDP_LIMITS.maxCsvBytes / (1024 * 1024))} MB file-size limit`,
      'file_too_large',
    );
  }

  let records: Record<string, unknown>[];
  try {
    records = parse(input, {
      columns: normalizeHeaders,
      skip_empty_lines: true,
      trim: true,
      bom: true,
      relax_column_count: false,
      max_record_size: VDP_LIMITS.maxRecordBytes,
    }) as Record<string, unknown>[];
  } catch (error) {
    if (error instanceof VdpCsvError) throw error;
    const detail = error instanceof Error ? error.message : 'Malformed CSV';
    throw new VdpCsvError(`Invalid CSV: ${detail.slice(0, 400)}`, 'malformed_csv');
  }

  if (records.length > VDP_LIMITS.maxRows) {
    throw new VdpCsvError(
      `CSV exceeds ${VDP_LIMITS.maxRows}-row limit for a single batch`,
      'too_many_rows',
    );
  }

  return records.map((row) => {
    const out: VdpRow = {};
    for (const [key, value] of Object.entries(row)) out[key] = literalValue(value);
    return out;
  });
}
