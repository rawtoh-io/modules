import { createFileRoute } from '@tanstack/react-router'
import { OrgLayout } from '@rawtoh/module-ui'
import { ClockIcon } from 'lucide-react'

export const Route = createFileRoute('/o/$orgSlug')({
  component: () => <OrgLayout label="Crons" icon={ClockIcon} resource="crons" />,
})
