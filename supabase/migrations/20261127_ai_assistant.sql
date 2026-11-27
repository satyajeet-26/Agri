-- AI data is stored separately from the existing krushi_app_state JSONB row.
-- ai_farmer_refs contains only existing application farmer IDs, not profiles.

create table if not exists public.ai_farmer_refs (
  farmer_id text primary key,
  consented_at timestamptz,
  consent_version text,
  created_at timestamptz not null default now()
);

create table if not exists public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  farmer_id text not null references public.ai_farmer_refs (farmer_id) on delete cascade,
  title text not null default 'New conversation',
  status text not null default 'open' check (status in ('open', 'resolved')),
  language text not null default 'en' check (language in ('en', 'mr', 'hi')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_message_at timestamptz not null default now()
);

create table if not exists public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.ai_conversations (id) on delete cascade,
  role text not null check (role in ('farmer', 'assistant', 'admin')),
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.ai_usage_logs (
  id uuid primary key default gen_random_uuid(),
  farmer_id text not null references public.ai_farmer_refs (farmer_id) on delete cascade,
  conversation_id uuid references public.ai_conversations (id) on delete set null,
  provider text not null,
  model text not null,
  input_tokens integer not null default 0 check (input_tokens >= 0),
  output_tokens integer not null default 0 check (output_tokens >= 0),
  outcome text not null check (outcome in ('success', 'error', 'blocked')),
  created_at timestamptz not null default now()
);

create table if not exists public.ai_recommendations (
  id uuid primary key default gen_random_uuid(),
  farmer_id text not null references public.ai_farmer_refs (farmer_id) on delete cascade,
  conversation_id uuid not null references public.ai_conversations (id) on delete cascade,
  assistant_message_id uuid references public.ai_messages (id) on delete set null,
  plot_id text,
  risk_level text not null check (risk_level in ('low', 'medium', 'high')),
  recommendation text not null,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  admin_response text,
  reviewed_by text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.ai_settings (
  id smallint primary key default 1 check (id = 1),
  additional_instructions text not null default '',
  supported_languages text[] not null default array['en', 'mr', 'hi'],
  updated_by text,
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_audit_logs (
  id uuid primary key default gen_random_uuid(),
  admin_email text not null,
  conversation_id uuid references public.ai_conversations (id) on delete set null,
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists ai_conversations_farmer_activity_idx
  on public.ai_conversations (farmer_id, last_message_at desc);
create index if not exists ai_messages_conversation_created_idx
  on public.ai_messages (conversation_id, created_at, id);
create index if not exists ai_usage_farmer_created_idx
  on public.ai_usage_logs (farmer_id, created_at desc);
create index if not exists ai_recommendations_status_created_idx
  on public.ai_recommendations (status, created_at desc);
create index if not exists ai_recommendations_farmer_created_idx
  on public.ai_recommendations (farmer_id, created_at desc);
create index if not exists ai_audit_created_idx
  on public.ai_audit_logs (created_at desc);

alter table public.ai_farmer_refs enable row level security;
alter table public.ai_conversations enable row level security;
alter table public.ai_messages enable row level security;
alter table public.ai_usage_logs enable row level security;
alter table public.ai_recommendations enable row level security;
alter table public.ai_settings enable row level security;
alter table public.ai_audit_logs enable row level security;

revoke all on table
  public.ai_farmer_refs,
  public.ai_conversations,
  public.ai_messages,
  public.ai_usage_logs,
  public.ai_recommendations,
  public.ai_settings,
  public.ai_audit_logs
from public, anon, authenticated;

grant select, insert, update, delete on table
  public.ai_farmer_refs,
  public.ai_conversations,
  public.ai_messages,
  public.ai_usage_logs,
  public.ai_recommendations,
  public.ai_settings,
  public.ai_audit_logs
to service_role;

insert into public.ai_settings (id)
values (1)
on conflict (id) do nothing;

comment on table public.ai_conversations is
  'AI chat conversations keyed by existing application farmer IDs.';
comment on table public.ai_messages is
  'AI chat messages; message content is only served through verified application sessions.';
comment on table public.ai_recommendations is
  'AI advice requiring optional expert/admin approval.';
