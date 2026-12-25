import { store } from './store'

/** Against the clock nobody wants to wait for the board. */
export const hurry = { on: false }
export const PACES = [{ value: 1.5, label: 'Chậm' }, { value: 1, label: 'Vừa' }, { value: .55, label: 'Nhanh' }]
/** How long everything on the board takes, against the usual: 1.5 is half as long again. */
export const pace = () => (hurry.on ? .5 : PACES.some((p) => p.value === store.get().pace) ? store.get().pace : 1)
export const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

const asks = typeof matchMedia === 'undefined' ? null : matchMedia('(prefers-reduced-motion: reduce)')
/** Whether the device itself asks for less movement. */
export const deviceStill = () => !!asks?.matches
/** Nothing should fly about: the device asks for it and the person has not said otherwise here. The style sheet reads the same from the root element. */
export const still = () => deviceStill() && !store.get().motion
export function watchMotion() {
  const mark = () => document.documentElement.toggleAttribute('data-still', still())
  mark(); store.subscribe(mark); asks?.addEventListener('change', mark)
}
