import { useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import {
  useGetConfig,
  useSaveConfig,
  useDeleteConfig,
  useInstall,
  useConnectionStatus,
  usePing,
  useDisconnect,
  useReconnect,
} from '@/hooks/use-config'
import { useConfirm } from '@/hooks/use-confirm'
import { Button } from '@/components/ui/button'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { SaveIcon, ActivityIcon, UnplugIcon, PlugIcon, SettingsIcon, TriangleAlertIcon } from 'lucide-react'

export const Route = createFileRoute('/o/$orgSlug/_admin/rawtoh')({
  component: RouteComponent,
})

function RouteComponent() {
  const { confirm, ConfirmDialog } = useConfirm()
  const [enrollmentToken, setEnrollmentToken] = useState('')
  const [advanced, setAdvanced] = useState(false)
  const [lastPing, setLastPing] = useState<number | null>(null)

  const { data } = useGetConfig()
  const { data: status } = useConnectionStatus()
  const saveConfigMutation = useSaveConfig()
  const deleteMutation = useDeleteConfig()
  const installMutation = useInstall()
  const pingMutation = usePing()
  const disconnectMutation = useDisconnect()
  const reconnectMutation = useReconnect()

  const connected = status?.connected ?? false

  const saveMutation = {
    ...saveConfigMutation,
    mutate: (payload: { enrollmentToken: string }) =>
      saveConfigMutation.mutate(payload, {
        onSuccess: () => {
          setEnrollmentToken('')
        },
      }),
  }

  return (
    <>
    <div className="space-y-6">
      {data?.hasKey && (
        <Card>
          <CardHeader>
            <CardTitle>Connection Status</CardTitle>
            <CardDescription>
              Current state of the connection to Rawtoh. Instance ID: <code className="font-mono text-foreground">{data?.instanceId}</code>
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-3">
              <span className="text-sm font-medium">Status</span>
              {connected ? (
                <Badge className="bg-green-600">Connected</Badge>
              ) : status?.reason === 'credentials-rotated' ? (
                <Badge className="bg-yellow-600">Credentials rotated</Badge>
              ) : (
                <Badge variant="secondary">Disconnected</Badge>
              )}
              {lastPing !== null && (
                <span className="text-muted-foreground text-sm">{lastPing}ms</span>
              )}
            </div>
            {!connected && status?.reason === 'credentials-rotated' && (
              <p className="text-yellow-600 text-sm">
                This instance was re-enrolled from the Rawtoh dashboard, so this module's key is no longer trusted. Uninstall from Rawtoh, then click Install with Rawtoh again.
              </p>
            )}
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={!connected || pingMutation.isPending}
                onClick={() => pingMutation.mutate(undefined, { onSuccess: (data) => setLastPing(data.latency) })}
              >
                <ActivityIcon /> Ping
              </Button>
              {connected ? (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={disconnectMutation.isPending}
                  onClick={async () => {
                    if (await confirm({ title: 'Disconnect from Rawtoh?', description: 'The module will stop receiving updates.', action: 'Disconnect', variant: 'destructive' }))
                      disconnectMutation.mutate()
                  }}
                >
                  <UnplugIcon /> Disconnect
                </Button>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={reconnectMutation.isPending}
                  onClick={() => reconnectMutation.mutate()}
                >
                  <PlugIcon /> Reconnect
                </Button>
              )}
              <Button variant="destructive" size="sm" onClick={async () => { if (await confirm({ title: 'Uninstall from Rawtoh?', description: 'This module forgets its signing key and disconnects. The instance stays in your Rawtoh dashboard; click Install with Rawtoh to reconnect.', action: 'Uninstall', variant: 'destructive' })) deleteMutation.mutate() }}>
                <UnplugIcon /> Uninstall from Rawtoh
              </Button>
            </div>
            {reconnectMutation.isError && (
              <p className="text-destructive text-sm">{reconnectMutation.error.message}</p>
            )}
            {pingMutation.isError && (
              <p className="text-destructive text-sm">{pingMutation.error.message}</p>
            )}
          </CardContent>
        </Card>
      )}

      {!data?.hasKey && (
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle>Rawtoh instance</CardTitle>
            <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground" title="Advanced" onClick={() => setAdvanced(true)}><SettingsIcon className="h-4 w-4" /></Button>
          </div>
          <CardDescription>Install with Rawtoh does everything in one click: it creates the instance and connects it with your account.</CardDescription>
        </CardHeader>
        <CardContent>
            <div className="space-y-6">
              <div className="flex flex-col items-start gap-2">
                <Button onClick={() => installMutation.mutate()} disabled={installMutation.isPending}>
                  <PlugIcon /> {installMutation.isPending ? 'Installing…' : 'Install with Rawtoh'}
                </Button>
                {installMutation.isError && (
                  <p className="text-destructive text-sm">{installMutation.error.message}</p>
                )}
                {installMutation.data?.warning && (
                  <p className="text-yellow-600 text-sm">{installMutation.data.warning}</p>
                )}
              </div>
            </div>
        </CardContent>
      </Card>
      )}
    </div>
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
          <form onSubmit={(e) => { e.preventDefault(); if (enrollmentToken.trim()) saveMutation.mutate({ enrollmentToken: enrollmentToken.trim() }) }} className="mt-3 space-y-4">
            <div className="space-y-1">
              <Label htmlFor="enrollment-token">Enrollment token</Label>
              <Input id="enrollment-token" value={enrollmentToken} onChange={(e) => setEnrollmentToken(e.target.value)} required placeholder="rth_e_..." className="font-mono" />
            </div>
            <Button type="submit" disabled={saveMutation.isPending}>
              <SaveIcon /> Enroll
            </Button>
          </form>
        </div>
      </SheetContent>
    </Sheet>
    {ConfirmDialog}
    </>
  )
}
