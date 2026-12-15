import { createFileRoute } from '@tanstack/react-router'
import { useOrg } from '@/hooks/use-auth'
import {
  useAccounts,
  useCreateAccount,
  useSaveCron,
  useDeleteCron,
  useInstallAccount,
  useSetCredentials,
  useDeleteCredentials,
  useRemoveAccount,
  useConnectionStatus,
  useAccountStatus,
  useDisconnectAccount,
  useReconnectAccount,
  usePingAccount,
} from '@/hooks/use-accounts'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { AccessDenied } from '@/components/access-denied'
import { PlusIcon, TrashIcon, KeyIcon, UnplugIcon, PlugIcon, ActivityIcon, ClockIcon, TriangleAlertIcon, PencilIcon, SettingsIcon } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import type { Account, CronBody } from '@module-cron/shared/validation'

export const Route = createFileRoute('/o/$orgSlug/')({
  component: RouteComponent,
})

function RouteComponent() {
  const org = useOrg()
  const canManage = org.role === 'owner'
  const { data: accounts, isLoading, error } = useAccounts(org.id, canManage)
  useConnectionStatus(org.id, canManage)
  const createAccount = useCreateAccount(org.id)
  const removeAccount = useRemoveAccount(org.id)

  return (
    <div className="max-w-4xl mx-auto w-full">

      {!canManage ? (
        <AccessDenied role={org.role} orgName={org.name} resource="crons" />
      ) : (
        <>
          {accounts?.some((a) => !a.hasCredentials) && (
            <Alert className="mb-4 border-yellow-500/40 bg-yellow-500/10 text-yellow-700 dark:text-yellow-400 [&>svg]:text-current">
              <TriangleAlertIcon />
              <AlertTitle>Not connected to Rawtoh</AlertTitle>
              <AlertDescription>
                An account below is not installed with Rawtoh yet, so your automations will not receive its events. Click Install with Rawtoh on that account.
              </AlertDescription>
            </Alert>
          )}
          {accounts?.length === 0 && (
            <div className="flex justify-end mb-4">
              <Button
                className="w-full sm:w-auto"
                disabled={createAccount.isPending}
                onClick={() =>
                  createAccount.mutate({}, {
                    onError: (err) => toast.error(err.message),
                  })
                }
              >
                <PlusIcon />
                Set up crons
              </Button>
            </div>
          )}

          {isLoading ? (
            <p className="text-muted-foreground">Loading...</p>
          ) : error ? (
            <Alert variant="destructive">
              <TriangleAlertIcon />
              <AlertTitle>Could not load crons</AlertTitle>
              <AlertDescription>{error.message}</AlertDescription>
            </Alert>
          ) : !accounts || accounts.length === 0 ? (
            <p className="text-muted-foreground">No crons yet.</p>
          ) : (
            <div className="flex flex-col gap-3">
              {accounts.map((account) => (
                <AccountCard
                  key={account.id}
                  orgId={org.id}
                  account={account}
                  onRemove={() =>
                    removeAccount.mutate(account.id, {
                      onSuccess: () => toast.success('Account removed'),
                      onError: (err) => toast.error(err.message),
                    })
                  }
                />
              ))}
            </div>
          )}
        </>
      )}

    </div>
  )
}

