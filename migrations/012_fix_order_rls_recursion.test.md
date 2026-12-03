# 012_fix_order_rls_recursion

## What it fixes
Customer `/account/orders` and `/orders/[id]` failed with Postgres `42P17`
(`infinite recursion detected in policy for relation "order_items"`) while
admin orders still worked via the service-role client.

## Verify after applying
1. As a buyer who just placed an order, open `/account/orders` — list loads.
2. Open `/orders/<id>` for that order — confirmation page loads.
3. As a seller with sales, seller analytics still returns revenue/units.
4. As an admin, `/admin/orders` still lists marketplace orders.
5. Buyer A must not see buyer B's orders.
