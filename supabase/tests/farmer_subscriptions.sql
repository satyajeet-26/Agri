-- Run only against an isolated test database after applying the migration.
-- All fixtures are rolled back; the random farmer ID cannot collide with app data.
begin;
set local timezone = 'UTC';

do $$
declare
  v_farmer_id text := 'subscription-test-' || gen_random_uuid()::text;
  v_grant_farmer_id text := 'subscription-grant-test-' || gen_random_uuid()::text;
  v_cancel_farmer_id text := 'subscription-cancel-test-' || gen_random_uuid()::text;
  v_order_first text := 'order-test-' || gen_random_uuid()::text;
  v_order_renewal text := 'order-test-' || gen_random_uuid()::text;
  v_order_expired text := 'order-test-' || gen_random_uuid()::text;
  v_order_retry text := 'order-test-' || gen_random_uuid()::text;
  v_order_webhook text := 'order-test-' || gen_random_uuid()::text;
  v_order_cancel text := 'order-test-' || gen_random_uuid()::text;
  v_payment_first text := 'pay-test-' || gen_random_uuid()::text;
  v_payment_renewal text := 'pay-test-' || gen_random_uuid()::text;
  v_payment_expired text := 'pay-test-' || gen_random_uuid()::text;
  v_payment_failed text := 'pay-test-' || gen_random_uuid()::text;
  v_payment_retry text := 'pay-test-' || gen_random_uuid()::text;
  v_payment_webhook text := 'pay-test-' || gen_random_uuid()::text;
  v_payment_cancel text := 'pay-test-' || gen_random_uuid()::text;
  v_result jsonb;
  v_subscription public.farmer_subscriptions%rowtype;
  v_prior_expiry timestamptz;
  v_retry_attempt_count integer;
