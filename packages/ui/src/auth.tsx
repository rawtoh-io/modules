import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react"
import { useParams } from "@tanstack/react-router"
import type { ShellOrg } from "./types"

/** The `/api/auth/me` payload every module API returns (OIDC userinfo + orgs). */
export interface ModuleUser {
  sub: string
  name?: string
  email?: string
  picture?: string
  email_verified?: boolean
  activeOrganizationId?: string
  organizations?: ShellOrg[]
}

interface AuthCtx {
  user: ModuleUser | null
  loading: boolean
  login: () => void
  logout: () => void
}

const AuthContext = createContext<AuthCtx>({
  user: null,
  loading: true,
  login: () => {},
  logout: () => {},
})

async function api<T>(path: string, method = "GET"): Promise<T> {
  const res = await fetch(`/api/auth/${path}`, {
    method,
    credentials: "include",
  })
  if (!res.ok) throw new Error(`${method} /api/auth/${path}: ${res.status}`)
  return res.json() as Promise<T>
}

/** Session state against the module API's `/api/auth/{me,login,logout}` routes. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<ModuleUser | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api<{ user: ModuleUser | null }>("me")
      .then((res) => setUser(res.user))
      .catch(() => setUser(null))
      .finally(() => setLoading(false))
  }, [])

  const login = async () => {
    const res = await api<{ url: string }>("login")
    window.location.href = res.url
  }

  const logout = async () => {
    await api("logout", "POST")
    setUser(null)
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}

/** The org named by the `$orgSlug` route param. Throws if the user is not a member. */
export function useOrg(): ShellOrg {
  const { user } = useAuth()
  const { orgSlug } = useParams({ strict: false })
  const org = user?.organizations?.find((o) => o.slug === orgSlug)
  if (!org) throw new Error("Org not found")
  return org
}
