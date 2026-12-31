// A settings row's status (design-system D92, backlog #2302): the tag beside
// its label, in one of four tones. `SettingsRow` draws it; a lib that says
// what a row shows returns it.

export type StatusTone = 'success' | 'attention' | 'error' | 'neutral'

export interface SettingsStatus {
  tone: StatusTone
  label: string
}
