// The words of the engine. Money is always counted in whole cents, so nothing gets lost in rounding.

export type Cents = number

// ---- what comes out of a file --------------------------------------------------------------------

export interface Cell {
  /** Dates stay the numbers Excel stores; `kind` says how to read them. */
  value: string | number
  kind: 'text' | 'number' | 'date' | 'error'
  formula?: string
  look: number
}

/** How a cell looks in Excel. The desk shows the sheets the way their authors made them. */
export interface Look {
  format: string
  bold?: boolean
  strike?: boolean
  size?: number
  color?: string
  fill?: string
  align?: string
}

export interface Sheet {
  name: string
  hidden: boolean
  rows: (Cell | undefined)[][]
  hiddenRows: number[]
  widths: number[]
  /** First row, first column, last row, last column. */
  merges: [number, number, number, number][]
  /** Notes pinned to a cell: row, column, text. */
  comments?: [number, number, string][]
}

export interface Book {
  file: string
  sheets: Sheet[]
  looks: Look[]
  author?: string
  modified?: string
}

// ---- what the engine makes of it -----------------------------------------------------------------

export type Role =
  | 'id'
  | 'ref'
  | 'line'
  | 'date'
  | 'delivery'
  | 'party'
  | 'account'
  | 'group'
  | 'item'
  | 'article'
  | 'unit'
  | 'quantity'
  | 'price'
  | 'amount'
  | 'gross'
  | 'tax'
  | 'plan'
  | 'before'
  | 'currency'
  | 'rate'
  | 'side'
  | 'remark'
  | 'status'
  | 'ignore'

export interface Column {
  index: number
  title: string
  role: Role
  /** For tables with one column per month: "2026-11". */
  month?: string
  /** For months written as numbers from 1 to 12: the column with the year, or -1 if there is none. */
  year?: number
  /** How many months the periods of a financial year are away from the calendar. */
  shift?: number
  /** The role was not in the vocabulary, but the numbers prove it. */
  by?: 'numbers'
  /** For amounts with tax: the rate, if quantity times price gives it away. */
  rate?: number
  /**
   * One of several columns that only make the amount together: the region or group it is for, or '' for a week or a tax
   * rate.
   */
  part?: string
  /** Books with one column for debit and one for credit. */
  side?: Side
  /** The other columns that add up to this one, such as goods and freight. */
  sums?: number[]
}

export type Side = 'debit' | 'credit'

/** Why an amount does not count, or not as it is written. Also the lines of the calculation. */
export type Cause =
  | 'text'
  | 'broken'
  | 'total'
  | 'summary'
  | 'version'
  | 'stale'
  | 'scale'
  | 'typo'
  | 'duplicate'
  | 'month'
  | 'cancelled'
  | 'gross'
  | 'sign'
  | 'currency'
  | 'hidden'
  | 'credited'
  | 'carried'
  | 'cutoff'
  | 'period'
  | 'returned'
  | 'excluded'
  | 'remark'
  | 'moved'
  | 'sum'
  | 'odd'
  | 'hand'

/** Who settled it: evidence in the files, the reader now, or the reader last month. */
export type Judge = 'files' | 'you' | 'memory'

export interface Step {
  cause: Cause
  change: Cents
  by: Judge
  /** The question whose answer this step is. */
  question?: string
  /** Numbers and names for the explanation, for example quantity and price. */
  why?: Why
}

export type Why = Record<string, string | number>

/** One amount cell and everything that happened to it. */
export interface Entry {
  key: string
  file: string
  sheet: string
  row: number
  column: number
  unit: string
  party: string
  /** What the report counts it under: a customer, a supplier, or a product group if that is what all files share. */
  name: string
  /** What kind of thing it is, such as "Pens" or "Travel", and the thing itself. */
  group: string
  item: string
  id: string
  /** A second number, such as the one the supplier wrote on the invoice. */
  ref: string
  /** The line of an order, and the number of an article. */
  line: string
  article: string
  /** The number of the customer or supplier, if the file has one. */
  account: string
  currency: string
  date?: string
  /** The day as it was written, if it is a slip and `date` has the right one. */
  slip?: string
  delivery?: string
  quantity?: number
  price?: number
  /** The exchange rate in the same row, and the side of the books it was posted to. */
  rate?: number
  side?: Side
  remark: string
  status: string
  /** Heading above a block of rows, such as "Personalkosten". */
  section: string
  hidden: boolean
  struck: boolean
  /** The number as written, before anything happened to it. Undefined if there is none. */
  written?: number
  /** What Excel's SUM would add for this cell. */
  naive: Cents
  /** The same row in other months, if every month has its own column. */
  history?: number[]
  steps: Step[]
  /** For a total: the rows it adds up. */
  covers?: Entry[]
}

/** What an entry is worth after everything that happened to it. */
export const worth = (entry: Entry): Cents => entry.steps.reduce((sum, s) => sum + s.change, entry.naive)

export type Doubt =
  | 'version'
  | 'duplicate'
  | 'typo'
  | 'cutoff'
  | 'returned'
  | 'cancelled'
  | 'sign'
  | 'month'
  | 'hidden'
  | 'remark'
  | 'broken'
  | 'rate'
  | 'scale'
  | 'gross'
  | 'sum'
  | 'same'
  | 'names'
  | 'unit'
  | 'counts'
  | 'period'
  | 'move'
  | 'renamed'
  | 'sender'
  | 'stale'
  | 'amounts'
  | 'odd'
  | 'column'
  | 'hand'

/** Something the files alone cannot settle. */
export interface Question {
  id: string
  kind: Doubt
  entries: Entry[]
  /** Amounts of last month the answer holds for, too, such as an exchange rate. */
  also?: Entry[]
  options: string[]
  /** The answer is a number the reader types in. */
  input?: 'rate' | 'amount'
  /** What the app would assume. The report uses it until somebody answers. */
  suggest: string
  /** What an answer does to an entry that is worth `now`. */
  apply: (
    answer: string,
    entry: Entry,
    now: Cents,
  ) => { cause: Cause; change: Cents; why?: Why; unit?: string } | undefined
  why: Why
  /** A rule saw it, or the language model did. */
  from: 'rule' | 'model'
  answer?: string
  by?: Judge
  /** False if no answer changes anything the report shows. Then it is only noted. */
  matters: boolean
  /**
   * For a whole list of names at once: what the report calls it, and the words of the files. Single ones can stay
   * apart.
   */
  groups?: { name: string; members: { key: string; name: string; apart: boolean }[] }[]
  /** All names of the report a single one could belong to instead. */
  into?: string[]
}

/** Something worth knowing that needs no answer. */
export interface Note {
  kind:
    | 'sum_right'
    | 'sum_explained'
    | 'hidden_counts'
    | 'other_file'
    | 'other_sheet'
    | 'no_table'
    | 'gap'
    | 'twin'
    | 'small'
    | 'unit_as'
    | 'closed'
    | 'old_figure'
  file: string
  entries: Entry[]
  why: Why
}
