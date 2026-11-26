import type { CatalogProduct } from '../types'

const normalize = (value: string): string =>
  value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ')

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

// Rank catalog names by how close they are to a spoken phrase. Used when the
// normal search returns nothing, so voice mode can offer "did you mean" picks.
// Each spoken word is compared against each word of the product name and
// category, so short mis-heard words like "bed" still match "bread".
export function closestProducts(products: readonly CatalogProduct[], query: string, limit = 5): CatalogProduct[] {
  const spoken = normalize(query)
  if (!spoken) return []
  const spokenTokens = spoken.split(' ')
  return products
    .map(product => {
      const name = normalize(product.name)
      const category = normalize(product.category)
      const productTokens = [...name.split(' '), ...category.split(' ')].filter(Boolean)

      let distance = Math.min(levenshtein(spoken, name), levenshtein(spoken, category))
      let contains = spokenTokens.some(token => name.includes(token) || category.includes(token))
      let prefix = spokenTokens.some(token => name.startsWith(token) || category.startsWith(token))

      for (const spokenToken of spokenTokens) {
        for (const productToken of productTokens) {
          distance = Math.min(distance, levenshtein(spokenToken, productToken))
          if (productToken.includes(spokenToken) || spokenToken.includes(productToken)) contains = true
          if (productToken.startsWith(spokenToken)) prefix = true
        }
      }

      const score = prefix ? distance - 2 : contains ? distance - 1 : distance
      return { product, score }
    })
    .sort((a, b) => a.score - b.score || a.product.name.localeCompare(b.product.name))
    .slice(0, limit)
    .map(entry => entry.product)
}
