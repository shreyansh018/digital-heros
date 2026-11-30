import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { hasSupabaseStorage } from '@/lib/env';

let _supabaseAdmin: SupabaseClient | null = null;

export function getSupabaseAdmin() {
  if (_supabaseAdmin) return _supabaseAdmin;
  if (!hasSupabaseStorage()) throw new Error('Supabase storage is not configured');
  _supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return _supabaseAdmin;
}

export async function uploadPrivateFile(args: { bucket: string; path: string; body: Buffer | Uint8Array | Blob; contentType?: string; upsert?: boolean }) {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.storage.from(args.bucket).upload(args.path, args.body, { contentType: args.contentType, upsert: args.upsert ?? false });
  if (error) throw error;
  return data;
}

export async function createSignedDownloadUrl(bucket: string, path: string, expiresIn = 300) {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, expiresIn);
  if (error) throw error;
  return data.signedUrl;
}

export async function createSignedDownloadUrls(
  bucket: string,
  paths: string[],
  expiresIn = 300,
): Promise<Map<string, string | null>> {
  const result = new Map<string, string | null>();
  if (paths.length === 0) return result;

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.storage.from(bucket).createSignedUrls(paths, expiresIn);
  if (error) throw error;

  for (let i = 0; i < paths.length; i++) {
    result.set(paths[i], data?.[i]?.signedUrl ?? null);
  }
  return result;
}

export async function downloadPrivateFile(bucket: string, path: string): Promise<Buffer> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.storage.from(bucket).download(path);
  if (error) throw error;
  const ab = await data.arrayBuffer();
  return Buffer.from(ab);
}
