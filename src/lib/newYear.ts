export const YEAR = 2027
export const MIDNIGHT = new Date(YEAR, 0, 1).getTime()
/** Decorations retire after 7 January; the splash only covers New Year's Eve and Day. */
export const ENDS = new Date(YEAR, 0, 8).getTime()
export const splashKey = (now = Date.now()) =>
  now >= MIDNIGHT - 86_400_000 && now < MIDNIGHT + 86_400_000 ? (now < MIDNIGHT ? 'zk_ny_eve' : 'zk_ny_day') : null
