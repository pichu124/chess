import { type ComponentType, createContext, useContext } from 'react'
import { Chess } from 'chess.js'
import { type BoardProps, Board } from '../components/Board'
import { XiangqiBoard } from '../components/XiangqiBoard'
import { QuanBoard, SideMark } from '../components/QuanBoard'
import { CaroBoard, CaroMark } from '../components/CaroBoard'
import { FlipBoard, FlipCount, flipLag } from '../components/FlipBoard'
import { WallsBoard, WallsFacts, WallsLeft } from '../components/WallsBoard'
import { ChessTaken, XqTaken } from '../components/Taken'
import { Engine } from './engine'
import { fairyPort } from './fairy'
import { rankOf, xqEngineSetup } from './levels'
import { type Color, type EndReason, type Result, START_FEN, toPgn, uciOf } from './game'
import { type OpeningBook, loadBook } from './openings'
import { createLibrary } from './puzzles'
import { CARO_PATH, CRAB_PATH, FLIP_PATH, QUAN_PATH, WALLS_PATH, XQ_PATH, go, replaceWith, BINH_PATH, HORSE_PATH, LAND_PATH, POKER_PATH, SHIP_PATH, UNO_PATH, WOLF_PATH } from './route'
import { type Pos, type Rules, caroRules, chessRules, flipRules, quanRules, wallsRules, xiangqiRules } from './rules'
import { type AppState, type Store, caroStore, flipStore, quanStore, store, useStoreOf, wallsStore, xqStore } from './store'
import { CARO_THEMES, FLIP_THEMES, QUAN_THEMES, REASON, THEMES, THEME_GROUPS, type Theme, type ThemeGroups, WALLS_THEMES, XQ_THEMES, resultTitle } from './text'
import { CaroEngine } from './caroEngine'
import { CARO_LEVELS } from './caroLevels'
import type { Flip } from './flip'
import { FlipEngine } from './flipEngine'
import { FLIP_LEVELS } from './flipLevels'
import { still } from './pace'
import { type Quan, readName } from './quan'
import { QuanEngine } from './quanEngine'
import { QUAN_LEVELS } from './quanLevels'
import { SCALE as QUAN_SCALE } from './quanSearch'
import { lagOf } from './useSowing'
import { isWall } from './walls'
import { WallsEngine } from './wallsEngine'
import { WALLS_LEVELS } from './wallsLevels'
import { xqBook } from './xqOpenings'

/** A game or position opened from pasted text. */
export interface Imported { moves: string[]; fen?: string; white: string; black: string; me: Color | null; result?: string; title: string }

/** What puzzles and game analysis need. */
export interface Study {
  library: ReturnType<typeof createLibrary>
  themes: Theme[]
  groups: ThemeGroups
  /** The question put to the solver, where "the best move" says too little. */
  ask?: string
  /** A first hint in words. */
  nudge?(move: string): string
  book(): Promise<OpeningBook>
  importHelp: { label: string; placeholder: string; error: string }
  read(text: string): Imported
  copyLabel: string
  /** A score for people to read, from the first side's point of view. */
  score?(l: { cp: number | null; mate: number | null }): string
  /** How to read the scores. */
  scoreNote?: string
  write(g: { moves: string[]; white: string; black: string; result: string; date: string }): string
}

/** What the frame around the pages needs to know of any game. */
export interface Game {
  id: Rules['id'] | 'poker' | 'horses' | 'binh' | 'ships' | 'land' | 'wolf' | 'uno' | 'crab'
  name: string
  /** The name inside a sentence. */
  called: string
  path: string
}
/** Everything that differs between the board games. Screens ask for it instead of naming a game. */
export interface Sport extends Game {
  id: Rules['id']
  rules: Rules
  store: Store
  sides: Record<Color, string>
  Board: ComponentType<BoardProps>
  /** Shown beside each player's name, such as the pieces they took or the walls they have left. */
  Extra: ComponentType<{ chess: Pos; color: Color }>
  /** What each side still needs, where the board alone does not show it. */
  Facts?: ComponentType<{ chess: Pos; me: Color }>
  engine(): Pick<Engine, 'search' | 'play'>
  /** False when this browser cannot run the engine at all. */
  engineReady: boolean
  /** Named levels, for a game without a rating scale. */
  levels: { value: number; label: string }[] | null
  scale: string
  study: Study
  /** The page that teaches the rules, if there is one. */
  lesson?: string
  /** The parts of a move to mark on the board: where it starts and where it ends. */
  spots(move: string): [string, string]
  saveKey: string
  /** Milliseconds the board takes to show the last move, where that is long enough to wait for. */
  lag?(pos: Pos): number
}
const fromTo = (move: string): [string, string] => [move.slice(0, 2), move.slice(2, 4)]

