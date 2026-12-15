import { createRootRoute } from '@tanstack/react-router'
import { ModuleRoot } from '@rawtoh/module-ui'

import '../styles.css'

export const Route = createRootRoute({
  component: () => <ModuleRoot title="X" description="Sign in to manage your X accounts" />,
})
