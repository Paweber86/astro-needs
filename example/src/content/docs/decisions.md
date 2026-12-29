---
title: Decisions
description: What was decided for the tool library, and why.
---

## Decision log

### Keep reservations in a spreadsheet {#ADR-001}

- Status: superseded
- Superseded by: [[ADR-002]]

Everyone can edit a spreadsheet. But two people could reserve the same drill, which breaks [[REQ-reserve]].

### Keep reservations in a database {#ADR-002}

- Status: accepted

The database refuses a second reservation for the same days. Serves [[REQ-reserve]].

### Send reminders by e-mail {#ADR-003}

- Status: proposed

Every borrower has an e-mail address, and nobody has to install an app. Serves [[REQ-remind]].
