import { describe, expect, it } from 'vitest'
import { formatOrgLink } from '../org-label.js'
import type { FormulaNode, FormulaOptions } from '../types/formula.js'
import { parseFormula, splitFormula } from './parse.js'

const DOT: FormulaOptions = { decimalMark: '.', separator: ',' }
const COMMA: FormulaOptions = { decimalMark: ',', separator: ';' }

/** The tree written back as Lisp, to read precedence at a glance. */
function lisp(n: FormulaNode): string {
  switch (n.kind) {
    case 'number':
      return String(n.value)
    case 'text':
      return JSON.stringify(n.value)
    case 'boolean':
      return n.value ? 'TRUE' : 'FALSE'
    case 'link':
      return `[${n.link.label}]`
    case 'other-link':
      return '<other>'
    case 'word':
      return n.word
    case 'field':
      return `(field${n.own === true && n.of.from !== n.of.to ? '@' : ''} ${lisp(n.of)} ${n.field.label})`
    case 'field-name':
      return `(field${n.own === true && n.of.from !== n.of.to ? '@' : ''} ${lisp(n.of)} ?${n.name})`
    case 'field-ref':
      return `(property ${n.field.label})`
    case 'ancestor':
      return `(ANCESTOR ${n.args.map(lisp).join(' ')})`.replace(' )', ')')
    case 'call':
      return `(${n.name} ${n.args.map(lisp).join(' ')})`.replace(' )', ')')
    case 'let':
      return `(LET ${n.names.map((name, i) => `${name}=${lisp(n.values[i] ?? n.body)}`).join(' ')} ${lisp(n.body)})`
    case 'local':
      return `$${n.name}`
    case 'missing':
      return '_'
    case 'name':
      return `?${n.name}`
    case 'unary':
      return `(${n.op} ${lisp(n.arg)})`
    case 'percent':
      return `(% ${lisp(n.arg)})`
    case 'binary':
      return `(${n.op} ${lisp(n.left)} ${lisp(n.right)})`
  }
}

function tree(text: string, options = DOT): string {
  const parsed = parseFormula(text, options)
  if (parsed === null) return 'no formula'
  if (parsed.body === null) return `error at ${String(parsed.error?.at)}`
  return lisp(parsed.body)
}

const rent = formatOrgLink('r1', 'Rent')
const amount = formatOrgLink('f1', 'Amount')

describe('splitFormula', () => {
  it('names a formula by the text before its first =', () => {
    expect(splitFormula('Total =SUM(ABOVE)')).toEqual({ name: 'Total', bodyFrom: 7 })
    expect(splitFormula('=1+2')).toEqual({ name: null, bodyFrom: 1 })
    expect(splitFormula('   = 3')).toEqual({ name: null, bodyFrom: 4 })
    expect(splitFormula('no formula here')).toBeNull()
  })

  it('starts the formula at the first =, so a second one compares', () => {
    expect(tree('Over =1=2')).toBe('(= 1 2)')
    expect(splitFormula('Over =1=2')?.name).toBe('Over')
  })

  it('leaves the escapes of the stored form out of a name', () => {
    expect(splitFormula('Ren\u200Bt =800')?.name).toBe('Rent')
    expect(splitFormula('\u200B =1')?.name).toBe(null)
  })

  it('skips an = inside a link label', () => {
    const text = `${formatOrgLink('a', 'x = y')} =1`
    expect(splitFormula(text)).toEqual({ name: formatOrgLink('a', 'x = y'), bodyFrom: text.length - 1 })
  })
})