let chessEngine: Engine | null = null
let xqEngine: Engine | null = null
let wallsEngine: WallsEngine | null = null
let caroEngine: CaroEngine | null = null
let quanEngine: QuanEngine | null = null
let flipEngine: FlipEngine | null = null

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

/** A move list as the app writes it. */
function readList(pasted: string, rules: Rules, white: string, black: string, movesOf: (text: string) => string[]): Imported {
  // Chat apps may join the lines or indent them.
  const lines = pasted.replace(new RegExp(`\\s+(?=(${black}|Kết quả)\\s*:)`, 'g'), '\n').replace(/\s+(?=1\.\s*([a-o][1-9]|ngang|dọc|\d+→))/i, '\n').split('\n').map((l) => l.trim())
  const field = (name: string) => lines.find((l) => l.startsWith(`${name}:`))?.slice(name.length + 1).trim()
  const body = lines.filter((l) => !new RegExp(`^(${white}|${black}|Kết quả)\\s*:`).test(l)).join(' ')
  const last = /\s(1-0|0-1|1\/2-1\/2|\*)\s*$/.exec(body), text = last ? body.slice(0, last.index) : body
  const moves = movesOf(text.replace(/\d+\./g, ' ').toLowerCase())
  if (!moves.length) throw new Error('empty')
  rules.replay(moves)
  const result = field('Kết quả') || last?.[1]
  return { white: field(white) || white, black: field(black) || black, moves, me: null, result: result && result !== '*' ? result : undefined, title: 'Ván đã nhập' }
}
function readPosition(raw: string, rules: Rules, white: string, black: string): Imported {
  if (!rules.isPlayableFen(raw)) throw new Error('unplayable')
  const pos = rules.replay([], raw)
  return { white, black, moves: [], fen: pos.fen(), me: pos.turn(), title: 'Phân tích thế cờ' }
}
export function readWalls(pasted: string): Imported {
  const raw = pasted.normalize('NFC').trim()
  return /^[a-i][1-9] [a-i][1-9] \d+ \d+ [wb] /.test(raw) ? readPosition(raw, wallsRules, 'Xanh', 'Cam')
    : readList(raw, wallsRules, 'Xanh', 'Cam', (t) => [...t.matchAll(/(ngang|dọc)\s*([a-h][1-8])|(\S+)/g)].map((m) => (m[2] ? m[2] + (m[1] === 'ngang' ? 'h' : 'v') : m[3]!)))
}
export function readCaro(pasted: string): Imported {
  const raw = pasted.normalize('NFC').trim()
  return /^(-|[a-o]\d+\S*) (-|[a-o]\d+\S*) [wb]$/.test(raw) ? readPosition(raw, caroRules, 'X', 'O') : readList(raw, caroRules, 'X', 'O', (t) => t.split(/[\s,;]+/).filter(Boolean))
}

export function readQuan(pasted: string): Imported {
  const raw = pasted.normalize('NFC').trim()
  return /^\d+,\S+ -?\d+ -?\d+ [wb]$/.test(raw) ? readPosition(raw, quanRules, 'Tre', 'Sen')
    : readList(raw, quanRules, 'Tre', 'Sen', (t) => t.split(/[\s,;]+/).filter(Boolean).map((x) => readName(x) ?? x))
}
export function readFlip(pasted: string): Imported {
  const raw = pasted.normalize('NFC').trim()
  return /^[1-8xo]+(\/[1-8xo]+){7} [wb]$/.test(raw) ? readPosition(raw, flipRules, 'Đêm', 'Ngày')
    : readList(raw, flipRules, 'Đêm', 'Ngày', (t) => t.replace(/mất lượt/g, 'pass').split(/[\s,;]+/).filter(Boolean))
}

const numbered = (names: string[]) => names.map((n, i) => (i % 2 ? n : `${i / 2 + 1}. ${n}`)).join(' ')

