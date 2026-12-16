import { createClient } from '@supabase/supabase-js';

export const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || 'https://jxfbcdgtzahdpgizwzrk.supabase.co';

export const SUPABASE_PUBLISHABLE_KEY =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  'sb_publishable_joRx09RSgb_O1ZGryr8nJQ_ahUplHHx';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
