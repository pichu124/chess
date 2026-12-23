import { type ComponentType, createContext, useContext } from 'react'
import { Chess } from 'chess.js'
import { type BoardProps, Board } from '../components/Board'
import { XiangqiBoard } from '../components/XiangqiBoard'
import { Engine } from './engine'
import { fairyPort } from './fairy'
import { type Color, type EndReason, type Result, START_FEN, toPgn, uciOf } from './game'
import { xqEngineSetup } from './levels'
import { type OpeningBook, loadBook } from './openings'
import { createLibrary } from './puzzles'
import { XQ_PATH, go, replaceWith } from './route'
import { type Rules, chessRules, xiangqiRules } from './rules'
import { type AppState, type Store, store, useStoreOf, xqStore } from './store'
import { REASON, THEMES, type Theme, XQ_THEMES, resultTitle } from './text'
import { xqBook } from './xqOpenings'

/** A game or position opened from pasted text. */
export interface Imported { moves: string[]; fen?: string; white: string; black: string; me: Color | null; result?: string; title: string }

/** Everything that differs between the two games. Screens ask for it instead of naming a game. */
export interface Sport {
  id: Rules['id']
  name: string
  path: string
  rules: Rules
  store: Store
  library: ReturnType<typeof createLibrary>
  themes: Theme[]
  sides: Record<Color, string>
  Board: ComponentType<BoardProps>
  engine(): Engine
  /** False when this browser cannot run the engine at all. */
  engineReady: boolean
  book(): Promise<OpeningBook>
  scale: string
  importHelp: { label: string; placeholder: string; error: string }
  read(text: string): Imported
  copyLabel: string
  write(g: { moves: string[]; white: string; black: string; result: string; date: string }): string
  saveKey: string
}

let chessEngine: Engine | null = null
let xqEngine: Engine | null = null

function readChess(raw: string): Imported {
  const chess = new Chess()
  if (/^[1-8pnbrqkPNBRQK/]+ [wb] /.test(raw)) {
    if (!chessRules.isPlayableFen(raw)) throw new Error('unplayable')
    chess.load(raw)
    return { moves: [], fen: chess.fen(), white: 'Trắng', black: 'Đen', me: chess.turn(), title: 'Phân tích thế cờ' }
  }
  chess.loadPgn(raw)
  const history = chess.history({ verbose: true })
  if (!history.length) throw new Error('empty')
  const h = chess.getHeaders()
  const start = history[0]!.before
  return { moves: history.map(uciOf), fen: start === START_FEN ? undefined : start, white: h.White || 'Trắng', black: h.Black || 'Đen', me: null, result: h.Result ?? undefined, title: 'Ván đã nhập' }
}

function readXiangqi(raw: string): Imported {
  // Some programs write r for Red to move, or leave out everything after the side.
  const fen = raw.replace(/\s+/g, ' ').replace(/^(\S+) r\b/, '$1 w').replace(/^(\S+ [wb])$/, '$1 - - 0 1')
  if (!xiangqiRules.isPlayableFen(fen)) throw new Error('unplayable')
  const pos = xiangqiRules.replay([], fen)
  return { moves: [], fen: pos.fen(), white: 'Đỏ', black: 'Đen', me: pos.turn(), title: 'Phân tích thế cờ' }
}

const numbered = (names: string[]) => names.map((n, i) => (i % 2 ? n : `${i / 2 + 1}. ${n}`)).join(' ')

export const CHESS: Sport = {
  id: 'chess', name: 'Cờ vua', path: '', rules: chessRules, store, library: createLibrary('puzzles'), themes: THEMES,
  sides: { w: 'Trắng', b: 'Đen' }, Board,
  engine: () => (chessEngine ??= new Engine()), engineReady: true, book: loadBook,
  scale: 'Ước lượng theo thang chess.com, có thể lệch so với điểm thật.',
  importHelp: {
    label: 'Dán PGN hoặc FEN. Trên chess.com, mở ván đấu rồi chọn Chia sẻ, PGN.', placeholder: '1. e4 e5 2. Nf3 Nc6 …',
    error: 'Không đọc được. Dán nguyên phần PGN (danh sách nước đi) hoặc một dòng FEN hợp lệ.',
  },
  read: readChess, copyLabel: 'PGN', write: toPgn, saveKey: 'o-co:bot',
}

export const XIANGQI: Sport = {
  id: 'xiangqi', name: 'Cờ tướng', path: XQ_PATH, rules: xiangqiRules, store: xqStore, library: createLibrary('puzzles-xq'), themes: XQ_THEMES,
  sides: { w: 'Đỏ', b: 'Đen' }, Board: XiangqiBoard,
  engine: () => (xqEngine ??= new Engine(fairyPort, 45_000, xqEngineSetup, ['setoption name UCI_Variant value xiangqi'])),
  engineReady: true, book: () => Promise.resolve(xqBook()),
  scale: 'Ước lượng, vì cờ tướng chưa có thang điểm chung để so.',
  importHelp: {
    label: 'Dán một thế cờ dạng FEN. Ván bạn đã chơi trên app nằm trong Hồ sơ.', placeholder: xiangqiRules.startFen,
    error: 'Không đọc được. Dán một dòng FEN cờ tướng hợp lệ.',
  },
  read: readXiangqi, copyLabel: 'biên bản',
  write: ({ moves, white, black, result }) => `Đỏ: ${white}\nĐen: ${black}\nKết quả: ${result}\n\n${numbered(xiangqiRules.replay(moves).history())}\n`,
  saveKey: 'o-co:xq:bot',
}

export const SPORTS = { chess: CHESS, xiangqi: XIANGQI }
const Context = createContext<Sport>(CHESS)
export const SportProvider = Context.Provider
export const useSport = () => useContext(Context)

/** This game's saved progress. */
export function useSave<T>(select: (s: AppState) => T): T { return useStoreOf(useSport().store, select) }

export function useNav() {
  const { path } = useSport()
  return { href: (to: string) => `#${path}${to}`, go: (to: string) => go(path + to), replace: (to: string) => replaceWith(path + to) }
}

export const reasonText = (sport: Sport, reason: EndReason) => (reason === 'fifty' && sport.id === 'xiangqi' ? '60 nước không ăn quân' : REASON[reason])
export const titleOf = (sport: Sport, result: Result, reason: EndReason, me: Color | null) => resultTitle(result, reason, me, sport.sides)
