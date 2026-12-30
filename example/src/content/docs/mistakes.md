---
title: What the build reports
description: Typical mistakes and the messages they cause.
---

These are real messages, each caused by one wrong change to this site. The build stops at the first mistake, so it never reaches the readers. A "need" in these messages is anything with an ID.

## A typo in a link

```md
A database refuses the second one, see [[REQ-resrve]].
```

The build says:

```text wrap frame="none"
src/content/docs/decisions.md: unknown need "REQ-resrve"
```

## The same ID twice

```md
### Reserve a workshop place {#REQ-reserve}
```

The build says:

```text wrap frame="none"
src/content/docs/requirements.md: duplicate need ID "REQ-reserve", first defined in requirements.md
```

## A status that does not exist

```md
- Status: done
```

The build says:

```text wrap frame="none"
src/content/docs/decisions.md: ADR-008 has the unknown Status "done", use proposed, accepted, superseded or withdrawn
```

## Replaced, but by what?

```md
- Status: superseded
- Serves: [[REQ-remind]]
```

The build says:

```text wrap frame="none"
src/content/docs/decisions.md: ADR-004 is superseded, add "- Superseded by: [[ADR-…]]" to the first list below its heading
```

## A test that checks nothing

```md
### Pay by card {#TC-card}

1. Anna pays the yearly fee by card.
```

The build says:

```text wrap frame="none"
src/content/docs/tests.md: TC-card has no Verifies, add "- Verifies: …" to the first list below its heading
```

## A new decision without an ID

```md
### Open on Sundays too
```

The build says:

```text wrap frame="none"
src/content/docs/decisions.md: decision "Open on Sundays too" has no ID, add {#ADR-009}
```

## What it does not report

A requirement that no decision serves and no test checks is no mistake for the build: maybe somebody just wrote it down. The [overview](../overview/) shows these gaps.

A mistyped prefix, such as `{#RQE-export}`, is an ordinary anchor for the build. You notice it only when something links to the right ID, or in a section where every heading must have one, like the decisions here.
