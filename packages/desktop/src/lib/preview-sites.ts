import { previewsShow, type PreviewSettings } from '@aleph/shared'
import { setPreviewSite, setPreviewsOn } from './ipc.js'
import { changeWorkspaceSettings, useWorkspaceSetting, workspaceSettings } from './workspace-settings.js'

// Settings › Previews (MD3, docs/plans/media-figures.md;
// docs/plans/web-link-pill.md): whether previews show at all, off until
// turned on, and each site's switch: the workspace's, in its settings, from
// the window's store of them and shared by every row and Settings ›
// Previews, so a change anywhere shows everywhere: in this window, and in
// the others as the main process tells them.

export function usePreviews(): PreviewSettings {
  return useWorkspaceSetting('previews')
}

/** Whether `site`'s previews show: the switch on, and the site not switched off. */
export function usePreviewsShow(site: string | null): boolean {
  return previewsShow(useWorkspaceSetting('previews'), site)
}

/** A site's switch, or forgets it (`null`): it shows again from its next preview. */
export async function answerPreviewSite(site: string, answer: boolean | null): Promise<void> {
  const { previews } = workspaceSettings()
  const sites = { ...previews.sites }
  if (answer === null) delete sites[site]
  else sites[site] = answer
  await changeWorkspaceSettings({ previews: { ...previews, sites } }, () => setPreviewSite(site, answer))
}

/** A site a preview showed from, listed in Settings › Previews with its switch on. */
export function notePreviewSite(site: string): void {
  if (Object.hasOwn(workspaceSettings().previews.sites, site)) return
  void answerPreviewSite(site, true)
}

/** Settings › Previews' switch. */
export async function showPreviews(on: boolean): Promise<void> {
  const { previews } = workspaceSettings()
  await changeWorkspaceSettings({ previews: { ...previews, on } }, () => setPreviewsOn(on))
}
