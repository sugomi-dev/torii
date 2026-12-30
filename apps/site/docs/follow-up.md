# Next rounds and autopilot

After you publish a review with findings, Torii follows the pull request until none is open.

## When a round starts

A round starts when the author pushes code, answers, or somebody closes a finding on GitHub. Torii waits until the pull request has been quiet for 5 minutes, because people push and answer in bursts. **Check now** doesn't wait.

In each round, an AI goes back to the code and gives every open finding a conclusion:

| | |
|---|---|
| **fixed** | The code solves it now. The author saying so is not enough. |
| **not a problem** | The author's answer, or the code, shows that it never was one. |
| **accepted** | It is still there, and the author takes the risk. |
| **still open** | Nothing solved it yet. |

Another step looks for new problems in what changed since the last review.

## Your decision

You see the conclusion, the reason and a draft of the answer for each finding. Edit the answer, choose if the finding is closed, and publish as in the first review.

A finding that is **accepted** is never closed for you. If you agree with the author, check **Close this finding**.

If GitHub refuses to close a conversation or to take an answer, the panel shows a link to finish it there.

**Stop following** ends the rounds of that pull request.

## Autopilot

The autopilot decides the next rounds in your place. It is off until you turn it on, in one review with **Take it from here**, or for all new ones in **Settings**. The first review is always yours.

In each round it:

- answers the author, and closes what is **fixed** or **not a problem**;
- posts the new problems it found, except those of low severity. It requests changes when one is high or critical, and only comments otherwise;
- approves when every finding is closed and nothing new came up. On your own pull request, it comments instead.

It stops and calls you when:

- the author wants to take a risk instead of solving it;
- a step failed, so not everything was checked;
- it already decided 10 rounds in a row there.

::: warning It approves in your name
The approval is based on what an AI concluded. Think twice where an approval alone is enough to merge.
:::
