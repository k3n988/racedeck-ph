-- Track Super Admin initiated organizer invitations separately from account
-- activation and organizer verification. Auth tokens remain managed by Supabase.
create table public.organizer_invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  status text not null default 'pending',
  invited_by uuid references auth.users(id) on delete set null,
  auth_user_id uuid references auth.users(id) on delete set null,
  organization_id uuid references public.organizations(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_sent_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_at timestamptz,
  revoked_at timestamptz,
  account_setup_completed_at timestamptz,
  resend_count integer not null default 0,
  constraint organizer_invitations_email_normalized
    check (email = lower(btrim(email)) and length(email) between 3 and 320),
  constraint organizer_invitations_status_valid
    check (status in ('pending', 'accepted', 'revoked', 'expired')),
  constraint organizer_invitations_resend_count_nonnegative
    check (resend_count >= 0),
  constraint organizer_invitations_lifecycle_timestamps
    check (
      (status <> 'accepted' or accepted_at is not null)
      and (status <> 'revoked' or revoked_at is not null)
    )
);

create unique index organizer_invitations_one_pending_email_idx
  on public.organizer_invitations (email)
  where status = 'pending';

create unique index organizer_invitations_one_active_auth_user_idx
  on public.organizer_invitations (auth_user_id)
  where auth_user_id is not null and status = 'accepted';

create index organizer_invitations_status_created_idx
  on public.organizer_invitations (status, created_at desc);

create index organizer_invitations_email_created_idx
  on public.organizer_invitations (email, created_at desc);

alter table public.organizer_invitations enable row level security;
revoke all on public.organizer_invitations from public, anon, authenticated;
grant all on public.organizer_invitations to service_role;

create trigger organizer_invitations_updated_at
  before update on public.organizer_invitations
  for each row execute function public.set_payment_updated_at();

