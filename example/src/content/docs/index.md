---
title: Requirements and decisions with an ID
description: A small example site made with astro-needs.
---

This site shows what [astro-needs](https://github.com/Paweber86/astro-needs) adds to Starlight. Its pages describe an invented app: a tool library, where neighbours lend each other drills and ladders.

## What you write

On one page you define a requirement:

```md
### Reserve a tool {#REQ-reserve}

A neighbour reserves a tool for certain days.
```

Anywhere else you link to it:

```md
This decision serves [[REQ-reserve]].
```

## What you get

The link becomes a badge: [[REQ-reserve]]. Follow it and open "Referenced in" below the requirement. It lists every place that links there, this page too.

The build checks every ID. A typo stops it, and the message names the file and what is wrong.

## Look around

- [Requirements](requirements/): headings with an ID
- [Decisions](decisions/): with a status that is checked, and a decision that replaces another one
- [Risks](risks/): one table row each
- [Overview](overview/): a table of all of them, made with `getNeeds()`
- [needs.json](needs.json): the same data for other tools

"See the source of this page" at the end of a page shows how it is written.
