drop function if exists public.grant_farmer_subscription(text, text, text, timestamptz);

create or replace function public.grant_farmer_subscription(
  p_farmer_id text,
  p_admin_email text,
  p_reason text,
  p_duration_months integer default 12,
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
  if p_duration_months is null or p_duration_months < 1 or p_duration_months > 120 then
    raise exception 'Subscription duration must be between 1 and 120 months.';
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
  v_expiry_date := v_start_date + make_interval(months => p_duration_months);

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

revoke all on function public.grant_farmer_subscription(text, text, text, integer, timestamptz)
  from public, anon, authenticated;
grant execute on function public.grant_farmer_subscription(text, text, text, integer, timestamptz)
  to service_role;
