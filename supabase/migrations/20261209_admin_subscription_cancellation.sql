create or replace function public.cancel_farmer_subscription(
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
  v_subscription public.farmer_subscriptions%rowtype;
  v_expiry_date timestamptz;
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
    return jsonb_build_object('cancelled', false);
  end if;

  select *
    into v_subscription
    from public.farmer_subscriptions
   where farmer_id = p_farmer_id
   for update;
  if not found
     or v_subscription.status <> 'active'
     or v_subscription.expiry_date <= p_now then
    return jsonb_build_object('cancelled', false);
  end if;

  v_expiry_date := greatest(
    v_subscription.start_date + interval '1 microsecond',
    p_now
  );

  update public.farmer_subscriptions
     set status = 'expired',
         expiry_date = v_expiry_date,
         updated_at = now()
   where id = v_subscription.id;

  update public.subscription_notifications
     set status = 'cancelled',
         error_message = null
   where subscription_id = v_subscription.id
     and status in ('pending', 'processing', 'failed');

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
    v_subscription.start_date,
    v_expiry_date
  );

  return jsonb_build_object(
    'cancelled', true,
    'expiryDate', v_expiry_date
  );
end;
$$;

revoke all on function public.cancel_farmer_subscription(text, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.cancel_farmer_subscription(text, text, text, timestamptz)
  to service_role;
