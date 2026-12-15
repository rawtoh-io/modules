import { createFileRoute } from '@tanstack/react-router'
import { OrgLayout } from '@rawtoh/module-ui'
import { TvIcon } from 'lucide-react'

export const Route = createFileRoute('/o/$orgSlug')({
  component: () => <OrgLayout label="Twitch accounts" icon={TvIcon} />,
})
