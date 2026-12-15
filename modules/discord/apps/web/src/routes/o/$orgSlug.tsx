import { createFileRoute } from '@tanstack/react-router'
import { OrgLayout } from '@rawtoh/module-ui'
import { ServerIcon } from 'lucide-react'

export const Route = createFileRoute('/o/$orgSlug')({
  component: () => <OrgLayout label="Discord servers" icon={ServerIcon} />,
})
