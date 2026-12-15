import { Cron } from "croner";
import { emitEvent } from "./connections";
import { listAllCrons, type Cron as CronRow } from "./db";

// cronId → running job. Jobs tick whether or not the hub is connected;
// emitEvent drops the tick when nobody is subscribed.
const jobs = new Map<string, { accountId: string; job: Cron }>();

export function unscheduleCron(cronId: string): void {
  jobs.get(cronId)?.job.stop();
  jobs.delete(cronId);
}

export function scheduleCron(c: CronRow): void {
  unscheduleCron(c.id);
  const job = new Cron(c.schedule, { timezone: c.timezone, protect: true }, () =>
    emitEvent(c.accountId, "cron.tick", {
      name: c.name,
      schedule: c.schedule,
      timezone: c.timezone,
      timestamp: Date.now(),
    }),
  );
  jobs.set(c.id, { accountId: c.accountId, job });
}

export function unscheduleAccount(accountId: string): void {
  for (const [cronId, entry] of jobs) {
    if (entry.accountId === accountId) unscheduleCron(cronId);
  }
}

export async function startAllJobs(): Promise<void> {
  const crons = await listAllCrons();
  for (const c of crons) scheduleCron(c);
  console.log(`[cron] Scheduled ${crons.length} cron(s)`);
}
