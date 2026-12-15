import { Outlet } from "@tanstack/react-router"
import { useAuth } from "../auth"
import { ThemeProvider } from "./theme-provider"
import { Button } from "./ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "./ui/card"
import { Toaster } from "./ui/sonner"

export interface ModuleRootProps {
  /** Shown on the sign-in card, e.g. "Twitch". */
  title: string
  /** Sign-in card subtitle, e.g. "Sign in to manage your Twitch accounts". */
  description: string
}

export function Login({ title, description }: ModuleRootProps) {
  const { login } = useAuth()

  return (
    <div className="min-h-screen flex items-center justify-center">
      <Card className="w-full max-w-sm">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl">{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button onClick={login} className="w-full" size="lg">
            Sign in with Rawtoh
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}

/** Root route component: loading state, sign-in gate, theme and toaster. */
export function ModuleRoot(props: ModuleRootProps) {
  const { user, loading } = useAuth()

  if (loading)
    return (
      <div className="flex items-center justify-center min-h-screen text-muted-foreground">
        Loading...
      </div>
    )

  return (
    <ThemeProvider defaultTheme="dark" storageKey="vite-ui-theme">
      {user ? (
        <>
          <Outlet />
          <Toaster />
        </>
      ) : (
        <Login {...props} />
      )}
    </ThemeProvider>
  )
}