describe('parseFormula: precedence', () => {
  it('follows the spreadsheets', () => {
    expect(tree('=1+2*3')).toBe('(+ 1 (* 2 3))')
    expect(tree('=(1+2)*3')).toBe('(* (+ 1 2) 3)')
    expect(tree('=2^3^2')).toBe('(^ (^ 2 3) 2)')
    expect(tree('=-2^2')).toBe('(^ (- 2) 2)')
    expect(tree('=2^-2')).toBe('(^ 2 (- 2))')
    expect(tree('=1-2-3')).toBe('(- (- 1 2) 3)')
    expect(tree('="a"&1+2')).toBe('(& "a" (+ 1 2))')
    expect(tree('=1+2=3&""')).toBe('(= (+ 1 2) (& 3 ""))')
    expect(tree('=50%*2')).toBe('(* (% 50) 2)')
    expect(tree('=-5%')).toBe('(% (- 5))')
    expect(tree('=1<=2')).toBe('(<= 1 2)')
    expect(tree('=1<>2')).toBe('(<> 1 2)')
  })
})

describe('parseFormula: values and names', () => {
  it('reads numbers, text and booleans', () => {
    expect(tree('=1.5E3')).toBe('1500')
    expect(tree('=.5')).toBe('0.5')
    expect(tree('="say ""hi"""')).toBe('"say \\"hi\\""')
    expect(tree('=true')).toBe('TRUE')
    expect(tree('=False')).toBe('FALSE')
  })

  it('reads names in any case, and a word that is none as a name', () => {
    expect(tree('=sum(1,2)')).toBe('(sum 1 2)')
    expect(tree('=Children')).toBe('CHILDREN')
    expect(tree('=Renda')).toBe('?Renda')
    expect(tree('=NOPE(1)')).toBe('(NOPE 1)')
  })

  it('keeps empty arguments', () => {
    expect(tree('=ROUND(2.5,)')).toBe('(ROUND 2.5 _)')
    expect(tree('=IF(,1,2)')).toBe('(IF _ 1 2)')
    expect(tree('=TODAY()')).toBe('(TODAY)')
  })

  it('reads a zero-width space as a space, and as nothing inside a string', () => {
    expect(tree('=\u200B1+\u200B2')).toBe('(+ 1 2)')
    expect(tree('="a*\u200Bb*"&"=\u200Bc"')).toBe('(& "a*b*" "=c")')
  })

  it('reads the decimal mark and the separator by the options', () => {
    expect(tree('=ROUND(1.5,0)')).toBe('(ROUND 1.5 0)')
    expect(tree('=ROUND(1.5;0)')).toBe('(ROUND 1.5 0)')
    expect(tree('=ROUND(1,5;0)', COMMA)).toBe('(ROUND 1.5 0)')
    expect(tree('=ROUND(1.5;0)', COMMA)).toBe('error at 8')
    expect(tree('=SUM(1,2)', COMMA)).toBe('(SUM 1.2)')
  })
})

