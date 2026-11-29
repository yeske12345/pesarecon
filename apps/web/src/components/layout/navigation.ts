import {
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  Building2,
  CreditCard,
  FileSpreadsheet,
  FileText,
  GitCompareArrows,
  LayoutDashboard,
  Settings,
  Users,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  group: "overview" | "ledger" | "workflow" | "system";
}

export const MAIN_NAVIGATION: NavItem[] = [
  { label: "Dashboard", to: "/dashboard", icon: LayoutDashboard, group: "overview" },
  { label: "Businesses", to: "/businesses", icon: Building2, group: "overview" },
  { label: "Transactions", to: "/transactions", icon: ArrowLeftRight, group: "ledger" },
  { label: "Imports", to: "/imports", icon: FileSpreadsheet, group: "ledger" },
  { label: "Customers", to: "/customers", icon: Users, group: "ledger" },
  { label: "Invoices", to: "/invoices", icon: FileText, group: "ledger" },
  { label: "Reconciliation", to: "/reconciliation", icon: GitCompareArrows, group: "workflow" },
  { label: "Exceptions", to: "/exceptions", icon: AlertTriangle, group: "workflow" },
  { label: "Reports", to: "/reports", icon: BarChart3, group: "workflow" },
  { label: "Pricing", to: "/pricing", icon: CreditCard, group: "system" },
  { label: "Settings", to: "/settings", icon: Settings, group: "system" },
];
