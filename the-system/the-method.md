# The Method — Why This Works

*A short read on the prompt-engineering pattern behind this repo. If you build with AI,
this part is for you — it generalizes far beyond outreach.*

Most people prompt an AI like they're typing a wish. This system treats prompting like
**designing a small program**: a stable core, swappable modules, and worked examples that
teach by demonstration. Three ideas do all the work.

---

## 1. Separate the invariant from the variable

There's a part of your message that never changes (who you are, your voice, your rules)
and a part that changes per audience (their world, their pain, their language).

- The **persona spine** is the invariant. Write it once.
- The **segment modules** are the variables. One per customer type.

At generation time you compose them: `spine + segment module + this specific lead`. Change
the audience and you swap *one* module instead of rewriting everything. This is the same
reason good software separates config from code — edit in one place, not fifty.

## 2. Push the rules into negative constraints

The quality of AI writing is decided less by what you tell it to do and more by what you
forbid. The spine's power is its **"never" list**: never fabricate, never list features,
never hedge, never use hype, never exceed the word cap.

Cold AI copy fails in predictable ways — it invents details, it lists everything, it
hedges, it bloats. Naming each failure mode and banning it is what separates output that
sounds human from output that sounds like a robot trying to sell you something.

## 3. Teach with examples, not adjectives

Telling a model "be warm and specific" does less than *showing* it one great message.
Each segment module carries a worked example — a few-shot demonstration of the target for
that exact audience. The model pattern-matches to the example far more reliably than to a
description of one.

---

## The shape, in one picture

```
        ┌─────────────────────┐
        │   PERSONA SPINE     │   ← invariant: who you are, voice, rules, structure
        │  (write once)       │
        └──────────┬──────────┘
                   │  compose at generation time
     ┌─────────────┼─────────────┐
     ▼             ▼             ▼
 ┌────────┐   ┌────────┐   ┌────────┐
 │segment │   │segment │   │segment │   ← variable: one module per customer type,
 │module A│   │module B│   │module C│      each carrying a worked example
 └────────┘   └────────┘   └────────┘
     │             │             │
     ▼             ▼             ▼
        a real lead's details  →  a personalized message
```

## Where else this pattern fits

Anywhere you write the same *kind* of thing for different audiences:

- Support replies across customer tiers
- Recruiting outreach across roles
- Sales decks across industries
- Onboarding emails across plan types
- Product copy across personas

Invariant spine + per-audience module + worked examples. That's the whole trick.
