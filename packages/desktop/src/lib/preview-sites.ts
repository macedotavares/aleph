import type { PreviewSites } from '@aleph/shared'
import { setPreviewReadAhead, setPreviewSite } from './ipc.js'
import { changeWorkspaceSettings, useWorkspaceSetting, workspaceSettings } from './workspace-settings.js'

// Each site's answer to "Show previews from …?" (MD3,
// docs/plans/media-figures.md), and whether a link's page is read before its
// site is asked: the workspace's, in its settings, from the window's store of
// them and shared by every row and Settings › Previews, so an answer
// anywhere shows everywhere: in this window, and in the others as the main
// process tells them (2026-10-11: one given in quick capture was asked again
// in the outline).

export function usePreviewSites(): PreviewSites {
  return useWorkspaceSetting('previews').sites
}

/** Settings › Previews › Read pages before asking. */
export function usePreviewReadAhead(): boolean {
  return useWorkspaceSetting('previews').readAhead
}

/** Keeps an answer, or forgets it (`null`), and asks again next time. */
export async function answerPreviewSite(site: string, answer: boolean | null): Promise<void> {
  const { previews } = workspaceSettings()
  const sites = { ...previews.sites }
  if (answer === null) delete sites[site]
  else sites[site] = answer
  await changeWorkspaceSettings({ previews: { ...previews, sites } }, () => setPreviewSite(site, answer))
}

/** Reads a link's page before its site is asked, or asks first. */
export async function readPagesFirst(on: boolean): Promise<void> {
  const { previews } = workspaceSettings()
  await changeWorkspaceSettings({ previews: { ...previews, readAhead: on } }, () => setPreviewReadAhead(on))
}
