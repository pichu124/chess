import { type RealtimeChannel, type SupabaseClient, createClient } from '@supabase/supabase-js'
import type { Color, EndReason, Result } from './game'
import { type Rules, chessRules } from './rules'
import type { Said } from './says'
import type { Hosted } from './host'

export interface RoomState extends Hosted {
  id: string; baseMs: number; incMs: number; white: string; black: string; moves: string[]
  whiteMs: number; blackMs: number; elapsedMs: number; running: boolean
  status: 'waiting' | 'playing' | 'over'; result: Result | null; reason: EndReason | null
  drawOffer: Color | null; rematchOffer: Color | null; nextId: string | null
  version: number; seat: Color | null; free: Color | null
  sport: Rules['id']
  says?: Said[]
  /** The same for the same two people in every room. Null for anyone watching. */
  pair?: string | null
}
export type RoomAction = 'resign' | 'draw' | 'decline' | 'timeout' | 'rematch'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_KEY
export const onlineReady = !!(url && key)

let client: SupabaseClient | null = null
const supabase = () => (client ??= createClient(url!, key!, { auth: { persistSession: false, autoRefreshToken: false } }))

const MESSAGES: Record<string, string> = {
  ROOM_NOT_FOUND: 'Không tìm thấy phòng. Link có thể sai hoặc phòng đã đóng.',
  ROOM_FULL: 'Phòng này đã đủ hai người.',
  FOUR_FULL: 'Phòng này đã đủ bốn người.',
  WOLF_FULL: 'Làng này đã đủ mười hai người.',
  UNO_FULL: 'Phòng này đã đủ tám người.',
  CRAB_FULL: 'Phòng này đã đủ tám người.',
  NOT_YOUR_TURN: 'Chưa đến lượt bạn.',
  ROOM_STARTED: 'Ván này đã bắt đầu nên không vào thêm được.',
  NOT_A_PLAYER: 'Bạn không ngồi trong ván này.',
  TOO_MANY_ROOMS: 'Đang có quá nhiều phòng được tạo. Thử lại sau một phút.',
  SEAT_TAKEN: 'Ghế này vừa có người ngồi. Bạn chọn ghế khác nhé.',
  POKER_FULL: 'Bàn này đã đủ tám người.',
  NOT_HOST: 'Chỉ chủ phòng làm được việc này.',
  HOST_BACK: 'Chủ phòng vừa quay lại rồi.',
  SEAT_EMPTY: 'Người đó vừa rời đi. Chọn người khác nhé.',
  ROOM_CLOSED: 'Sau 5 phút không có ai vào nên phòng đã tự đóng.',
  ROOM_SHUT: 'Chủ phòng đã đóng phòng này.',
  ASK_FIRST: 'Chủ phòng cần đồng ý trước khi bạn vào chơi.',
  ASK_LATER: 'Chủ phòng vừa từ chối. Chờ khoảng một phút rồi xin lại nhé.',
  ASK_MANY: 'Đang có quá nhiều người xin vào. Thử lại sau nhé.',
  ASK_GONE: 'Người đó không còn chờ nữa.',
  BAD_BET: 'Mức cược này không được. Chọn lại nhé.',
  BAD_INPUT: 'Máy chủ không nhận yêu cầu này. Tải lại trang rồi thử lại.',
}
/** Whether this message is about a room that was open and no longer is. */
export const isClosed = (text: string) => [MESSAGES.ROOM_CLOSED, MESSAGES.ROOM_SHUT].includes(text)
export class RoomError extends Error {
  constructor(readonly code: string) { super(MESSAGES[code] ?? 'Mất kết nối tới máy chủ. Đang thử lại…') }
  /** Network trouble is worth retrying; a refusal from the server is not. */
  get retry() { return !(this.code in MESSAGES) }
}

