// The oracle's corpus (FX1, docs/plans/fx1-the-formula-language.md §7):
// formulas in Aleph's syntax, each computed by LibreOffice headless
// (`pnpm oracle`, which writes `oracle.json`) and by Aleph's evaluator
// (`oracle.test.ts`). `@L1` names a list, a range in LibreOffice and a node
// whose rows are its items in Aleph; `@V1` a value, a cell there and a node
// here. `TODAY()` is `ORACLE_TODAY`. An entry where Aleph differs on purpose
// gives its own answer and says why.

export type OracleCell =
  | number
  | string
  | boolean
  | null
  | { readonly date: string }
  | { readonly error: '#DIV/0!' | '#VALUE!' }

/** What Aleph answers where it differs on purpose, in `show`'s words (a number, "text", TRUE, a day, or an error's code). */
export interface OracleEntry {
  readonly formula: string
  readonly aleph?: string
  readonly why?: string
}

export const ORACLE_TODAY = '2026-12-01'

export const ORACLE_LISTS: Readonly<Record<string, readonly OracleCell[]>> = {
  /** Numbers, text, an empty cell and a boolean. */
  L1: [800, 120, 'paid', 45, null, true],
  /** Dates. */
  L2: [{ date: '2026-03-01' }, { date: '2026-01-15' }, { date: '2026-12-25' }],
  /** Words, for criteria and wildcards. */
  L3: ['Apple', 'apricot', 'banana', 'a*', 'ab', 'Bread'],
  /** Amounts beside L3, one each. */
  L4: [10, 20, 30, 40, 50, 60],
  /** An error among numbers. */
  L5: [1, { error: '#DIV/0!' }, 2],
  /** Booleans, numbers and text, for AND and OR. */
  L6: [true, 1, 'x', null],
  /** Booleans that are not all true. */
  L7: [true, false, 0],
  /** Numbers alone. */
  L8: [4, 8, 15, 16, 23, 42],
  /** Text that looks like numbers, and numbers. */
  L9: ['3', 4, '5'],
}

export const ORACLE_VALUES: Readonly<Record<string, OracleCell>> = {
  V1: 3,
  V2: '3',
  V3: 'paid',
  V4: { date: '2026-12-25' },
  V5: true,
  V6: null,
  V7: 0.1,
  V8: -2.5,
}

const DATES = 'dates never show as serial numbers in Aleph'

