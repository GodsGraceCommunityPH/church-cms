import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const readSource = (path) =>
  readFile(new URL(path, import.meta.url), "utf8");

test("Project Ilaw Orders Staff receives a dedicated line-item amendment permission", async () => {
  const migration = await readSource(
    "../../../supabase/migrations/20261115140000_project_ilaw_order_amend_items_permission.sql",
  );
  assert.match(migration, /project_ilaw\.orders\.amend_items/);
  assert.match(migration, /project_ilaw_orders_staff/);
  assert.match(migration, /cannot change customer details or order notes/i);
  assert.match(migration, /cannot add or remove order lines/i);
  assert.match(migration, /cannot change existing products/i);
  assert.match(migration, /project_ilaw\.orders\.manage/);
});

test("Project Ilaw Orders Staff can see Amend order without broad order-management access", async () => {
  const source = await readSource(
    "../../src/pages/admin/ProjectIlawOrderDetail.tsx",
  );
  assert.match(
    source,
    /const canAmendItems = hasPermission\("project_ilaw\.orders\.amend_items"\)/,
  );
  assert.match(source, /\(canManage \|\| canAmendItems\)/);
  assert.match(source, /restricted=\{restrictedAmendment\}/);
  assert.match(source, /validateStaffOrderItems\(amendDraft\.items\)/);
});

test("restricted order editor exposes only quantity, colour, and applicable size controls", async () => {
  const source = await readSource(
    "../../src/components/fundraising/OrderLineItemsEditor.tsx",
  );
  assert.match(source, /restricted\?: boolean/);
  assert.match(source, /!restricted && \(/);
  assert.match(source, /value=\{item\.quantity\}/);
  assert.match(source, /value=\{item\.color\}/);
  assert.match(source, /value=\{item\.size\}/);
  assert.match(source, /Product/);
  assert.match(source, /Add item/);
  assert.match(source, /Remove/);
});

test("restricted Project Ilaw staff can remove an existing line but must keep one line", async () => {
  const source = await readSource(
    "../../src/components/fundraising/OrderLineItemsEditor.tsx",
  );

  // Removal is available in both restricted and full editors, while adding
  // a product remains hidden from the restricted staff role.
  assert.match(source, /aria-label=\{\`Remove item \$\{index \+ 1\}\`\}/);
  assert.match(source, /onClick=\{\(\) => onChange\(items\.filter\(\(line\) => line\.key !== item\.key\)\)\}/);
  assert.match(source, /disabled=\{disabled \|\| items\.length <= 1\}/);
  assert.match(source, /At least one item is required/);
  assert.match(source, /\{!restricted && \([\s\S]*?Add item/);
  assert.match(source, /items\.length === 0/);
});

test("the staff order amendment client validates the remaining lines before saving", async () => {
  const source = await readSource(
    "../../src/pages/admin/ProjectIlawOrderDetail.tsx",
  );
  const validator = await readSource(
    "../../src/features/fundraising/staffOrder.ts",
  );

  assert.match(source, /if \(restrictedAmendment\)[\s\S]*?validateStaffOrderItems\(amendDraft\.items\)/);
  assert.match(validator, /if \(items\.length === 0\)/);
  assert.match(validator, /Add at least one order item before creating the order/);
});

test("the staff removal migration allows a subset of existing products but never additional product lines", async () => {
  const migration = await readSource(
    "../../../supabase/migrations/20261209060000_project_ilaw_staff_order_line_removal.sql",
  );

  assert.match(migration, /project_ilaw\.orders\.amend_items/);
  assert.match(migration, /group by submitted\.value ->> 'product_id'/);
  assert.match(migration, /submitted\.line_count > current_lines\.line_count/);
  assert.match(migration, /Project Ilaw order staff cannot add or change existing products/);
  assert.doesNotMatch(migration, /cannot add or remove order lines/);
  assert.match(migration, /At least one order item is required/);
});
