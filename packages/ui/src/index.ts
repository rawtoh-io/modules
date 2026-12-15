export { ModuleShell } from "./components/module-shell"
export type { ModuleShellProps, ShellNavItem } from "./components/module-shell"
export type { ShellOrg, ShellUser } from "./types"
export { AccessDenied } from "./components/access-denied"
export { OrgSwitcher } from "./components/org-switcher"
export { UserNav } from "./components/user-nav"
export { cn } from "./lib/utils"

// Module app scaffolding: auth, root/home/org routes, theme
export { AuthProvider, useAuth, useOrg } from "./auth"
export type { ModuleUser } from "./auth"
export { Login, ModuleRoot } from "./components/module-root"
export type { ModuleRootProps } from "./components/module-root"
export { OrgHome } from "./components/org-home"
export { OrgLayout } from "./components/org-layout"
export type { OrgLayoutProps } from "./components/org-layout"
export { ThemeProvider, useTheme } from "./components/theme-provider"
export type { Theme } from "./components/theme-provider"

// shadcn primitives
export {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "./components/ui/alert"
export { Badge, badgeVariants } from "./components/ui/badge"
export { Button, buttonVariants } from "./components/ui/button"
export {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "./components/ui/card"
export { Input } from "./components/ui/input"
export {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "./components/ui/sheet"
export { Toaster } from "./components/ui/sonner"
export {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "./components/ui/tooltip"
