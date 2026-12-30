# Sekolah

Every open school in Indonesia, from preschool to senior high school and courses: 557,610 schools in 514 regencies, with their students and teachers. Collected on 30 and 31 December 2026. There is no website yet.

## Data

`data/schools/<regency>.csv` has one line for each school.

| Column | Contents |
| --- | --- |
| `npsn` | The national number of the school |
| `type` | `SD`, `SMP`, `MI` and so on, as the ministry writes it |
| `status` | `public` or `private` |
| `district_code`, `village_code` | The codes of [Wilayah ID](https://wilayah.datatins.com). Empty when the name fits no official one, or when it is only close to one and the points of its schools do not prove it |
| `village` | The village as the register writes it |
| `accreditation` | `A`, `B`, `C`, or empty |
| `students`, `classes`, `teachers` | Empty when the ministry has no number, or when it cannot be right. `classes` is also empty when there are no students |
| `semester` | `20261` is the first semester of 2026/2027 |
| `lat`, `lng` | Empty when the point is outside the district of the school, or when schools of other villages have the same point |
| `position` | `village` when the point is in the village of the school, `district` when it is only in its district |

The other files:

- `data/summary.csv` has the totals of each regency and type. `with_students` and `with_teachers` are the numbers of schools behind `students` and `teachers`: a sum covers only those. It is empty when no school has a number.
- `data/hidden.csv` has the numbers that were taken out, and why.
- `data/madrasah.csv` has the number of RA, MI, MTs and MA in each regency and all their students, from the Ministry of Religious Affairs. An empty cell means that the ministry has no number.
- `data/regencies.csv` has the code of each regency in the register of the ministry.
- `data/district-names.csv` has the districts that the register calls by another name.

## Collect

You need Node 24 and the [Wilayah ID](https://github.com/risan/wilayah-id) repository next to this one, in `../wilayah-id`.

```bash
npm ci
npm run download             # about 2 hours, into raw/
npm run download -- 32.77    # only this regency
npm run download:madrasah
npm run build                # about 1 minute
npm test
```

The download skips the regencies that are already in `raw/`, so it can go on after a stop. Delete `raw/` to collect everything again. `raw/` is not in git, and holds no phone numbers or email addresses. The build changes nothing in `data/` when something is wrong with any regency.

## Sources

- [Sekolah Kita](https://sekolah.data.kemendikdasmen.go.id), Ministry of Primary and Secondary Education: the schools and their numbers. Its page says "all rights reserved"; no terms about reuse were found.
- [Data Referensi](https://referensi.data.kemendikdasmen.go.id), the register of the same ministry: the village of each school, and which ones are open. A school that is only in Sekolah Kita was closed or merged, and is left out.
- [Satu Data Kemenag](https://satudata.kemenag.go.id/sebaran), Ministry of Religious Affairs: the totals of the madrasah.

## What the Data Cannot Tell

- **Religious schools** (RA, MI, MTs, MA, PAUDQ, pesantren and others) have no students or teachers per school. They belong to the Ministry of Religious Affairs, which only has totals. Never show them as 0, and never call a sum "all students".
- **Positions** are missing for a quarter of the schools, because the point was outside the district or not there. For SD, SMP, SMA and SMK this is one in ten.
- **PKBM and SKB** (courses for a school diploma) often have more than 100 students per teacher. The numbers are kept, because these are not day schools, but nothing proves them.
- **Accreditation** can be older than what [BAN-PDM and BSANP](https://akreditasi.bsanp.go.id) have now.
- **Contact details** are left out on purpose: many are private phone numbers and email addresses.
- **Indonesian schools abroad** are not in the data.

## Checks, 31 December 2026

The ministry publishes [national totals](https://data.kemendikdasmen.go.id) for 2025. Ours are newer and include the international (SPK) schools:

| Type | Our schools | Official | Our students | Official | Difference in students |
| --- | ---: | ---: | ---: | ---: | ---: |
| SD | 149,898 | 149,152 | 23,969,695 | 24,003,498 | -0.1% |
| SMP | 44,695 | 43,648 | 10,144,832 | 10,168,806 | -0.2% |
| SMA | 15,424 | 14,822 | 5,467,287 | 5,438,500 | +0.5% |
| SMK | 14,400 | 14,186 | 5,131,913 | 5,079,468 | +1.0% |

These totals come from the same ministry and from another year, so they only show that ours are plausible. They do not prove the number of any school.

The Ministry of Religious Affairs counts its schools itself:

| Type | Ours | Theirs |
| --- | ---: | ---: |
| RA | 31,577 | 31,336 |
| MI | 27,217 | 26,844 |
| MTs | 19,885 | 19,518 |
| MA | 10,516 | 10,185 |

- **Nothing is missing:** the data has every district of the register, and each district page has as many schools as it says. The overview pages of the register count 1,534 schools more. They still count some closed schools and double entries, and in every regency the closed schools that we left out explain the difference.
- **Accreditation:** the number of schools with A, B or C differs from the accreditation body by 1.7% in the middle regency, and by 18% in the worst one.
- **Villages:** 98.4% of the schools have an official village code. One school has no district code.
- **Double numbers:** none. The download found a few schools that the ministry lists twice, and keeps each one once.
- **Hidden numbers:** 298, with more than 60 students per class or more than 100 students per teacher.
- **Kota Cimahi** was also compared with the population book of the city, which does not come from schools. SD students are 83% of the children of that age, SMP 78%, and SMA with SMK 106%. The first two leave room for the MI and MTs without numbers.
