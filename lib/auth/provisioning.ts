import 'server-only';

import type { User } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';

function text(value: unknown, fallback: string) {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

/** Create the personal profile only. Organizer membership is created exclusively
 * by the server-side invitation acceptance flow after validating its record. */
export async function provisionUser(user: User, options: { invitedOrganizer?: boolean } = {}) {
  const admin = createAdminClient();
  const metadata = user.user_metadata ?? {};
  const { error: profileError } = await admin.from('user_profiles').upsert({
    id: user.id,
    first_name: text(metadata.first_name, options.invitedOrganizer ? '' : user.email?.split('@')[0] ?? 'RaceDeck'),
    last_name: text(metadata.last_name, options.invitedOrganizer ? '' : 'User'),
  // The profile is user-editable after signup. Auth callbacks (including email
  // verification) must not overwrite saved names with stale signup metadata.
  }, { onConflict: 'id', ignoreDuplicates: true });
  if (profileError) { console.error('RaceDeck profile provisioning failed', profileError); throw new Error(`Profile setup failed: ${profileError.code ?? 'unknown'} ${profileError.message}`); }
}