export const CHESS: Sport = {
  id: 'chess', name: 'Cờ vua', called: 'cờ vua', path: '', rules: chessRules, store,
  sides: { w: 'Trắng', b: 'Đen' }, Board, Extra: ChessTaken, spots: fromTo,
  engine: () => (chessEngine ??= new Engine()), engineReady: true, levels: null,
  scale: 'Ước lượng theo thang chess.com, có thể lệch so với điểm thật.',
  study: {
    library: createLibrary('puzzles'), themes: THEMES, groups: THEME_GROUPS, book: loadBook,
    importHelp: {
      label: 'Dán PGN hoặc FEN. Trên chess.com, mở ván đấu rồi chọn Chia sẻ, PGN.', placeholder: '1. e4 e5 2. Nf3 Nc6 …',
      error: 'Không đọc được. Dán nguyên phần PGN (danh sách nước đi) hoặc một dòng FEN hợp lệ.',
    },
    read: readChess, copyLabel: 'PGN', write: toPgn,
  },
  saveKey: 'o-co:bot',
}

export const XIANGQI: Sport = {
  id: 'xiangqi', name: 'Cờ tướng', called: 'cờ tướng', path: XQ_PATH, rules: xiangqiRules, store: xqStore,
  sides: { w: 'Đỏ', b: 'Đen' }, Board: XiangqiBoard, Extra: XqTaken, spots: fromTo,
  engine: () => (xqEngine ??= new Engine(fairyPort, 45_000, xqEngineSetup, ['setoption name UCI_Variant value xiangqi'])),
  engineReady: true, levels: null,
  scale: 'Ước lượng, vì cờ tướng chưa có thang điểm chung để so.',
  study: {
    library: createLibrary('puzzles-xq'), themes: XQ_THEMES, groups: THEME_GROUPS, book: () => Promise.resolve(xqBook()),
    importHelp: {
      label: 'Dán một thế cờ dạng FEN. Ván bạn đã chơi trên app nằm trong Hồ sơ.', placeholder: xiangqiRules.startFen,
      error: 'Không đọc được. Dán một dòng FEN cờ tướng hợp lệ.',
    },
    read: readXiangqi, copyLabel: 'biên bản',
    write: ({ moves, white, black, result }) => `Đỏ: ${white}\nĐen: ${black}\nKết quả: ${result}\n\n${numbered(xiangqiRules.replay(moves).history())}\n`,
  },
  saveKey: 'o-co:xq:bot',
}

export const WALLS: Sport = {
  id: 'walls', name: 'Vượt Tường', called: 'Vượt Tường', path: WALLS_PATH, rules: wallsRules, store: wallsStore,
  sides: { w: 'Xanh', b: 'Cam' }, Board: WallsBoard, Extra: WallsLeft, Facts: WallsFacts, spots: (m) => [m, m],
  engine: () => (wallsEngine ??= new WallsEngine()), engineReady: true, levels: WALLS_LEVELS,
  scale: 'Mới chơi thì chọn Dễ. Thắng vài ván rồi hãy lên mức.', saveKey: 'o-co:walls:bot', lesson: '/hoc-choi',
  study: {
    library: createLibrary('puzzles-walls'), themes: WALLS_THEMES, groups: [['tactic', 'Ý tưởng'], ['mate', 'Đường về đích']], book: () => Promise.resolve({}),
    ask: 'Chỉ một nước giữ chắc phần thắng: đi một ô hoặc đặt tường.',
    nudge: (m) => (isWall(m) ? 'Gợi ý: lượt này hãy đặt tường.' : 'Gợi ý: lượt này hãy đi một ô.'),
    score: ({ cp, mate }) => (mate !== null ? `${mate > 0 ? 'Xanh' : 'Cam'} thắng` : `${cp! > 0 ? '+' : ''}${(cp! / 100).toFixed(1)}`),
    scoreNote: 'Điểm tính theo bước tới đích, cộng thêm cho tường còn trong tay và cho lượt đi. Dấu + là Xanh đang hơn.',
    importHelp: {
      label: 'Dán biên bản một ván Vượt Tường, đúng như app đã chép ra. Ván bạn đã chơi trên app nằm trong Hồ sơ.', placeholder: '1. e2 e8 2. e3 Ngang d3 …',
      error: 'Không đọc được. Dán nguyên biên bản, ví dụ: 1. e2 e8 2. e3 Ngang d3.',
    },
    read: readWalls, copyLabel: 'biên bản',
    write: ({ moves, white, black, result }) => `Xanh: ${white}\nCam: ${black}\nKết quả: ${result}\n\n${numbered(wallsRules.replay(moves).history())}\n`,
  },
}

