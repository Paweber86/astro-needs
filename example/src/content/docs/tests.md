---
title: Tests
description: How we check that the tool library does what it must.
---

Every test must name the requirement it checks. If "Verifies" is missing, the build stops.

### Two people want the same drill {#TC-same-days}

- Verifies: [[REQ-reserve]]

1. Anna reserves the drill from Monday to Wednesday.
2. Ben tries to reserve it from Wednesday to Friday.
3. Ben sees that it is taken on Wednesday, and no reservation is made.

### One after the other {#TC-next-day}

- Verifies: [[REQ-reserve]]

1. Anna reserves the drill from Monday to Wednesday.
2. Ben reserves it from Thursday to Friday.
3. Both have a reservation.

### Browse without logging in {#TC-logged-out}

- Verifies: [[REQ-browse]]

1. Somebody without an account opens the catalogue.
2. It shows all tools and their free days, and no names.

### Extend while somebody is waiting {#TC-extend}

- Verifies: [[REQ-change]]

1. Anna has the ladder until Friday. Ben has reserved it from Saturday.
2. Anna asks for two more days.
3. The site refuses and names the reason, but not Ben, see [[ADR-006]].

### The reminder arrives a day early {#TC-reminder}

- Verifies: [[REQ-remind]]

1. Anna has to return the drill on Wednesday.
2. On Tuesday morning she gets an e-mail with the date and the opening hours.

### Last year's names are gone {#TC-old-loans}

- Verifies: [[REQ-privacy]]

1. A loan ended 366 days ago.
2. Its entry shows the tool and the days, but no name.