describe('parseFormula: references', () => {
  it('reads a link, and a field read after it or after a word', () => {
    expect(tree(`=${rent}*12`)).toBe('(* [Rent] 12)')
    expect(tree(`=SUM(${rent}[${amount}])`)).toBe('(SUM (field [Rent] Amount))')
    expect(tree(`=SUM(CHILDREN[${amount}])`)).toBe('(SUM (field CHILDREN Amount))')
    expect(tree(`=[@${amount}]*2`)).toBe('(* (field THIS Amount) 2)')
  })

  it('reads a name typed in a field’s brackets with no link as a field-name (FX4)', () => {
    expect(tree('=[@Price]')).toBe('(field THIS ?Price)')
    expect(tree('=[@Unit price]*2')).toBe('(* (field THIS ?Unit price) 2)')
    expect(tree('=[@  Unit price ]')).toBe('(field THIS ?Unit price)')
    expect(tree(`=SUM(${rent}[Price])`)).toBe('(SUM (field [Rent] ?Price))')
    expect(tree('=SUM(CHILDREN[Total])')).toBe('(SUM (field CHILDREN ?Total))')
    expect(tree('=SUM(ABOVE[Price, net (EUR)])')).toBe('(SUM (field ABOVE ?Price, net (EUR)))')
    expect(tree(`=${rent}[2]`)).toBe('(field [Rent] ?2)')
    expect(tree('=[@sum]', COMMA)).toBe('(field THIS ?sum)')
  })

  it('keeps a field-name where it sits, the brackets included', () => {
    const text = '=1+[@Unit price]'
    const body = parseFormula(text, DOT)?.body
    if (body?.kind !== 'binary') throw new Error('no binary')
    expect(text.slice(body.right.from, body.right.to)).toBe('[@Unit price]')
    const after = `=${rent}[Qty]`
    const field = parseFormula(after, DOT)?.body
    expect(field === null || field === undefined ? '' : after.slice(field.from, field.to)).toBe(`${rent}[Qty]`)
  })

  it('reads a label holding brackets, as org-label escapes it', () => {
    const odd = formatOrgLink('q1', 'Q1 [draft]')
    const parsed = parseFormula(`=${odd}+1`, DOT)
    expect(parsed?.body?.kind).toBe('binary')
    expect(tree(`=${odd}+1`)).toBe('(+ [Q1 [draft]] 1)')
  })

  it('reads a web link as one that names no block', () => {
    expect(tree('=[[https://example.com][site]]')).toBe('<other>')
  })

  it('lists the blocks it links, even when it does not parse', () => {
    expect(parseFormula(`=${rent}+${rent}*${amount}`, DOT)?.links).toEqual(['r1', 'f1'])
    expect(parseFormula(`=${rent}+(`, DOT)?.links).toEqual(['r1'])
  })

  it('keeps each node where it sits in the text', () => {
    const text = `Total = ${rent} * 12`
    const body = parseFormula(text, DOT)?.body
    expect(body?.kind).toBe('binary')
    if (body?.kind !== 'binary') return
    expect(text.slice(body.left.from, body.left.to)).toBe(rent)
    expect(text.slice(body.right.from, body.right.to)).toBe('12')
  })
})

describe('parseFormula: the nodes above (#1576)', () => {
  const price = formatOrgLink('p1', 'Price')

  it('reads PARENT as a word in any case, and a node’s own field after an owner', () => {
    expect(tree('=parent')).toBe('PARENT')
    expect(tree(`=PARENT[@${price}]`)).toBe('(field@ PARENT Price)')
    expect(tree(`=PARENT[${price}]`)).toBe('(field PARENT Price)')
    expect(tree('=Parent[@Unit price]*2')).toBe('(* (field@ PARENT ?Unit price) 2)')
    expect(tree(`=THIS[@${price}]`)).toBe('(field@ THIS Price)')
    expect(tree(`=${rent}[@${price}]`)).toBe('(field@ [Rent] Price)')
  })

  it('reads ANCESTOR(…) as a reference a field may follow', () => {
    expect(tree('=ANCESTOR(2)')).toBe('(ANCESTOR 2)')
    expect(tree('=ancestor(2)')).toBe('(ANCESTOR 2)')
    expect(tree(`=ANCESTOR(${rent})[@${price}]`)).toBe('(field@ (ANCESTOR [Rent]) Price)')
    expect(tree(`=ANCESTOR(1+1)[@${price}]+7`)).toBe('(+ (field@ (ANCESTOR (+ 1 1)) Price) 7)')
    expect(tree('=ANCESTOR()')).toBe('(ANCESTOR)')
    expect(tree('=ANCESTOR')).toBe('?ANCESTOR')
  })

  it('marks `[@` as one node’s own, and keeps every span', () => {
    const text = `=ANCESTOR(2)[@${price}]`
    const body = parseFormula(text, DOT)?.body
    if (body?.kind !== 'field') throw new Error('no field')
    expect(body.own).toBe(true)
    expect(text.slice(body.from, body.to)).toBe(text.slice(1))
    expect(text.slice(body.of.from, body.of.to)).toBe('ANCESTOR(2)')
    const short = parseFormula(`=[@${price}]`, DOT)?.body
    expect(short?.kind === 'field' ? short.own : undefined).toBe(true)
    const plain = parseFormula(`=PARENT[${price}]`, DOT)?.body
    expect(plain?.kind === 'field' ? plain.own : 'no field').toBeUndefined()
  })

  it('stops where no one node is named, or the brackets stay open', () => {
    expect(tree(`=CHILDREN[@${price}]`)).toBe('error at 9')
    expect(tree(`=ABOVE[@${price}]`)).toBe('error at 6')
    expect(tree(`=ANCESTOR(2)[@${price}`)).toBe(`error at ${14 + price.length}`)
    expect(tree(`=[@${price}][@${price}]`)).toBe(`error at ${4 + price.length}`)
  })
})