function AccountCard({
  orgId,
  account,
  onRemove,
}: {
  orgId: string
  account: Account
  onRemove: () => void
}) {
  const [credentialsOpen, setCredentialsOpen] = useState(false)
  // undefined = closed, null = new cron
  const [editing, setEditing] = useState<Account['crons'][number] | null | undefined>(undefined)
  const { data: status } = useAccountStatus(orgId, account.id)
  const hubConnected = status?.hub.connected ?? false
  const hubReason = status?.hub.reason ?? null
  const saveCron = useSaveCron(orgId, account.id)
  const deleteCron = useDeleteCron(orgId, account.id)
  const installAccount = useInstallAccount(orgId)
  const disconnectAccount = useDisconnectAccount(orgId)
  const reconnectAccount = useReconnectAccount(orgId)
  const pingAccount = usePingAccount(orgId)

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <div className="flex-shrink-0 flex items-center justify-center w-12 h-12 rounded-xl bg-indigo-500/10">
                <ClockIcon className="w-6 h-6 text-indigo-500" />
              </div>
              <div className="min-w-0">
                <CardTitle className="text-lg font-semibold truncate">{account.name}</CardTitle>
                <CardDescription className="truncate">
                  {account.crons.length} cron{account.crons.length === 1 ? '' : 's'}
                </CardDescription>
              </div>
              <div className="flex flex-col gap-1.5 flex-shrink-0">
                {!account.hasCredentials ? (
                  <Badge variant="outline" className="border-yellow-500/40 bg-yellow-500/10 text-yellow-600 dark:text-yellow-400 gap-1.5 px-2.5 py-1">
                    <TriangleAlertIcon className="h-3.5 w-3.5" />
                    Not installed
                  </Badge>
                ) : hubReason === 'key-rotated' && !hubConnected ? (
                  <Badge variant="outline" className="border-yellow-500/40 bg-yellow-500/10 text-yellow-600 dark:text-yellow-400 gap-1.5 px-2.5 py-1">
                    <TriangleAlertIcon className="h-3.5 w-3.5" />
                    Key rotated
                  </Badge>
                ) : (
                  <Badge variant="outline" className={`gap-1.5 px-2.5 py-1 ${hubConnected ? 'border-green-500/40 bg-green-500/10 text-green-600 dark:text-green-400' : 'border-gray-400/40 bg-gray-400/10 text-muted-foreground'}`}>
                    <span className={`w-2 h-2 rounded-full ${hubConnected ? 'bg-green-500' : 'bg-gray-400'}`} />
                    {hubConnected ? 'Hub online' : 'Hub offline'}
                  </Badge>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {!account.hasCredentials && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={installAccount.isPending}
                  onClick={() =>
                    installAccount.mutate(account.id, {
                      onSuccess: (data) => {
                        if (data.warning) toast.warning(data.warning)
                        else toast.success('Installed with Rawtoh')
                      },
                      onError: (err) => toast.error(err.message),
                    })
                  }
                >
                  <PlugIcon className="h-4 w-4" />
                  {installAccount.isPending ? 'Installing…' : 'Install with Rawtoh'}
                </Button>
              )}
              <Button variant="ghost" size="sm" onClick={() => setCredentialsOpen(true)}>
                <KeyIcon className="h-4 w-4" />
                Rawtoh instance
              </Button>
              {account.hasCredentials && (
                <>
                  {hubConnected ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        disconnectAccount.mutate(account.id, {
                          onSuccess: () => toast.success('Hub disconnected'),
                          onError: (err) => toast.error(err.message),
                        })
                      }
                    >
                      <UnplugIcon className="h-4 w-4" />
                      Disconnect hub
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        reconnectAccount.mutate(account.id, {
                          onSuccess: () => toast.success('Reconnecting...'),
                          onError: (err) => toast.error(err.message),
                        })
                      }
                    >
                      <PlugIcon className="h-4 w-4" />
                      Connect hub
                    </Button>
                  )}
                  {hubConnected && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={pingAccount.isPending}
                      onClick={() =>
                        pingAccount.mutate(account.id, {
                          onSuccess: (data) => toast.success(`Pong! ${data.latency}ms`),
                          onError: (err) => toast.error(err.message),
                        })
                      }
                    >
                      <ActivityIcon className="h-4 w-4" />
                      {pingAccount.isPending ? '...' : 'Ping'}
                    </Button>
                  )}
                </>
              )}
              <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={onRemove} title="Remove crons">
                <TrashIcon className="h-4 w-4" />
              </Button>
            </div>
          </div>
          {hubReason === 'key-rotated' && !hubConnected && (
            <p className="mt-3 text-sm text-yellow-600 dark:text-yellow-400">
              This account was re-enrolled in Rawtoh, so its signing key is no longer trusted. Delete the signing key, then click Install with Rawtoh again.
            </p>
          )}
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {account.crons.map((c) => (
            <div key={c.id} className="flex items-center gap-3 rounded-md border px-3 py-2">
              <div className="flex-1 min-w-0">
                <p className="font-medium truncate">{c.name}</p>
                <p className="text-muted-foreground text-xs font-mono truncate">
                  {c.schedule} · {c.timezone}
                </p>
              </div>
              <Button variant="ghost" size="icon" className="h-8 w-8" title="Edit cron" onClick={() => setEditing(c)}>
                <PencilIcon className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-destructive"
                title="Delete cron"
                onClick={() =>
                  deleteCron.mutate(c.id, {
                    onSuccess: () => toast.success(`Cron "${c.name}" deleted`),
                    onError: (err) => toast.error(err.message),
                  })
                }
              >
                <TrashIcon className="h-4 w-4" />
              </Button>
            </div>
          ))}
          <Button variant="outline" size="sm" className="self-start" onClick={() => setEditing(null)}>
            <PlusIcon className="h-4 w-4" />
            Add cron
          </Button>
        </CardContent>
      </Card>

      <CronSheet
        cron={editing ?? undefined}
        open={editing !== undefined}
        onOpenChange={(open) => !open && setEditing(undefined)}
        onSubmit={(body) =>
          saveCron.mutate(
            { ...body, cronId: editing?.id },
            {
              onSuccess: () => {
                toast.success('Cron saved')
                setEditing(undefined)
              },
              onError: (err) => toast.error(err.message),
            },
          )
        }
        pending={saveCron.isPending}
      />

      <CredentialsSheet
        orgId={orgId}
        account={account}
        open={credentialsOpen}
        onOpenChange={setCredentialsOpen}
      />
    </>
  )
}

