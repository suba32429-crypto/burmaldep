create or replace function public.create_player_trade(
  p_creator_id uuid,
  p_target_id uuid,
  p_offered_item_ids bigint[],
  p_requested_item_ids bigint[]
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_trade public.player_trades;
begin
  if p_creator_id is null or p_target_id is null or p_creator_id = p_target_id then
    raise exception 'Нельзя обмениваться с самим собой';
  end if;

  if coalesce(cardinality(p_offered_item_ids),0) not between 1 and 10
     or coalesce(cardinality(p_requested_item_ids),0) not between 1 and 10 then
    raise exception 'Выбери от 1 до 10 предметов с каждой стороны';
  end if;

  if (select count(distinct x) from unnest(p_offered_item_ids) x) <> cardinality(p_offered_item_ids)
     or (select count(distinct x) from unnest(p_requested_item_ids) x) <> cardinality(p_requested_item_ids) then
    raise exception 'Повторяющиеся предметы в обмене';
  end if;

  if exists (
    select 1
    from unnest(p_offered_item_ids) offered(id)
    join unnest(p_requested_item_ids) requested(id) using (id)
  ) then
    raise exception 'Один предмет нельзя выбрать с обеих сторон';
  end if;

  -- Clean up expired offers for the two participants before checking item locks.
  with expired as (
    update public.player_trades
       set status='expired', updated_at=now()
     where status='pending'
       and expires_at<=now()
       and (creator_id in (p_creator_id,p_target_id) or target_id in (p_creator_id,p_target_id))
     returning id
  )
  delete from public.player_trade_item_locks l
   using expired e
   where l.trade_id=e.id;

  if (select count(*) from public.player_inventory_items
      where player_id=p_creator_id and id=any(p_offered_item_ids)) <> cardinality(p_offered_item_ids) then
    raise exception 'Один из твоих предметов больше не принадлежит тебе';
  end if;

  if (select count(*) from public.player_inventory_items
      where player_id=p_target_id and id=any(p_requested_item_ids)) <> cardinality(p_requested_item_ids) then
    raise exception 'Один из выбранных предметов уже недоступен';
  end if;

  if exists (
    select 1
      from public.player_trade_item_locks
     where item_instance_id=any(p_offered_item_ids || p_requested_item_ids)
  ) then
    raise exception 'Один из предметов уже участвует в другом обмене';
  end if;

  insert into public.player_trades(creator_id,target_id,offered_item_ids,requested_item_ids)
  values(p_creator_id,p_target_id,p_offered_item_ids,p_requested_item_ids)
  returning * into v_trade;

  insert into public.player_trade_item_locks(item_instance_id,trade_id,owner_id)
  select i.id,v_trade.id,i.player_id
    from public.player_inventory_items i
   where i.id=any(p_offered_item_ids) or i.id=any(p_requested_item_ids);

  return to_jsonb(v_trade);
end;
$function$;
