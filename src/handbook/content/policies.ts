import type { HandbookPage } from "../types";

// Company policies. Staff-facing rules; the lawyer confirms the wording before they're signed (see strat-compliance).

const base = { section: "policies", version: 2 } as const;

export const POLICIES: HandbookPage[] = [
  {
    ...base, slug: "policy-overview", title: "Company policies: how they work", minutes: 3, audience: "all",
    summary: "The list of our policies, who they apply to, how you sign them and where to ask or complain.",
    related: ["conduct", "policy-discipline", "policy-harassment", "policy-ethics"],
    body: `Policies are the rules that apply to everyone: full time, part time, on trial, temporary, and the owner. The Code of conduct is the short version. These pages give the detail.

| Policy | In one line |
|---|---|
| Respect and harassment | Nobody is harassed here, and reporting is safe |
| Honesty, gifts and conflicts | No bribes, no hidden interests |
| Equal opportunity | Ability decides, nothing else |
| Discipline and grievance | Fair steps, and a way to be heard |
| Health and safety | Safe work, or no work |
| Customer and staff data | Use only what you need, share with nobody |
| Devices, accounts and social media | Company tools for company work |
| Travel and expenses | Agreed first, bills always |
| Records | What we keep, where and how long |
| Environment and community | Less waste, more use |

## What we ask of you
1. Read them in your first two weeks.
2. Ask about anything that isn't clear.
3. Sign the policy receipt, which goes in your staff file.
4. Read a page again when it changes: the handbook shows you.

## How policies change
The owner approves every policy. We review them every year and when the law changes. We tell everyone at least 14 days before a change, unless safety or the law needs it sooner.

## When a policy and the law differ
The law comes first. If a policy gives you more than the law does, you get the policy.

> **Status:** these policies are drafts until the owner approves them and the lawyer has confirmed that they meet Nepali law.`,
  },
  {
    ...base, slug: "policy-harassment", title: "Policy: respect and freedom from harassment", minutes: 5, audience: "all",
    summary: "What harassment is, how to report it safely, what happens next, and our promise that nobody is punished for speaking.",
    related: ["conduct", "policy-discipline", "policy-equality"],
    body: `Everyone who works here, applies here, supplies us or shops with us has the right to respect. Sexual harassment at work is also against Nepali law.

## What we don't accept
- Touching, or standing too close, when it isn't wanted.
- Sexual jokes, comments, gestures, messages, pictures or staring.
- Asking for a date again after a no.
- Offering or threatening anything about work in return for a personal favour.
- Insults, shouting, threats, humiliating someone, or leaving them out on purpose.
- Comments about caste, ethnicity, religion, region, body, disability, age, gender or whom someone loves.

It counts wherever it happens: shop, warehouse, chat group, trip, party. **What matters is the effect, not whether it was meant as a joke.** Customers must follow this too. Staff may stop serving someone who harasses them, and the manager takes over.

## If it happens to you
1. If you feel safe, say clearly: Stop. I don't like that.
2. Write down what, when, where and who saw it. Keep messages.
3. Tell any one of these: your manager, the owner, or the named contact person. Choose who you trust. It can be spoken or written.
4. You can also go to the police or the authorities at any time. You don't need our permission.

## What we do
| When | Step |
|---|---|
| Same day | Listen, make sure you're safe, separate people if needed without disadvantage to you |
| Within 3 days | Name two people to look into it, with no link to either side, at least one of them a woman |
| Within 15 days | Hear both sides and witnesses in private; decide |
| After | Tell both people the result; act; check on you after 1 and 3 months |

If the complaint is about the owner, the named contact person asks an outside lawyer to lead.

## Promises
- Only those who need to know are told.
- Anyone who punishes a person for reporting, or for being a witness, is disciplined.
- An honest report that can't be proved is never punished. A report made up on purpose is.

**If you see it, act:** interrupt, ask the person if they're all right, and report it.`,
    quiz: [
      { q: "A colleague keeps making jokes that make someone uncomfortable. They say it's only fun. Is it harassment?", options: ["No, it was a joke", "It can be: the effect matters, not the intention", "Only if a manager heard it"], answer: 1, why: "What matters is how the behaviour affects the person, not what was meant." },
      { q: "Who can you report to?", options: ["Only your manager", "Your manager, the owner or the contact person: your choice", "Only the police"], answer: 1, why: "You choose the person you trust, and you may also go to the authorities at any time." },
    ],
  },
  {
    ...base, slug: "policy-ethics", title: "Policy: honesty, gifts and conflicts of interest", minutes: 4, audience: "all",
    summary: "No bribes, the gift limit, private interests you must tell us about, and how to report something wrong.",
    related: ["conduct", "supplier-code", "policy-discipline", "strat-governance"],
    body: `## No bribes
We don't give, ask for or accept money, gifts or favours to get business, permission or special treatment. That includes small payments to speed up an official. If someone asks for one, say no politely and tell the owner.

## Gifts
| Gift | What to do |
|---|---|
| Tea, a calendar, sweets shared with the team | Fine |
| Worth up to Rs. 1,000 from a business contact | Fine once a year. Tell your manager |
| Worth more | Return it with thanks, or give it to the team. Record it |
| Cash, or anything during a price negotiation | Always refuse. Tell the owner |

Rs. 1,000 is proposed until the owner confirms it. Buyers and anyone choosing suppliers accept nothing beyond refreshments.

## Conflicts of interest
A conflict is when your private interest could affect your choice at work. Having one isn't wrong. Hiding one is. Tell the owner in writing if:
- you or a close relative own or work for a supplier, courier, landlord or competitor;
- you'd manage, hire or approve the pay of a relative or partner;
- you have another job, or sell clothes yourself;
- you want to use something you learned here for private profit.

The owner writes down the solution, usually that someone else decides.

## Honest records
- Every bill, count, time entry and report is true. No backdating, no invoice for a different amount, no second set of books.
- Pay the tax we owe. No cash sale without a bill.
- True claims to customers, banks and investors.

## Speaking up
Tell your manager, or the owner if it's about your manager. You may give no name, though that makes it harder to follow up. We answer within 7 days. Nobody loses a job, shift, pay or promotion for an honest report.

## A quick test
Would I be comfortable if my family, a customer and a tax officer all knew about it? If not, stop and ask.`,
    quiz: [
      { q: "A supplier offers you Rs. 5,000 for Dashain. What do you do?", options: ["Accept, it's a festival", "Refuse politely and tell the owner", "Share it with the team"], answer: 1, why: "Cash is never accepted, whatever the occasion. The owner needs to know a supplier offered it." },
      { q: "Your cousin wants to supply our bags. What do you do?", options: ["Tell the owner in writing and let someone else decide", "Say nothing if the price is good", "Refuse without telling anyone"], answer: 0, why: "A family link isn't wrong, but hiding it is. Someone without the link makes the choice." },
    ],
  },
  {
    ...base, slug: "policy-equality", title: "Policy: equal opportunity", minutes: 3, audience: "all",
    summary: "How we hire, pay, promote and treat people fairly, and how we make work possible for more people.",
    related: ["hiring-process", "policy-harassment", "hiring-reviews"],
    body: `Ability, effort and behaviour decide who we hire, pay and promote. Not caste, ethnicity, religion, region, language, gender, marriage, pregnancy, disability, age, politics, family or friends.

## In hiring
- The advert lists only what the job needs. No photo, age or marital status asked for.
- Two people interview, using the same questions and scores for everyone.
- We never ask about marriage, plans for children, religion or caste.
- Friends and relatives may apply. The person who knows them doesn't decide.

## In pay and promotion
- Equal pay for equal work. Each job has a pay range.
- Once a year the owner compares pay by gender for the same job and corrects differences without a good reason.
- Every open job is announced to our own team first, for at least 5 days.

## Making work possible
- Pregnancy: lighter work, time for check-ups, leave as the law gives, and the same job afterwards.
- New mothers: time and a private place for feeding.
- Disability: ask what would help. Many changes cost little: a chair, a different shelf height, written instructions.
- Religion and festivals: plan leave fairly, so the same people don't always work the big days.
- Late shifts: a safe way home for everyone, planned before the shift.

## For customers
Everyone is welcome and served in turn. Keep the entrance clear, offer a chair, and bring items to people who can't reach them.

## If it isn't fair
Tell your manager, or the owner. We use the same steps as for a grievance, and answer within 15 days.

## How we check
Once a year we look at who applied, who was hired, who was promoted and who left, by group. If one group does worse at a step, we change that step.`,
  },
  {
    ...base, slug: "policy-discipline", title: "Policy: discipline and grievance", minutes: 5, audience: "all",
    summary: "Fair steps when work or behaviour isn't good enough, what counts as serious, and how to complain or appeal.",
    related: ["conduct", "hiring-reviews", "tpl-warning-letter", "hiring-leaving"],
    body: `Most problems are solved by talking early. These steps are for when that isn't enough. **Nobody is dismissed on the spot.** Before any warning, suspension, deduction or dismissal, the manager checks the current law with the owner and lawyer.

## Is it can't or won't?
- **Can't:** training, clearer instructions, more practice, another task.
- **Won't:** the steps below.

## The steps
| Step | When | What |
|---|---|---|
| 1. Talk | First small problem | Private talk, note kept |
| 2. Written warning | It continues | Letter: facts, what must change, by when, help given |
| 3. Final warning | No change | Owner present; says what happens next |
| 4. Decision | Still no change, or serious misconduct | Owner decides after hearing the person and taking legal advice |

## Always
1. Collect facts first: what, when, proof, witnesses.
2. Tell the person in writing what is claimed, and give them time to answer: at least 7 days.
3. They may bring a colleague.
4. The person who investigates isn't the person who decides, where possible.
5. Similar cases get similar results.
6. Give the decision in writing, with how to appeal.

## Kinds of misconduct
| Small | Serious |
|---|---|
| Late without telling us | Theft, fraud, false records |
| Untidy, phone on the floor | Violence, threats, harassment |
| Missing a procedure once | Working drunk or drugged |
| | Sharing customer data or passwords |
| | Putting people in danger on purpose |

For serious claims, the owner may ask someone to stay at home while the facts are checked. The lawyer confirms the pay and the longest time allowed.

## We never
Take a fine from pay for a mistake without a legal basis, shout at or shame someone, hold back pay or papers, or force someone to resign.

## If you have a complaint
1. Talk to your manager, or the owner if it's about your manager.
2. If it isn't solved in 7 days, write it down.
3. The owner meets you within 7 days and answers in writing within 15.

## Appeal
Write within 7 days. Someone who wasn't part of the decision looks again, with an outside adviser if needed. This doesn't take away your right to go to the Labour Office or court.`,
  },
  {
    ...base, slug: "policy-safety", title: "Policy: health and safety", minutes: 3, audience: "all",
    summary: "What the company promises, what each person must do, training, and how we learn from every injury.",
    related: ["sop-health-safety", "sop-emergency", "tpl-incident"],
    body: `Everyone goes home as healthy as they came. If a job can't be done safely, it isn't done.

## Who does what
| Who | Duty |
|---|---|
| Owner | Provides money, equipment, insurance and time for safety; reads every injury report |
| Location manager | Daily and monthly checks, drills, training, quick repairs |
| Everyone | Works safely, uses the protection given, reports dangers, stops unsafe work |
| Contractors | Follow our rules on our sites, and show their own cover |

## Training
| When | What |
|---|---|
| First day | Exits, meeting point, extinguisher, first aid box, whom to tell |
| First week | Lifting, ladder, cutter, steamer for your job |
| Every 3 months | Drill |
| Every year | Refresher; first aid for named people |

## What we provide
- Safe floors, light, air, water and clean toilets.
- Gloves, trolley, step ladder and mask where the job needs them, at no cost to you.
- Accident and medical cover as the law requires.
- Breaks and rest days.

## Safety committee
The law asks for one once 20 or more people work with us. Until then, one person in each location is the safety contact and collects ideas. The lawyer confirms when and how to set it up.

## When someone is hurt
1. Help them.
2. Make the place safe.
3. Report the same day.
4. Find the cause within 3 days. Ask what allowed it, not who to blame.
5. Fix it everywhere, not only there.
6. Support the person's treatment, pay and return to work.

## We measure
Injuries, near misses reported, checks done on time, days since the last open danger. More near-miss reports are a good sign: people are looking.`,
  },
  {
    ...base, slug: "policy-data", title: "Policy: customer and staff information", minutes: 4, audience: "all",
    summary: "What we collect and why, who may see it, what you must never do, and the steps if information leaks.",
    related: ["sop-security", "owner-access-security", "shop-policies", "policy-records"],
    body: `People trust us with their name, phone, address and what they buy. We protect it as we would our own.

## The rules
1. **Collect only what we need.** No citizenship number to sell a shirt.
2. **Say why** we're asking, and respect a no.
3. **Use it only for that reason.** A phone number given for a delivery isn't for adverts.
4. **Open only what your job needs.** Every look is recorded.
5. **Keep it in the system.** Not in notebooks, private phones, chat groups or your own spreadsheet.
6. **Delete it** when we no longer need it and no law makes us keep it.

## Never
- Take a photo or screenshot of customer details for private use.
- Look up a friend, neighbour, celebrity or former partner.
- Read out an address or order to a caller before checking who they are.
- Call or message a customer for personal reasons.
- Give information to anyone outside, even the police, without telling the owner first. The owner checks the request with the lawyer.

## Checking a caller
Ask for the order number **and** the phone number on it. If anything doesn't fit, call back on the number in the order.

## Cameras
For safety only. Signs tell people. Never in fitting rooms, toilets or staff changing areas. Only the manager and owner may watch, for a reason they write down. Recordings are deleted after 30 days unless needed as evidence.

## Staff information
Pay, health, reviews and family details are private. Only the owner, accountant and your manager see what they need. You can ask to see and correct yours.

## When a customer asks
They may see, correct or delete their information, or stop marketing. They can do it themselves under **Account → Profile**; if they ask us, pass it to care the same day. The owner downloads or deletes it on the customer's page.

## If something leaks
A lost phone, a wrong email or a strange login: **tell the owner within one hour**, even if it was your mistake. The owner closes the gap, finds out who is affected, calls the lawyer, and tells people what to do. Hiding a leak is serious misconduct. Reporting one quickly isn't.`,
    quiz: [
      { q: "A man calls and asks for his wife's delivery address. What do you do?", options: ["Tell him, he's family", "Check the order number and phone, and don't read out the address", "Send it by SMS"], answer: 1, why: "We can't know who is calling. Reading out an address could put someone in danger." },
      { q: "You sent a customer's details to the wrong person. What now?", options: ["Hope they don't notice", "Tell the owner within one hour", "Delete your sent message and move on"], answer: 1, why: "Fast reporting lets us limit the harm. Honest mistakes reported quickly aren't punished." },
    ],
  },
  {
    ...base, slug: "policy-devices", title: "Policy: devices, accounts and social media", minutes: 3, audience: "all",
    summary: "Using company equipment and accounts, your own phone at work, AI tools, and what you post about Asson.",
    related: ["sop-security", "sop-it-support", "policy-data", "brand-voice"],
    body: `## Company equipment
- It's for work. Short private use in a break is fine if it costs nothing and is legal.
- You look after it. Report loss or damage the same day.
- No new programs without asking. No unknown USB sticks.
- It stays the company's property, and so does the work made on it. Give everything back when you leave.
- For security, the company can see activity in its own systems. We don't read your private accounts.

## Your own phone
- Away on the shop floor, except for work.
- If you use it for work: screen lock on, updates on, and customer details stay in the system.
- You can say no to putting your private number on anything public.

## Company accounts
- Social media, email, advertising and domain accounts belong to the company and are opened with a company email address.
- At least two people can get in. The owner is always one of them.
- Two-step sign-in is on. Access ends the day someone leaves.

## AI tools
- Useful for drafts, translations and ideas.
- Never paste customer, staff, pay, supplier price or password details into them.
- Check every fact, price and Nepali sentence before using it. You're responsible for the result.
- Never create fake reviews, fake customers, or pictures that show our clothes as better than they are.

## Social media
**Your own account:**
- You're free to have opinions. Make clear they're yours.
- You may share our public posts. Say that you work here if you recommend our clothes.
- No customers, colleagues without their yes, unreleased products, sales numbers or arguments.
- Something wrong at work? Tell us first, so we can fix it. This doesn't limit your legal rights.

**Our account:**
- Only named people post. Follow How we write and speak.
- Before posting, check: true, kind, allowed, right account.
- Posted something wrong? Take a screenshot, correct it openly and tell marketing.`,
  },
  {
    ...base, slug: "policy-expenses", title: "Policy: travel, expenses and staff purchases", minutes: 3, audience: "all",
    summary: "What the company pays for on work trips, limits, advances, and how staff buy our clothes.",
    related: ["sop-spending", "strat-governance", "conduct"],
    body: `Spend the company's money as carefully as your own. **The limits are proposed until the owner confirms them.**

## Work trips
Ask your manager before booking: where, why, cost, what we'll gain.
| Cost | We pay |
|---|---|
| Local travel for work | Bus, shared ride or motorbike distance rate; taxi when carrying stock or late at night |
| Long distance | Bus. Flight when it saves a working day and is approved |
| Room | Clean and safe, up to Rs. 2,500 a night in Nepal |
| Food | Up to Rs. 1,000 a day |
| Trips abroad | Budget approved by the owner, by country |

Travelling to and from your normal workplace isn't included. Neither are alcohol, fines, private calls or family costs.

## Advance
Ask 3 days before. Return the rest with bills within 7 days of coming back. No new advance while one is open.

## Safe travel
- Drive only with a licence, helmet or seat belt, and never tired or after alcohol.
- No long-distance night bus if there's another choice.
- Tell someone your plan. Carry as little cash as possible.
- Women travelling choose the room, and never have to share a room or travel alone with someone they don't feel safe with.

## A buying trip needs a report
Within 3 days of return: suppliers seen, prices, samples, photos, spending, next steps.

## Buying our clothes
- The staff discount and monthly limit are set by the owner.
- A colleague rings it up, with the system's staff discount.
- For you and close family. Not to sell again.
- Not on new products in their first week, or on the last piece in a size a customer wants.
- Return rules are the same as for customers.

## Uniform
The company provides it. Keep it clean. Give it back, or pay an agreed fair price, when you leave.`,
  },
  {
    ...base, slug: "policy-records", title: "Policy: records and documents", minutes: 4, audience: ["owner", "accountant", "ops-manager", "shop-manager", "buyer"],
    summary: "Which documents we keep, where, for how long, who may see them, and how to destroy them safely.",
    related: ["policy-data", "strat-compliance", "sys-vat-year", "tpl-registers"],
    body: `A company that can't find its papers can't defend itself. **The times below are proposed. The accountant and lawyer confirm them.**

| Record | Keep | Where | Who may see |
|---|---|---|---|
| Company registration, shares, minutes | Always | Safe and scanned copy | Owner, accountant |
| Sales and purchase bills, VAT, tax | At least 7 years | System and finance folder | Owner, accountant |
| Bank statements, cash records | At least 7 years | Finance folder | Owner, accountant |
| Contracts and leases | 7 years after they end | Legal folder | Owner, accountant |
| Staff file, pay, SSF | 7 years after leaving | Locked staff folder | Owner, accountant |
| Applicants not hired | 6 months | Hiring folder | Those hiring |
| Injury reports | 7 years | Safety folder | Owner, manager |
| Supplier specifications and inspections | 5 years after the last sale | Product folder | Buyer, owner |
| Customer orders | As tax law needs | System | By job |
| Camera recordings | 30 days | Recorder | Manager, owner |
| Trademark and designs | Always | Legal folder | Owner |

## Names that can be found
Date first, then kind, who and version. Example: 2083-09-12 lease New Road signed. No final-final-2.

## Rules
- One master copy. A signed paper is scanned the same day.
- Papers for the owner's private life are kept apart.
- Never change or destroy a record because of an inspection, claim or dispute. When there is one, the owner writes: keep everything about this.
- Nobody signs a blank or half-empty document.

## Destroying
Once a year, in Shrawan, list what has passed its time. The owner approves. Shred paper with personal details, delete files and copies, and note the date.

## Backup test
The system is backed up daily. Every 3 months, open one restored backup and one old bill to prove it works. The folders outside the system need a second copy in another place too.`,
  },
  {
    ...base, slug: "policy-environment", title: "Policy: environment and community", minutes: 3, audience: "all",
    summary: "Practical steps to waste less, make clothes last longer and be a good neighbour, with honest claims only.",
    related: ["product-packaging", "supplier-code", "brand-voice"],
    body: `The most useful thing a clothing company can do is make clothes people wear for years, and not make what nobody buys.

## Make less waste
| Area | What we do |
|---|---|
| Buying | Small first orders; reorder what sells |
| Quality | Strong seams, spare button, true fabric |
| Unsold stock | Move to another shop, mark down, bundle, then give away. **We never burn or dump wearable clothes** |
| Faulty stock | Repair, sell as a second with the fault shown, use for training, then recycle |
| Packaging | Smallest bag, paper where possible, reuse supplier cartons |
| Hangers | Reuse. Send them back with transfers |
| Energy | LED lights, off at closing, heater and cooler only when needed |
| Transport | Fill the transfer box; combine trips |

## Help customers keep clothes longer
- Care advice on every product and in every parcel.
- A simple repair service: buttons and hems. Start in one shop and measure the use.
- Later: take back old Asson clothes for reuse, once a trusted partner is found.

## Community
- Give wearable stock to a checked local organisation twice a year, before winter and after a disaster. Record what and to whom.
- Offer training places to young people starting their first job.
- Keep the street in front of the shop clean. Keep music and signs reasonable.
- No donation to a political party in the company's name.

## Honest claims
Don't write eco-friendly, green or sustainable. Say the fact: This bag is made from paper. This shirt is 100% cotton.

## Measure once a year
Pieces thrown away, unsold stock as a share of buying, packaging per order, electricity per shop, pieces repaired and given.`,
  },
];