export const CARO: Sport = {
  id: 'caro', name: 'Cờ caro', called: 'cờ caro', path: CARO_PATH, rules: caroRules, store: caroStore,
  sides: { w: 'X', b: 'O' }, Board: CaroBoard, Extra: CaroMark, spots: (m) => [m, m],
  engine: () => (caroEngine ??= new CaroEngine()), engineReady: true, levels: CARO_LEVELS,
  scale: 'Mới chơi thì chọn Dễ. Thắng vài ván rồi hãy lên mức.', saveKey: 'o-co:caro:bot', lesson: '/hoc-choi',
  study: {
    library: createLibrary('puzzles-caro'), themes: CARO_THEMES, groups: [['tactic', 'Đòn thắng'], ['mate', 'Độ dài'], ['ending', 'Phòng thủ']], book: () => Promise.resolve({}),
    ask: 'Chỉ một ô đúng: thắng nhanh nhất, hoặc giữ được thế cờ.',
    score: ({ cp, mate }) => (mate !== null ? `${mate > 0 ? 'X' : 'O'} thắng` : `${cp! > 0 ? '+' : ''}${(cp! / 100).toFixed(1)}`),
    scoreNote: 'Điểm tính theo các hàng đang có thể thành năm. Dấu + là X đang hơn.',
    importHelp: {
      label: 'Dán biên bản một ván caro, đúng như app đã chép ra. Ván bạn đã chơi trên app nằm trong Hồ sơ.', placeholder: '1. h8 i9 2. h9 h7 …',
      error: 'Không đọc được. Dán nguyên biên bản, ví dụ: 1. h8 i9 2. h9 h7.',
    },
    read: readCaro, copyLabel: 'biên bản',
    write: ({ moves, white, black, result }) => `X: ${white}\nO: ${black}\nKết quả: ${result}\n\n${numbered(moves)}\n`,
  },
}

export const QUAN: Sport = {
  id: 'quan', name: 'Ô ăn quan', called: 'ô ăn quan', path: QUAN_PATH, rules: quanRules, store: quanStore,
  sides: { w: 'Tre', b: 'Sen' }, Board: QuanBoard, Extra: SideMark, spots: (m) => [m.slice(0, -1), m],
  engine: () => (quanEngine ??= new QuanEngine()), engineReady: true, levels: QUAN_LEVELS,
  scale: 'Mới chơi thì chọn Dễ. Thắng vài ván rồi hãy lên mức.', saveKey: 'o-co:quan:bot', lesson: '/hoc-choi',
  lag: (p) => { const m = (p as Quan).last(); return m ? lagOf(m) : 0 },
  study: {
    library: createLibrary('puzzles-quan'), themes: QUAN_THEMES, groups: [['tactic', 'Cách thắng'], ['mate', 'Độ dài']], book: () => Promise.resolve({}),
    ask: 'Chỉ một cách rải giữ chắc phần thắng. Chọn ô, rồi chọn hướng.',
    score: ({ cp, mate }) => (mate !== null ? `${mate > 0 ? 'Tre' : 'Sen'} thắng` : Math.round(cp! / QUAN_SCALE) ? `${cp! > 0 ? 'Tre' : 'Sen'} hơn ${Math.abs(Math.round(cp! / QUAN_SCALE))}` : 'Ngang nhau'),
    scoreNote: 'Số dân máy ước tính mỗi bên sẽ hơn, tính cả quân đã ăn. Quan bằng 10 dân.',
    importHelp: {
      label: 'Dán biên bản một ván ô ăn quan, đúng như app đã chép ra. Ván bạn đã chơi trên app nằm trong Hồ sơ.', placeholder: '1. 3→4 7→8 2. 1→quan …',
      error: 'Không đọc được. Dán nguyên biên bản, ví dụ: 1. 3→4 7→8 2. 1→quan.',
    },
    read: readQuan, copyLabel: 'biên bản',
    write: ({ moves, white, black, result }) => `Tre: ${white}\nSen: ${black}\nKết quả: ${result}\n\n${numbered(quanRules.replay(moves).history())}\n`,
  },
}

