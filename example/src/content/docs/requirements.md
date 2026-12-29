---
title: Requirements
description: What the tool library must do.
---

## For neighbours

### Reserve a tool {#REQ-reserve}

A neighbour reserves a tool for certain days. Nobody else can reserve it for the same days.

### Look around without an account {#REQ-no-account}

Looking at the tools needs no account. Many people only want to know what is there.

## For the people who run it

### Remind late borrowers {#REQ-remind}

Whoever returns a tool late gets a reminder. This builds on [[REQ-reserve]], because a reservation has an end date.
