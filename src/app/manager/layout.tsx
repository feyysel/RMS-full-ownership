import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ROLE_HOME } from "@/lib/constants";
import { PortalShell, type NavItem } from "@/components/portal/portal-shell";

const RESTAURANT_SELECT = { name: true, logoUrl: true } as const;

export default async function ManagerLayout({ children }: LayoutProps<"/manager">) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== "OWNER" && session.role !== "MANAGER")
    redirect(ROLE_HOME[session.role] ?? "/login");

  let restaurantName: string | null = null;
  let restaurantLogo: string | null = null;
  if (session.restaurantId) {
    const restaurant = await prisma.restaurant.findUnique({
      where: { id: session.restaurantId },
      select: RESTAURANT_SELECT,
    });
    restaurantName = restaurant?.name ?? null;
    restaurantLogo = restaurant?.logoUrl ?? null;
  }

  const nav: NavItem[] = [
    { label: "Overview", href: "/manager", icon: "LayoutDashboard" },
    ...(session.role === "OWNER"
      ? [{ label: "My Restaurants", href: "/manager/branches", icon: "Store" } satisfies NavItem]
      : []),
    { label: "Employees", href: "/manager/employees", icon: "Users" },
    { label: "Waiter performance", href: "/manager/waiter-performance", icon: "Users" },
    { label: "Kitchen performance", href: "/manager/kitchen-performance", icon: "UtensilsCrossed" },
    { label: "Menu", href: "/manager/menu", icon: "UtensilsCrossed" },
    { label: "Ingredients", href: "/manager/ingredients", icon: "Package" },
    { label: "Tables", href: "/manager/tables", icon: "Grid3X3" },
    { label: "Expenses & Profit", href: "/manager/expenses", icon: "Wallet" },
    { label: "Order History", href: "/manager/orders", icon: "ScrollText" },
    { label: "Reports", href: "/manager/reports", icon: "BarChart3" },
    { label: "Refunds", href: "/manager/refunds", icon: "RotateCcw" },
    { label: "Audit", href: "/manager/audit", icon: "ScrollText" },
    ...(session.role === "OWNER"
      ? [{ label: "Insights", href: "/manager/insights", icon: "BarChart3" } satisfies NavItem]
      : []),
    { label: "Settings", href: "/manager/settings", icon: "Settings" },
  ];

  return (
    <PortalShell
      user={{
        id: session.id,
        name: session.name,
        phone: session.phone,
        role: session.role,
        restaurantId: session.restaurantId,
      }}
      restaurantName={restaurantName}
      restaurantLogo={restaurantLogo}
      nav={nav}
    >
      {children}
    </PortalShell>
  );
}
