const SYNONYM_GROUPS: ReadonlyArray<readonly string[]> = [
  ["rice", "chal", "chaal", "chawal", "bhat", "চাল", "ভাত", "মিনিকেট", "নাজিরশাইল"],
  ["egg", "eggs", "dim", "deem", "anda", "ডিম"],
  ["milk", "dudh", "doodh", "দুধ", "dairy"],
  ["yogurt", "yoghurt", "doi", "dahi", "curd", "দই"],
  ["bread", "ruti", "pauruti", "loaf", "bakery", "রুটি", "পাউরুটি", "বেকারি"],
  ["biscuit", "biscut", "biskut", "cookie", "cookies", "বিস্কুট", "কুকিজ"],
  ["onion", "peyaj", "piaj", "pyaj", "পেঁয়াজ", "পেয়াজ"],
  ["flour", "atta", "aata", "maida", "আটা", "ময়দা"],
  ["chicken", "murgi", "murgir", "poultry", "মুরগি"],
  ["fish", "mach", "maach", "hilsa", "ilish", "মাছ", "ইলিশ"],
  ["meat", "beef", "mutton", "gosht", "mangsho", "মাংস", "গরু"],
  ["oil", "tel", "soybean", "mustard", "তেল", "সয়াবিন", "সরিষা"],
  ["fruit", "fruits", "fol", "strawberry", "strawberries", "mango", "apple", "banana", "ফল", "আম", "কলা"],
  ["vegetable", "vegetables", "shobji", "sobji", "potato", "alu", "সবজি", "আলু"],
  ["tea", "cha", "chaa", "চা"],
  ["coffee", "kofi", "কফি"],
  ["sugar", "chini", "চিনি"],
  ["lentil", "dal", "daal", "ডাল", "মসুর"],
  ["breakfast", "nasta", "morning", "নাস্তা", "সকাল", "সকালের", "yogurt", "bread", "milk", "egg", "coffee", "tea"],
  ["dinner", "lunch", "meal", "খাবার", "দুপুরের", "রাতের", "rice", "chicken", "fish", "lentil", "oil", "vegetable"],
  ["shoe", "shoes", "sneaker", "sneakers", "juta", "জুতা"],
  ["shirt", "tshirt", "t-shirt", "clothing", "fashion", "jama", "পোশাক", "জামা", "টি-শার্ট"],
  ["phone", "smartphone", "mobile", "ফোন", "মোবাইল"],
  ["laptop", "notebook", "computer", "ল্যাপটপ", "কম্পিউটার"],
  ["book", "books", "boi", "বই"],
];

const SYNONYMS: Record<string, string[]> = {};
for (const group of SYNONYM_GROUPS) {
  for (const raw of group) {
    const key = raw.toLowerCase();
    const bucket = SYNONYMS[key] ?? [];
    for (const peer of group) {
      const normalized = peer.toLowerCase();
      if (normalized !== key && !bucket.includes(normalized)) {
        bucket.push(normalized);
      }
    }
    SYNONYMS[key] = bucket;
  }
}

function editDistance(left: string, right: string): number {
  if (Math.abs(left.length - right.length) > 2) return 3;
  const rows = left.length + 1;
  const cols = right.length + 1;
  const matrix: number[] = new Array(cols);
  for (let col = 0; col < cols; col += 1) matrix[col] = col;
  for (let row = 1; row < rows; row += 1) {
    let previous = matrix[0] ?? 0;
    matrix[0] = row;
    for (let col = 1; col < cols; col += 1) {
      const current = matrix[col] ?? 0;
      const cost = left[row - 1] === right[col - 1] ? 0 : 1;
      matrix[col] = Math.min(
        (matrix[col] ?? 0) + 1,
        (matrix[col - 1] ?? 0) + 1,
        previous + cost,
      );
      previous = current;
    }
  }
  return matrix[cols - 1] ?? 3;
}

function variants(token: string): string[] {
  const folded = token.toLowerCase();
  return [folded, ...(SYNONYMS[folded] ?? [])];
}

