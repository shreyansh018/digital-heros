import { createClient } from '@supabase/supabase-js';

const buckets = [
  'artwork-originals',
  'proofs',
  'print-ready',
  'invoices',
  'vdp-inputs',
  'vdp-outputs',
];

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !key) {
  console.error('Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY first.');
  process.exit(1);
}

const supabase = createClient(url, key, { auth: { persistSession: false } });
const { data: existing, error: listError } = await supabase.storage.listBuckets();
if (listError) {
  console.error('Unable to list buckets:', listError.message);
  process.exit(1);
}
const names = new Set((existing ?? []).map((bucket) => bucket.name));

for (const bucket of buckets) {
  if (names.has(bucket)) {
    console.log(`exists   ${bucket}`);
    continue;
  }
  const { error } = await supabase.storage.createBucket(bucket, { public: false });
  if (error) {
    console.error(`failed   ${bucket}: ${error.message}`);
    process.exitCode = 1;
  } else {
    console.log(`created  ${bucket} (private)`);
  }
}
