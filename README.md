# Sekolah

Every open school in Indonesia, from preschool to senior high school and courses, with its number of students and teachers. This is a test with one city, Kota Cimahi. There is no website yet.

## Data

`data/schools/<regency>.csv` has one line for each school.

| Column | Contents |
| --- | --- |
| `npsn` | The national number of the school |
| `type` | `SD`, `SMP`, `MI` and so on, as the ministry writes it |
| `status` | `public` or `private` |
| `village_code` | The code of the village, as in [Wilayah ID](https://wilayah.datatins.com) |
| `accreditation` | `A`, `B`, `C`, or empty |
| `students`, `classes`, `teachers` | Empty when the ministry has no number |
| `semester` | `20261` is the first semester of 2026/2027 |
| `lat`, `lng` | Empty when the point is not in the village of the school |

## Collect

You need Node 24.

```bash
npm ci
npm run scrape             # all regencies in data/regencies.csv
npm run scrape -- 32.77    # only this one
npm test
```

To add a regency, add its line to `data/regencies.csv`, its villages to `data/villages.csv` and its borders to `data/borders/`. The last two come from Wilayah ID. The register has its own region codes: open a province there to find them.

## Sources

Both are from the Ministry of Primary and Secondary Education:

- [Sekolah Kita](https://sekolah.data.kemendikdasmen.go.id) has the schools and their numbers. Its page says "all rights reserved"; no terms about reuse were found.
- [Data Referensi](https://referensi.data.kemendikdasmen.go.id) has the village of each school, and tells which ones are open. A school that is only in Sekolah Kita was closed or merged.

The collector stops when the two do not fit: a school that only the register has, a page with fewer schools than it says, or an unknown village.

## What the Data Cannot Tell

- **Religious schools** (RA, MI, MTs, MA and PAUDQ) have no students or teachers here. They belong to the Ministry of Religious Affairs. Never show them as 0, and never call a sum "all students".
- **Positions** are often wrong. Many RA have a made-up point outside the city.
- **Contact details** are left out on purpose: many are private phone numbers and email addresses.

## Checks of Kota Cimahi, 30 December 2026

- The register and Sekolah Kita have the same 729 open schools. Sekolah Kita has 10 more, and the register calls all of them merged.
- For 537 of 538 schools, the students of all grades add up to the total. The other one is a merged school.
- The population book of the city has the children by age in December 2025, which does not come from schools:

| Schools | Students | Children | Share |
| --- | ---: | ---: | ---: |
| SD | 46,272 | 55,910 (6 to 11 years) | 83% |
| SMP | 22,250 | 28,615 (12 to 14 years) | 78% |
| SMA and SMK | 29,213 | 27,650 (15 to 17 years) | 106% |

The first two leave room for the 23 MI and 21 MTs without numbers. The last is above 100%, probably because pupils come from outside the city.
