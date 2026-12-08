-- Migration 004: Atomic Transactional Transfer Completion RPC
-- Prevents race conditions, duplicate completion, and partial inventory updates.

create or replace function public.complete_transfer_order(
  p_transfer_id uuid,
  p_actor_id uuid,
  p_actor_role text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order record;
  v_batch record;
  v_recipient_batch_number text;
begin
  select * into v_order
  from public.transfer_orders
  where id = p_transfer_id
  for update;

  if not found then
    raise exception 'Transfer order not found';
  end if;

  if v_order.status = 'completed' then
    raise exception 'Transfer order is already completed';
  end if;

  if v_order.status in ('rejected', 'cancelled') then
    raise exception 'Cannot complete a % transfer order', v_order.status;
  end if;

  select * into v_batch
  from public.inventory_batches
  where id = v_order.batch_id
    and facility_id = v_order.donor_facility_id
    and medicine_id = v_order.medicine_id
  for update;

  if not found then
    raise exception 'Source batch not found for donor facility';
  end if;

  if v_batch.quantity < v_order.quantity then
    raise exception 'Insufficient batch quantity (available: %, requested: %)', v_batch.quantity, v_order.quantity;
  end if;

  -- 1. Decrement donor batch
  update public.inventory_batches
  set quantity = quantity - v_order.quantity,
      updated_at = now()
  where id = v_batch.id;

  -- 2. Credit recipient batch
  v_recipient_batch_number := v_batch.batch_number || '-TRF';

  insert into public.inventory_batches (
    facility_id,
    medicine_id,
    batch_number,
    quantity,
    expiry_date,
    updated_at
  )
  values (
    v_order.recipient_facility_id,
    v_order.medicine_id,
    v_recipient_batch_number,
    v_order.quantity,
    v_batch.expiry_date,
    now()
  )
  on conflict (facility_id, medicine_id, batch_number)
  do update set
    quantity = public.inventory_batches.quantity + excluded.quantity,
    updated_at = now();

  -- 3. Mark transfer order completed
  update public.transfer_orders
  set status = 'completed',
      updated_at = now()
  where id = p_transfer_id;

  -- 4. Record immutable audit log
  insert into public.audit_logs (
    actor_id,
    actor_role,
    action,
    entity_type,
    entity_id,
    metadata
  )
  values (
    p_actor_id,
    p_actor_role,
    'TRANSFER_COMPLETED',
    'transfer_order',
    p_transfer_id::text,
    jsonb_build_object(
      'previous_status', v_order.status,
      'new_status', 'completed',
      'quantity', v_order.quantity,
      'donor_facility_id', v_order.donor_facility_id,
      'recipient_facility_id', v_order.recipient_facility_id
    )
  );

  return p_transfer_id;
end;
$$;