describe('parseFormula: LET (FX6, D8)', () => {
  it('reads each pair’s name and value, then the calculation', () => {
    expect(tree('=LET(x; 2; x*3)')).toBe('(LET x=2 (* $x 3))')
    expect(tree('=LET(a; 1; b; a+1; a*b)')).toBe('(LET a=1 b=(+ $a 1) (* $a $b))')
    expect(tree('=let(Rows, CHILDREN, sum(rows))')).toBe('(LET Rows=CHILDREN (sum $rows))')
    expect(tree('=1+LET(x; 2; x)')).toBe('(+ 1 (LET x=2 $x))')
    expect(tree('=LET(x_1; "a"; x_1 & x_1)')).toBe('(LET x_1="a" (& $x_1 $x_1))')
    expect(tree('=LET(preço; 2; preço)')).toBe('(LET preço=2 $preço)')
  })

  it('knows a name from the pair after its own on, and no further than its )', () => {
    expect(tree('=LET(a; a; 1)')).toBe('(LET a=?a 1)')
    expect(tree('=LET(a; b; b; 1; a)')).toBe('(LET a=?b b=1 $a)')
    expect(tree('=LET(a; 1; a)+a')).toBe('(+ (LET a=1 $a) ?a)')
    expect(tree('=LET(a; 1; LET(a; 2; a)+a)')).toBe('(LET a=1 (+ (LET a=2 $a) $a))')
    expect(tree('=LET(a; 1; LET(b; 2; a+b)+b)')).toBe('(LET a=1 (+ (LET b=2 (+ $a $b)) ?b))')
    // A name followed by ( is a call, as any word is.
    expect(tree('=LET(f; 1; f(2))')).toBe('(LET f=1 (f 2))')
  })

  it('keeps each node where it sits in the text', () => {
    const text = 'Open =1+LET(r; CHILDREN; r)'
    const body = parseFormula(text, DOT)?.body
    if (body?.kind !== 'binary' || body.right.kind !== 'let') throw new Error('no LET')
    expect(text.slice(body.right.from, body.right.to)).toBe('LET(r; CHILDREN; r)')
    expect(text.slice(body.right.body.from, body.right.body.to)).toBe('r')
    expect(body.right.names).toEqual(['r'])
  })

  it('stops at a name that is a function, a word or a boolean, that starts with no letter, holds a point, or is bound twice in its LET', () => {
    expect(tree('=LET(sum; 1; 2)')).toBe('error at 5')
    expect(tree('=LET(Filter; 1; 2)')).toBe('error at 5')
    expect(tree('=LET(let; 1; 2)')).toBe('error at 5')
    expect(tree('=LET(ancestor; 1; 2)')).toBe('error at 5')
    expect(tree('=LET(children; 1; 2)')).toBe('error at 5')
    expect(tree('=LET(this; 1; 2)')).toBe('error at 5')
    expect(tree('=LET(true; 1; 2)')).toBe('error at 5')
    expect(tree('=LET(_a; 1; 2)')).toBe('error at 5')
    expect(tree('=LET(a.b; 1; 2)')).toBe('error at 5')
    expect(tree('=LET(a; 1; A; 2; a)')).toBe('error at 11')
  })

  it('stops with no pair, a pair with no value, or no calculation', () => {
    expect(tree('=LET()')).toBe('error at 5')
    expect(tree('=LET(1)')).toBe('error at 5')
    expect(tree('=LET(a)')).toBe('error at 5')
    expect(tree('=LET(1; 2; 3)')).toBe('error at 5')
    expect(tree('=LET(a; ; 3)')).toBe('error at 8')
    expect(tree('=LET(a; 1)')).toBe('error at 9')
    expect(tree('=LET(a; 1; b; 2)')).toBe('error at 15')
    expect(tree('=LET(a; 1; a')).toBe('error at 12')
  })
})

