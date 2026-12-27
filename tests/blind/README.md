# Months nobody had prepared for

Eighteen months with twenty planted errors each (one has nineteen), written from a description of the task alone,
without sight of the app or its code. Every set has the files, an answer key (`key.json`), a page on what the
person who closes the month knows (`human.md`), and the scripts that made and checked it.

A set can be scored honestly only once: before anybody looks inside. These are those first scores.

| Scored at | Sets | | Errors found | Totals right | False alarms |
|---|---|---|---|---|---|
| `35e49cd` | 1 to 3 | rules alone | 36 of 59 | 0 of 3 | 4 |
| | | rules and language model | 39 of 59 | 0 of 3 | 7 |
| `b84c550` | 4 to 6 | rules alone | 35 of 60 | 0 of 3 | 0 |
| | | rules and language model | 38 of 60 | 0 of 3 | 1 |
| `8cbd8b7` | 7 to 9 | rules alone | 43 of 60 | 0 of 3 | 1 |
| | | rules and language model | 44 of 60 | 0 of 3 | 3 |
| `2e306f7` | 10 to 12 | rules alone | 45 of 60 | 0 of 3 | 1 |
| | | rules and language model | 45 of 60 | 0 of 3 | 1 |
| `75a3d9e` | 13 to 15 | rules alone | 45 of 60 | 0 of 3 | 3 |
| | | rules and language model | 45 of 60 | 0 of 3 | 4 |
| `48797b6` | 16 to 18 | rules alone | 55 of 60 | 0 of 3 | 1 |
| | | rules and language model | 56 of 60 | 1 of 3 | 1 |

An error counts as found only if the app has treated it the way the key says. A total is right only if it is
right to the cent, and one missed error is enough to get it wrong. A file sent twice counts as found if one copy
is left out, whatever the app calls the reason. An error that leaves no trace once it is read correctly, such as
a list in another currency, counts as found if the total of its unit is right.

After its first score a set is opened, and the app learns from it. `node tests/blind/score.ts` shows how it
does on all of them today.

## What the language model adds

**Errors: a little.** Over all first scores it found 267 of 359 where rules alone found 259, and it raised
17 false alarms instead of 10. A false alarm costs one click, a missed error is a wrong number.

**Names: a lot.** In ten of these months the offices have words of their own for the same product or the same
kind of cost. The model sorted 421 of them: 400 right, 5 wrong, 16 left out. The table counts how many names
end up with the right total. Unlike the first scores above, it was made after the sets had been opened.

| Set | Rules alone | Rules and language model |
|---|---:|---:|
| 5 | 0 of 15 | 13 of 15 |
| 6 | 1 of 23 | 23 of 23 |
| 8 | 1 of 16 | 16 of 16 |
| 9 | 0 of 28 | 28 of 28 |
| 11 | 0 of 15 | 12 of 15 |
| 12 | 0 of 21 | 14 of 21 |
| 14 | 0 of 17 | 17 of 17 |
| 15 | 1 of 26 | 25 of 26 |
| 17 | 1 of 17 | 16 of 17 |
| 18 | 4 of 25 | 22 of 25 |
| **Together** | **8 of 203** | **186 of 203** |

**Customers and suppliers: nothing.** Rules put 301 of 322 of them together. So the model is not asked there.

The questions the app asked were answered only from `human.md`; the answers are in `answers.json`.
`readings.json` holds what the language model read in the notes, `names.json` how it sorted the names, so nobody
needs a key to repeat this.
