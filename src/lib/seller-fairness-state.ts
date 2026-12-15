/**
 * Price-fairness cards are keyed by a generation. A response from an older
 * set of inputs must not replace a newer one (or a cleared card).
 */
export type FairnessView<T> = {
  generation: number;
  result: T | null;
};

export function beginFairnessRequest<T>(state: FairnessView<T>): FairnessView<T> {
  return { generation: state.generation + 1, result: null };
}

export function applyFairnessResult<T>(
  state: FairnessView<T>,
  requestGeneration: number,
  result: T,
): FairnessView<T> {
  if (requestGeneration !== state.generation) return state;
  return { generation: state.generation, result };
}