export const FLIP: Sport = {
  id: 'flip', name: 'Cờ lật', called: 'cờ lật', path: FLIP_PATH, rules: flipRules, store: flipStore,
  sides: { w: 'Đêm', b: 'Ngày' }, Board: FlipBoard, Extra: FlipCount, spots: (m) => [m, m],
  engine: () => (flipEngine ??= new FlipEngine()), engineReady: true, levels: FLIP_LEVELS,
  scale: 'Mới chơi thì chọn Dễ. Thắng vài ván rồi hãy lên mức.', saveKey: 'o-co:flip:bot', lesson: '/hoc-choi',
  lag: (p) => (still() ? 0 : flipLag(p as Flip)),
  study: {
    library: createLibrary('puzzles-flip'), themes: FLIP_THEMES, groups: [['tactic', 'Cách thắng'], ['mate', 'Độ dài']], book: () => Promise.resolve({}),
    ask: 'Chỉ một ô giữ chắc phần thắng khi đếm quân cuối ván.',
    score: ({ cp, mate }) => (mate !== null ? `${mate > 0 ? 'Đêm' : 'Ngày'} thắng` : `${cp! > 0 ? '+' : ''}${(cp! / 100).toFixed(1)}`),
    scoreNote: 'Điểm tính theo góc, mép và số nước còn đi được, chứ không theo số quân đang có. Dấu + là Đêm đang hơn.',
    importHelp: {
      label: 'Dán biên bản một ván cờ lật, đúng như app đã chép ra. Ván bạn đã chơi trên app nằm trong Hồ sơ.', placeholder: '1. d3 c3 2. c4 e3 …',
      error: 'Không đọc được. Dán nguyên biên bản, ví dụ: 1. d3 c3 2. c4 e3.',
    },
    read: readFlip, copyLabel: 'biên bản',
    write: ({ moves, white, black, result }) => `Đêm: ${white}\nNgày: ${black}\nKết quả: ${result}\n\n${numbered(flipRules.replay(moves).history())}\n`,
  },
}

export const SPORTS: Record<Rules['id'], Sport> = { chess: CHESS, xiangqi: XIANGQI, walls: WALLS, caro: CARO, quan: QUAN, flip: FLIP }
/** Poker has no board, machine or puzzles: only pages of its own. */
const POKER: Game = { id: 'poker', name: 'Poker', called: 'poker', path: POKER_PATH }
/** Four sides and a die, so nothing made for two players fits it either. */
const HORSES: Game = { id: 'horses', name: 'Cá ngựa', called: 'cá ngựa', path: HORSE_PATH }
/** Thirteen cards to lay out: a machine to play against, but no moves to study. */
const BINH: Game = { id: 'binh', name: 'Bài binh', called: 'bài binh', path: BINH_PATH }
/** Each side hides something from the other, so there is no position to share, solve or analyse. */
const SHIPS: Game = { id: 'ships', name: 'Bắn tàu', called: 'bắn tàu', path: SHIP_PATH }
/** An island for up to four: for now only with friends. */
const LAND: Game = { id: 'land', name: 'Khai Hoang', called: 'Khai Hoang', path: LAND_PATH }
/** A village with wolves in it, which the server runs: only with friends. */
const WOLF: Game = { id: 'wolf', name: 'Ma sói', called: 'Ma sói', path: WOLF_PATH }
/** Matching colours and numbers, for up to eight people and machines at a table the server runs. */
const UNO: Game = { id: 'uno', name: 'Lá Cuối', called: 'Lá Cuối', path: UNO_PATH }
/** Six pictures and three dice under a bowl, for up to eight people and machines around a mat the server runs. */
const CRAB: Game = { id: 'crab', name: 'Bầu Cua', called: 'bầu cua', path: CRAB_PATH }
export const GAMES: Game[] = [...Object.values(SPORTS), CRAB, UNO, WOLF, LAND, SHIPS, HORSES, BINH, POKER]
export const isSport = (game: Game): game is Sport => 'rules' in game
const Context = createContext<Game>(CHESS)
export const SportProvider = Context.Provider
export const useGame = () => useContext(Context)
/** For the pages of a board game. */
export function useSport(): Sport {
  const game = useGame()
  if (!isSport(game)) throw new Error('This page needs a board game')
  return game
}

export const useStudy = () => useSport().study
/** Headwear for a bot of this level, 0 to 3. */
export const rankIn = (sport: Sport, level: number) => (sport.levels ? [0, 0, 1, 2, 3][level - 1] ?? 0 : rankOf(level))
export const botName = (sport: Sport, level: number) => `Máy ${sport.levels ? `(${sport.levels.find((l) => l.value === level)?.label.toLowerCase()})` : level}`

/** This game's saved progress. */
export function useSave<T>(select: (s: AppState) => T): T { return useStoreOf(useSport().store, select) }

export function useNav() {
  const { path } = useGame()
  return { href: (to: string) => `#${path}${to}`, go: (to: string) => go(path + to), replace: (to: string) => replaceWith(path + to) }
}

export const reasonText = (sport: Sport, reason: EndReason) => (reason === 'fifty' && sport.id === 'xiangqi' ? '60 nước không ăn quân' : REASON[reason])
export const titleOf = (sport: Sport, result: Result, reason: EndReason, me: Color | null) => resultTitle(result, reason, me, sport.sides)
