---
title: How lending works
description: From the first look at the catalogue to the return of a tool.
---

Most drills lie in a cupboard most of the time. So the neighbours of one street share theirs. This page explains how, with links to the details.

## Find a tool

Everybody can look through the [[TERM-catalogue]], without an account ([[REQ-browse]]). Only a [[TERM-reservation]] needs one, because somebody has to be responsible for the tool ([[ADR-005]]).

## Reserve it

The [[TERM-borrower]] chooses the days. From then on the tool is taken for these days, see [[REQ-reserve]]. The database makes sure of it ([[ADR-002]]), even if two people click at the same moment.

Plans change. A reservation can be cancelled or extended ([[REQ-change]]), but extended only if nobody else is waiting for the tool ([[ADR-006]]).

## Pick it up and bring it back

A [[TERM-volunteer]] hands out the tool on Saturday morning. This has to be quick, because the queue is long ([[REQ-handover]]).

The day before the end the borrower gets a reminder ([[REQ-remind]]). It can still go wrong: the risk we know best is [[R-001]].

## Afterwards

Nobody needs to know next year who had the hedge trimmer. After a year the names are deleted, see [[REQ-privacy]].
