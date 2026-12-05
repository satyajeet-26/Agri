-- Subscription records reference existing application farmer IDs through a
-- private reference table because farmer profiles currently live in the
-- krushi_app_state JSONB document rather than a relational farmers table.

create table if not exists public.subscription_farmer_refs (
  farmer_id text primary key,
  created_at timestamptz not null default now()
);

create table if not exists public.subscription_plans (
  id smallint primary key default 1 check (id = 1),
  plan_amount numeric(10, 2) not null check (plan_amount > 0),
  currency text not null default 'INR' check (currency = 'INR'),
  duration_years smallint not null default 1 check (duration_years = 1),
  updated_by text,
  updated_at timestamptz not null default now()
);

insert into public.subscription_plans (id, plan_amount, currency, duration_years)
values (1, 500.00, 'INR', 1)
on conflict (id) do nothing;

create table if not exists public.farmer_subscriptions (
  id uuid primary key default gen_random_uuid(),
  farmer_id text not null unique
    references public.subscription_farmer_refs (farmer_id) on delete restrict,
  plan_amount numeric(10, 2) not null check (plan_amount > 0),
  status text not null check (status in ('active', 'expired')),
  start_date timestamptz not null,
  expiry_date timestamptz not null,
  last_payment_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (expiry_date > start_date)
);

create table if not exists public.subscription_payments (
  id uuid primary key default gen_random_uuid(),
  farmer_id text not null
    references public.subscription_farmer_refs (farmer_id) on delete restrict,
  subscription_id uuid
    references public.farmer_subscriptions (id) on delete restrict,
  razorpay_order_id text not null unique,
  razorpay_payment_id text unique,
  amount numeric(10, 2) not null check (amount > 0),
  currency text not null default 'INR' check (currency = 'INR'),
  payment_status text not null
    check (payment_status in ('pending', 'authorized', 'captured', 'failed')),
  failure_reason text,
  captured_at timestamptz,
  activated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.subscription_payment_attempts (
  id uuid primary key default gen_random_uuid(),
  subscription_payment_id uuid not null
    references public.subscription_payments (id) on delete restrict,
  razorpay_payment_id text not null unique,
  amount numeric(10, 2) not null check (amount > 0),
  currency text not null default 'INR' check (currency = 'INR'),
  payment_status text not null
    check (payment_status in ('authorized', 'captured', 'failed')),
  failure_reason text,
  captured_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.subscription_notifications (
  id uuid primary key default gen_random_uuid(),
  farmer_id text not null
    references public.subscription_farmer_refs (farmer_id) on delete restrict,
  subscription_id uuid not null
    references public.farmer_subscriptions (id) on delete restrict,
  notification_type text not null
    check (notification_type in (
      'EXPIRY_30_DAYS',
      'EXPIRY_7_DAYS',
      'EXPIRY_1_DAY',
      'EXPIRY_DAY'
    )),
  notification_channel text not null
    check (notification_channel in ('IN_APP', 'WHATSAPP')),
  subscription_expiry_date timestamptz not null,
  scheduled_at timestamptz not null,
  sent_at timestamptz,
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'sent', 'failed', 'cancelled')),
  error_message text,
  attempt_count integer not null default 0 check (attempt_count >= 0),
  last_attempt_at timestamptz,
  created_at timestamptz not null default now(),
  unique (
    subscription_id,
    notification_type,
    notification_channel,
    subscription_expiry_date
  )
);

create table if not exists public.subscription_webhook_events (
  event_id text primary key,
  event_type text not null,
  razorpay_order_id text,
  razorpay_payment_id text,
  processed_at timestamptz not null default now()
);

