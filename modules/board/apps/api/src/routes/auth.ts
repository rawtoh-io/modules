import type { UserInfo } from "@rawtoh/module-sdk";
import { authRoutes } from "@rawtoh/module-sdk/hono";
import type { SessionData } from "../middleware/auth";
import { listBoards, createBoard } from "../db";

const APP_URL = process.env.APP_URL || "http://localhost:10501";

// Every org the user owns gets a "Main" board on first sign-in.
async function ensureDefaultBoards(user: UserInfo) {
  for (const org of user.organizations ?? []) {
    if (org.role !== "owner") continue;
    const boards = await listBoards(org.id);
    if (boards.length === 0) {
      await createBoard({
        id: crypto.randomUUID(),
        orgId: org.id,
        name: "Main",
        slug: "main",
        description: "",
        isDefault: true,
        width: 5,
        height: 5,
      });
    }
  }
}

export default authRoutes<SessionData>(APP_URL, { onLogin: ensureDefaultBoards });