const LOCAL_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone

function CronSheet({
  cron,
  open,
  onOpenChange,
  onSubmit,
  pending,
}: {
  cron?: Account['crons'][number]
  open: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (body: CronBody) => void
  pending: boolean
}) {
  const [name, setName] = useState('')
  const [schedule, setSchedule] = useState('')
  const [timezone, setTimezone] = useState('')
  const [loadedFor, setLoadedFor] = useState<string | null>(null)

  // Reset/prefill the form each time the sheet opens
  const key = `${open}-${cron?.id ?? 'new'}`
  if (key !== loadedFor) {
    setLoadedFor(key)
    setName(cron?.name ?? '')
    setSchedule(cron?.schedule ?? '0 0 * * *')
    setTimezone(cron?.timezone ?? LOCAL_TZ)
  }

  const valid = name.trim() !== '' && schedule.trim() !== '' && timezone.trim() !== ''

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right">
        <SheetHeader>
          <SheetTitle>{cron ? `Edit — ${cron.name}` : 'Add a cron'}</SheetTitle>
          <SheetDescription>
            Emits <code>cron.tick</code> with its name and expression — branch on{' '}
            <code>event.payload.name</code> in your triggers.
          </SheetDescription>
        </SheetHeader>
        <form
          className="px-4 flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            if (!valid) return
            onSubmit({ name: name.trim(), schedule: schedule.trim(), timezone: timezone.trim() })
          }}
        >
          <Input placeholder="Name (e.g. twitch)" value={name} onChange={(e) => setName(e.target.value)} />
          <Input placeholder="Schedule (e.g. 0 0 * * *)" value={schedule} onChange={(e) => setSchedule(e.target.value)} className="font-mono" />
          <Input placeholder="Timezone (e.g. Europe/Paris)" value={timezone} onChange={(e) => setTimezone(e.target.value)} className="font-mono" />
          <Button type="submit" disabled={!valid || pending}>
            {pending ? 'Saving…' : 'Save'}
          </Button>
        </form>
        <SheetFooter>
          <SheetClose asChild>
            <Button variant="ghost">Close</Button>
          </SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}

