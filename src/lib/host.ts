import { useEffect } from 'react'
import { rpc, seatToken } from './online'
import { store as settings } from './store'

/** What every room says about its host. Seats count from 0; White is 0 and Black 1. */
export interface Hosted {
  /** Null when the host is not sitting down. */
  host: number | null
  /** This browser is the host. */
  hosting: boolean
  /** Not heard of for a while, so that somebody seated may take over. */
  hostAway: boolean
  /** Until the room closes by itself, counted while nobody else is here. */
  closesMs: number | null
  /** Settings that wait for the next game, by column. */
  setup: Record<string, number | boolean> | null
}
const call = <T,>(name: string, id: string, more: Record<string, unknown> = {}) => rpc<T>(`host_${name}`, { p_id: id, p_token: seatToken(), ...more })
export const hostSet = <T,>(id: string, set: Record<string, unknown>) => call<T>('set', id, { p_set: set })
export const hostGive = <T,>(id: string, seat: number) => call<T>('give', id, { p_seat: seat })
export const hostClaim = <T,>(id: string) => call<T>('claim', id)
export const hostClose = (id: string) => call<null>('close', id)

/** Tells the server every now and then that the host still has the room open. */
export function useHere(id: string, hosting: boolean | undefined) {
  useEffect(() => {
    if (!hosting) return
    const say = () => void call('here', id).catch(() => {})
    say()
    const t = setInterval(say, 30_000)
    return () => clearInterval(t)
  }, [id, hosting])
}

/** Remembers the room one sits in, so that the page for friends can lead back to it, and forgets it once left or closed. */
export function useWayBack(path: string, seated: boolean, known: boolean) {
  useEffect(() => {
    const now = settings.get().room, here = [path, path.split('/').at(-1)].includes(now)
    if (seated && now !== path) settings.update(() => ({ room: path }))
    if (!seated && known && here) settings.update(() => ({ room: '' }))
  }, [path, seated, known])
}
