export const VDP_LIMITS = {
  maxCsvBytes: 2 * 1024 * 1024,
  maxRows: 500,
  maxColumns: 100,
  maxHeaderLength: 64,
  maxValueLength: 5000,
  maxRecordBytes: 64 * 1024,
} as const;

export type VdpRow = Record<string, string>;

export type VdpManifestRow = {
  index: number;
  label: string;
  ok: boolean;
  row: VdpRow;
  error?: string;
};

export type VdpManifest = {
  batchId?: string;
  orderId?: string;
  rows: VdpManifestRow[];
  error?: string;
};

export type VdpBatchResult = {
  batchId: string;
  rowCount: number;
  errorCount: number;
  outputFileId: string;
  outPath: string;
  manifest: VdpManifest;
  status?: 'queued' | 'processing' | 'completed' | 'failed';
  downloadUrl?: string | null;
};
