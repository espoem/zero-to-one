export function stridedOffset(
  indices: readonly number[],
  strides: readonly number[],
  shape?: readonly number[],
): number {
  if (indices.length !== strides.length) {
    throw new RangeError('indices and strides must have equal rank');
  }
  if (shape !== undefined && shape.length !== indices.length) {
    throw new RangeError('shape and indices must have equal rank');
  }
  let offset = 0;
  for (let axis = 0; axis < indices.length; axis += 1) {
    const idx = indices[axis]!;
    const stride = strides[axis]!;
    if (shape !== undefined) {
      const extent = shape[axis]!;
      if (!Number.isInteger(idx) || idx < 0 || idx >= extent) {
        throw new RangeError(`index ${idx} out of bounds for axis ${axis} of size ${extent}`);
      }
    }
    offset += idx * stride;
  }
  return offset;
}

export function broadcastStrides(
  sourceShape: readonly number[],
  sourceStrides: readonly number[],
  targetShape: readonly number[],
): number[] {
  if (sourceShape.length !== sourceStrides.length) {
    throw new RangeError('sourceShape and sourceStrides must have equal rank');
  }
  if (sourceShape.length > targetShape.length) {
    throw new RangeError('cannot broadcast higher-rank source to lower-rank target');
  }
  const rankDiff = targetShape.length - sourceShape.length;
  const result = new Array<number>(targetShape.length).fill(0);
  for (let axis = 0; axis < targetShape.length; axis += 1) {
    const targetDim = targetShape[axis]!;
    if (axis < rankDiff) {
      result[axis] = 0;
      continue;
    }
    const srcIdx = axis - rankDiff;
    const srcDim = sourceShape[srcIdx]!;
    if (srcDim === targetDim) {
      result[axis] = sourceStrides[srcIdx]!;
    } else if (srcDim === 1) {
      result[axis] = 0;
    } else {
      throw new RangeError(
        `incompatible broadcast dimensions ${srcDim} and ${targetDim} at target axis ${axis}`,
      );
    }
  }
  return result;
}
