// Подгонка длительностей кадров под общую цель. Шаг — 0,1 с; сумма строго равна цели.

export function fitDurations(durations, targetSec, mode = 'proportional') {
  const count = Array.isArray(durations) ? durations.length : 0
  if (!count) return []
  const target = Number(targetSec)
  if (!Number.isFinite(target) || target <= 0) throw new Error('цель должна быть числом больше нуля')
  const totalUnits = Math.max(count, Math.round(target * 10))
  const minUnits = Math.max(1, Math.min(3, Math.floor(totalUnits / count)))

  const weights = mode === 'evenly'
    ? durations.map(() => 1)
    : durations.map((value) => (Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : 0))
  let sumWeights = weights.reduce((sum, w) => sum + w, 0)
  if (sumWeights <= 0) {
    weights.fill(1)
    sumWeights = count
  }

  const raw = weights.map((w) => (totalUnits * w) / sumWeights)
  const units = raw.map((value) => Math.max(minUnits, Math.floor(value)))
  const frac = raw.map((value) => value - Math.floor(value))
  let sum = units.reduce((acc, value) => acc + value, 0)

  if (sum < totalUnits) {
    const order = units.map((_, i) => i).sort((a, b) => frac[b] - frac[a] || b - a)
    for (let k = 0; sum < totalUnits; k += 1) {
      units[order[k % count]] += 1
      sum += 1
    }
  } else if (sum > totalUnits) {
    const order = units.map((_, i) => i).sort((a, b) => frac[a] - frac[b] || units[b] - units[a])
    let k = 0
    while (sum > totalUnits && k < count * count + count) {
      const i = order[k % count]
      if (units[i] > minUnits) {
        units[i] -= 1
        sum -= 1
      }
      k += 1
    }
  }
  return units.map((value) => Math.round(value) / 10)
}
