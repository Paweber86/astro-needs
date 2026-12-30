---
title: Requirements
description: What the tool library must do.
---

Open "Referenced in" below a requirement to see the decisions, risks and tests that belong to it.

## For neighbours

### Reserve a tool {#REQ-reserve}

A [[TERM-borrower]] reserves a tool for certain days. Nobody else can reserve it for the same days.

### Look around without an account {#REQ-browse}

Everybody can see which tools there are and when they are free. Many people only want to know whether it is worth joining.

### Change a reservation {#REQ-change}

A borrower can cancel or extend a [[TERM-reservation]] without calling anybody. Extending must not take the tool away from the next person, see [[REQ-reserve]].

### Report a broken tool {#REQ-damage}

Whoever notices damage can report it with a photo. The tool cannot be reserved until somebody has looked at it.

## For volunteers

### Remind borrowers in time {#REQ-remind}

Every borrower gets a reminder the day before the tool is due. A [[TERM-late-return]] annoys the next person most.

### Hand out a tool in under a minute {#REQ-handover}

On Saturday morning up to 30 people come within an hour. A [[TERM-volunteer]] must find the reservation and note the [[TERM-loan]] in less than a minute.

### Forget old loans {#REQ-privacy}

One year after the return nobody can see any more who borrowed a tool.
