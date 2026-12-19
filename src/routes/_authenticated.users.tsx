import { createFileRoute } from "@tanstack/react-router";
import { UsersPage } from "@/components/stockbook-admin";
import { routeMeta } from "@/lib/stockbook";
export const Route = createFileRoute("/_authenticated/users")({
  head: () => ({ meta: routeMeta("Users", "Manage staff logins and permissions in StockBook.") }),
  component: UsersPage,
});
