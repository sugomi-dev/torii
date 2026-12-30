# What it learns

Torii gets to know each repository, so the reviews follow how that project works. The repository needs no configuration file, and nobody there has to know about Torii.

What it knows are short notes, one sentence each. There are three ways a note gets there: the study of the code, your decisions, and what you write.

## The first review: the study

The first time Torii reviews a pull request of a repository, there is one more step before the others: **Study the repository**.

1. Torii downloads the code as it was **before** the pull request. What its author wrote is not there, so it can't influence the notes.
2. An AI reads that code and looks for what a reviewer who just arrived would get wrong:
   - what the project does, its languages, frameworks and structure;
   - the conventions the code really follows, such as errors, permissions, validation and data access, and where each kind of thing goes;
   - how it is tested, and what is expected to have a test;
   - what the linter, the types and the CI already enforce, so that nobody has to point it out.
3. It starts from documents such as `README`, `CONTRIBUTING`, `AGENTS.md` or `CLAUDE.md`, but has to confirm in the code what they say.
4. It writes up to 20 notes, only about what it saw in more than one place or in the configuration. When it helps, the note has the path where you can see it.

The notes look like this:

> Money is an integer, in cents. No calculation uses decimal numbers.

> Calls to the payment provider go through payments/provider.ts, which already logs the errors.

The study doesn't look for problems: it says how the project is, and the reviewing steps use that right away, in the same review. If it fails, the review goes on without it, and the next one tries again.

### See what it found

Click **Study the repository** in the graph of that review. It lists the notes, and the log shows the files the AI opened. **See or correct the notes** takes you to all of them.

To check a note, open the path it mentions, or use **Discuss** and ask where it comes from.

### When it studies again

Code changes, so the first review of a pull request that comes a month after the last study does it again. **Study the code again**, in the page of the repository, asks for it before that: the study happens in the next first review, not right away.

A new study replaces the notes of the one before. Those that came from your decisions, and those you wrote or edited, stay.

## The next reviews: your decisions

After you publish a review, an AI looks at what you did with the findings and decides if it teaches something:

| What you did | What it can teach |
|---|---|
| Explained something in the discussion | How that works in this project. It is the best way to teach. |
| Turned down the same kind of finding in more than one review | That it doesn't matter here. |
| Turned one down once, without saying why | Nothing yet: there is no telling why. |
| Brought back what the check had ruled out | That it matters here. |
| Asked to translate, shorten or reword | Nothing: it is about that review only. |
| Published everything as it came | Nothing. |

So, instead of only unchecking a finding, say why in the discussion:

> This is not a problem here: the gateway already limits the size of the request.

This AI doesn't see the code or the text of the pull request, only the titles, severities and files of the findings and what you wrote. Most reviews teach nothing, and one changes at most 5 notes. It can add a note, correct one or remove one that turned out to be wrong.

To see what a review taught, open it and click **Publish**. The log says what was learned, corrected or forgotten.

What the [autopilot](./follow-up#autopilot) decides teaches nothing.

## What you write

In **Repositories**, choose one and use **Teach something**. It is for what the code doesn't show:

> Migrations are reviewed by another team: don't report them.

You can only teach a repository that is in the list, which happens after its first review.

## Correct it

Open **Repositories** and choose one. Each note says where it came from.

![The notes about a repository, each with where it came from](/notes.en.webp)

- **Edit** changes the text. From then on the note is yours, and no AI changes it by itself.
- **Remove** takes it out. Torii doesn't learn it again.
- **Discuss** opens a discussion with an AI, which checks the main code. Ask where the note came from, or say what is wrong, and it changes the note when you correct it. **Undo** takes a change back.

Look there after the first review of a repository. Every review of it gets these notes, so a wrong one repeats its mistake until you correct it.

A repository keeps up to 40 notes. When it is full, remove what matters less to make room.

## Where they are kept

Only on your computer, in the [folder of Torii](./reference#files). Nothing is written in the repository. The notes go to the AIs together with the code, in each review.