/** What to tell somebody whose request failed. */
export const message = (e: unknown) => (e instanceof RoomError ? (e.retry ? 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.' : e.message) : 'Có lỗi xảy ra. Thử lại.')

/** A phone that changes network can leave a request without an answer or an error for minutes; whoever waits for it would wait as long. */
const PATIENCE = 10_000
export async function rpc<T = RoomState>(name: string, args: Record<string, unknown>): Promise<T> {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), PATIENCE)
  const { data, error } = await supabase().rpc(name, args).abortSignal(ctl.signal)
  clearTimeout(t)
  if (error) throw new RoomError(Object.keys(MESSAGES).find((c) => error.message.includes(c)) ?? 'NETWORK')
  return data as T
}

const TOKEN_KEY = 'o-co:seat'
let memoryToken = ''
/** Secret that proves which seat is ours. It stays in this browser. */
export function seatToken(): string {
  const make = () => {
    const b = crypto.getRandomValues(new Uint8Array(16))
    b[6] = (b[6]! & 15) | 64
    b[8] = (b[8]! & 63) | 128
    return [...b].map((x) => x.toString(16).padStart(2, '0')).join('').replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-')
  }
  try {
    const saved = localStorage.getItem(TOKEN_KEY)
    if (saved && /^[0-9a-f-]{36}$/.test(saved)) return saved
    const token = memoryToken || make()
    memoryToken = token
    localStorage.setItem(TOKEN_KEY, token)
    return token
  } catch {
    return (memoryToken ||= make())
  }
}

export const createRoom = (name: string, base: number, inc: number, color: Color | 'random', sport: Rules['id']) =>
  rpc('create_room', { p_token: seatToken(), p_name: name, p_base: base, p_inc: inc, p_color: color, p_sport: sport, p_hosted: true })
export const joinRoom = (id: string, name: string) => rpc('join_room', { p_id: id, p_token: seatToken(), p_name: name })
export const startRoom = (id: string) => rpc('room_start', { p_id: id, p_token: seatToken() })
/** Only before the start; later one resigns. */
export const leaveRoom = (id: string) => rpc('room_leave', { p_id: id, p_token: seatToken() })
export const roomState = (id: string) => rpc('room_state', { p_id: id, p_token: seatToken() })
export const sendMove = (id: string, ply: number, move: string, result: Result | null, reason: EndReason | null, bare: boolean) =>
  rpc('play_move', { p_id: id, p_token: seatToken(), p_ply: ply, p_move: move, p_result: result, p_reason: reason, p_bare: bare })
export const roomAction = (id: string, action: RoomAction, bare = false) =>
  rpc('room_action', { p_id: id, p_token: seatToken(), p_action: action, p_bare: bare })

/** Says a ready-made phrase, in a room for two or for four. */
export const sayIn = <T,>(id: string, code: number) => rpc<T>('say', { p_id: id, p_token: seatToken(), p_code: code })

/** Calls back when the room changes; `onLink` reports whether live updates are working. */
export function watchRoom(id: string, onChange: () => void, onLink: (live: boolean) => void): () => void {
  const channel = supabase().channel(`room:${id}`).on('broadcast', { event: 'changed' }, onChange)
    .subscribe((status) => { onLink(status === 'SUBSCRIBED'); if (status === 'SUBSCRIBED') onChange() })
  return () => void supabase().removeChannel(channel)
}

/** Where browsers at one table find each other to talk. The database has no part in it. */
export const voiceChannel = (topic: string): RealtimeChannel => supabase().channel(`voice:${topic}`, { config: { broadcast: { self: false } } })
export const closeChannel = (c: RealtimeChannel) => supabase().removeChannel(c)

/** The server does not know the rules, so each browser checks the moves it receives. */
export function legalPrefix(moves: readonly string[], rules: Rules = chessRules): string[] {
  const pos = rules.replay([])
  const ok: string[] = []
  for (const m of moves) {
    try { rules.push(pos, m) } catch { break }
    ok.push(m)
  }
  return ok
}

/** An older answer can arrive after a newer one; keep the newest. */
export const newer = <T extends { id: string; version: number }>(a: T | null, b: T) => (a && a.id === b.id && a.version > b.version ? a : b)

export const roomLink = (path: string) => `${window.location.href.split('#')[0]}#${path}`
