# Sekolah

Every open school in Indonesia, from preschool to senior high school and courses: about 558,000 schools in 514 regencies, with their students and teachers. `data/about.json` has the day of the data. The website is https://sekolah.datatins.com.

## Data

`data/schools/<regency>.csv` has one line for each school.

| Column | Contents |
| --- | --- |
| `npsn` | The national number of the school |
| `type` | `SD`, `SMP`, `MI` and so on, as the ministry writes it |
| `status` | `public` or `private` |
| `address` | Empty when the two sources name different districts |
| `district_code`, `village_code` | The codes of [Wilayah ID](https://wilayah.datatins.com). Empty when the name fits no official one, or when it is only close to one and the points of its schools do not prove it |
| `village` | The village as the register writes it |
| `accreditation` | `A`, `B`, `C`, or empty |
| `students`, `classes`, `teachers` | Empty when the ministry has no number, when it cannot be right, or when it is from another semester than nearly all others. `classes` is also empty when there are no students |
| `semester` | The last one in which the school reported. `20261` is the first semester of 2026/2027 |
| `lat`, `lng` | Empty when the point is outside the district of the school, or when schools of other villages have the same point |
| `position` | `village` when the point is in the village of the school, `district` when it is only in its district |

The other files:

- `data/summary.csv` has the totals of each regency and type. `with_students` and `with_teachers` are the numbers of schools behind `students`, `classes` and `teachers`: a sum covers only those. It is empty when no school has a number. `with_position` counts the schools with a point of the ministry.
- `data/hidden.csv` has the numbers that were taken out, and why.
- `data/madrasah.csv` has the number of RA, MI, MTs and MA in each regency and all their students, from the Ministry of Religious Affairs. An empty cell means that the ministry has no number.
- `data/osm-positions.csv` has better points for about 1,700 schools, from OpenStreetMap: for schools without a point above, and for schools that only have one in their district. Each of these points is in the village of the school. Use them in place of `lat` and `lng`. This file has [its own licence](#licence), so it stays apart from the data of the ministry.
- `data/about.json` has the semester of the numbers, the last day of the download, the day of the OpenStreetMap data, and `closed`: how many schools of the list are inactive or merged.
- `data/regencies.csv` has the code of each regency in the register of the ministry.
- `data/district-names.csv` has the districts that the register calls by another name.

## Collect

[`update.yml`](.github/workflows/update.yml) collects everything again on the first Sunday of each month, and the site follows by itself. It publishes nothing when:

- a regency is missing after two tries;
- a source answers with something unknown, such as another status or a number that is no number;
- fewer than 98% of the schools with students are in the same semester, because the ministry is then moving to a new one, or when that semester is older than the published one;
- a total changed more than schools do in a few months: of students, teachers, classes, accreditation, public schools or points, for the country, a type, or a type in one regency (`checkChange` in `scrapers/build.js`). When the change is real, delete `data/summary.csv` and build by hand;
- a test of the data or of the site fails.

The job then fails, and [PagePatrol](https://github.com/risan/pagepatrol) sends an email when a week passes without a good run. The Ministry of Religious Affairs does not answer GitHub, so `npm run download:madrasah` only works from Indonesia. The container at home runs `scripts/home-fetch.sh` every month with `sekolah-fetch` from Home Fetcher, which writes `data/madrasah.csv` and pushes it. Its numbers did not change in 2026. The site shows their date.

To collect by hand, you need Node 24 and the [Wilayah ID](https://github.com/risan/wilayah-id) repository next to this one, in `../wilayah-id`.

```bash
npm ci
npm run download             # about 2 hours from Indonesia, into raw/
npm run download -- 32.77    # only this regency
npm run download:madrasah
npm run download:osm         # less than a minute
npm run build:data            # about 1 minute
npm test
```

The download skips the regencies that are already in `raw/`, so it can go on after a stop. Delete `raw/` to collect everything again. `raw/` is not in git, and holds no phone numbers or email addresses. The build changes nothing in `data/` when something is wrong with any regency.

## Website

A static site of Astro and Vue in `src/`, in Indonesian and English. The build makes it from `data/`, without the internet.

```bash
npm run dev
npm run build        # about 1 minute, also checks the result
npm run test:e2e     # in a browser, on the result of the build
node scripts/images.js    # after a change of the logo or the name
```

- **No page per school:** Cloudflare allows 20,000 files. A school opens on the page of its regency, with `?npsn=`.
- **Search:** `/cari/` has one file for each start of a word, so a search loads a few small files and not all schools. `src/lib/search.js` makes and reads them.
- **Wilayah ID:** `/api/wilayah/<regency>.json` has the numbers that [Wilayah ID](https://wilayah.datatins.com) shows of each regency.
- **Deploy:** Cloudflare builds and deploys every push to `main`.
- **Visits and errors** go to [PagePatrol](https://github.com/risan/pagepatrol), the site owner's own server, and only from the live site. A build of `main` uploads the source maps with the build secret `OOOPS_UPLOAD_TOKEN`, and every build deletes them. Do not edit `src/vendor/pagepatrol`.
- **Points of OpenStreetMap:** the site takes them from their own file and names the source on every page, because of [the licence](#licence).

## Sources

- [Sekolah Kita](https://sekolah.data.kemendikdasmen.go.id), Ministry of Primary and Secondary Education: the schools and their numbers. Its page says "all rights reserved"; no terms about reuse were found.
- [Data Referensi](https://referensi.data.kemendikdasmen.go.id), the register of the same ministry: the village of each school, and which ones are open. Its district pages leave out some open schools, such as all with the type `Sekolah Rakyat`. So each school of the list that is not on the district pages of its regency is looked up on its own page. It stays out unless that page says that it is active and not merged. When the two put a school in different regencies, the register decides.
- [Satu Data Kemenag](https://satudata.kemenag.go.id/sebaran), Ministry of Religious Affairs: the totals of the madrasah.

- [OpenStreetMap](https://www.openstreetmap.org/copyright): the points in `data/osm-positions.csv`, of the `osm_date` in `data/about.json`. It has about 52,400 schools with a name in Indonesia, too few to look for missing schools.

## Licence

`data/osm-positions.csv` comes from OpenStreetMap and is available under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/) (ODbL). Who shows these points must credit "© OpenStreetMap contributors", with a link to https://www.openstreetmap.org/copyright. Who publishes a changed version of the file must use the same licence.

## What the Data Cannot Tell

- **Religious schools** (RA, MI, MTs, MA, PAUDQ, pesantren and others) have no students or teachers per school. They belong to the Ministry of Religious Affairs, which only has totals. Never show them as 0, and never call a sum "all students".
- **Positions** are missing for a quarter of the schools, because the point was outside the district or not there. For SD, SMP, SMA and SMK this is one in ten. OpenStreetMap fills fewer than 1% of these gaps.
- **PKBM and SKB** (courses for a school diploma) often have more than 100 students per teacher. The numbers are kept, because these are not day schools, but nothing proves them.
- **Accreditation** can be older than what [BAN-PDM and BSANP](https://akreditasi.bsanp.go.id) have now.
- **Contact details** are left out on purpose: many are private phone numbers and email addresses.
- **Indonesian schools abroad** are not in the data.

## Checks, 31 December 2026

Of the first collection, with 557,880 schools. The data changes each month, so its numbers now differ a little.

The ministry publishes [national totals](https://data.kemendikdasmen.go.id) for 2025. Ours are newer and include the international (SPK) schools:

| Type | Our schools | Official | Our students | Official | Difference in students |
| --- | ---: | ---: | ---: | ---: | ---: |
| SD | 149,912 | 149,152 | 23,972,108 | 24,003,498 | -0.1% |
| SMP | 44,697 | 43,648 | 10,145,134 | 10,168,806 | -0.2% |
| SMA | 15,427 | 14,822 | 5,467,498 | 5,438,500 | +0.5% |
| SMK | 14,403 | 14,186 | 5,132,083 | 5,079,468 | +1.0% |

These totals come from the same ministry and from another year, so they only show that ours are plausible. They do not prove the number of any school.

The Ministry of Religious Affairs counts its schools itself:

| Type | Ours | Theirs |
| --- | ---: | ---: |
| RA | 31,589 | 31,336 |
| MI | 27,224 | 26,844 |
| MTs | 19,891 | 19,518 |
| MA | 10,520 | 10,185 |

- **Missing schools:** the data has every district of the register, and each district page has as many schools as it says. For 4,326 schools of the list that were not on the district pages of their regency, their own page was read too. Of these, 279 are open: 270 were missing, and 9 were already there in another regency. A school that neither source lists would still be missing.
- **Merged schools:** the register calls 4,047 schools merged, and they are left out. 655 of them still report students this semester, 39,353 together. Many are primary schools in Jakarta with more than 300 students, so some may still teach under their old name.
- **Overview pages:** the register counts 559,144 schools there, 1,264 more than we have. In a sample of 31 regencies, merged schools explained nearly all of the difference.
- **Accreditation:** the number of schools with A, B or C differs from the accreditation body by 1.7% in the middle regency, and by 18% in the worst one.
- **Villages:** 98.4% of the schools have an official village code. One school has no district code.
- **OpenStreetMap:** a point counts only when one school in the district has that name, on both sides, and the point is in the village that the register gives. The names may not disagree about public or private. 17,687 schools also have a point of the ministry in their village: 96.9% of the two points are less than 500 m apart, and half less than 20 m. One in seven is an exact copy, so one source may have taken it from the other; without those it is 96.4%. The build stops under 95%. The new points themselves have nothing to compare with, so their own share of mistakes is not known.
- **Double numbers:** none. The download found a few schools that the ministry lists twice, and keeps each one once.
- **Hidden numbers:** 300, with more than 60 students per class or more than 100 students per teacher.
- **Kota Cimahi** was also compared with the population book of the city, which does not come from schools. SD students are 83% of the children of that age, SMP 78%, and SMA with SMK 106%. The first two leave room for the MI and MTs without numbers.
