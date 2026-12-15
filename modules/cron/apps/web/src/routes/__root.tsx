import { createRootRoute } from '@tanstack/react-router'
import { ModuleRoot } from '@rawtoh/module-ui'

import '../styles.css'

export const Route = createRootRoute({
  component: () => <ModuleRoot title="Cron" description="Sign in to manage your scheduled triggers" />,
})
