/**
 * ollave's handle on its peprn app, and the `fakeCli` bridge.
 *
 * peprn 0.4.x exposed `fakeCli(rawInput, appId?, isInternal?)`, which found the
 * app in a library-owned singleton and returned the COMMAND'S OWN result. 1.0
 * has neither: apps are values you hold (`createApp` resolves to an
 * `AppHandle`), and `app.run()` returns a `RunReport` describing the whole
 * submission rather than one command's return value.
 *
 * So the registry that used to live in peprn lives here now. `createApp`
 * callers must `registerApp` the handle they get back, or `fakeCli` has
 * nothing to run against.
 *
 * KNOWN GAPS, deliberately not papered over — these are for the semantic pass:
 *
 *  - Old `fakeCli` resolved to the command's return value. `TaskReport.result`
 *    is the nearest thing, but it is typed `Record<string, unknown> | null`,
 *    where callers like `graphh.getTriadByRomanNumeral` expect `{ formatted }`.
 *    Shape is preserved at runtime; the typing is looser than it was.
 *  - Only the FIRST task is returned. Every current call site submits one line,
 *    so this is faithful today and wrong the moment one submits two.
 *  - `song.ts` carries comments about the old evaluator not being re-entrant
 *    ("fakeCli from inside a running command"). 1.0's scheduler is `as`/`@`
 *    based and genuinely concurrent, so those workarounds are either obsolete
 *    or newly wrong. They have NOT been re-examined here.
 */

import type { AppHandle } from 'peprn'

const apps = new Map<string, AppHandle>()

/** The id every current call site means when it passes none. */
export const DEFAULT_APP_ID = 'cli'

export const registerApp = (app: AppHandle): void => {
  apps.set(app.id, app)
}

export const getApp = (appId: string = DEFAULT_APP_ID): AppHandle | null =>
  apps.get(appId) ?? null

/**
 * Run one command line and hand back its result, as `fakeCli` used to.
 *
 * Throws when the task errored — the old evaluator surfaced failures to the
 * caller, and swallowing them here would turn a broken command into a silent
 * `null` three frames away from the cause.
 */
export const fakeCli = async (
  rawInput: string,
  appId: string = DEFAULT_APP_ID,
  isInternal = false
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<any> => {
  const app = getApp(appId)
  if (!app) {
    throw new Error(
      `no peprn app registered as "${appId}" — createApp's handle must be passed to registerApp before commands can be run internally`
    )
  }
  const report = await app.run(rawInput, { internal: isInternal })
  const [task] = report.tasks
  if (task?.status === 'error' && task.error) throw task.error
  return task?.result ?? null
}

export default fakeCli