function CredentialsSheet({
  orgId,
  account,
  open,
  onOpenChange,
}: {
  orgId: string
  account: Account
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const installAccount = useInstallAccount(orgId)
  const setCredentials = useSetCredentials(orgId)
  const deleteCredentials = useDeleteCredentials(orgId)
  const [enrollmentToken, setEnrollmentToken] = useState('')
  const [advanced, setAdvanced] = useState(false)

  return (
    <>
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right">
        <SheetHeader>
          <div className="flex items-center justify-between gap-2 pr-6">
            <SheetTitle>Rawtoh instance — {account.name}</SheetTitle>
            {!account.hasCredentials && (
                <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground" title="Advanced" onClick={() => setAdvanced(true)}><SettingsIcon className="h-4 w-4" /></Button>
              )}
          </div>
          <SheetDescription>
            {account.hasCredentials
              ? `Instance ID: ${account.instanceId}`
              : 'This account is not enrolled in Rawtoh yet. Install with Rawtoh does everything in one click: it creates the instance and connects it with your account.'}
          </SheetDescription>
        </SheetHeader>
        <div className="px-4 flex flex-col gap-4">
          {!account.hasCredentials && (
            <div className="flex flex-col items-start gap-2">
              <Button
                disabled={installAccount.isPending}
                onClick={() =>
                  installAccount.mutate(account.id, {
                    onSuccess: (data) => {
                      if (data.warning) toast.warning(data.warning)
                      else toast.success('Installed with Rawtoh')
                      onOpenChange(false)
                    },
                    onError: (err) => toast.error(err.message),
                  })
                }
              >
                <PlugIcon className="h-4 w-4" />
                {installAccount.isPending ? 'Installing…' : 'Install with Rawtoh'}
              </Button>
            </div>
          )}
        </div>
        <SheetFooter>
          {account.hasCredentials && (
            <Button
              variant="destructive"
              onClick={() =>
                deleteCredentials.mutate(account.id, {
                  onSuccess: () => {
                    toast.success('Uninstalled — the instance is still in your Rawtoh dashboard')
                    onOpenChange(false)
                  },
                  onError: (err) => toast.error(err.message),
                })
              }
            >
              Uninstall from Rawtoh
            </Button>
          )}
          <SheetClose asChild>
            <Button variant="ghost">Close</Button>
          </SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
    <Sheet open={advanced} onOpenChange={setAdvanced}>
      <SheetContent side="right">
        <SheetHeader>
          <SheetTitle>Manual enrollment</SheetTitle>
          <SheetDescription>From Rawtoh → Module instances → Get enrollment token. Single use, valid 15 minutes.</SheetDescription>
        </SheetHeader>
        <div className="px-4 text-sm space-y-3">
          <Alert variant="destructive">
            <TriangleAlertIcon className="h-4 w-4" />
            <AlertTitle>Advanced: manual enrollment</AlertTitle>
            <AlertDescription>Install with Rawtoh already does this for you. Only paste a token here if you created the instance by hand in the Rawtoh dashboard and know exactly what you are doing.</AlertDescription>
          </Alert>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (!enrollmentToken.trim()) return
              setCredentials.mutate(
                { accountId: account.id, enrollmentToken: enrollmentToken.trim() },
                {
                  onSuccess: (data) => {
                    if (data.warning) toast.warning(data.warning)
                    else toast.success('Enrolled')
                    setEnrollmentToken('')
                    onOpenChange(false)
                  },
                  onError: (err) => toast.error(err.message),
                }
              )
            }}
            className="mt-3 flex flex-col gap-3"
          >
            <Input
              placeholder="Enrollment token (rth_e_...)"
              value={enrollmentToken}
              onChange={(e) => setEnrollmentToken(e.target.value)}
              className="font-mono"
            />
            <Button type="submit" disabled={!enrollmentToken.trim() || setCredentials.isPending}>
              Enroll
            </Button>
          </form>
        </div>
      </SheetContent>
    </Sheet>
    </>
  )
}
