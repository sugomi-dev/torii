# Your flow

The flow says what each AI looks for. Open **Flow** in the panel to change it. The changes apply to new reviews, and those in progress keep the flow they started with.

![The flow editor, with the steps of the first review](/flow.en.webp)

## The two flows

- **First review:** by default, Claude Code looks for bugs and Codex for security problems. If only one is connected, it does both.
- **Follow-up rounds:** one step checks what is still open, and another looks for new problems. The first can't be removed, because without it nothing would be closed. You can change who does it.

The steps in the middle run side by side, two at a time in the whole Torii. The others wait in line.

## Add a step

Each step is another look at the same code, and one more request to the AI, on your own account. There are ready ones for performance risks, tests and compatibility, or start from a blank one.

In **What to look for**, say only what matters in this step:

> Look for queries inside loops and lists without a limit.

Torii already tells the AI how to read the code, what not to report and how to answer. For what is particular to one repository, use its [notes](./repositories) instead: the flow is the same for all.

A flow has up to 8 steps. **Back to the default** deletes yours.

## Check findings

An optional step of the first review. An AI goes back to the code and tries to prove each finding wrong before you read it.

- What it rules out leaves the list, with the reason. **Bring it back** returns it.
- It can also change the severity, and the finding says what it was before.
- The review takes longer, and it is one more request to the AI.

Prefer an AI other than the one that finds the most: nobody doubts their own work well.

## When an AI runs out of usage

Another connected AI takes the step, and the graph shows who really did it. Torii gives the first one another chance after 30 minutes. With only one AI connected, the step fails with the message of the program, which often says when the usage is back, and you can run it again later.
