# Deciding a review

A review that finished reading waits for you. In a first review, nothing goes to GitHub before you publish.

## The panel

| | |
|---|---|
| **Requested** | Waiting for your review on GitHub, and not started here. **Start review** starts one. Below are the ones you opened, which never start by themselves. |
| **Reviewing** | The AIs are reading. |
| **Waiting for you** | Ready for your decision. |
| **Waiting for the author** | Published, with findings still open. See [the next rounds](./follow-up). |
| **Finished** | Published with nothing left open, discarded, cancelled, or with the pull request merged or closed. |

Inside a review, the graph shows each step. Click one to see what the AI read, how many tokens it used and what it found. If a step failed, the reason is there, and **Run again** repeats only that step, with another AI if you want.

## The findings

Each finding has a severity, the file and line, an explanation and the code around it, with what the pull request added and removed. **Show more lines** gives more context, and the name of the file opens it on GitHub, at the commit that was reviewed.

![A finding next to its code, with the message and the decision on the right](/decision.en.webp)

- Uncheck the findings that should not be published.
- When two steps report the same line, they become one finding, with both explanations.
- GitHub only takes comments on lines that are in the diff. A finding anywhere else goes in the text of the review.

The code is shown while the review is open. After you decide, Torii deletes its copy of the code, and only the link stays.

## Discuss it

Ask why something is a problem, or say what to change:

> Put the findings in Portuguese and make f3 low

> The provider already handles that for 24 hours. Is it still a problem?

The AI goes back to the code to answer. The list changes right away, each change shows how it was before, and **Undo** takes it back. What is in the list, and checked, is what gets published.

## Publish

1. Write a message, or let **Write it for me** draft one from what you decided. You can edit it.
2. Choose **Request changes**, **Comment** or **Approve**. On your own pull request, GitHub only allows comments.
3. Read it once more, and publish. It goes out in your name.

**Take it from here** gives the next rounds to the [autopilot](./follow-up#autopilot).

**Discard review** ends it without posting anything. If GitHub refuses what was sent, nothing was posted, and the review comes back to you with the reason.

## If the author changes something meanwhile

The panel tells you when the author pushed code or answered after the analysis. **Update the round** checks everything again and drops what you decided. **Publish anyway** keeps your decision.
