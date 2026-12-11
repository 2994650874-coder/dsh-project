export function turnRanges(numbers) {
  const groups = []
  for (const number of numbers) {
    const previous = groups.at(-1)
    if (previous && number === previous.last + 1) previous.last = number
    else groups.push({ first: number, last: number })
  }
  return groups.map(({ first, last }) => first === last ? String(first) : first + '–' + last).join('、')
}

export function batchTurnLabel(batch) {
  if (batch.turnNumbers?.length) return (batch.prefix ? '继承回合 ' : '回合 ') + turnRanges(batch.turnNumbers)
  if (batch.prefix) return '继承批次'
  const range = batch.firstTurn === batch.lastTurn ? batch.firstTurn : batch.firstTurn + '–' + batch.lastTurn
  return '已整理回合 ' + range
}
