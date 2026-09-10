# Vanguard

### Intent-Aware Security for Autonomous Financial Agents

> **The agent can request the payment. Vanguard decides whether it is authorized.**

Vanguard is a runtime security and authorization layer for autonomous financial agents. It sits between an AI agent and the payment rail, evaluating every payment request against **user intent, spending policies, risk signals, and behavioral history** before allowing execution.

Instead of giving an autonomous agent direct authority to move money, Vanguard treats the agent's payment request as an **untrusted request that must earn authorization**.

---

## The Problem

Autonomous AI agents are increasingly capable of taking actions on behalf of users, including initiating financial transactions.

This creates a new security boundary:

```text
USER → AI AGENT → PAYMENT API → MONEY MOVES
