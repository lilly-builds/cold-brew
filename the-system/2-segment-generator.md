# The Segment Generator

The persona spine handles *who you are*. This handles *who you're talking to*.

Almost every business sells to a few **different types** of customer, and the same
message lands very differently across them — what keeps a busy clinic owner up at night
is not what keeps a gym owner up at night. This is the meta-prompt that turns your list
of customer types into a tailored **messaging module** for each one.

It's a prompt that writes prompts. Run it once and you've got a personalization system
for every audience you serve.

---

## How to use it

1. Make sure you've filled in your [persona spine](1-persona-spine.md) first.
2. In the prompt below, replace the example customer types with **your own** (2-6 of them).
3. Paste it into Claude. It returns one module per type, in a clean copy-paste format.
4. Drop each module in alongside the spine when writing to that type of customer.

> **Want it done for you?** [START-HERE](../START-HERE.md) runs this automatically.

---

## The generator prompt

```text
I'm building a personalized outreach system. You already have my persona spine (who I
am and what I offer). Now I need SEGMENT MODULES — tailored guidance for each different
type of customer I serve, so the messages feel written by someone who actually knows
that customer's world.

For EACH customer type I list, write 3 things:

### 1. SEGMENT BLOCK (goes in the system prompt) — 150-200 words
A dense, directive paragraph that tells you how to write for this type:
- Who the decision-maker usually is (their title, mindset, what they care about).
- How this business runs day-to-day (how they make money, team size, busy patterns).
- What language to use (the exact words this audience uses for their customers,
  their work, their pain — e.g. "patients" vs "clients" vs "members").
- Which detail to prioritize in the opening hook for this type.
- The pain that hits hardest for this type, and WHY it hurts (emotionally + logically).
- The ONE benefit of my offer to emphasize for this type.

### 2. SEGMENT GUIDANCE (goes in the user prompt) — 3-5 bullets
Sharp, specific instructions, e.g.:
- "Lead the hook with [specific detail] for this type."
- "Emphasize [specific benefit] because [reason specific to this customer]."
- "Use the word '[X]' not '[Y]'."
- "The pain that lands hardest here is [X] — frame it as [emotional + logical]."

### 3. EXAMPLE MESSAGE — one great message for a realistic (made-up) business
Use plausible invented details (owner name, business name, city, specifics). Follow my
persona spine's 4-beat structure exactly. 80-100 words. This teaches what "great" looks
like for this type.

## RULES FOR YOU
- Make each segment feel genuinely DIFFERENT — not the same message with nouns swapped.
  The pain, the language, and the example should feel native to that industry.
- Make Hook B (the provocative question) force quick mental math that lands on a number
  that stings — specific to that customer's economics.
- Never fabricate facts in the examples beyond the plausible made-up business details.
- Keep every example under 100 words. Short converts.

## MY CUSTOMER TYPES
(Replace these examples with your own 2-6 types. The more specific, the better.)

1. [Customer type #1] — [one sentence: who they are, how they make money, their #1 pain]
2. [Customer type #2] — [one sentence]
3. [Customer type #3] — [one sentence]

## OUTPUT FORMAT (use exactly this so I can copy-paste)
=== SEGMENT: [short_id] — [Name] ===
--- SEGMENT BLOCK (system prompt) ---
[150-200 words]
--- SEGMENT GUIDANCE (user prompt) ---
- [bullet]
- [bullet]
--- EXAMPLE MESSAGE ---
Context: [Business name] — [one-line description]
[the 80-100 word message]
Word count: [X]
```

---

## A worked set of example types (for inspiration)

Here's what "specific enough" looks like — these are the customer types from the
wellness-industry build this system came from. Notice how each line gives the model the
*economics* and the *pain*, not just a label. Swap in your own.

| Type | One-line description that makes the model smart |
|---|---|
| Med spa | Aesthetic treatments (injectables, laser); owned by an NP/MD; $300-2K per treatment; every missed call is a high-ticket client walking to a competitor. |
| Chiropractic | Recurring care plans, patients 2-3x/week; lean front desk; reactivating lapsed patients is the big revenue lever. |
| Massage therapy | Solo/small team; hands on a client all day so literally can't answer the phone; revenue = table utilization, an empty table is $0. |
| Recovery studio | Cryo/sauna/cold plunge; membership revenue; lots of "what is this?" inquiry calls; converting first-timers to members is the whole game. |

See a full filled-in version in **[examples/med-spa-worked-example.md](../examples/med-spa-worked-example.md)**.