export const ORACLE_CORPUS: readonly OracleEntry[] = [
  // Arithmetic and precedence
  { formula: '=1+2' },
  { formula: '=7-10' },
  { formula: '=6*7' },
  { formula: '=7/2' },
  { formula: '=10/4' },
  { formula: '=2^10' },
  { formula: '=2^0.5' },
  { formula: '=-2^2' },
  { formula: '=2-2^2' },
  { formula: '=-(2^2)' },
  { formula: '=2^3^2' },
  { formula: '=2^-2' },
  { formula: '=1-2-3' },
  { formula: '=8/2/2' },
  { formula: '=1+2*3' },
  { formula: '=(1+2)*3' },
  { formula: '=10%' },
  { formula: '=50%*2' },
  { formula: '=-5%' },
  { formula: '=200*23%' },
  { formula: '=0.1+0.2' },
  { formula: '=0.1+0.2-0.3' },
  { formula: '=0.3-0.1-0.2' },
  { formula: '=1E3+1' },
  { formula: '=.5*2' },
  { formula: '=1/0' },
  { formula: '=0/0' },
  { formula: '=0^-1' },
  { formula: '=(-8)^0.5' },
  { formula: '=1/3*3' },
  { formula: '=1E308*10' },
  // Comparison
  { formula: '=1=1' },
  { formula: '=1<2' },
  { formula: '=2<=2' },
  { formula: '=3>2' },
  { formula: '=2>=3' },
  { formula: '=1<>1' },
  { formula: '=0.1+0.2=0.3' },
  { formula: '="a"="A"' },
  { formula: '="a"<"b"' },
  { formula: '="B"<"a"' },
  { formula: '="a"<1' },
  { formula: '=1<"a"' },
  { formula: '=TRUE>1' },
  { formula: '=TRUE>"z"' },
  { formula: '=FALSE<TRUE' },
  { formula: '="10"=10' },
  { formula: '=""=0' },
  { formula: '="abc"<"abd"' },
  { formula: '=TRUE=1' },
  { formula: '=FALSE=0' },
  { formula: '=TRUE*5' },
  { formula: '="é"="e"' },
  { formula: '="É"="é"' },
  // Text
  { formula: '="a"&"b"' },
  { formula: '=1&2' },
  { formula: '=1.5&""' },
  { formula: '=TRUE&""' },
  { formula: '=0.1+0.2&""' },
  { formula: '=1/3&""' },
  { formula: '=100000&""' },
  { formula: '=-0.5&""' },
  { formula: '=1+2&"x"' },
  // Coercion
  { formula: '="3"+1' },
  { formula: '="x"+1' },
  { formula: '=TRUE+1' },
  { formula: '="1.5"*2' },
  { formula: '=-"2"' },
  { formula: '=+"a"' },
  // SUM, AVERAGE, MIN, MAX, COUNT, COUNTA, typed
  { formula: '=SUM(1;2;3)' },
  { formula: '=SUM("3";1)' },
  { formula: '=SUM(TRUE;1)' },
  { formula: '=SUM(1;"x")' },
  { formula: '=SUM(1/0;1)' },
  { formula: '=SUM(1;;2)' },
  { formula: '=AVERAGE(1;2;3;4)' },
  { formula: '=AVERAGE("x")' },
  { formula: '=AVERAGE(TRUE;3)' },
  { formula: '=MIN(4;2;8)' },
  { formula: '=MAX(4;2;8)' },
  { formula: '=MAX(TRUE;0)' },
  { formula: '=MIN("x";1)' },
  { formula: '=COUNT(1;"2";"x";TRUE)' },
  { formula: '=COUNT(1/0;1)' },
  { formula: '=COUNTA(1;"";"x")' },
  { formula: '=COUNTA(1/0)' },
  // ROUND, ABS
  { formula: '=ROUND(2.5;0)' },
  { formula: '=ROUND(-2.5;0)' },
  { formula: '=ROUND(1.005;2)' },
  { formula: '=ROUND(2.675;2)' },
  { formula: '=ROUND(1234;-2)' },
  { formula: '=ROUND(1250;-2)' },
  { formula: '=ROUND(2.5)' },
  { formula: '=ROUND(2.345;1.9)' },
  { formula: '=ROUND("2.5";0)' },
  { formula: '=ROUND(0.5;0)' },
  { formula: '=ROUND(-0.5;0)' },
  { formula: '=ABS(-3)' },
  { formula: '=ABS("x")' },
  { formula: '=ABS(TRUE)' },
  // IF, AND, OR, NOT, IFERROR
  { formula: '=IF(1>2;"a")' },
  { formula: '=IF(1<2;"a";"b")' },
  { formula: '=IF(0;1;2)' },
  { formula: '=IF(-1;1;2)' },
  { formula: '=IF("x";1;2)' },
  { formula: '=IF("TRUE";1;2)' },
  { formula: '=IF(1/0;1;2)' },
  { formula: '=IF(TRUE;1;1/0)' },
  { formula: '=AND(1;TRUE)' },
  { formula: '=AND(1;0)' },
  { formula: '=OR(0;FALSE)' },
  { formula: '=OR(0;1)' },
  { formula: '=AND("x")' },
  { formula: '=NOT(0)' },
  { formula: '=NOT(1)' },
  { formula: '=NOT("x")' },
  { formula: '=IFERROR(1/0;"none")' },
  { formula: '=IFERROR(1;2)' },
  { formula: '=IFERROR("x"+1;0)' },
  // TODAY
  { formula: '=TODAY()' },
  { formula: '=TODAY()+7' },
  { formula: '=TODAY()-1' },
  { formula: '=TODAY()&""', aleph: '"2026-12-01"', why: DATES },
  { formula: '=TODAY()*2', aleph: '#VALUE!', why: DATES },
  { formula: '=SUM(TODAY())', aleph: '#VALUE!', why: DATES },
  // Lists: numbers, text, empty and a boolean
  { formula: '=SUM(@L1)' },
  { formula: '=SUM(@L1;10)' },
  { formula: '=SUM(@L1;"3")' },
  { formula: '=AVERAGE(@L1)' },
  { formula: '=MIN(@L1)' },
  { formula: '=MAX(@L1)' },
  { formula: '=COUNT(@L1)' },
  { formula: '=COUNTA(@L1)' },
  { formula: '=SUM(@L8)' },
  { formula: '=AVERAGE(@L8)' },
  { formula: '=MIN(@L8)' },
  { formula: '=MAX(@L8)' },
  { formula: '=COUNT(@L8)' },
  { formula: '=SUM(@L9)' },
  { formula: '=COUNT(@L9)' },
  { formula: '=COUNTA(@L9)' },
  // Lists with an error
  { formula: '=SUM(@L5)' },
  { formula: '=COUNT(@L5)' },
  { formula: '=COUNTA(@L5)' },
  { formula: '=IFERROR(SUM(@L5);0)' },
  { formula: '=COUNTIF(@L5;1)' },
  { formula: '=MAX(@L5)' },
  // AND and OR over lists
  { formula: '=AND(@L6)' },
  { formula: '=OR(@L6)' },
  { formula: '=AND(@L7)' },
  { formula: '=OR(@L7)' },
  { formula: '=AND(@L3)' },
  { formula: '=SUM(@L7)' },
  { formula: '=MAX(@L7)' },
  { formula: '=COUNT(@L7)' },
  { formula: '=COUNTIF(@L7;1)' },
  { formula: '=COUNTIF(@L7;TRUE)' },
  { formula: '=COUNTIF(@L7;">0")' },
  { formula: '=COUNTIF(@L7;0)' },
  { formula: '=COUNTIF(@L8;TRUE)' },
  // Dates in lists
  { formula: '=MAX(@L2)', aleph: '2026-12-25', why: DATES },
  { formula: '=MIN(@L2)', aleph: '2026-01-15', why: DATES },
  { formula: '=COUNT(@L2)' },
  { formula: '=SUM(@L2)', aleph: '0', why: DATES },
  // COUNTIF and SUMIF
  { formula: '=COUNTIF(@L1;">100")' },
  { formula: '=COUNTIF(@L1;">=120")' },
  { formula: '=COUNTIF(@L1;"=800")' },
  { formula: '=COUNTIF(@L1;45)' },
  { formula: '=COUNTIF(@L1;"paid")' },
  { formula: '=COUNTIF(@L1;"PAID")' },
  { formula: '=COUNTIF(@L1;"p*")' },
  { formula: '=COUNTIF(@L1;"<>45")' },
  { formula: '=COUNTIF(@L1;"")' },
  { formula: '=COUNTIF(@L1;TRUE)' },
  { formula: '=COUNTIF(@L3;"ap*")' },
  { formula: '=COUNTIF(@L3;"a?ple")' },
  { formula: '=COUNTIF(@L3;"a~*")' },
  { formula: '=COUNTIF(@L3;"*an*")' },
  { formula: '=COUNTIF(@L3;"<b")' },
  { formula: '=COUNTIF(@L3;">=b")' },
  { formula: '=COUNTIF(@L8;">15")' },
  { formula: '=COUNTIF(@L8;"<>15")' },
  { formula: '=COUNTIF(@L9;3)' },
  { formula: '=SUMIF(@L8;">15")' },
  { formula: '=SUMIF(@L8;"<=8")' },
  { formula: '=SUMIF(@L3;"a*";@L4)' },
  { formula: '=SUMIF(@L3;"bread";@L4)' },
  { formula: '=SUMIF(@L1;">100")' },
  // Linked values
  { formula: '=@V1+1' },
  { formula: '=@V2+1' },
  { formula: '=@V3+1' },
  { formula: '=@V5+1' },
  { formula: '=@V6+1' },
  { formula: '=@V7*3' },
  { formula: '=ROUND(@V8;0)' },
  { formula: '=SUM(@V1)' },
  { formula: '=SUM(@V2)' },
  { formula: '=SUM(@V1;@V2)' },
  { formula: '=COUNT(@V2)' },
  { formula: '=COUNTA(@V6)' },
  { formula: '=@V6=0' },
  { formula: '=@V6=""' },
  { formula: '=@V3&"!"' },
  { formula: '="x"&@V6' },
  { formula: '=IF(@V6;1;2)' },
  { formula: '=IF(@V5;"yes";"no")' },
  { formula: '=@V4-TODAY()', aleph: '24', why: DATES },
  { formula: '=@V4+7', aleph: '2027-01-01', why: DATES },
  { formula: '=@V4>TODAY()' },
  { formula: '=@V4-0.5', aleph: '2026-12-24+720m', why: DATES },
  { formula: '=@V4*2', aleph: '#VALUE!', why: DATES },
  { formula: '=@V4>1', aleph: '#VALUE!', why: DATES },
  { formula: '=MAX(@V4;TODAY())', aleph: '2026-12-25', why: DATES },
]
