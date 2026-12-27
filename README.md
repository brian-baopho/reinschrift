# Reinschrift

**Drop in the Excel files of one month. Get the finished report back, and see which cells every number comes from.**

### [Open the app: reinschrift.cloud.run](https://reinschrift.cloud.run)

[Auf Deutsch](https://reinschrift.cloud.run/de/). No account, nothing to install. [![CI](https://github.com/brian-baopho/monthly-report/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/brian-baopho/monthly-report/actions/workflows/ci.yml)

[![Twenty seconds of the app: it finds the mistakes, asks three questions, writes the report, and shows the cells behind a number](docs/pictures/reinschrift.webp)](https://reinschrift.cloud.run)

Made by **Pho Duc Gia Bao**, M.Sc. International Information Systems at FAU Erlangen-Nürnberg. I am looking for a **Werkstudent position** in reporting and data analysis, controlling, operations or process improvement. Write to me at [brian.baopho@gmail.com](mailto:brian.baopho@gmail.com) or on [LinkedIn](https://www.linkedin.com/in/brian-baopho/).

## Try it in a minute

1. Press **Find the mistakes**. The app goes through the five sample files and corrects the sum in front of you.
2. Answer the three questions, or leave them open. The report says what is still open.
3. Click any number to see its cells. Then take the Excel file and the slides with you.
4. Press **On to December**: new files, new mistakes, and no question, because the app remembers your answers.
5. Drop in Excel files of your own. They are read in your browser.

## What it does

Five files with the November sales have arrived. Added up in Excel, sales grew.
In truth they fell, by **7.0%**. This is what lies between the two totals:

| | EUR |
|---|---:|
| **Excel's SUM over the five files** | **1,913,730.60** |
| 30 amounts are stored as text, so SUM skips them | +294,827.70 |
| A total row is counted once more | −449,203.40 |
| A file came in two versions | −303,477.50 |
| 4,810 × 1.45 makes 6,974.50, somebody typed 69,745.00 | −62,770.50 |
| One invoice stands in two lists | −14,616.00 |
| Two invoices are from October | −6,164.00 |
| The Swiss list is in francs | +16,100.86 |
| Goods delivered in December, says a note | −38,640.00 |
| Goods that came back, says a note | −26,180.00 |
| **The right total** | **1,323,607.76** |

One region has not sent anything yet. The app leaves it out of both months instead of reporting a drop.

The company is made up, and so are its numbers. The files are real Excel files and lie in [`samples`](samples).

## Ink and pencil

*Reinschrift* is German for the fair copy: what you write in ink once the pencil draft is settled.

![One question is open: the note says the goods were delivered on 2 December. The digits this could change are grey, and both answers show their total](docs/pictures/question.webp)

- **Ink** is proven by cells. Click a number, and the file opens at the cells it comes from.
- **Pencil** is not certain yet. While a question is open, the digits it could still change stay grey. The answer turns them into ink.
- **Yellow marker** means one thing only: these cells.

The app corrects what the files prove and asks about what they leave open. Next to every answer stands the total it leads to. What it cannot check at all, it lists in the report.
In November it asks three questions. In December it asks none, because it remembers the answers.

## What you get

![The Excel report with its clean table, and two of the slides](docs/pictures/files.webp)

- **Excel:** the report page is made of live formulas. They lead to one clean table, each row names file, sheet and cell, and its amount is a formula on that very cell. The table is ready for Power BI. The list of decisions says who made them and what the other answer would have changed.
- **PowerPoint:** four slides and an appendix. Every title is a conclusion, every chart can be edited.

## How well it works

| Question | How it was measured | Result |
|---|---|---|
| Are the sample months right? | Against an answer key that the app never reads | Both months to the cent, every region |
| Are the Excel formulas right? | LibreOffice calculates every formula of 257 exported workbooks again | 55,633 formulas, none differs |
| Do the files hold up? | Microsoft's Open XML SDK checks 309 exported files | No error |
| Can several mistakes at once confuse it? | 1,000 random months, each with a different mix of known mistakes | All 1,000 right to the cent |
| **Does it cope with files it has never seen?** | Three months with twenty planted errors each, written without sight of the app and scored before anybody had opened them | 56 of 60 errors found, one false alarm, but only **one of three totals** right to the cent |
| Is it fast? | Main content on slow 4G and a phone with a quarter of the computing power | About 1 second |

The unseen months are the honest limit. Four errors slipped through, and two totals were wrong without a warning. Five rounds before that went worse, with 63% to 75% of the errors found. After its first score a set is opened and the app learns from it, so by now all eighteen months come out right with the language model, and seventeen without it. That shows what it has learned, not how your files will go. [Every round, with its files and answer keys](tests/blind).

## The language model never writes a number

Rules do what rules can do. A small open model (Gemma 4 26B on Cloudflare Workers AI) does three things they cannot:

1. **Read notes** like "NICHT ABGELADEN, LKW WIEDER HIER" (not unloaded, the truck is back here) and say what they mean for the amount next to them. The app asks before it believes it.
2. **Sort names** that every office writes in its own words, such as cost categories. One question confirms all of them at once.
3. **Word the comment.** The model writes sentences with gaps, and the app fills them with the numbers it has calculated. A sentence that brings a number of its own, or says "rose" where the table says "fell", is not shown.

Does that help? The same eighteen months, with and without it:

| | Rules alone | Rules and model |
|---|---:|---:|
| Planted errors found at first sight | 259 of 359 | 267 of 359 |
| False alarms at first sight | 10 | 17 |
| Names that end up with the right total, where every office has its own words | 8 of 203 | 186 of 203 |

So it earns its place with names. With errors it helps a little, at the price of a few needless questions.

For customers and suppliers, rules alone put 301 of 322 names together. So the model is not asked there.

The sample shows saved answers of the model, with its name and the date. Without a connection to the model, without quota or without a network, everything else works, and the app says what is missing.

## Your files stay on your computer

Reading, merging and calculating all happen in the browser. The page can only talk to its own server, and nothing is sent on its own. If the model could help with your notes, the app first shows the exact lines and sends only the ones you leave ticked to Cloudflare, where the model runs. Text in a cell is data, never an instruction.

## How it is built

```mermaid
flowchart LR
  files["Excel files<br>of one month"] --> rules
  subgraph browser["In the visitor's browser"]
    rules["Rules read, check,<br>ask and add up"] --> report["Report"]
    report --> out["Excel and<br>PowerPoint"]
  end
  out -- "next month: remembers<br>the answers" --> rules
  rules <-. "only what the visitor allows" .-> server["Server<br>Cloud Run, Frankfurt"]
  server <-.-> worker["Worker<br>Cloudflare"]
  worker <-.-> model["Gemma 4 26B"]
```

Solid lines need no server and no model. Dotted lines carry words, never a calculation. No key can leak from them, because there is none: a small Worker sits next to the model in the same Cloudflare account and takes only the three jobs above.

TypeScript and React, two libraries beyond that: one unzips files, one lays out slides. The reader and the writer for Excel files are part of this repository, because visitors drop files that nobody has checked.

| Folder | What it does |
|---|---|
| [`src/engine`](src/engine) | Reads files, finds tables, checks, asks, adds up. No interface, no language, whole cents |
| [`src/files`](src/files) | Writes the Excel file and the slides |
| [`src/ai`](src/ai) | The three jobs of the language model, and the checks on what it says |
| [`src/desk`](src/desk), [`src/paper`](src/paper), [`src/pen`](src/pen) | The files on the desk, the report, the handwriting |
| [`src/words`](src/words) | Every sentence, in English and German |
| [`server`](server) | Hands out the pages and passes questions to the model, through the Worker in `worker.ts`. Needs only Node.js |
| [`tests`](tests) | Numbers, files, a real browser on two screen sizes, accessibility, [months nobody had prepared for](tests/blind) |

## Run it

Needs [Node.js](https://nodejs.org) 22.18 or newer.

```bash
npm ci
npm run dev
```

`npm test` checks the numbers and the files. `npm run build && npm start` runs it the way it goes online. [docs/DEPLOY.md](docs/DEPLOY.md) puts it on Google Cloud Run in Frankfurt and connects the language model, both without a payment method.

## License

[MIT license](LICENSE). The fonts come with their own [licenses](src/fonts).
