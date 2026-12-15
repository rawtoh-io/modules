import { Link, Navigate } from "@tanstack/react-router"
import { BuildingIcon, LogOutIcon, SettingsIcon } from "lucide-react"
import { useAuth } from "../auth"
import { Badge } from "./ui/badge"
import { Button } from "./ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "./ui/card"

/**
 * `/` route component. Lands straight in the admin shell (`/o/$orgSlug`, which
 * has an org switcher); the list only remains for users without any org.
 */
export function OrgHome() {
  const { user, logout } = useAuth()
  const orgs = user?.organizations ?? []

  const home =
    orgs.find((o) => o.id === user?.activeOrganizationId) ??
    orgs.find((o) => o.role === "owner") ??
    orgs[0]
  if (home)
    return <Navigate to="/o/$orgSlug" params={{ orgSlug: home.slug }} replace />

  return (
    <div className="max-w-4xl mx-auto px-8 py-8">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">My organizations</h1>
        <Button variant="outline" size="sm" onClick={logout}>
          <LogOutIcon />
          Sign out
        </Button>
      </div>
      {orgs.length === 0 ? (
        <p className="text-muted-foreground">No organization.</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {orgs.map((org) => (
            <Link
              key={org.id}
              to="/o/$orgSlug"
              params={{ orgSlug: org.slug }}
              className="block no-underline"
            >
              <Card className="hover:ring-2 hover:ring-primary/50 transition-all cursor-pointer h-full">
                <CardHeader className="pb-3">
                  <div className="flex items-center gap-3">
                    <div className="flex items-center justify-center w-10 h-10 rounded-lg bg-primary/10">
                      <BuildingIcon className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                      <CardTitle className="text-lg">{org.name}</CardTitle>
                      <CardDescription>{org.slug}</CardDescription>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="flex items-center justify-between">
                    <Badge variant="secondary">{org.role}</Badge>
                    {org.role === "owner" && (
                      <div className="flex items-center gap-1 text-sm text-muted-foreground">
                        <SettingsIcon className="w-4 h-4" />
                        Manage
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