function charTrigrams(text: string): Set<string> {
  const clean = `  ${text.toLowerCase().replace(/\s+/g, " ").trim()}  `;
  const grams = new Set<string>();
  for (let i = 0; i <= clean.length - 3; i += 1) {
    grams.add(clean.slice(i, i + 3));
  }
  return grams;
}

function trigramCosine(a: string, b: string): number {
  if (!a || !b) return 0;
  const setA = charTrigrams(a);
  const setB = charTrigrams(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const gram of setA) {
    if (setB.has(gram)) intersection += 1;
  }
  return intersection / Math.sqrt(setA.size * setB.size);
}

const STOP_WORDS = new Set([
  "for",
  "under",
  "below",
  "less",
  "than",
  "cheap",
  "best",
  "good",
  "deal",
  "deals",
  "with",
  "and",
  "the",
  "bdt",
  "taka",
]);

function tokenizeQuery(query: string): string[] {
  const raw = query
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}-]+/u)
    .filter((token) => token.length > 0 && !/^\d+$/.test(token));
  const meaningful = raw.filter((token) => !STOP_WORDS.has(token));
  return meaningful.length > 0 ? meaningful : raw;
}

/**
 * Hybrid lexical + Bangla/Banglish synonym + character 3-gram semantic score in [0, 1].
 * Returns 0 when no token or semantic signal matches.
 */
export function scoreSearchMatch(query: string, haystack: string): number {
  const trimmed = query.trim();
  if (!trimmed) return 1;

  const tokens = tokenizeQuery(trimmed);
  if (tokens.length === 0) return 1;

  const hay = haystack.toLowerCase();
  const words = hay.split(/[^\p{L}\p{M}\p{N}-]+/u).filter((word) => word.length > 1);

  let matchedTokens = 0;
  let exactOrDirectHits = 0;

  for (const token of tokens) {
    const tokenVariants = variants(token);
    let bestForToken = 0;
    for (let i = 0; i < tokenVariants.length; i += 1) {
      const variant = tokenVariants[i]!;
      if (hay.includes(variant)) {
        bestForToken = Math.max(bestForToken, i === 0 ? 1 : 0.9);
        if (i === 0) exactOrDirectHits += 1;
        break;
      }
      const allowance = variant.length >= 5 ? 1 : 0;
      if (allowance > 0 && words.some((word) => editDistance(variant, word) <= allowance)) {
        bestForToken = Math.max(bestForToken, 0.72);
      }
    }
    matchedTokens += bestForToken;
  }

  // Require all query tokens to match for strict single/dual keyword queries,
  // or >=50% token coverage on natural-language multi-word queries (3+ words).
  const coverage = matchedTokens / tokens.length;
  const minCoverage = tokens.length >= 3 ? 0.45 : 0.7;
  if (coverage < minCoverage) {
    return 0;
  }

  const ngramSim = trigramCosine(trimmed, hay.slice(0, 220));
  const directBonus = exactOrDirectHits / tokens.length;
  return Math.min(1, coverage * 0.82 + directBonus * 0.1 + ngramSim * 0.08);
}

export function textMatchesQuery(query: string, haystack: string): boolean {
  const tokens = query.toLowerCase().split(/\s+/).filter((token) => token.length > 0);
  if (tokens.length === 0) return true;
  const hay = haystack.toLowerCase();
  const words = hay.split(/[^\p{L}\p{M}\p{N}]+/u).filter((word) => word.length > 1);
  const allMatch = tokens.every((token) =>
    variants(token).some((variant) => {
      if (hay.includes(variant)) return true;
      const allowance = variant.length >= 5 ? 1 : 0;
      if (allowance === 0) return false;
      return words.some((word) => editDistance(variant, word) <= allowance);
    }),
  );
  if (allMatch) return true;
  // Also allow natural-language multi-token intent queries (e.g. "cheap breakfast food")
  if (tokens.length >= 3) {
    return scoreSearchMatch(query, haystack) >= 0.5;
  }
  return false;
}