begin
  insert into public.subscription_farmer_refs (farmer_id)
  values (v_farmer_id), (v_grant_farmer_id), (v_cancel_farmer_id);

  v_result := public.grant_farmer_subscription(
    v_grant_farmer_id,
    'admin@example.test',
    'Test three-month free access',
    3,
    '2024-01-31 12:00:00+00'
  );
  select * into v_subscription
    from public.farmer_subscriptions
   where farmer_id = v_grant_farmer_id;
  if v_subscription.start_date <> '2024-01-31 12:00:00+00'
     or v_subscription.expiry_date <> '2024-04-30 12:00:00+00' then
    raise exception 'Three-month free access duration was not applied correctly.';
  end if;

  v_result := public.grant_farmer_subscription(
    v_grant_farmer_id,
    'admin@example.test',
    'Test two-month free extension',
    2,
    '2024-04-01 12:00:00+00'
  );
  select * into v_subscription
    from public.farmer_subscriptions
   where farmer_id = v_grant_farmer_id;
  if v_subscription.start_date <> '2024-04-30 12:00:00+00'
     or v_subscription.expiry_date <> '2024-06-30 12:00:00+00' then
    raise exception 'Free-access extension did not use the requested month count.';
  end if;

  v_result := public.revoke_farmer_subscription(
    v_grant_farmer_id,
    'admin@example.test',
    'Test undo latest free extension',
    '2024-04-01 12:00:00+00'
  );
  select * into v_subscription
    from public.farmer_subscriptions
   where farmer_id = v_grant_farmer_id;
  if not (v_result->>'revoked')::boolean
     or v_subscription.status <> 'active'
     or v_subscription.expiry_date <> '2024-04-30 12:00:00+00' then
    raise exception 'Revoking an extension did not restore the previous access period.';
  end if;

  v_result := public.revoke_farmer_subscription(
    v_grant_farmer_id,
    'admin@example.test',
    'Test stop original free grant',
    '2024-02-01 12:00:00+00'
  );
  select * into v_subscription
    from public.farmer_subscriptions
   where farmer_id = v_grant_farmer_id;
  if not (v_result->>'revoked')::boolean
     or v_subscription.status <> 'expired'
     or v_subscription.expiry_date <> '2024-02-01 12:00:00+00' then
    raise exception 'Revoking the original free grant did not stop access.';
  end if;

  insert into public.subscription_payments (
    farmer_id, razorpay_order_id, amount, currency, payment_status
  )
  values (v_cancel_farmer_id, v_order_cancel, 500.00, 'INR', 'pending');
  perform public.activate_subscription_payment(
    v_order_cancel,
    v_payment_cancel,
    500.00,
    'INR',
    '2024-01-15 12:00:00+00'
  );
  v_result := public.cancel_farmer_subscription(
    v_cancel_farmer_id,
    'admin@example.test',
    'Test early paid subscription cancellation',
    '2024-06-15 12:00:00+00'
  );
  select * into v_subscription
    from public.farmer_subscriptions
   where farmer_id = v_cancel_farmer_id;
  if not (v_result->>'cancelled')::boolean
     or v_subscription.status <> 'expired'
     or v_subscription.expiry_date <> '2024-06-15 12:00:00+00'
     or (select payment_status
           from public.subscription_payments
          where razorpay_order_id = v_order_cancel) <> 'captured'
     or not exists (
       select 1
         from public.subscription_admin_audit
        where farmer_id = v_cancel_farmer_id
          and action = 'REVOKE'
          and reason = 'Test early paid subscription cancellation'
     ) then
    raise exception 'Paid subscription cancellation did not stop access and preserve payment audit data.';
  end if;

  insert into public.subscription_payments (
    farmer_id, razorpay_order_id, amount, currency, payment_status
  )
  values (v_farmer_id, v_order_first, 500.00, 'INR', 'pending');

  v_result := public.activate_subscription_payment(
    v_order_first,
    v_payment_first,
    500.00,
    'INR',
    '2024-02-29 12:00:00+00'
  );
  if (v_result->>'duplicate')::boolean then
    raise exception 'Initial payment was incorrectly treated as a duplicate.';
  end if;

  v_result := public.activate_subscription_payment(
    v_order_first,
    v_payment_first,
    500.00,
    'INR',
    '2024-02-29 12:00:00+00'
  );
  if not (v_result->>'duplicate')::boolean then
    raise exception 'Duplicate activation was not idempotent.';
  end if;

  select * into v_subscription
    from public.farmer_subscriptions
   where farmer_id = v_farmer_id;
  if v_subscription.start_date <> '2024-02-29 12:00:00+00'
     or v_subscription.expiry_date <> '2025-02-28 12:00:00+00' then
    raise exception 'Leap-year subscription period was not calculated as expected.';
  end if;

  insert into public.subscription_payments (
    farmer_id, razorpay_order_id, amount, currency, payment_status
  )
  values (v_farmer_id, v_order_renewal, 500.00, 'INR', 'pending');
  v_result := public.activate_subscription_payment(
    v_order_renewal,
    v_payment_renewal,
    500.00,
    'INR',
    '2024-12-01 00:00:00+00'
  );
  select * into v_subscription
    from public.farmer_subscriptions
   where farmer_id = v_farmer_id;
  if v_subscription.start_date <> '2025-02-28 12:00:00+00'
     or v_subscription.expiry_date <> '2026-02-28 12:00:00+00' then
    raise exception 'Active renewal did not start at the existing expiry.';
  end if;

  insert into public.subscription_payments (
    farmer_id, razorpay_order_id, amount, currency, payment_status
  )
  values (v_farmer_id, v_order_expired, 500.00, 'INR', 'pending');
  v_result := public.activate_subscription_payment(
    v_order_expired,
    v_payment_expired,
    500.00,
    'INR',
    '2026-03-01 09:00:00+00'
  );
  select * into v_subscription
    from public.farmer_subscriptions
   where farmer_id = v_farmer_id;
  if v_subscription.start_date <> '2026-03-01 09:00:00+00' then
    raise exception 'Expired renewal did not start at the captured payment time.';
  end if;

  insert into public.subscription_payments (
    farmer_id, razorpay_order_id, amount, currency, payment_status
  )
  values (v_farmer_id, v_order_retry, 500.25, 'INR', 'pending');
  v_result := public.process_subscription_webhook(
    'event-test-' || gen_random_uuid()::text,
    'payment.failed',
    v_order_retry,
    v_payment_failed,
    500.25,
    'INR',
    '2026-03-02 09:00:00+00',
    'Test failed attempt'
  );
  v_result := public.activate_subscription_payment(
    v_order_retry,
    v_payment_retry,
    500.25,
    'INR',
    '2026-03-02 10:00:00+00'
  );
  select count(*) into v_retry_attempt_count
    from public.subscription_payment_attempts
   where subscription_payment_id = (
     select id
       from public.subscription_payments
      where razorpay_order_id = v_order_retry
   );
  if v_retry_attempt_count <> 2 then
    raise exception 'Failed and captured attempts were not retained separately.';
  end if;

  insert into public.subscription_payments (
    farmer_id, razorpay_order_id, amount, currency, payment_status
  )
  values (v_farmer_id, v_order_webhook, 500.00, 'INR', 'pending');
  v_result := public.process_subscription_webhook(
    'event-captured-test-' || gen_random_uuid()::text,
    'payment.captured',
    v_order_webhook,
    v_payment_webhook,
    500.00,
    'INR',
    '2026-12-05 10:00:00+00',
    null
  );
  select expiry_date into v_prior_expiry
    from public.farmer_subscriptions
   where farmer_id = v_farmer_id;
  v_result := public.process_subscription_webhook(
    (
      select event_id
        from public.subscription_webhook_events
       where razorpay_order_id = v_order_webhook
    ),
    'payment.captured',
    v_order_webhook,
    v_payment_webhook,
    500.00,
    'INR',
    '2026-12-05 10:00:00+00',
    null
  );
  if not (v_result->>'duplicate')::boolean then
    raise exception 'Duplicate webhook event was not ignored.';
  end if;
  if v_prior_expiry is distinct from (
    select expiry_date
      from public.farmer_subscriptions
     where farmer_id = v_farmer_id
  ) then
    raise exception 'Duplicate webhook extended the subscription more than once.';
  end if;
end;
$$;

rollback;