describe('parseFormula: a property after a call or a name (FX6, D7)', () => {
  it('reads a property of what a name LET binds stands for, and one node’s own after [@', () => {
    expect(tree(`=LET(r; CHILDREN; SUM(r[${amount}]))`)).toBe('(LET r=CHILDREN (SUM (field $r Amount)))')
    expect(tree(`=LET(r; ${rent}; r[@${amount}])`)).toBe('(LET r=[Rent] (field@ $r Amount))')
    expect(tree('=LET(r; CHILDREN; r[Unit price])')).toBe('(LET r=CHILDREN (field $r ?Unit price))')
    expect(tree(`=LET(r; CHILDREN; FILTER(r; r[${amount}] > 3))`)).toBe('(LET r=CHILDREN (FILTER $r (> (field $r Amount) 3)))')
  })

  it('reads a property of what any call gives', () => {
    expect(tree(`=FILTER(CHILDREN; CHILDREN>1)[${amount}]`)).toBe('(field (FILTER CHILDREN (> CHILDREN 1)) Amount)')
    expect(tree(`=SUM(SORT(${rent})[${amount}])`)).toBe('(SUM (field (SORT [Rent]) Amount))')
    expect(tree(`=SUM(1)[@${amount}]`)).toBe('(field@ (SUM 1) Amount)')
    expect(tree('=NOPE(1)[Total]')).toBe('(field (NOPE 1) ?Total)')
    const text = `=1+SORT(CHILDREN)[${amount}]`
    const body = parseFormula(text, DOT)?.body
    if (body?.kind !== 'binary' || body.right.kind !== 'field') throw new Error('no field')
    expect(text.slice(body.right.from, body.right.to)).toBe(`SORT(CHILDREN)[${amount}]`)
    expect(text.slice(body.right.of.from, body.right.of.to)).toBe('SORT(CHILDREN)')
  })

  it('still says a word no LET binds names no link before a [ (#1563), and stops at brackets after LET, a group or a value', () => {
    expect(parseFormula('=LET(r; 1; invoice[Total])', DOT)?.error).toEqual({ at: 18, unlinked: 'invoice' })
    expect(parseFormula('=LET(r; 1; r)+r[Total]', DOT)?.error).toEqual({ at: 15, unlinked: 'r' })
    expect(tree(`=LET(r; CHILDREN; r)[${amount}]`)).toBe('error at 20')
    expect(tree(`=(CHILDREN)[${amount}]`)).toBe('error at 11')
    expect(tree(`=2[${amount}]`)).toBe('error at 2')
  })
})

