import { expect, it } from 'vitest'
import { changeText, chartPoints, formatAmount } from './statistics'

it('高精度数值不转浮点，保留零和负值', () => {
  expect(formatAmount('9007199254740993.1234')).toBe('9,007,199,254,740,993.1234')
  expect(formatAmount('-1234.05')).toBe('-1,234.05')
  expect(formatAmount(0)).toBe('0')
  expect(formatAmount(null)).toBe('—')
})
it('同比环比区分零基期、缺期、持平和缺值', () => {
  const previous = { period: '2025-12', amount: '12' }
  expect(changeText()).toBe('无基期')
  expect(changeText({ ...previous, amount: null })).toBe('无基期')
  expect(changeText({ ...previous, amount: '0' })).toBe('基期为零')
  expect(changeText(previous)).toBe('—')
  expect(changeText({ ...previous, percent: '0' })).toBe('0%')
  expect(changeText({ ...previous, percent: '-1.2' })).toBe('-1.2%')
  expect(changeText({ ...previous, percent: '3' })).toBe('+3%')
})
it('趋势按时间正序，保留原分组键，排除缺失日期，空金额不转零', () => {
  const groups = [
    { key: 'later', count: 5, value: '2026-02', amount: '-2.25' },
    { key: 'early', count: 2, value: '2026-01' },
    { key: 'n', count: 4, value: null },
  ]
  const points = chartPoints(groups, false, true, (g) => g.key)
  expect(points.map((p) => p.value)).toEqual([null, -2.25])
  expect(points[0].group).toBe(groups[1])
  expect(chartPoints(groups, true, false, (g) => g.key).map((p) => p.value)).toEqual([5, 2, 4])
})
