import { createFileRoute } from '@tanstack/react-router'
import { OrgLayout } from '@rawtoh/module-ui'
import { AtSignIcon } from 'lucide-react'

export const Route = createFileRoute('/o/$orgSlug')({
  component: () => <OrgLayout label="X accounts" icon={AtSignIcon} />,
})
