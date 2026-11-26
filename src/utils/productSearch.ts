import MiniSearch from 'minisearch'
import type { CatalogProduct } from '../types'

export type ProductComparator = (a: CatalogProduct, b: CatalogProduct) => number

const alphabetical: ProductComparator = (a, b) => a.name.localeCompare(b.name)
const normalize = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/\s+/g, ' ')
const tokenize = (value: string) => normalize(value).split(' ').filter(Boolean)

function isSubsequence(needle: string, haystack: string): boolean {
  let index = 0
  for (const char of haystack) {
    if (char === needle[index]) index++
    if (index === needle.length) return true
  }
  return false
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i++) {
    const current = [i, ...new Array(b.length).fill(0)]
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      )
    }
    previous = current
  }
  return previous[b.length]
}

// Build once per catalog change, then reuse for every query and search box.
export function createProductSearch(products: readonly CatalogProduct[]) {
  const index = new MiniSearch<CatalogProduct>({
    fields: ['name', 'category', 'nameParts', 'categoryParts'],
    extractField: (product, field) => {
      if (field === 'nameParts') return product.name
      if (field === 'categoryParts') return product.category
      return product[field as keyof CatalogProduct]
    },
    processTerm: (term, field) => {
      const word = normalize(term)
      // Prefixes of these suffixes match anywhere inside a word: "ken" in "chicken".
      if (field === 'nameParts' || field === 'categoryParts') {
        return Array.from({ length: word.length - 1 }, (_, i) => word.slice(i + 1))
      }
      return word
    },
    searchOptions: {
      combineWith: 'AND',
      boost: { name: 3, category: 1, nameParts: 0.5, categoryParts: 0.15 },
      prefix: true,
      fuzzy: term => term.length >= 4 ? 0.2 : false,
      maxFuzzy: 1
    }
  })
  index.addAll(products)
  const byId = new Map(products.map(product => [product.id, product]))

  // Fuzzy search only stretches edit distance so far. When it finds nothing,
  // allow each query word to match a product word as a subsequence ("chn" in
  // "chicken") or a one-edit typo ("mlk" to "milk").
  function tolerantMatches(query: string, compare: ProductComparator): CatalogProduct[] {
    const queryTokens = tokenize(query)
    if (!queryTokens.length) return [...products].sort(compare)
    const scored: Array<{ product: CatalogProduct; score: number }> = []
    for (const product of products) {
      const haystacks = [...tokenize(product.name), ...tokenize(product.category)]
      let score = 0
      let matched = true
      for (const token of queryTokens) {
        if (token.length < 2) { matched = false; break }
        let best = Infinity
        for (const haystack of haystacks) {
          if (isSubsequence(token, haystack)) best = Math.min(best, haystack.length - token.length)
          if (token.length >= 3) {
            const distance = levenshtein(token, haystack)
            if (distance <= 1) best = Math.min(best, distance + 1)
          }
        }
        if (!Number.isFinite(best)) { matched = false; break }
        score += best
      }
      if (matched) scored.push({ product, score })
    }
    return scored
      .sort((a, b) => a.score - b.score || compare(a.product, b.product))
      .map(entry => entry.product)
  }

  return (query: string, compare: ProductComparator = alphabetical): CatalogProduct[] => {
    const q = normalize(query)
    if (!q) return [...products].sort(compare)

    const results = index.search(q)
      .map(result => ({ product: byId.get(result.id)!, score: result.score }))
      .sort((a, b) =>
        Number(normalize(b.product.name) === q) - Number(normalize(a.product.name) === q) ||
        b.score - a.score || compare(a.product, b.product)
      )
      .map(result => result.product)

    return results.length ? results : tolerantMatches(q, compare)
  }
}
