// Supabase project for sync: the same project (and so the same sign-in) as Executive Function.
// Both values are public by design: row-level security (supabase/schema.sql) keeps each account's
// data private. Never put the secret / service_role key here. Empty values = no sync.
export const SUPABASE_URL = 'https://jeuxbniuedtwdazlhysw.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_GSuLMszzWml-Znb98JU5bA__TcjnD_z';

export const cloudConfigured = () => !!SUPABASE_URL && !!SUPABASE_KEY;
