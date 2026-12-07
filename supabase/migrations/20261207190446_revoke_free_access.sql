alter table public.subscription_admin_audit
  drop constraint if exists subscription_admin_audit_action_check;

alter table public.subscription_admin_audit
  add constraint subscription_admin_audit_action_check
  check (action in ('GRANT', 'EXTEND', 'REVOKE'));

create or replace function public.revoke_farmer_subscription(
  p_farmer_id text,
  p_admin_email text,
  p_reason text default 'Free subscription access stopped by administrator.',
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
set timezone = 'UTC'
as $$
declare
  v_subscription public.farmer_subscriptions%rowtype;
  v_grant public.subscription_admin_audit%rowtype;
  v_start_date timestamptz;
  v_expiry_date timestamptz;
  v_status text;
  v_reminder record;
begin
  if length(trim(coalesce(p_admin_email, ''))) = 0 then
    raise exception 'An administrator identity is required.';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 10
     or length(trim(coalesce(p_reason, ''))) > 500 then
    raise exception 'An audit reason between 10 and 500 characters is required.';
  end if;

  perform 1
    from public.subscription_farmer_refs
   where farmer_id = p_farmer_id
   for update;
  if not found then
    return jsonb_build_object('revoked', false);
  end if;

  select *
    into v_subscription
    from public.farmer_subscriptions
   where farmer_id = p_farmer_id
   for update;
  if not found
     or v_subscription.status <> 'active'
     or v_subscription.expiry_date <= p_now then
    return jsonb_build_object('revoked', false);
  end if;

  select *
    into v_grant
    from public.subscription_admin_audit
   where farmer_id = p_farmer_id
     and action in ('GRANT', 'EXTEND')
     and new_expiry_date = v_subscription.expiry_date
   order by created_at desc, id desc
   limit 1
   for update;
  if not found then
    return jsonb_build_object('revoked', false);
  end if;

  if v_grant.previous_expiry_date is not null then
    v_start_date := coalesce(v_grant.previous_start_date, v_subscription.start_date);
    v_expiry_date := v_grant.previous_expiry_date;
    v_status := case when v_expiry_date > p_now then 'active' else 'expired' end;
  else
    v_start_date := v_subscription.start_date;
    v_expiry_date := greatest(v_start_date + interval '1 microsecond', p_now);
    v_status := 'expired';
  end if;

  update public.farmer_subscriptions
     set status = v_status,
         start_date = v_start_date,
         expiry_date = v_expiry_date,
         updated_at = now()
   where id = v_subscription.id;

  update public.subscription_notifications
     set status = 'cancelled',
         error_message = null
   where subscription_id = v_subscription.id
     and status in ('pending', 'processing', 'failed');

  if v_status = 'active' then
    update public.subscription_notifications
       set status = 'pending',
           sent_at = null,
           error_message = null,
           attempt_count = 0,
           last_attempt_at = null
     where subscription_id = v_subscription.id
       and subscription_expiry_date = v_expiry_date
       and status = 'cancelled';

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
          v_subscription.id,
          v_reminder.notification_type,
          'IN_APP',
          v_expiry_date,
          (((v_expiry_date at time zone 'Asia/Kolkata')::date - v_reminder.lead_days)::timestamp
            at time zone 'Asia/Kolkata')
        ),
        (
          p_farmer_id,
          v_subscription.id,
          v_reminder.notification_type,
          'WHATSAPP',
          v_expiry_date,
          (((v_expiry_date at time zone 'Asia/Kolkata')::date - v_reminder.lead_days)::timestamp
            at time zone 'Asia/Kolkata')
        )
      on conflict do nothing;
    end loop;
  end if;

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
    'REVOKE',
    trim(p_reason),
    v_subscription.start_date,
    v_subscription.expiry_date,
    v_start_date,
    v_expiry_date
  );

  return jsonb_build_object(
    'revoked', true,
    'stillActive', v_status = 'active',
    'expiryDate', v_expiry_date
  );
end;
$$;

revoke all on function public.revoke_farmer_subscription(text, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.revoke_farmer_subscription(text, text, text, timestamptz)
  to service_role;
