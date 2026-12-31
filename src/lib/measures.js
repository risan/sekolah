// What the map and the pages compare. Runs both at build time and in the browser.

// The limits are the borders between the colours of the map.
const SHARES = { SD: [10, 25, 50, 75], SMP: [10, 25, 50, 75], SMA: [10, 25, 50, 75], SMK: [10, 25, 50, 75] };

export const MEASURES = {
  perClass: { limits: { SD: [15, 18, 21, 25], SMP: [22, 25, 28, 31], SMA: [28, 30, 32, 34], SMK: [18, 22, 26, 30] } },
  perTeacher: {
    limits: { SD: [10, 13, 16, 20], SMP: [10, 13, 16, 20], SMA: [10, 13, 16, 20], SMK: [10, 13, 16, 20] },
  },
  gradeA: { limits: SHARES, isShare: true },
  private: { limits: SHARES, isShare: true },
};

const sum = (schools, field) => schools.reduce((total, school) => total + Number(school[field]), 0);
const ratio = (part, whole) => (whole ? part / whole : null);

/** The numbers of a group of schools. A ratio counts only the schools that have both numbers, and is null without any. */
export function statsOf(schools) {
  const withStudents = schools.filter(({ students }) => students);
  const withClasses = withStudents.filter(({ classes }) => classes);
  const withTeachers = withStudents.filter(({ teachers }) => teachers);
  const accredited = schools.filter(({ accreditation }) => accreditation);
  const isPrivate = schools.filter(({ status }) => status === 'private').length;

  return {
    schools: schools.length,
    public: schools.length - isPrivate,
    withStudents: withStudents.length,
    students: withStudents.length ? sum(withStudents, 'students') : null,
    perClass: ratio(sum(withClasses, 'students'), sum(withClasses, 'classes')),
    perTeacher: ratio(sum(withTeachers, 'students'), sum(withTeachers, 'teachers')),
    gradeA: ratio(accredited.filter(({ accreditation }) => accreditation === 'A').length * 100, accredited.length),
    private: ratio(isPrivate * 100, schools.length),
  };
}

// The place of each value in a sorted list. Equal values share a place, and the next one skips it: 1, 2, 2, 4.
export const ranksOf = (sorted) => sorted.map((value) => sorted.indexOf(value) + 1);
