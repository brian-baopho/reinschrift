# Months nobody had prepared for

Nine months with about twenty planted errors each, written by somebody who had never seen the app or its
code. Every set has the files, an answer key (`key.json`), a page on what the person who closes the month
knows (`human.md`), and the scripts that made and checked it.

A set can be scored honestly only once: before anybody looks inside. These are those first scores.

| Scored at | Sets | | Errors found | Totals right | False alarms |
|---|---|---|---|---|---|
| `35e49cd` | 1 to 3 | rules alone | 36 of 59 | 0 of 3 | 4 |
| | | rules and language model | 39 of 59 | 0 of 3 | 7 |
| `b84c550` | 4 to 6 | rules alone | 35 of 60 | 0 of 3 | 0 |
| | | rules and language model | 38 of 60 | 0 of 3 | 1 |
| `8cbd8b7` | 7 to 9 | rules alone | 43 of 60 | 0 of 3 | 1 |
| | | rules and language model | 44 of 60 | 0 of 3 | 3 |

After its first score a set is opened, and the app learns from it. `node tests/blind/score.ts` shows how it
does on all of them today.

The questions the app asked were answered only from `human.md`; the answers are in `answers.json`.
`readings.json` holds what the language model read in the notes, so nobody needs a key to repeat this.