create table if not exists public.subscription_admin_audit (
  id uuid primary key default gen_random_uuid(),
  farmer_id text not null
    references public.subscription_farmer_refs (farmer_id) on delete restrict,
  admin_email text not null,
  action text not null check (action in ('GRANT', 'EXTEND')),
  reason text not null check (length(trim(reason)) >= 10),
  previous_start_date timestamptz,
  previous_expiry_date timestamptz,
  new_start_date timestamptz not null,
  new_expiry_date timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists farmer_subscriptions_expiry_idx
  on public.farmer_subscriptions (expiry_date);
create index if not exists subscription_payments_farmer_created_idx
  on public.subscription_payments (farmer_id, created_at desc);
create index if not exists subscription_payments_status_created_idx
  on public.subscription_payments (payment_status, created_at desc);
create index if not exists subscription_payment_attempts_order_created_idx
  on public.subscription_payment_attempts (subscription_payment_id, created_at desc);
create index if not exists subscription_notifications_due_idx
  on public.subscription_notifications (status, scheduled_at);
create index if not exists subscription_notifications_farmer_idx
  on public.subscription_notifications (farmer_id, sent_at desc);
create index if not exists subscription_audit_farmer_created_idx
  on public.subscription_admin_audit (farmer_id, created_at desc);

alter table public.subscription_farmer_refs enable row level security;
alter table public.subscription_plans enable row level security;
alter table public.farmer_subscriptions enable row level security;
alter table public.subscription_payments enable row level security;
alter table public.subscription_payment_attempts enable row level security;
alter table public.subscription_notifications enable row level security;
alter table public.subscription_webhook_events enable row level security;
alter table public.subscription_admin_audit enable row level security;

revoke all on table
  public.subscription_farmer_refs,
  public.subscription_plans,
  public.farmer_subscriptions,
  public.subscription_payments,
  public.subscription_payment_attempts,
  public.subscription_notifications,
  public.subscription_webhook_events,
  public.subscription_admin_audit
from public, anon, authenticated;

grant select, insert, update, delete on table
  public.subscription_farmer_refs,
  public.subscription_plans,
  public.farmer_subscriptions,
  public.subscription_payments,
  public.subscription_payment_attempts,
  public.subscription_notifications,
  public.subscription_webhook_events,
  public.subscription_admin_audit
to service_role;

create or replace function public.activate_subscription_payment(
  p_order_id text,
  p_payment_id text,
  p_amount numeric,
  p_currency text,
  p_paid_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
set timezone = 'UTC'
as $$
declare
  v_payment public.subscription_payments%rowtype;
  v_subscription public.farmer_subscriptions%rowtype;
  v_subscription_id uuid;
  v_start_date timestamptz;
  v_expiry_date timestamptz;
  v_paid_at timestamptz := coalesce(p_paid_at, now());
  v_reminder record;
  v_has_subscription boolean;
begin
  select *
    into v_payment
    from public.subscription_payments
   where razorpay_order_id = p_order_id
   for update;

  if not found then
    raise exception 'Subscription payment order was not found.';
  end if;
  if p_payment_id is null or length(trim(p_payment_id)) = 0 then
    raise exception 'A Razorpay payment ID is required.';
  end if;
  if p_amount is distinct from v_payment.amount
     or p_currency is distinct from v_payment.currency then
    raise exception 'Captured payment amount or currency does not match the order.';
  end if;
  if v_payment.razorpay_payment_id is not null
     and v_payment.razorpay_payment_id <> p_payment_id then
    raise exception 'A different Razorpay payment is already linked to this order.';
  end if;
  if exists (
    select 1
      from public.subscription_payment_attempts
     where razorpay_payment_id = p_payment_id
       and subscription_payment_id <> v_payment.id
  ) then
    raise exception 'This Razorpay payment is already linked to a different order.';
  end if;

  if v_payment.activated_at is not null then
    select * into v_subscription
      from public.farmer_subscriptions
     where id = v_payment.subscription_id;
    return jsonb_build_object(
      'activated', true,
      'duplicate', true,
      'subscriptionId', v_subscription.id,
      'startDate', v_subscription.start_date,
      'expiryDate', v_subscription.expiry_date
    );
  end if;

  perform 1
    from public.subscription_farmer_refs
   where farmer_id = v_payment.farmer_id
   for update;
  if not found then
    raise exception 'Farmer reference was not found.';
  end if;

  select *
    into v_subscription
    from public.farmer_subscriptions
   where farmer_id = v_payment.farmer_id
   for update;
  v_has_subscription := found;

  if v_has_subscription and v_subscription.expiry_date > v_paid_at then
    v_start_date := v_subscription.expiry_date;
  else
    v_start_date := v_paid_at;
  end if;
  v_expiry_date := v_start_date + interval '1 year';

  insert into public.subscription_payment_attempts (
    subscription_payment_id,
    razorpay_payment_id,
    amount,
    currency,
    payment_status,
    captured_at
  )
  values (
    v_payment.id,
    p_payment_id,
    v_payment.amount,
    v_payment.currency,
    'captured',
    v_paid_at
  )
  on conflict (razorpay_payment_id) do update
     set payment_status = 'captured',
         captured_at = excluded.captured_at,
         failure_reason = null,
         updated_at = now()
   where subscription_payment_attempts.subscription_payment_id = excluded.subscription_payment_id;

  if v_has_subscription then
    update public.farmer_subscriptions
       set plan_amount = v_payment.amount,
           status = 'active',
           start_date = v_start_date,
           expiry_date = v_expiry_date,
           last_payment_id = p_payment_id,
           updated_at = now()
     where id = v_subscription.id
     returning id into v_subscription_id;
  else
    insert into public.farmer_subscriptions (
      farmer_id,
      plan_amount,
      status,
      start_date,
      expiry_date,
      last_payment_id
    )
    values (
      v_payment.farmer_id,
      v_payment.amount,
      'active',
      v_start_date,
      v_expiry_date,
      p_payment_id
    )
    returning id into v_subscription_id;
  end if;

  update public.subscription_payments
     set subscription_id = v_subscription_id,
         razorpay_payment_id = p_payment_id,
         payment_status = 'captured',
         captured_at = v_paid_at,
         activated_at = now(),
         failure_reason = null,
         updated_at = now()
   where id = v_payment.id;

  update public.subscription_notifications
     set status = 'cancelled',
         error_message = null
   where subscription_id = v_subscription_id
     and status in ('pending', 'processing', 'failed');

  for v_reminder in
    select reminder.notification_type, reminder.lead_days
      from (values
        ('EXPIRY_30_DAYS', 30),
        ('EXPIRY_7_DAYS', 7),
        ('EXPIRY_1_DAY', 1),
        ('EXPIRY_DAY', 0)
      ) as reminder(notification_type, lead_days)
  loop
    insert into public.subscription_notifications (
      farmer_id,
      subscription_id,
      notification_type,
      notification_channel,
      subscription_expiry_date,
      scheduled_at
    )
    values
      (
        v_payment.farmer_id,
        v_subscription_id,
        v_reminder.notification_type,
        'IN_APP',
        v_expiry_date,
        (((v_expiry_date at time zone 'Asia/Kolkata')::date - v_reminder.lead_days)::timestamp
          at time zone 'Asia/Kolkata')
      ),
      (
        v_payment.farmer_id,
        v_subscription_id,
        v_reminder.notification_type,
        'WHATSAPP',
        v_expiry_date,
        (((v_expiry_date at time zone 'Asia/Kolkata')::date - v_reminder.lead_days)::timestamp
          at time zone 'Asia/Kolkata')
      )
    on conflict do nothing;
  end loop;

  return jsonb_build_object(
    'activated', true,
    'duplicate', false,
    'subscriptionId', v_subscription_id,
    'startDate', v_start_date,
    'expiryDate', v_expiry_date
  );
end;
$$;

create or replace function public.process_subscription_webhook(
  p_event_id text,
  p_event_type text,
  p_order_id text,
  p_payment_id text,
  p_amount numeric,
  p_currency text,
  p_paid_at timestamptz,
  p_error_message text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_inserted_event text;
  v_payment public.subscription_payments%rowtype;
  v_activation jsonb;
begin
  if p_event_id is null or length(trim(p_event_id)) = 0 then
    raise exception 'A Razorpay webhook event ID is required.';
  end if;

  insert into public.subscription_webhook_events (
    event_id,
    event_type,
    razorpay_order_id,
    razorpay_payment_id
  )
  values (p_event_id, p_event_type, p_order_id, p_payment_id)
  on conflict (event_id) do nothing
  returning event_id into v_inserted_event;

  if v_inserted_event is null then
    return jsonb_build_object('processed', false, 'duplicate', true);
  end if;

  if p_event_type = 'payment.captured' then
    select public.activate_subscription_payment(
      p_order_id,
      p_payment_id,
      p_amount,
      p_currency,
      p_paid_at
    )
    into v_activation;
    return jsonb_build_object(
      'processed', true,
      'duplicate', false,
      'activation', v_activation
    );
  end if;

  if p_event_type in ('payment.authorized', 'payment.failed') then
    select *
      into v_payment
      from public.subscription_payments
     where razorpay_order_id = p_order_id
     for update;

    if not found then
      raise exception 'Subscription payment order was not found.';
    end if;
    if p_amount is distinct from v_payment.amount
       or p_currency is distinct from v_payment.currency then
      raise exception 'Webhook amount or currency does not match the order.';
    end if;
    if p_payment_id is null or length(trim(p_payment_id)) = 0 then
      raise exception 'A Razorpay payment ID is required for this payment event.';
    end if;
    if exists (
      select 1
        from public.subscription_payment_attempts
       where razorpay_payment_id = p_payment_id
         and subscription_payment_id <> v_payment.id
    ) then
      raise exception 'This Razorpay payment is already linked to a different order.';
    end if;

    if v_payment.payment_status <> 'captured' then
      insert into public.subscription_payment_attempts (
        subscription_payment_id,
        razorpay_payment_id,
        amount,
        currency,
        payment_status,
        failure_reason
      )
      values (
        v_payment.id,
        p_payment_id,
        v_payment.amount,
        v_payment.currency,
        case
          when p_event_type = 'payment.authorized' then 'authorized'
          else 'failed'
        end,
        case when p_event_type = 'payment.failed' then left(p_error_message, 500) end
      )
      on conflict (razorpay_payment_id) do update
         set payment_status = excluded.payment_status,
             failure_reason = excluded.failure_reason,
             updated_at = now()
       where subscription_payment_attempts.subscription_payment_id = excluded.subscription_payment_id
         and subscription_payment_attempts.payment_status <> 'captured';

      update public.subscription_payments
         set payment_status = case
               when p_event_type = 'payment.authorized' then 'authorized'
               else 'failed'
             end,
             failure_reason = case
               when p_event_type = 'payment.failed' then left(p_error_message, 500)
               else null
             end,
             updated_at = now()
       where id = v_payment.id;
    end if;
  end if;

  return jsonb_build_object('processed', true, 'duplicate', false);
end;
$$;

create or replace function public.grant_farmer_subscription(
  p_farmer_id text,
  p_admin_email text,
  p_reason text,
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
set timezone = 'UTC'
as $$
declare
  v_existing public.farmer_subscriptions%rowtype;
  v_plan public.subscription_plans%rowtype;
  v_subscription_id uuid;
  v_start_date timestamptz;
  v_expiry_date timestamptz;
  v_action text;
  v_reminder record;
begin
  if length(trim(coalesce(p_reason, ''))) < 10 then
    raise exception 'A reason of at least 10 characters is required.';
  end if;
  if length(trim(coalesce(p_admin_email, ''))) = 0 then
    raise exception 'An administrator identity is required.';
  end if;

  perform 1
    from public.subscription_farmer_refs
   where farmer_id = p_farmer_id
   for update;
  if not found then
    raise exception 'Farmer reference was not found.';
  end if;

  select * into v_plan
    from public.subscription_plans
   where id = 1;
  if not found then
    raise exception 'Subscription plan configuration was not found.';
  end if;

  select *
    into v_existing
    from public.farmer_subscriptions
   where farmer_id = p_farmer_id
   for update;

  if found and v_existing.expiry_date > p_now then
    v_start_date := v_existing.expiry_date;
    v_action := 'EXTEND';
  else
    v_start_date := p_now;
    v_action := 'GRANT';
  end if;
  v_expiry_date := v_start_date + interval '1 year';

  if found then
    update public.farmer_subscriptions
       set plan_amount = v_plan.plan_amount,
           status = 'active',
           start_date = v_start_date,
           expiry_date = v_expiry_date,
           updated_at = now()
     where id = v_existing.id
     returning id into v_subscription_id;
  else
    insert into public.farmer_subscriptions (
      farmer_id,
      plan_amount,
      status,
      start_date,
      expiry_date
    )
    values (
      p_farmer_id,
      v_plan.plan_amount,
      'active',
      v_start_date,
      v_expiry_date
    )
    returning id into v_subscription_id;
  end if;

  update public.subscription_notifications
     set status = 'cancelled',
         error_message = null
   where subscription_id = v_subscription_id
     and status in ('pending', 'processing', 'failed');

  for v_reminder in
    select reminder.notification_type, reminder.lead_days
      from (values
        ('EXPIRY_30_DAYS', 30),
        ('EXPIRY_7_DAYS', 7),
        ('EXPIRY_1_DAY', 1),
        ('EXPIRY_DAY', 0)
      ) as reminder(notification_type, lead_days)
  loop
    insert into public.subscription_notifications (
      farmer_id,
      subscription_id,
      notification_type,
      notification_channel,
      subscription_expiry_date,
      scheduled_at
    )
    values
      (
        p_farmer_id,
        v_subscription_id,
        v_reminder.notification_type,
        'IN_APP',
        v_expiry_date,
        (((v_expiry_date at time zone 'Asia/Kolkata')::date - v_reminder.lead_days)::timestamp
          at time zone 'Asia/Kolkata')
      ),
      (
        p_farmer_id,
        v_subscription_id,
        v_reminder.notification_type,
        'WHATSAPP',
        v_expiry_date,
        (((v_expiry_date at time zone 'Asia/Kolkata')::date - v_reminder.lead_days)::timestamp
          at time zone 'Asia/Kolkata')
      )
    on conflict do nothing;
  end loop;

  insert into public.subscription_admin_audit (
    farmer_id,
    admin_email,
    action,
    reason,
    previous_start_date,
    previous_expiry_date,
    new_start_date,
    new_expiry_date
  )
  values (
    p_farmer_id,
    trim(p_admin_email),
    v_action,
    trim(p_reason),
    v_existing.start_date,
    v_existing.expiry_date,
    v_start_date,
    v_expiry_date
  );

  return jsonb_build_object(
    'subscriptionId', v_subscription_id,
    'action', v_action,
    'startDate', v_start_date,
    'expiryDate', v_expiry_date
  );
end;
$$;

create or replace function public.claim_subscription_notifications(p_limit integer default 50)
returns setof public.subscription_notifications
language sql
security definer
set search_path = public, pg_temp
as $$
  with due as (
    select n.id
      from public.subscription_notifications n
      join public.farmer_subscriptions s
        on s.id = n.subscription_id
       and s.farmer_id = n.farmer_id
       and s.expiry_date = n.subscription_expiry_date
     where n.scheduled_at <= now()
       and s.status in ('active', 'expired')
       and n.attempt_count < 5
       and (
         n.status in ('pending', 'failed')
         or (
           n.status = 'processing'
           and n.last_attempt_at < now() - interval '15 minutes'
         )
       )
     order by n.scheduled_at, n.id
     for update of n skip locked
     limit greatest(1, least(coalesce(p_limit, 50), 100))
  )
  update public.subscription_notifications n
     set status = 'processing',
         attempt_count = attempt_count + 1,
         last_attempt_at = now(),
         error_message = null
    from due
   where n.id = due.id
  returning n.*;
$$;

create or replace function public.finish_subscription_notification(
  p_notification_id uuid,
  p_success boolean,
  p_error_message text default null
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.subscription_notifications
     set status = case when p_success then 'sent' else 'failed' end,
         sent_at = case when p_success then now() else null end,
         error_message = case
           when p_success then null
           else left(coalesce(p_error_message, 'Delivery failed.'), 500)
         end
   where id = p_notification_id
     and status = 'processing';
  return found;
end;
$$;

revoke all on function public.activate_subscription_payment(text, text, numeric, text, timestamptz)
  from public, anon, authenticated;
revoke all on function public.process_subscription_webhook(text, text, text, text, numeric, text, timestamptz, text)
  from public, anon, authenticated;
revoke all on function public.grant_farmer_subscription(text, text, text, timestamptz)
  from public, anon, authenticated;
revoke all on function public.claim_subscription_notifications(integer)
  from public, anon, authenticated;
revoke all on function public.finish_subscription_notification(uuid, boolean, text)
  from public, anon, authenticated;

grant execute on function public.activate_subscription_payment(text, text, numeric, text, timestamptz)
  to service_role;
grant execute on function public.process_subscription_webhook(text, text, text, text, numeric, text, timestamptz, text)
  to service_role;
grant execute on function public.grant_farmer_subscription(text, text, text, timestamptz)
  to service_role;
grant execute on function public.claim_subscription_notifications(integer)
  to service_role;
grant execute on function public.finish_subscription_notification(uuid, boolean, text)
  to service_role;

comment on table public.subscription_farmer_refs is
  'Server-maintained references to existing farmer IDs stored in krushi_app_state.';
comment on table public.farmer_subscriptions is
  'Current annual access period per existing application farmer.';
comment on table public.subscription_payments is
  'Permanent Razorpay order and payment history; amount is stored in INR.';
comment on table public.subscription_payment_attempts is
  'Permanent history of individual Razorpay payment attempts for an order.';
