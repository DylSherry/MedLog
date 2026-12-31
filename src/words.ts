// Dates and amounts in words. No screen needed, so it can be tested and used in the PDF.
import { type Dose, weekday } from './logic';

export const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const month = (d: string) => MONTHS[+d.slice(5, 7) - 1]!;
export const shortDate = (d: string) => `${+d.slice(8)} ${month(d).slice(0, 3)}`;
export const longDate = (d: string) => `${DAYS[weekday(d)]}, ${+d.slice(8)} ${month(d)}`;
export const count = (n: number, unit: string) =>
  `${n} ${n === 1 || /^(ml|mg|g|iu)$/i.test(unit) || /s$/.test(unit) ? unit : /(ch|sh|x)$/.test(unit) ? unit + 'es' : unit + 's'}`;
export const doseText = (d: Pick<Dose, 'units' | 'unit'>) => count(d.units, d.unit);
