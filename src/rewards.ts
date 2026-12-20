// The score strip and the completion ring share each streak's palette.
export const colors = {
  laurel: ['#13896a', '#4bf59f', '#ceffcb'],
  ember: ['#ee471b', '#ff9627', '#fff497'],
  volt: ['#165dff', '#24dfff', '#c3ffff'],
  orbit: ['#6636f4', '#ce72ff', '#ffe4ff'],
  crown: ['#c56310', '#ffcc39', '#fff9b3'],
  phoenix: ['#d51854', '#ff5276', '#ffe46d'],
  prism: ['#7053ee', '#70fcff', '#fffad7'],
} as const
export type Tier = keyof typeof colors
export function fireTier(n: number): Exclude<Tier, 'laurel'> {
  if (n >= 100) return 'prism'
  if (n >= 50) return 'phoenix'
  if (n >= 25) return 'crown'
  if (n >= 10) return 'orbit'
  if (n >= 5) return 'volt'
  return 'ember'
}
export function rewardFor(streak: number) {
  const tier: Tier = streak < 2 ? 'laurel' : fireTier(streak)
  const milestone = streak === 3 || streak === 5 || streak === 10 || (streak >= 25 && streak % 25 === 0)
  const sound: Exclude<Tier, 'laurel'> | 'solved' = milestone && tier !== 'laurel' ? tier : 'solved'
  return { streak, tier, milestone, sound, duration: milestone ? 1710 : streak < 2 ? 1040 : 1130 }
}
export type Reward = ReturnType<typeof rewardFor>
