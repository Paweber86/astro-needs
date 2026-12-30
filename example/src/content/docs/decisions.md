---
title: Decisions
description: What was decided for the tool library, and why.
---

ADR is short for "architecture decision record", a common name for such a list. Decisions stay here even when they no longer apply. That way everybody can see what was tried before and why it was given up.

## Decision log

### Keep reservations in a spreadsheet {#ADR-001}

- Status: superseded
- Superseded by: [[ADR-002]]
- Serves: [[REQ-reserve]]

Everybody knows how to use a spreadsheet, and it was there on the first day. But in the second week two people reserved the same drill.

### Keep reservations in a database {#ADR-002}

- Status: accepted
- Serves: [[REQ-reserve]]

The database refuses a second reservation for the same days. The price: somebody has to look after it, see [[R-002]].

### Send reminders by e-mail {#ADR-003}

- Status: accepted
- Serves: [[REQ-remind]]

Every borrower gave an e-mail address when joining, and it costs nothing. Not everybody reads e-mail every day, so it goes out one day early.

### Send reminders by text message {#ADR-004}

- Status: withdrawn
- Serves: [[REQ-remind]]

People read text messages sooner. But each one costs money, and we would need everybody's phone number, which does not fit [[REQ-privacy]]. We stay with [[ADR-003]].

### Ask for an account only when reserving {#ADR-005}

- Status: accepted
- Serves: [[REQ-browse]]

The [[TERM-catalogue]] is public. It shows when a tool is free, but not who has it.

### Allow an extension only if nobody is waiting {#ADR-006}

- Status: accepted
- Serves: [[REQ-change]]

The site checks the next reservation and answers at once, so no volunteer has to decide. This builds on [[ADR-002]].

### Delete names one year after the return {#ADR-007}

- Status: accepted
- Serves: [[REQ-privacy]]

The [[TERM-loan]] stays without the name, so we still know which tools are popular.

### Put a QR code on every tool {#ADR-008}

- Status: proposed
- Serves: [[REQ-handover]]

A volunteer scans the code instead of searching a list. We try it with ten tools before we decide.
