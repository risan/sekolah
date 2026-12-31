import * as m from '../paraglide/messages.js';
import { ABOUT } from './data.js';

/** "First semester of 2026/2027" for 20261, as the ministry writes it. */
export function semesterName(locale, semester = ABOUT.semester) {
  const year = Number(semester.slice(0, 4));
  const years = `${year}/${year + 1}`;

  return semester.endsWith('1') ? m.semester_1({ years }, { locale }) : m.semester_2({ years }, { locale });
}
