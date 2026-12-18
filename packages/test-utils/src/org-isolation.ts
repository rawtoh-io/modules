// Shared by the API tests of every deployed module: no route may touch another
// org's data. The routes are read from the Hono app itself, so a route added
// later is covered without editing a test.
import { describe, expect, spyOn, test } from "bun:test";

interface App {
  routes: Array<{ method: string; path: string }>;
  request(path: string, init?: RequestInit): Response | Promise<Response>;
  onError(handler: (err: Error) => Response): unknown;
}

export const MY_ORG = "org-mine";
export const OTHER_ORG = "org-other";

const COOKIES = { owner: "sid=owner", viewer: "sid=viewer" };

/** Make every function of a module throw, so an unexpected side effect is a 500, never a silent pass. */
export function forbidAll(namespace: object): void {
  const target = namespace as Record<string, () => unknown>;
  for (const name of Object.keys(target)) {
    if (typeof target[name] !== "function") continue;
    spyOn(target, name).mockImplementation(() => {
      throw new Error(`unexpected call to ${name}()`);
    });
  }
}

/** The hub's `GET /api/me`: both users belong to MY_ORG only. Any other request is refused. */
function stubHub(): void {
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    if (!url.endsWith("/api/me")) throw new Error(`unexpected request to ${url}`);
    const role = new Headers(init?.headers).get("cookie") === COOKIES.owner ? "owner" : "viewer";
    return Response.json({
      user: { id: role, name: role, email: `${role}@example.com`, image: null },
      organizations: [{ id: MY_ORG, name: "Mine", slug: "mine", logo: null, role }],
    });
  }) as unknown as typeof fetch;
}

export function testOrgIsolation(opts: {
  app: App;
  /** Path parameter naming the org-owned resource, e.g. "accountId". */
  resourceParam: string;
  /** Resource ids the stubbed `db` resolves to a row of MY_ORG / OTHER_ORG. */
  mine: string;
  theirs: string;
  /** Routes open to every member, as "METHOD /path". All others are owner-only. */
  memberRoutes?: string[];
}): void {
  const { app, resourceParam, mine, theirs, memberRoutes = [] } = opts;
  stubHub();
  app.onError(() => new Response("unexpected call", { status: 500 }));

  // Hono lists one entry per handler, middleware included.
  const routes = [...new Set(app.routes.map((r) => `${r.method} ${r.path}`))].filter((r) => r.includes("/:orgId"));
  const resourceRoutes = routes.filter((r) => r.includes(`/:${resourceParam}`));
  const ownerRoutes = routes.filter((r) => !memberRoutes.includes(r));

  const call = (route: string, orgId: string, resourceId: string, cookie?: string) => {
    const [method, path] = route.split(" ");
    const url = path
      .replace(":orgId", orgId)
      .replace(`:${resourceParam}`, resourceId)
      .replace(/:\w+/g, "some-id");
    return app.request(url, {
      method,
      headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
      body: method === "GET" ? undefined : "{}",
    });
  };

  describe("org isolation", () => {
    test("the route list is not empty and memberRoutes all exist", () => {
      expect(resourceRoutes.length).toBeGreaterThan(0);
      expect(routes).toEqual(expect.arrayContaining(memberRoutes));
    });

    test.each(routes)("%s rejects anonymous calls", async (route) => {
      expect((await call(route, MY_ORG, mine)).status).toBe(401);
    });

    test.each(routes)("%s rejects an org the user is not in", async (route) => {
      const res = await call(route, OTHER_ORG, theirs, COOKIES.owner);
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ error: "Organization not found" });
    });

    test.each(ownerRoutes)("%s rejects a viewer", async (route) => {
      expect((await call(route, MY_ORG, mine, COOKIES.viewer)).status).toBe(403);
    });

    test.each(resourceRoutes)("%s hides another org's resource", async (route) => {
      const res = await call(route, MY_ORG, theirs, COOKIES.owner);
      expect(res.status).toBe(404);
    });

    // Control: the 404 above comes from the ownership check, not from a bad request.
    test.each(resourceRoutes)("%s lets the org's own resource through", async (route) => {
      const res = await call(route, MY_ORG, mine, COOKIES.owner);
      expect([401, 403, 404]).not.toContain(res.status);
      await res.body?.cancel();
    });
  });
}
