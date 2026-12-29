import type { HandbookPage } from "../types";

// Ready-to-copy documents. Brackets mark what to fill in; anything legal is an outline for the lawyer to finish.

const base = { section: "templates", version: 1 } as const;
const MANAGERS: HandbookPage["audience"] = ["owner", "ops-manager", "shop-manager"];

export const TEMPLATES: HandbookPage[] = [
  {
    ...base, slug: "tpl-how-to", title: "Templates: how to use them", minutes: 2, audience: "all",
    summary: "The list of ready documents, how to fill them in, and which ones a lawyer must check first.",
    related: ["policy-records", "tpl-meeting", "tpl-incident", "tpl-offer-letter"],
    body: `Copy the text into a document, replace everything in brackets, then delete lines that don't apply. Print any page with the Print button.

| You need to | Use |
|---|---|
| Hire someone | Offer letter, employment contract outline |
| Deal with a work problem | Warning letter and improvement plan |
| Share private plans with an outsider | Confidentiality agreement |
| Agree terms with a supplier | Supplier agreement |
| Rent a shop | Site and lease checklist |
| Run a meeting | Meeting notes |
| Report an accident or loss | Incident report |
| Ask for an important decision | Decision memo |
| Start a project or campaign | Project brief |
| Describe how a job is done | Procedure page |
| Report your week | Weekly report |
| Keep track of important things | Registers |

## Before you send one
- [ ] No brackets left.
- [ ] Names, dates and amounts checked by a second person.
- [ ] Approved by the person allowed to approve it.
- [ ] Signed copy scanned and filed the same day.

## Legal documents
Offer letters, contracts, warnings, confidentiality and supplier agreements, and leases are **outlines**. The lawyer approves our standard version once, and again whenever the law or terms change. If the document will be used officially, ask the lawyer whether it must be in Nepali.

> **Rule:** never change an agreement by phone or chat. Write the change, and both sides sign it.`,
  },
  {
    ...base, slug: "tpl-offer-letter", title: "Template: job offer letter", minutes: 2, audience: MANAGERS, restricted: "people",
    summary: "The offer to send within a day of deciding, with pay, place, start date and what to bring.",
    related: ["hiring-process", "tpl-employment-contract", "hiring-new-joiner-setup"],
    body: `**[Date]**

**To:** [Name], [address]

**Subject:** Offer of employment as [job title]

Dear [Name],

We enjoyed meeting you, and we're pleased to offer you the job of **[job title]** at Asson.

| | |
|---|---|
| Place of work | [Shop or warehouse, address] |
| You'll report to | [Name, position] |
| Start date | [Date] |
| Type of employment | [Regular, fixed term until date, part time] |
| Trial period | [Up to 6 months] |
| Hours | [Days and times], up to 48 hours a week |
| Basic pay | Rs. [amount] a month |
| Allowances | Rs. [amount] a month for [what] |
| Social security | Contributions as the law requires |
| Festival allowance and leave | As the law and company policy give |

This offer depends on:
- [ ] seeing the originals of your citizenship certificate and qualifications;
- [ ] two satisfactory references;
- [ ] signing the employment contract before your first day.

On your first day, please bring: photos, citizenship copy, PAN, bank details, SSF number if you have one, and an emergency contact.

Please reply by **[date]** by signing below. If you have any questions, call [name] on [number].

We look forward to working with you.

[Name, position], for [company's registered name]

**I accept this offer:** name, signature, date.

## Notes for the manager (don't send)
- The owner approves pay before the offer goes out.
- Don't promise promotion, bonus or a permanent job unless it's written here.
- Tell the other applicants only after this one has said yes.`,
  },
  {
    ...base, slug: "tpl-employment-contract", title: "Template: employment contract outline", minutes: 4, audience: ["owner", "accountant"], restricted: "people",
    summary: "The parts a written employment contract should cover, with our usual terms and points for the lawyer.",
    related: ["tpl-offer-letter", "strat-compliance", "policy-overview", "sys-payroll"],
    body: `Everyone has a signed written contract before starting work. The lawyer turns this outline into our standard contract.

## Contents
1. **The two sides:** company's registered name, number and address; employee's name, address and citizenship number.
2. **The job:** title, main duties, who they report to, place, and when it may change.
3. **Kind and length:** regular, fixed term, project or part time. Start date. End date if there is one.
4. **Trial period:** up to 6 months, how it's reviewed, what happens at the end.
5. **Hours:** up to 8 a day and 48 a week, day off, breaks, how the roster is given, overtime agreed in advance and its rate.
6. **Pay:** basic, allowances, payday, bank account, deductions required by law.
7. **Social security and tax:** employee and company shares, tax taken from pay.
8. **Festival allowance, yearly increase and bonus:** as the law requires.
9. **Leave:** public holidays, home, sick, maternity, paternity, mourning. How to ask.
10. **Insurance:** accident and medical cover.
11. **Company property:** what's given and how it's returned.
12. **Confidentiality and data:** during and after the job.
13. **Work created for us:** designs, photos and documents belong to the company.
14. **Other work and conflicts of interest:** tell us first.
15. **Policies:** list them. The employee has read them.
16. **Discipline and complaints:** follow the policy and the law.
17. **Ending the contract:** notice on both sides, final pay, handing over.
18. **Law and disputes:** Nepali law; talk first, then the legal route.
19. **Signatures:** both sides and witnesses on every page, two copies.

## Attach
- [ ] Job description and first 90-day goals.
- [ ] Policy receipt.
- [ ] Equipment received.
- [ ] Emergency contact and bank details.

## Ask the lawyer
- Which kind of contract fits each job?
- How is overtime calculated, and what is the daily and weekly limit?
- What does the contract need to say in Nepali?
- Can we limit working for a competitor after leaving? Don't include it without advice.`,
  },
  {
    ...base, slug: "tpl-warning-letter", title: "Template: warning letter and improvement plan", minutes: 3, audience: MANAGERS, restricted: "people",
    summary: "A fair written warning with facts, expectations and support, plus a 30-day plan to help someone succeed.",
    related: ["policy-discipline", "hiring-reviews"],
    body: `Use after a private talk hasn't worked. The owner reads it before it's given. For serious misconduct, call the lawyer first.

## The letter
**[Date]** · Private

**To:** [Name], [job]

**Subject:** [First or final] written warning

On [date and time], [exactly what happened, with facts only]. This isn't in line with [policy or procedure].

We talked about this on [date]. You told us [their explanation].

From today, we expect:
1. [What must be different, in a way that can be measured]
2. [By when]

We'll help you by [training, a colleague, a change in shift].

We'll meet on [date] to look at progress. If it doesn't improve, the next step may be [next step in the policy].

You can answer in writing by [at least 7 days], and we'll keep your answer with this letter. You can appeal to [name].

[Manager's name and signature]

I've received this letter. Signing doesn't mean that I agree. [Name, signature, date]

## The 30-day improvement plan
| What must improve | Now | Goal | Help we give | Check on | Result |
|---|---|---|---|---|---|
| [Example: wrong items packed] | [6 a week] | [1 or fewer] | [Two days beside the lead] | [Date] | |

Meet every week for 15 minutes. Write one line: better, the same or worse.

## At the end
- Goals met: say well done, close the plan, and check after 60 days.
- Nearly: one extension, up to 30 days.
- Not met: go to the next step in the policy with the owner.

> **Tip:** describe behaviour, not character. Arrived after 10:15 on 4 days in June, not lazy.`,
  },
  {
    ...base, slug: "tpl-nda", title: "Template: confidentiality agreement", minutes: 2, audience: ["owner", "buyer", "marketing", "ops-manager"],
    summary: "A short outline to use before showing designs, prices, plans or data to someone outside the company.",
    related: ["supplier-selection", "partners-creators", "policy-data"],
    body: `Use it with designers, developers, agencies, factories and possible investors **before** sharing anything private. The lawyer approves our standard version.

**Between:** [Company's registered name, number, address] and [Name or company, number, address]

**Date:** [Date]

1. **Why we're sharing:** to discuss or carry out [purpose].
2. **What is private:** designs, patterns, samples, costs, suppliers, customers, sales, plans, passwords, system details, and anything marked private or that a sensible person would understand is private.
3. **What isn't:** what is already public, what you already knew and can prove, or what someone else gave you lawfully.
4. **You agree to:** use it only for this purpose; show it only to people who need it and who follow the same rules; keep it safe; not copy or make our designs for anyone else.
5. **If the law makes you share it:** tell us first, if you're allowed.
6. **Personal information:** none is shared unless we agree in writing how it's protected.
7. **Return:** give back or delete everything within 7 days when we ask, and confirm in writing.
8. **How long:** [3] years from today; personal information and trade secrets for as long as they're private.
9. **No promise:** neither side has to do business, and no rights to the designs are given.
10. **If it's broken:** we may ask for it to stop, and for our losses.
11. **Law:** Nepal; [court or place].

**Signed by both sides:** name, position, stamp, date.

## Before sharing
- [ ] Signed copy filed.
- [ ] Share only the part they need, with their name marked on it.
- [ ] No customer lists, and never a password by message.
- [ ] Note what was shared and when.`,
  },
  {
    ...base, slug: "tpl-supplier-agreement", title: "Template: supplier agreement and order terms", minutes: 3, audience: ["buyer", "owner", "accountant"],
    summary: "The terms to settle with every supplier, and the short version to put on each purchase order.",
    open: [{ label: "Purchasing", href: "/admin/purchasing" }], related: ["supplier-selection", "supplier-code", "product-samples", "product-inspection"],
    body: `The lawyer turns this into our standard agreement. Sign it once with each supplier. Each purchase order then sets out the goods and dates.

## The agreement covers
1. **Goods:** as the approved specification and sealed sample. No change without our written yes.
2. **Price:** currency, tax, what is included, how long it holds.
3. **Orders:** only written purchase orders count.
4. **Payment:** [30]% in advance at most, the rest [on passing inspection or 30 days after]. To the company's account only.
5. **Delivery:** place, date, packing, who pays for transport, who carries the risk.
6. **Late delivery:** price reduction of [1]% for each week, up to [10]%. We may cancel after [3] weeks.
7. **Inspection:** we may check during making and on arrival, using our quality limits.
8. **Faulty goods:** replaced, repaired or refunded within [7] days, with transport. This includes faults found later that inspection couldn't show.
9. **Recall:** the supplier pays costs caused by its fault.
10. **Labels and content:** true and legal. The supplier pays if they aren't.
11. **Designs and name:** ours stay ours. No extra pieces made, and no selling of rejects with our label.
12. **Code of conduct:** followed, with visits allowed.
13. **Other workshops:** only with our written permission.
14. **Privacy, events nobody can control, ending the agreement, disputes and law.**

## The short version on every purchase order
Goods must match the approved sample dated [date]. Delivery by [date] to [place]. We count and inspect before accepting. Payment as agreed, against a proper tax bill showing this order number. Late, short or faulty deliveries follow our supplier agreement.

## Before signing
- [ ] Registration and PAN copies on file.
- [ ] The person signing has the right to sign.
- [ ] Bank details confirmed by phone.
- [ ] Specification and Supplier code attached.
- [ ] Approved under Decision rights.`,
  },
  {
    ...base, slug: "tpl-lease-checklist", title: "Template: shop site and lease checklist", minutes: 4, audience: ["owner", "ops-manager", "accountant"],
    summary: "Score a location before falling in love with it, then settle the lease terms that protect us.",
    related: ["owner-new-shop", "strat-growth", "strat-unit-economics"],
    body: `## Part 1: count before you decide
Visit at least 4 times: weekday morning, weekday evening, Saturday, and in the rain.
| Check | Site A | Site B | Site C |
|---|---|---|---|
| People passing in 15 minutes, evening | | | |
| Share who look like our customers | | | |
| Neighbours that bring our customers | | | |
| Width of front, and clear view of the sign | | | |
| Size of sales floor and stockroom | | | |
| Rent each month, with all charges | | | |
| Expected net sales each month | | | |
| **Rent as a share of sales** | | | |

**Guide (proposed):** rent under 12% of net sales is good, 12% to 18% needs a strong reason, and above 18% we walk away.

## Part 2: the building
- [ ] Power supply and backup, water, toilet, internet from two companies.
- [ ] Two ways out, or one that is short and wide. Shutter works by hand.
- [ ] No damp, cracks or flooding. Building approval seen. Ask an engineer about earthquake safety.
- [ ] Deliveries can stop nearby. Night security.
- [ ] Step-free entrance, or room for a ramp.
- [ ] Sign allowed by the landlord and the municipality.

## Part 3: the owner of the building
- [ ] Ownership paper and citizenship seen. All co-owners agree.
- [ ] No bank or court claim that affects us.
- [ ] Past tenants called: why did they leave?

## Part 4: the lease
| Term | We want |
|---|---|
| Length | [5] years, with our right to renew |
| Rent start | After [1 to 2] months for fitting out |
| Increase | Fixed, up to [10]% every [2] years |
| Deposit | Up to [3] months, with a date for return |
| Leaving early | We may leave with [3] months' notice |
| Landlord ending it | At least [6] months, and payment for our fit-out |
| Repairs | Structure, roof and main services: landlord |
| Tax on rent | Who pays, written clearly |
| Use and competition | Clothing allowed; no direct rival in the same building |
| Disaster | No rent while we can't use it |
| Registration | Signed and registered where the law asks |

## Decide
- [ ] Break-even worked out in the planning workbook.
- [ ] Lawyer has read the lease.
- [ ] Money for the opening and 6 months is in the bank.
- [ ] Owner signs. Dates for renewal and notice go into the calendar.`,
  },
  {
    ...base, slug: "tpl-meeting", title: "Template: meeting notes", minutes: 1, audience: "all",
    summary: "A half-page record of decisions and actions, plus ready agendas for the weekly, monthly and one-to-one meetings.",
    related: ["sop-meetings", "tpl-weekly-report", "tpl-decision-memo"],
    body: `**Meeting:** [name] · **Date:** [date, start and end] · **Leader:** [name] · **Notes:** [name]

**Here:** [names] · **Goal:** By the end we'll have decided [what].

| Decision | Why | Who decided |
|---|---|---|
| | | |

| Action | Who | By when | Done? |
|---|---|---|---|
| | | | |

**Not decided, and who will settle it:** [text]

## Agenda: weekly review (45 minutes)
1. Last week's actions: 5 minutes
2. Numbers that are off target, and why: 15 minutes
3. Customers: one compliment, one complaint: 5 minutes
4. One problem to solve together: 15 minutes
5. Three actions: 5 minutes

## Agenda: monthly results (90 minutes)
1. Profit and cash against budget: 20 minutes
2. Shops and website: 20 minutes
3. Products: best, worst, buying: 20 minutes
4. People: hiring, leaving, training: 10 minutes
5. Risks and legal dates: 10 minutes
6. Decisions and actions: 10 minutes

## Agenda: one-to-one (30 minutes, every 2 weeks)
1. How are you?
2. What's going well, and what's in your way?
3. Progress on your goals.
4. One thing I can do better as your manager.
5. What you want to learn next.

Cancel anything else before you cancel a one-to-one.`,
  },
  {
    ...base, slug: "tpl-incident", title: "Template: incident report", minutes: 2, audience: "all",
    summary: "One form for injuries, theft, fire, damage, data leaks and near misses, filled in the same day.",
    open: [{ label: "Issues", href: "/admin/issues" }], related: ["sop-emergency", "sop-theft", "sop-health-safety", "sop-improvement"],
    body: `Fill in part 1 the same day. Write what you saw, not what you think. Give injury, theft and personal data reports to the manager or owner in private, not in an open issue.

## Part 1: what happened (person who saw it)
| | |
|---|---|
| Date, time and exact place | |
| Kind: injury, near miss, theft, fire, damage, data, threat, other | |
| Who was involved, with phone numbers | |
| Who saw it | |
| What happened, in order | |
| Injury and treatment given | |
| What was lost or damaged, and value | |
| What you did straight away | |
| Police, fire or ambulance called: time and name | |
| Photos and video saved: where | |
| Your name, signature, time | |

## Part 2: first check (manager, within 24 hours)
- [ ] Everyone is safe and has been contacted.
- [ ] The place or item is safe, or closed.
- [ ] Owner told. Insurance told, if there may be a claim.
- [ ] Evidence kept: video saved before it's deleted.
- [ ] Customer or family called back.

**How bad:** small, medium, serious. **Could it have been worse?** yes or no.

## Part 3: cause and fix (within 3 days)
| | |
|---|---|
| Why did it happen? Ask why until you reach something we can change | |
| Has it happened before? | |
| What stops it happening here | |
| Where else could it happen | |
| Who fixes it, and by when | |
| Checked after 30 days: did it work? | |

**Closed by:** [manager], [date]. Serious incidents are closed by the owner.`,
  },
  {
    ...base, slug: "tpl-decision-memo", title: "Template: decision memo", minutes: 2, audience: ["owner", "ops-manager", "shop-manager", "buyer", "accountant", "marketing"],
    summary: "One page that makes a big decision clear: the choice, options, numbers, risks and a recommendation.",
    related: ["strat-governance", "strat-goals", "sop-meetings"],
    body: `Use it for anything over Rs. 50,000, hard to undo, or affecting more than one team. One page. Send it the day before the meeting.

**Decision needed:** [One sentence, as a question] · **By:** [date] · **Who decides:** [name] · **Written by:** [name]

## 1. What I recommend
[One or two sentences. Say it first.]

## 2. Why now
[What is happening, with one or two facts. What happens if we do nothing.]

## 3. The options
| | Do nothing | Option A | Option B |
|---|---|---|---|
| What it is | | | |
| Cost at the start | | | |
| Cost each month | | | |
| Gain in a year | | | |
| Time needed | | | |
| Main risk | | | |
| Can we undo it? | | | |

## 4. What must be true for this to work
1. [The most important assumption, and how we know]
2. [The second]

## 5. What could go wrong
| Risk | Early sign | What we'd do |
|---|---|---|
| | | |

## 6. Who has been asked
[Names, and anyone who disagrees, with their reason]

## 7. How we'll know
[One number, a date, and the point at which we stop]

**Decision:** [yes, no, or yes with changes] · **Date** · **Signature**

**Look back on:** [date, 3 to 6 months later]. What did we expect, what happened, and what did we learn?

> **Tip:** if you can undo it cheaply, don't write a memo. Try it small and look at the result.`,
  },
  {
    ...base, slug: "tpl-project-brief", title: "Template: project brief", minutes: 2, audience: ["owner", "ops-manager", "marketing", "buyer", "shop-manager"],
    summary: "Agree the goal, limits, people, dates and risks before any work starts, then report in five lines a week.",
    related: ["campaign-playbook", "owner-new-shop", "tpl-decision-memo", "tpl-weekly-report"],
    body: `**Project:** [name] · **Leader:** [one name] · **Approved by:** [name, date]

| | |
|---|---|
| Problem or chance | |
| Goal: one number and a date | |
| Finished when | |
| Included | |
| **Not** included | |
| Budget | |
| Must not change | |

## People
| Name | Does what | Hours a week |
|---|---|---|
| | | |

## Steps
| Step | Who | Start | Finish | Needs first | Status |
|---|---|---|---|---|---|
| | | | | | |

Break anything longer than two weeks into smaller steps.

## Risks
| What could go wrong | How likely | What we do about it | Who |
|---|---|---|---|
| | | | |

## Start check
- [ ] Every person has said yes to their work and dates.
- [ ] The money is approved.
- [ ] We know who decides when we disagree.
- [ ] We've looked at notes from the last similar project.

## Weekly report in five lines
1. **Status:** green (on track), amber (at risk, with a plan), red (needs help).
2. **Done** this week.
3. **Next** week.
4. **Problems**, and the help needed.
5. **Money** spent against budget.

## Closing
- [ ] Goal reached? Compare the number.
- [ ] Work handed to the person who runs it from now on.
- [ ] Handbook updated.
- [ ] Three things to repeat, three to change.
- [ ] Thanks given by name.`,
  },
  {
    ...base, slug: "tpl-procedure", title: "Template: procedure page", minutes: 2, audience: MANAGERS,
    summary: "How to write a procedure that a new person can follow alone on their first day, and how to test it.",
    related: ["sop-improvement", "using-the-handbook"],
    body: `Copy this shape for every new procedure. One page, one job.

**Title:** Procedure: [what you'll do]

**For:** [jobs] · **Reading time:** [minutes] · **Responsible:** [name] · **Checked on:** [date]

**Why it matters:** [one sentence]

**Before you start:** [what you need, and who must have approved it]

## Steps
1. [Start with a verb. One action in each step.]
2. [Say what you should see when it's right.]
3. [Mark a danger or a rule with bold.]

## If something is different
| If | Then |
|---|---|
| [Common problem] | [What to do] |
| Anything else | Stop and ask [job] |

## Done right when
- [ ] [Result you can see or count]

**Measure:** [one number] · **Target:** [number]

## Writing well
- Watch someone good do the job first. Write what they do, not what you imagine.
- Short words and sentences. Name the button exactly as the screen does.
- Up to 10 steps. More means two procedures.
- Add a photo where words are hard.
- Leave out what never happens.

## Test it
1. Give it to someone who has never done the job.
2. Watch. Don't help.
3. Every question or pause is a fault in the page, not in the person.
4. Fix it and test again with someone else.

## Publish
Send it to the owner to be added to the handbook. If everyone must sign that they've read it, the manager creates the procedure in [Training](/admin/training) too.`,
  },
  {
    ...base, slug: "tpl-weekly-report", title: "Template: weekly report", minutes: 1, audience: ["ops-manager", "shop-manager", "buyer", "accountant", "marketing", "warehouse", "care"],
    summary: "Ten lines from each team lead before the Monday review, with the numbers each team reports.",
    related: ["sop-meetings", "owner-kpis", "strat-goals"],
    body: `Send by Sunday evening. Ten lines at most. Take the numbers from the system.

**Team:** [name] · **Week ending:** [date] · **From:** [name]

| Number | Target | This week | Last week |
|---|---|---|---|
| | | | |
| | | | |
| | | | |

1. **Best thing this week:**
2. **Biggest problem, and its cause:**
3. **What I'm doing about it, and by when:**
4. **Help I need, and from whom:**
5. **Next week's most important job:**
6. **People:** [absent, new, doing well, worried about]
7. **What customers said:**

## The three numbers for each team
| Team | Numbers |
|---|---|
| Shop | Net sales against target; pieces per sale; cash difference |
| Warehouse | Packed on time; wrong items; bin accuracy |
| Care | Replies on time; open cases; main reason for contact |
| Buying | Core sizes in stock; stock older than 90 days; late suppliers |
| Marketing | Cost for each delivered order; new customers; repeat rate |
| Finance | Bank balance; money owed to us; money we owe this week |
| Operations | Orders on time; shop score; open urgent issues |

> **Tip:** bad news early is good work. A problem we hear about on Sunday can be fixed on Monday.`,
  },
  {
    ...base, slug: "tpl-registers", title: "Template: company registers", minutes: 3, audience: ["owner", "accountant", "ops-manager"],
    summary: "The lists every company must keep up to date: contracts, licences, equipment, risks, gifts, access and more.",
    related: ["policy-records", "strat-compliance", "strat-risks", "policy-ethics"],
    body: `Keep these as sheets in the company folder, one tab for each. Each has one responsible person who checks it on the date shown.

| Register | Columns | Who | Check |
|---|---|---|---|
| **Licences and registrations** | Name, number, office, issued, ends, cost, where the original is | Accountant | Monthly |
| **Contracts and leases** | Other side, what for, start, end, notice date, value, signed copy | Owner | Monthly |
| **Insurance** | Company, policy number, what's covered, value, ends, claim phone | Owner | Quarterly |
| **Equipment** | Number, item, serial, place, user, bought, price, warranty | Operations | 6 months |
| **Subscriptions** | Service, for what, cost, renews, card or account, who uses it | Accountant | Quarterly |
| **Accounts and access** | System, who has access, level, two-step on, date removed. **No passwords** | Owner | Quarterly |
| **Keys and codes** | Key, who has it, given, returned | Shop manager | Quarterly |
| **Trademarks, designs, domains** | Name, number, class, filed, renews | Owner | Quarterly |
| **Risks** | Risk, score, action, who, by when | Owner | Quarterly |
| **Gifts and conflicts** | Date, person, what, value, decision | Owner | Quarterly |
| **Incidents** | Date, place, kind, how bad, cause, fix, closed | Operations | Monthly |
| **Training and first aid** | Person, course, date, renew by | Operations | Quarterly |
| **Decisions** | Date, question, decision, who, look back on | Owner | Quarterly |
| **Donations** | Date, to whom, what, value, proof | Accountant | Yearly |

## Dates that must never be missed
Put each into the shared calendar with reminders 90, 30 and 7 days before: lease notice, trademark renewal, licence, insurance, domain name, tax, audit, loan.

## The emergency file
One sealed envelope in the safe and one with a trusted person outside the company:
- [ ] Contacts: bank, lawyer, accountant, landlord, insurance, developer.
- [ ] Where registrations, contracts and backups are.
- [ ] Who may sign, and who leads if the owner can't.
- [ ] How to reach the password manager. Not the passwords themselves.

Check it every 6 months. Change it when anyone named in it leaves.`,
  },
];
