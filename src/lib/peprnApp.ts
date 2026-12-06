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
 * What 0.4's `fakeCli` did, and this one keeps:
 *
 *  - It resolved to the CHILDMOST module's own return value (undefined when
 *    that module has no fn), not 1.0's composite of every module in the chain.
 *  - It never wrote to history, so every run here is `internal`. dataHandler,
 *    userEffects and `catch` still run for internal runs, as before.
 *  - A running command may call it: 1.0's `app.run` takes no lock, so a nested
 *    run completes inside the outer fn (`song init` relies on this).
 *
 * It runs exactly one command line. Several lines, or none, throw, rather
 * than quietly returning one line's result.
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
 * `null` three frames away from the cause. An unknown command is an error
 * task in 1.0, so it throws too; 0.4 resolved to undefined.
 */
export const fakeCli = async (
  rawInput: string,
  appId: string = DEFAULT_APP_ID
): Promise<unknown> => {
  const app = getApp(appId)
  if (!app) {
    throw new Error(
      `no peprn app registered as "${appId}" — createApp's handle must be passed to registerApp before commands can be run internally`
    )
  }
  const report = await app.run(rawInput, { internal: true })
  if (report.tasks.length !== 1) {
    throw new Error(
      `fakeCli runs exactly one command line; "${rawInput}" gave ${report.tasks.length} tasks`
    )
  }
  const [task] = report.tasks
  if (task.error) throw task.error
  // 0.4 resolved to the childmost module's own value. 1.0's result is keyed
  // by the command path as typed, so that module's key is the whole path.
  if (task.args === null) return undefined
  return task.result?.[task.args.commands.join(' ')]
}

export default fakeCli
