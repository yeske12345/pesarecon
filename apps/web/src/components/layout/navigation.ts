import {
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  Building2,
  CreditCard,
  FileBarChart,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  GitCompareArrows,
  LayoutDashboard,
  Landmark,
  Briefcase,
  Receipt,
  Settings,
  Users,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  group: "overview" | "receivables" | "mpesa" | "workflow" | "insights" | "system";
}

export const MAIN_NAVIGATION: NavItem[] = [
  { label: "Dashboard", to: "/dashboard", icon: LayoutDashboard, group: "overview" },
  { label: "Businesses", to: "/businesses", icon: Building2, group: "overview" },
  { label: "Invoices", to: "/invoices", icon: FileText, group: "receivables" },
  { label: "Customers", to: "/customers", icon: Users, group: "receivables" },
  { label: "Expenses", to: "/expenses", icon: Receipt, group: "receivables" },
  { label: "Documents", to: "/documents", icon: FolderOpen, group: "receivables" },
  { label: "M-Pesa Statements", to: "/imports", icon: FileSpreadsheet, group: "mpesa" },
  { label: "Transactions", to: "/transactions", icon: ArrowLeftRight, group: "mpesa" },
  { label: "Reconciliation", to: "/reconciliation", icon: GitCompareArrows, group: "workflow" },
  { label: "Bank & eTIMS", to: "/accountant-operations", icon: Landmark, group: "workflow" },
  { label: "Exceptions", to: "/exceptions", icon: AlertTriangle, group: "workflow" },
  { label: "Reports", to: "/reports", icon: FileBarChart, group: "insights" },
  { label: "Practice HQ", to: "/practice", icon: Briefcase, group: "insights" },
  { label: "Insights", to: "/insights", icon: BarChart3, group: "insights" },
  { label: "Settings", to: "/settings", icon: Settings, group: "system" },
  { label: "Pricing", to: "/pricing", icon: CreditCard, group: "system" },
];
