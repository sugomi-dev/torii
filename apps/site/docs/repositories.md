# What it learns

Torii gets to know each repository, so the reviews follow how that project works. The repository needs no configuration file, and nobody there has to know about Torii.

## Where the notes come from

**From the code.** In the first review of a repository, an AI studies its main code, without the pull request: how it is organized, its conventions, how it is tested. It studies again in the next first review after a month, or when you ask with **Study the code again**.

**From your decisions.** After you publish a review, Torii takes notes from the findings you turned down or changed, and from what you explained in the discussion. Publishing everything as it came teaches nothing, and neither does the autopilot.

**From you.** In **Teach something**, write what the AIs should always know:

> Migrations are reviewed by another team: don't report them.

## Correct it

Open **Repositories** and choose one. Each note says where it came from.

![The notes about a repository, each with where it came from](/notes.en.webp)

- **Edit** changes the text. From then on the note is yours, and no AI changes it by itself.
- **Remove** takes it out. Torii doesn't learn it again.
- **Discuss** opens a discussion with an AI, which checks the main code. Ask where the note came from, or say what is wrong, and it changes the note when you correct it. **Undo** takes a change back.

Look there now and then, mainly after the first reviews: every review of that repository gets these notes.

## Where they are kept

Only on your computer, in the [folder of Torii](./reference#files). Nothing is written in the repository. The notes go to the AIs together with the code, in each review.
