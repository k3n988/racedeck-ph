import { NextResponse } from 'next/server';
import { z } from 'zod';
import { loadAuthContext } from '@/lib/auth/permissions';
import { createClient } from '@/lib/supabase/server';
import { syncOrganizerOnboardingStatus } from '@/lib/auth/organizer-onboarding';

const profileSchema = z.object({
  first_name: z.string().trim().min(1).max(80),
  last_name: z.string().trim().min(1).max(80),
  mobile: z.string().trim().max(30).nullable().optional(),
}).strict();

export async function PATCH(request: Request) {
  const context = await loadAuthContext();
  if (!context) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  const parsed = profileSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Enter a valid first name, last name, and phone number.' }, { status: 400 });
  const mobile = parsed.data.mobile?.trim() || null;
  const phoneDigits = mobile?.replace(/\D/g, '').length ?? 0;
  if (mobile && (!/^[+()\-\s.\d]+$/.test(mobile) || phoneDigits < 7 || phoneDigits > 15)) return NextResponse.json({ error: 'Enter a valid phone number.' }, { status: 400 });

  const supabase = await createClient();
  const { data, error } = await supabase.from('user_profiles').update({
    first_name: parsed.data.first_name,
    last_name: parsed.data.last_name,
    mobile,
    updated_at: new Date().toISOString(),
  }).eq('id', context.user.id).select('first_name,last_name,mobile').maybeSingle();
  if (error || !data) return NextResponse.json({ error: 'Your profile could not be saved. Please try again.' }, { status: 500 });
  try {
    const setupComplete = await syncOrganizerOnboardingStatus(context.user.id);
    return NextResponse.json({ profile: data, next: setupComplete === false ? '/organizer/organization?setup=required' : null });
  } catch (syncError) {
    console.error('Organizer onboarding status could not be synchronized', syncError);
    return NextResponse.json({ profile: data });
  }
}
