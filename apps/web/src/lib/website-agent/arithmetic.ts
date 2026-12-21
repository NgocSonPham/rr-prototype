import { unaccent } from "./text"

const OPERATORS: Record<string, string> = {
  plus: "+", cong: "+", minus: "-", tru: "-", times: "*", nhan: "*",
  "divided by": "/", "chia cho": "/", chia: "/", "−": "-", "×": "*", "÷": "/",
}
const OPERAND = /^(?:\d+(?:[.,]\d+)?|[()+\-*/])/
const DECIMAL = /^[+-]?\d+(?:\.\d+)?$/
const MAX_EXPRESSION_LENGTH = 80
const ZERO = BigInt(0)
const TEN = BigInt(10)
const MAX_VALUE = BigInt(Number.MAX_SAFE_INTEGER)

type Rational = { numerator: bigint; denominator: bigint }
type Calculation = { expression: string; value: Rational }
const INVALID: Rational = { numerator: ZERO, denominator: ZERO }

function parseDecimal(token: string): Rational {
  if (!DECIMAL.test(token)) return INVALID
  const [whole, fraction = ""] = token.split(".")
  return { numerator: BigInt(whole + fraction), denominator: TEN ** BigInt(fraction.length) }
}

function inBounds({ numerator, denominator }: Rational): boolean {
  const limit = MAX_VALUE * (denominator < ZERO ? -denominator : denominator)
  return denominator !== ZERO && numerator >= -limit && numerator <= limit
}

function combine(left: Rational, operator: string, right: Rational): Rational {
  if (left.denominator === ZERO || right.denominator === ZERO) return INVALID
  if (operator === "*") {
    return { numerator: left.numerator * right.numerator, denominator: left.denominator * right.denominator }
  }
  if (operator === "/") {
    return { numerator: left.numerator * right.denominator, denominator: left.denominator * right.numerator }
  }
  const rightTerm = left.denominator * right.numerator
  return {
    numerator: left.numerator * right.denominator + (operator === "+" ? rightTerm : -rightTerm),
    denominator: left.denominator * right.denominator,
  }
}

const normalizeOperators = (text: string) => text.replace(
  /\b(?:divided by|chia cho|plus|minus|times|cong|tru|nhan|chia)\b|[−×÷]/g, (operator) => OPERATORS[operator],
)

/** Parse only bounded arithmetic. No JavaScript evaluation or external data. */
function calculate(text: string): Calculation | null {
  if (text.length > MAX_EXPRESSION_LENGTH) return null
  const tokens: string[] = []
  let rest = text.trim()
  while (rest) {
    const match = OPERAND.exec(rest)
    if (!match) return null
    const token = match[0].replace(",", ".")
    if (DECIMAL.test(token) && !inBounds(parseDecimal(token))) return null
    tokens.push(token)
    rest = rest.slice(match[0].length).trimStart()
  }

  let index = 0
  let operations = 0
  const operand = (): Rational => {
    const token = tokens[index++]
    if (token === "+") return operand()
    if (token === "-") {
      const { numerator, denominator } = operand()
      return { numerator: -numerator, denominator }
    }
    if (token === "(") {
      const inner = sum()
      return tokens[index++] === ")" ? inner : INVALID
    }
    return parseDecimal(token ?? "")
  }
  const product = (): Rational => {
    let value = operand()
    while (tokens[index] === "*" || tokens[index] === "/") {
      const operator = tokens[index++]
      const right = operand()
      operations += 1
      value = combine(value, operator, right)
    }
    return value
  }
  const sum = (): Rational => {
    let value = product()
    while (tokens[index] === "+" || tokens[index] === "-") {
      const operator = tokens[index++]
      const right = product()
      operations += 1
      value = combine(value, operator, right)
    }
    return value
  }
  const value = sum()
  return operations > 0 && index === tokens.length && inBounds(value)
    ? { expression: tokens.join(""), value } : null
}

/** Accept a standalone expression or an English/Vietnamese calculation request around it. */
export function arithmeticQuestion(text: string): Calculation | null {
  if (text.length > 120) return null
  const expression = unaccent(text.trim()).replaceAll("’", "'")
    .replace(/^(?:what (?:is|s)|what's|how much is|calculate|work out|tinh|cho minh hoi)\s+/, "")
    .replace(/[?!.]+$/, "").trimEnd()
    .replace(/\s*(?:=|equals?(?: what)?|(?:bang|la)(?: (?:may|bao nhieu))?)$/, "")
  return calculate(normalizeOperators(expression))
}

/** Check the author's arithmetic and any equation they chose to show. */
export function checkedArithmetic(question: string, reply: string): boolean {
  const expected = arithmeticQuestion(question)
  if (expected === null) return false
  const expression = unaccent(reply).replaceAll("’", "'")
    .replace(/\*\*(?=[+-]?\d)|(?<=\d)\*\*/g, "")
    .replace(/\s*[.!?]?\s*[\p{Extended_Pictographic}️]?$/u, "")
    .replace(/\s+(?:nhe|nha|a|do)$/, "")
    .replace(/^(?:da,?\s+)?(?:(?:the (?:answer|result) is|it is|it's|that is|that's|ket qua (?:la|bang)|dap an la|bang)\s+)?/, "")
    .replace(/\b(?:bang|equals?)\b/g, "=")
  const [first, second, extra] = normalizeOperators(expression).split("=").map((part) => part.trim())
  if (extra !== undefined || (second !== undefined && calculate(first)?.expression !== expected.expression)) return false
  const result = (second ?? first).replaceAll(",", ".")
  if (result.length > MAX_EXPRESSION_LENGTH) return false
  const [numerator, denominator, extraTerm] = result.split("/").map((part) => part.trim())
  if (extraTerm !== undefined) return false
  const actual = denominator === undefined ? parseDecimal(numerator)
    : combine(parseDecimal(numerator), "/", parseDecimal(denominator))
  return inBounds(actual) && actual.numerator * expected.value.denominator === expected.value.numerator * actual.denominator
}
