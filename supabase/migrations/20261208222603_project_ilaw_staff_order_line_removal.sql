-- Allow the dedicated Project Ilaw Orders Staff role to remove existing
-- order lines while keeping product identity and all other restricted fields.
-- The shared project_ilaw_validated_items() function continues to require
-- at least one valid order item and rejects empty order arrays.

begin;

update public.permissions
set description =
  'Change quantities, colours, T-shirt sizes, and remove existing Project Ilaw order lines without changing customer details or adding/changing products.',
    updated_at = now()
where code = 'project_ilaw.orders.amend_items';

update public.roles
set description =
  'View Project Ilaw orders and production; confirm payments; create staff-assisted orders; advance fulfillment; export orders and production data; move existing production quantities between adjacent stages; and amend quantities/colours and T-shirt sizes or remove existing order lines. Staff cannot add order lines or change customer details, products, or notes. No settings changes.',
    updated_at = now()
where code = 'project_ilaw_orders_staff';

-- The existing SECURITY DEFINER amendment RPC remains the single write path.
-- Replace only the restricted role's line-count and product-identity guards.
-- A submitted set may be a subset of existing product lines, but its count for
-- any product may never exceed the count already on the order. The common
-- validator above it rejects empty arrays, so staff must leave one item.
do $$
declare
  function_definition text;
  original_line_count_guard text := $guard$
    if jsonb_array_length(snapshot_items) <> (
      select count(*)::integer
      from public.project_ilaw_order_items current_items
      where current_items.order_id = target.id
        and current_items.superseded_at is null
    ) then
      raise exception 'Project Ilaw order staff cannot add or remove order lines'
        using errcode = '42501';
    end if;

$guard$;
  original_product_guard text := $guard$
    if exists (
      select 1
      from jsonb_array_elements(snapshot_items) with ordinality as submitted(value, position)
      left join public.project_ilaw_order_items current_items
        on current_items.order_id = target.id
       and current_items.superseded_at is null
       and current_items.line_number = submitted.position
      where current_items.id is null
         or current_items.product_id is distinct from submitted.value ->> 'product_id'
    ) then
      raise exception 'Project Ilaw order staff cannot change existing products'
        using errcode = '42501';
    end if;
$guard$;
  replacement_product_guard text := $guard$
    if exists (
      select 1
      from (
        select
          submitted.value ->> 'product_id' as product_id,
          count(*)::integer as line_count
        from jsonb_array_elements(snapshot_items) as submitted(value)
        group by submitted.value ->> 'product_id'
      ) submitted
      left join (
        select
          current_items.product_id,
          count(*)::integer as line_count
        from public.project_ilaw_order_items current_items
        where current_items.order_id = target.id
          and current_items.superseded_at is null
        group by current_items.product_id
      ) current_lines
        on current_lines.product_id = submitted.product_id
      where current_lines.product_id is null
         or submitted.line_count > current_lines.line_count
    ) then
      raise exception 'Project Ilaw order staff cannot add or change existing products'
        using errcode = '42501';
    end if;
$guard$;
begin
  function_definition := pg_get_functiondef(
    'public.amend_project_ilaw_order(uuid,text,text,text,jsonb,text)'::regprocedure
  );

  if position(original_line_count_guard in function_definition) = 0 then
    raise exception 'Expected restricted line-count guard was not found; refusing to rewrite function';
  end if;
  if position(original_product_guard in function_definition) = 0 then
    raise exception 'Expected restricted product-identity guard was not found; refusing to rewrite function';
  end if;

  function_definition := replace(function_definition, original_line_count_guard, '');
  function_definition := replace(function_definition, original_product_guard, replacement_product_guard);

  execute function_definition;
end
$$;

commit;