describe('parseFormula: the graph and tree words (FX6, D9 to D11)', () => {
  const hours = formatOrgLink('h1', 'Hours')

  it('reads SIBLINGS and ANCESTORS as words in any case, a property after one read across it', () => {
    expect(tree('=siblings')).toBe('SIBLINGS')
    expect(tree('=COUNT(Ancestors)')).toBe('(COUNT ANCESTORS)')
    expect(tree(`=SUM(SIBLINGS[${hours}])`)).toBe('(SUM (field SIBLINGS Hours))')
    expect(tree('=ANCESTORS[Unit price]')).toBe('(field ANCESTORS ?Unit price)')
    // Each names a list, never one node: no `[@`, as after CHILDREN and ABOVE.
    expect(tree(`=SIBLINGS[@${hours}]`)).toBe('error at 9')
    expect(tree(`=ANCESTORS[@${hours}]`)).toBe('error at 10')
    // LET binds neither.
    expect(tree('=LET(siblings; 1; siblings)')).toBe('error at 5')
    expect(tree('=LET(Ancestors; 1; 2)')).toBe('error at 5')
  })

  it('reads a property named alone where REFS takes one, and a name typed there as a field-name', () => {
    expect(tree(`=REFS(THIS; [${hours}])`)).toBe('(REFS THIS (property Hours))')
    expect(tree(`=COUNT(refs(${rent};[${hours}]))`)).toBe('(COUNT (refs [Rent] (property Hours)))')
    expect(tree('=REFS(PARENT; [Attendees])')).toBe('(REFS PARENT (field THIS ?Attendees))')
    expect(tree(`=REFS(ANCESTOR(2); [${hours}])[${amount}]`)).toBe('(field (REFS (ANCESTOR 2) (property Hours)) Amount)')
    const text = `=REFS(THIS; [${hours}])`
    const body = parseFormula(text, DOT)?.body
    const named = body?.kind === 'call' ? body.args[1] : undefined
    if (named?.kind !== 'field-ref') throw new Error('no property')
    expect(named.field).toEqual({ id: 'h1', label: 'Hours' })
    expect(text.slice(named.from, named.to)).toBe(`[${hours}]`)
    expect(parseFormula(text, DOT)?.links).toEqual(['h1'])
  })

  it('keeps a bare [ the error it is anywhere but where a property’s name is taken', () => {
    expect(tree(`=[${hours}]`)).toBe('error at 1')
    expect(tree(`=SUM([${hours}])`)).toBe('error at 5')
    expect(tree(`=REFS([${hours}])`)).toBe('error at 6')
    expect(tree(`=LINKS(THIS; [${hours}])`)).toBe('error at 13')
    expect(tree(`=REFS(THIS; [${hours}]; [${hours}])`)).toBe(`error at ${16 + hours.length}`)
    expect(tree(`=NOPE(THIS; [${hours}])`)).toBe('error at 12')
    // The brackets hold a link or a name, and close; nothing follows them but the separator or the `)`.
    expect(tree('=REFS(THIS; [])')).toBe('error at 13')
    expect(tree(`=REFS(THIS; [${hours})`)).toBe(`error at ${13 + hours.length}`)
    expect(tree(`=REFS(THIS; [${hours}]+1)`)).toBe(`error at ${14 + hours.length}`)
    expect(tree(`=REFS(THIS; [@${hours}])`)).toBe('(REFS THIS (field THIS Hours))')
  })

  it('reads the four graph functions as calls, their node any expression', () => {
    expect(tree(`=LINKS(${rent})`)).toBe('(LINKS [Rent])')
    expect(tree('=places(this)')).toBe('(places THIS)')
    expect(tree('=DESCENDANTS(ANCESTOR(2))')).toBe('(DESCENDANTS (ANCESTOR 2))')
    expect(tree('=LET(n; PARENT; COUNT(REFS(n)))')).toBe('(LET n=PARENT (COUNT (REFS $n)))')
  })
})

describe('parseFormula: what does not parse', () => {
  it('says where it stops', () => {
    expect(tree('=')).toBe('error at 1')
    expect(tree('Name =')).toBe('error at 6')
    expect(tree('=1+')).toBe('error at 3')
    expect(tree('=(1')).toBe('error at 3')
    expect(tree('=1 2')).toBe('error at 3')
    expect(tree('="open')).toBe('error at 1')
    expect(tree('=SUM(1;2')).toBe('error at 8')
    expect(tree('=1#')).toBe('error at 2')
    // Brackets after a link hold a link or a name (FX4): left empty or open, they stop.
    expect(tree(`=${rent}[]`)).toBe(`error at ${rent.length + 2}`)
    expect(tree(`=${rent}[ ]`)).toBe(`error at ${rent.length + 2}`)
    expect(tree(`=[@Price`)).toBe('error at 8')
    expect(tree(`=[@]`)).toBe('error at 3')
  })
})
