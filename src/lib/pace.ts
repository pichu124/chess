import { store } from './store'

/** Against the clock nobody wants to wait for the board. */
export const hurry = { on: false }
export const PACES = [{ value: 1.5, label: 'Chậm' }, { value: 1, label: 'Vừa' }, { value: .55, label: 'Nhanh' }]
/** How long everything on the board takes, against the usual: 1.5 is half as long again. */
export const pace = () => (hurry.on ? .5 : PACES.some((p) => p.value === store.get().pace) ? store.get().pace : 1)
export const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
