/**
 * Kinnest: family accounts (Supabase) configuration.
 *
 * Leave both values empty to run Kinnest without accounts: everything is then
 * saved in this browser only, exactly as before.
 *
 * To turn accounts on, create a free Supabase project, run supabase/schema.sql
 * in its SQL editor, and paste the two values from
 * Project Settings → API here. See INSTALLATION.md → "Family accounts".
 *
 * The "anon" key is designed to be public: it is safe in client-side code and
 * on GitHub because the database's Row Level Security rules decide what each
 * signed-in person can see. NEVER put the "service_role" key here.
 */

export const SUPABASE_URL = "https://sblzamdngstsgdnojesc.supabase.co";
export const SUPABASE_ANON_KEY = "sb_publishable_aSo9_o2KPI4wB2NpOf5Hkw_-6HS9K7V";

/** The supabase-js build Kinnest loads (pinned so an update can't change behaviour unexpectedly). */
export const SUPABASE_JS_URL = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js";
