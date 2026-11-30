'use client';

import { useRef, useState, type FormEvent } from 'react';
import { VDP_LIMITS, type VdpBatchResult } from '@/lib/vdp/shared';

export type VdpPanelProps = {
  orderId: string;
  /** Exact, case-sensitive placeholder names configured in the designer. */
  placeholders?: string[];
  className?: string;
  onComplete?: (result: VdpBatchResult) => void;
};

async function responseJson(response: Response): Promise<Record<string, unknown>> {
  const text = await response.text();
  if (!text) return {};
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error(`Server returned an unreadable response (${response.status})`);
  }
}

function messageFor(error: unknown): string {
  return error instanceof Error ? error.message : 'The VDP request failed';
}

export function VdpPanel({ orderId, placeholders = [], className = '', onComplete }: VdpPanelProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [downloadBusy, setDownloadBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<VdpBatchResult | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setResult(null);
    if (!file) {
      setError('Choose a CSV file first.');
      return;
    }
    if (!file.name.toLowerCase().endsWith('.csv')) {
      setError('Only .csv files are supported.');
      return;
    }
    if (file.size === 0 || file.size > VDP_LIMITS.maxCsvBytes) {
      setError('CSV must be non-empty and no larger than 2 MB.');
      return;
    }

    const body = new FormData();
    body.set('orderId', orderId);
    body.set('file', file);
    setBusy(true);
    try {
      const response = await fetch('/api/vdp', { method: 'POST', body });
      const data = await responseJson(response);
      if (!response.ok) throw new Error(String(data.error || `VDP upload failed (${response.status})`));
      const completed = data as unknown as VdpBatchResult;
      setResult(completed);
      onComplete?.(completed);
    } catch (uploadError) {
      setError(messageFor(uploadError));
    } finally {
      setBusy(false);
    }
  }

  async function downloadZip() {
    if (!result) return;
    setDownloadBusy(true);
    setError('');
    try {
      // Always request a fresh signed URL; the URL returned at upload may have
      // expired by the time a customer reviews the manifest.
      const response = await fetch(`/api/vdp?batchId=${encodeURIComponent(result.batchId)}`, {
        cache: 'no-store',
      });
      const data = await responseJson(response);
      if (!response.ok) throw new Error(String(data.error || 'Could not authorise the ZIP download'));
      const url = typeof data.downloadUrl === 'string' ? data.downloadUrl : result.downloadUrl;
      if (!url) throw new Error('The ZIP is not available yet. Please try again.');
      const link = document.createElement('a');
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.download = `vdp-batch-${result.batchId.slice(0, 8)}.zip`;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (downloadError) {
      setError(messageFor(downloadError));
    } finally {
      setDownloadBusy(false);
    }
  }

  const rows = result?.manifest?.rows ?? [];
  const successCount = result ? result.rowCount - result.errorCount : 0;

  return (
    <section className={`panel ${className}`.trim()} aria-labelledby="vdp-panel-title">
      <h2 id="vdp-panel-title">Variable data printing</h2>
      <p className="muted small">
        Upload one row per item. Add a text object in the designer and set its VDP placeholder to
        the exact, case-sensitive CSV header. Unmatched columns are ignored and empty cells render
        as empty text. Formula-looking values are printed literally, never executed.
      </p>
      {placeholders.length > 0 && (
        <p className="small">
          Placeholders in this design:{' '}
          {placeholders.map((placeholder, index) => (
            <span key={placeholder}>
              {index > 0 && ', '}<code>{placeholder}</code>
            </span>
          ))}
        </p>
      )}
      <p className="micro muted">
        Maximum {VDP_LIMITS.maxRows} data rows, {VDP_LIMITS.maxColumns} columns and 2 MB. Include a
        header row; duplicate or blank headers are rejected.
      </p>

      <form onSubmit={submit} className="actions-stack">
        <label className="small" htmlFor={`vdp-csv-${orderId}`}>CSV data</label>
        <input
          ref={inputRef}
          id={`vdp-csv-${orderId}`}
          type="file"
          accept=".csv,text/csv"
          disabled={busy}
          onChange={(event) => {
            setFile(event.target.files?.[0] ?? null);
            setResult(null);
            setError('');
          }}
        />
        <div>
          <button className="button primary" type="submit" disabled={busy || !file}>
            {busy ? 'Rendering batch…' : 'Generate VDP files'}
          </button>
          {file && !busy && (
            <button
              className="button ghost sm"
              type="button"
              onClick={() => {
                setFile(null);
                setResult(null);
                setError('');
                if (inputRef.current) inputRef.current.value = '';
              }}
            >
              Clear
            </button>
          )}
        </div>
      </form>

      {busy && <p className="muted small" role="status">This can take a while for large batches. Keep this page open.</p>}
      {error && <p className="error-text" role="alert">{error}</p>}

      {result && (
        <div aria-live="polite" style={{ marginTop: 16 }}>
          <h3>Batch result</h3>
          <p className="small">
            {successCount} of {result.rowCount} rows succeeded
            {result.errorCount > 0 ? `; ${result.errorCount} failed. Download the ZIP for successful files and the full JSON manifest.` : '.'}
          </p>
          {result.manifest?.error && <p className="error-text">{result.manifest.error}</p>}
          <button className="button secondary" type="button" onClick={downloadZip} disabled={downloadBusy}>
            {downloadBusy ? 'Preparing download…' : 'Download signed ZIP'}
          </button>

          {rows.length > 0 && (
            <details style={{ marginTop: 14 }}>
              <summary>View result and error manifest ({rows.length} rows)</summary>
              <div style={{ maxHeight: 360, overflow: 'auto', marginTop: 10 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                  <thead>
                    <tr>
                      <th style={{ textAlign: 'left', padding: 8 }}>Row</th>
                      <th style={{ textAlign: 'left', padding: 8 }}>Label</th>
                      <th style={{ textAlign: 'left', padding: 8 }}>Status</th>
                      <th style={{ textAlign: 'left', padding: 8 }}>Error</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.index} style={{ borderTop: '1px solid var(--line)' }}>
                        <td style={{ padding: 8 }}>{row.index}</td>
                        <td style={{ padding: 8, overflowWrap: 'anywhere' }}>{row.label}</td>
                        <td style={{ padding: 8 }}>{row.ok ? 'Created' : 'Failed'}</td>
                        <td style={{ padding: 8, overflowWrap: 'anywhere' }}>{row.error || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}
        </div>
      )}
    </section>
  );
}

export default VdpPanel;
