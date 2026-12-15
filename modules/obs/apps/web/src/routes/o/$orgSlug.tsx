import { createFileRoute } from '@tanstack/react-router'
import { OrgLayout } from '@rawtoh/module-ui'
import { MonitorIcon } from 'lucide-react'

export const Route = createFileRoute('/o/$orgSlug')({
  component: () => <OrgLayout label="OBS accounts" icon={MonitorIcon} />,
})
