/**
 * Helpers for reading the CEPII BACI trade file, shared by the builders that
 * read it (the energy model, the food and fertiliser table).
 */

export function baciCountryIso(code, iso) {
  return code === '490' ? 'TWN' : iso;
}

export function screenBaciQuantities(rows) {
  const declared = rows.filter(
    ({ tonnes }) => Number.isFinite(tonnes) && tonnes > 0,
  );
  const medians = new Map();
  for (const [code, group] of Map.groupBy(declared, ({ code }) => code)) {
    const samples = group.map(({ value, tonnes }) => ({
      price: value / tonnes,
      tonnes,
    }));
    samples.sort((a, b) => a.price - b.price);
    const half = samples.reduce((sum, { tonnes }) => sum + tonnes, 0) / 2;
    let cumulative = 0;
    for (const { price, tonnes } of samples) {
      cumulative += tonnes;
      if (cumulative < half) continue;
      medians.set(code, price);
      break;
    }
  }

  return rows.map((row) => {
    const median = medians.get(row.code);
    if (!(median > 0))
      throw new Error('No positive BACI median price for HS ' + row.code);
    if (!Number.isFinite(row.tonnes)) {
      return {
        ...row,
        tonnes: row.value / median,
        declaredTonnes: null,
        quantityEstimated: true,
      };
    }
    if (row.tonnes > 0 && row.value / row.tonnes < median / 3) {
      return {
        ...row,
        tonnes: row.value / median,
        declaredTonnes: row.tonnes,
        quantityReestimated: true,
      };
    }
    return row;
  });
}
