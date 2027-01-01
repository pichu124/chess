import { useEffect } from 'react'
import { rpc, seatToken } from './online'
import { store as settings } from './store'

/** Somebody who asked to play. `n` is what the host answers to. */
export interface Ask { n: number; name: string; seat: number | null; mine: boolean }
/** Who sat where when a game ended, and the seat this browser played from. */
export interface Finish { names: string[]; seat: number | null }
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
  /** The host says who may play; otherwise whoever has the link may sit down. */
  door: boolean
  /** The host has switched voice off for the whole room. */
  hush: boolean
  asks: Ask[]
  /** Where the people at this table find each other to talk. Told only to those who sit here. */
  voice?: string | null
  /** How this browser's own request stands. A refusal is over after `waitMs`. */
  asked: { state: 'wait' | 'yes' | 'no'; seat: number | null; waitMs: number } | null
}
const call = <T,>(name: string, id: string, more: Record<string, unknown> = {}) => rpc<T>(`host_${name}`, { p_id: id, p_token: seatToken(), ...more })
export const hostSet = <T,>(id: string, set: Record<string, unknown>) => call<T>('set', id, { p_set: set })
export const hostGive = <T,>(id: string, seat: number) => call<T>('give', id, { p_seat: seat })
export const hostClaim = <T,>(id: string) => call<T>('claim', id)
export const hostClose = (id: string) => call<null>('close', id)
export const hostDoor = <T,>(id: string, on: boolean) => call<T>('door', id, { p_on: on })
export const hostHush = <T,>(id: string, on: boolean) => call<T>('hush', id, { p_on: on })
export const hostAnswer = <T,>(id: string, n: number, yes: boolean) => call<T>('answer', id, { p_n: n, p_yes: yes })
export const hostRefuse = <T,>(id: string) => call<T>('refuse', id)
export const seatAsk = <T,>(id: string, seat: number | null) => rpc<T>('seat_ask', { p_id: id, p_token: seatToken(), p_name: settings.get().name.trim(), p_seat: seat })
export const seatUnask = <T,>(id: string) => rpc<T>('seat_unask', { p_id: id, p_token: seatToken() })
/** A new room asks its host about everybody who wants to play. Should that not arrive, the room opens all the same and its host sees the switch. */
export async function opened(room: Promise<{ id: string }>): Promise<string> {
  const { id } = await room
  await hostDoor(id, true).catch(() => hostDoor(id, true)).catch(() => {})
  return id
}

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
