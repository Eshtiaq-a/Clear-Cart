const SYNONYMS: Record<string, readonly string[]> = {
  rice: ["chal", "chaal", "chawal", "bhat"],
  chal: ["rice", "chaal", "chawal"],
  chaal: ["rice", "chal"],
  egg: ["eggs", "dim", "deem", "anda"],
  eggs: ["egg", "dim"],
  dim: ["egg", "eggs", "deem"],
  milk: ["dudh", "doodh"],
  dudh: ["milk", "doodh"],
  doodh: ["milk", "dudh"],
  biscuit: ["biscut", "biskut", "cookie", "cookies"],
  biscut: ["biscuit", "cookie", "cookies"],
  biskut: ["biscuit", "cookie"],
  cookie: ["cookies", "biscuit", "biscut"],
  cookies: ["cookie", "biscuit", "biscut"],
  onion: ["peyaj", "piaj", "pyaj"],
  peyaj: ["onion", "piaj"],
  flour: ["atta", "aata", "maida"],
  atta: ["flour", "aata"],
  chicken: ["murgi", "murgir"],
  murgi: ["chicken"],
  oil: ["tel"],
  tel: ["oil"],
};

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

export function textMatchesQuery(query: string, haystack: string): boolean {
  const tokens = query.toLowerCase().split(/\s+/).filter((token) => token.length > 0);
  if (tokens.length === 0) return true;
  const hay = haystack.toLowerCase();
  const words = hay.split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 1);
  return tokens.every((token) => variants(token).some((variant) => {
    if (hay.includes(variant)) return true;
    const allowance = variant.length >= 5 ? 1 : 0;
    if (allowance === 0) return false;
    return words.some((word) => editDistance(variant, word) <= allowance);
  }));
}
