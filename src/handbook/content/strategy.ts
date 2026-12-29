import type { HandbookPage } from "../types";

// Company strategy and plans. Open to owner and finance only, except the one-page strategy and customer pages,
// which everyone should know.
// Figures marked "proposed" are starting points for the owner to confirm (all listed on strat-decisions).

const base = { section: "strategy", restricted: "finance", version: 1 } as const;

export const STRATEGY: HandbookPage[] = [
  {
    ...base, slug: "strat-one-page", title: "The strategy on one page", minutes: 4, audience: "all", restricted: undefined,
    summary: "Where we compete, how we win, what we refuse to do, and the five priorities everything else serves.",
    related: ["strat-customers", "strat-growth", "strat-goals", "welcome"],
    body: `**Aim:** become the brand Nepal trusts for clothes that look right, feel right and last, in all 77 districts.

## Where we compete
| Choice | Our answer |
|---|---|
| Customer | People aged about 18 to 40 who want to look good without effort and have been let down by poor fabric |
| Product | A small range of classic pieces, menswear first, then women and kids once menswear runs well |
| Price | Fair: clearly above market-stall quality, clearly below imported brands |
| Channels | Our website, our shops, and social media that leads to both. One stock, one set of prices |
| Place | Kathmandu Valley first for speed, the whole country by courier, shops where online demand proves itself |

## How we win
1. **Fabric people can trust.** Every product states its fabric honestly and passes the same quality check.
2. **Fewer, better designs.** Deep stock in the sizes that sell, instead of hundreds of designs with missing sizes.
3. **Kept promises.** Accurate stock, delivery on the day we said, easy returns.
4. **One operating system.** Every shop runs the same way, so the tenth shop is easier to open than the second.
5. **Real numbers.** We know the true profit of each product, shop and order, and act on it weekly.

## What we don't do
- Compete on being cheapest, or copy other brands' logos and designs.
- Add a product that isn't better than what we already sell.
- Open a shop before the last one is stable and the money for it is in the bank.
- Sell through anyone who won't protect our price and quality.
- Run any part of the business outside the system.

## The five priorities
| Priority | How we know it's working |
|---|---|
| Product people come back for | 30% or more order again within 6 months |
| Reliable service nationwide | 95% or more delivered on the promised day |
| Healthy profit on each order | Gross margin of 45% or more, and a positive margin after delivery and returns |
| A repeatable shop | A new shop makes a profit within 6 months of opening |
| People who can run it without the owner | Every job has a trained deputy |

> **Rule:** when two good ideas compete, choose the one that serves a priority higher on this list.`,
  },
  {
    ...base, slug: "strat-customers", title: "Customers, competitors and our position", minutes: 5, audience: ["owner", "marketing", "buyer", "accountant"], restricted: undefined,
    summary: "Who buys from us and why, who else they could choose, and the research to do every quarter.",
    related: ["strat-one-page", "brand-book", "product-range"],
    body: `## The customers we design for
| Who | What they need | What wins them |
|---|---|---|
| **The Valley professional**, 22 to 35 | Look sharp without effort, fast delivery | Classic outfits, true sizes, next-day delivery |
| **The shopper outside the Valley**, 18 to 35 | Good clothes the local market doesn't stock | Cash on delivery, clear delivery dates, honest photos |
| **The gift buyer** | A safe choice and an easy exchange | Size help, simple exchange, good packaging |
| **The social shopper** | From a video to a bag in seconds | Price, sizes and stock visible at once |

## Who else they can choose
| Alternative | Their strength | Our answer |
|---|---|---|
| Local market shops | Low price, bargaining, try it on now | Known fabric, fixed fair price, returns |
| Instagram and TikTok sellers | Trends, personal chat | Real stock, bills, returns, reliable delivery |
| Large marketplaces | Huge range, discounts | A curated range, one quality standard |
| Imported and international brands | Status, finish | Close to the finish at a much lower price |
| Nepali clothing brands | Local pride | Better basics, wider reach, better service |

## Our position in one sentence
For people in Nepal who want to look good every day, Asson makes classic clothes in fabric you can trust, at a fair price, delivered anywhere, and we put it right if it isn't.

## Research every quarter
- [ ] Call 20 customers: 10 who came back and 10 who didn't. Ask why they bought, what nearly stopped them, and what they wore it for.
- [ ] Buy one shirt, one T-shirt and one pair of trousers from three competitors. Wash each five times. Compare fabric weight, shrinkage, colour and stitching with ours.
- [ ] Record competitors' prices for our eight core products.
- [ ] Read every return reason, every review under four stars, and the searches that found nothing.
- [ ] Write one page: what changed, what we'll do, who does it.

> **Why:** the competitor table is our working view, not measured research. The quarterly research is what keeps it true.`,
  },
  {
    ...base, slug: "strat-day-one", title: "The first 100 days: setting the company up properly", minutes: 7, audience: ["owner", "accountant"],
    summary: "Everything to put in place from day one, in order: legal, money, people, product, shop, systems and launch.",
    related: ["strat-compliance", "owner-launch", "strat-cash", "strat-decisions"],
    body: `Work through this in order. Each part has one owner and a finish date. Legal steps are confirmed with our lawyer and accountant first (see Legal and compliance calendar).

## Days 1 to 20: the legal and money base
- [ ] Company registered, with the share register and shareholder agreement signed.
- [ ] PAN and VAT registration; ward or municipality business registration for every place we work from.
- [ ] E-commerce listing on the Department of Commerce portal, and our registration details shown on the website.
- [ ] Trademark application for the Asson name and logo in the clothing class.
- [ ] Employer registration with the Social Security Fund.
- [ ] Company bank account; two people needed for large payments; owner's money kept separate from the company's.
- [ ] Accountant and lawyer appointed, with written scope and fees.
- [ ] Insurance quotes: stock, fire and earthquake, theft, cash in transit, staff accident and medical.

## Days 10 to 40: people and rules
- [ ] Organisation chart for the first stage, and who decides what (Decision rights and limits).
- [ ] Contracts, code of conduct and policies issued and signed.
- [ ] First hires: shop manager, cashier, warehouse, customer care. Each has a named backup.
- [ ] Everyone added in Team & access with their own login; onboarding paths started.

## Days 20 to 60: product and supply
- [ ] First range agreed (Range plan), with samples approved and sealed.
- [ ] Two suppliers for every core product; supplier agreement signed; first delivery inspected.
- [ ] Labels, price tags, packaging and care cards ready.
- [ ] Photos, fabric and size measurements for every product.
- [ ] Opening stock counted into the system, not typed from an invoice.

## Days 40 to 75: shop and systems
- [ ] Shop fitted to the store standard; price list and registration certificate displayed; safety equipment in place.
- [ ] Every item on Launch readiness closed.
- [ ] Courier, SMS and backup internet tested with real parcels and messages.
- [ ] Practice week: 50 test orders, 20 returns, 5 full day closings, one restored backup.

## Days 75 to 100: open carefully
1. **Friends and family week:** up to 50 real orders. Fix everything they notice.
2. **Soft opening:** open to the public without advertising for two weeks. Target: every order right, every day closed.
3. **Launch:** advertising starts only when two weeks in a row meet the launch gate.

## The launch gate
| Check | Needed for two weeks in a row |
|---|---|
| Orders delivered on the promised day | 95% or more |
| Stock matches a count of 100 items | 99% or more |
| Days closed and locked the same day | 100% |
| Cash differences | All explained |
| Customer messages answered in time | 95% or more |

> **Rule:** don't spend on advertising to send customers into a process that isn't working yet.`,
  },
  {
    ...base, slug: "strat-growth", title: "Growth plan: from one shop to every district", minutes: 6, audience: ["owner", "accountant"],
    summary: "Five stages of growth, what the company looks like at each, and the gate to pass before the next.",
    related: ["owner-new-shop", "strat-organisation", "strat-unit-economics", "strat-cash"],
    body: `We grow in stages. A stage ends when its gate is met, not on a date. Growing before the gate copies problems into more places.

| Stage | What we run | Main job | Proposed time |
|---|---|---|---|
| **1. Prove** | 1 shop, 1 warehouse, website | Get product, service and profit per order right | Year 1 |
| **2. Repeat** | 2 to 4 shops in the Valley and Pokhara | Prove a shop can run without the owner | Year 2 |
| **3. Spread** | 5 to 15 shops in main cities, second warehouse | Regional managers, own quality team | Years 3 to 4 |
| **4. Cover** | 15 to 40 shops, dealers in smaller districts | Presence in all seven provinces | Years 4 to 6 |
| **5. Lead** | Own production for core products, export trial | Lowest cost for the best quality | Year 5 onwards |

## The gates
| To move to | All of these must be true |
|---|---|
| Stage 2 | 6 months of profit after all costs; 30% repeat customers; owner away 2 weeks with no drop in standards |
| Stage 3 | Every shop profitable within 6 months of opening; shop score of 85 or more on average; 6 months of fixed costs in the bank |
| Stage 4 | Regional managers run their area for 6 months; stock accuracy of 99.5% everywhere; second warehouse on time |
| Stage 5 | One core product sells enough every month to fill a production line; quality team rejects under 2% of deliveries |

## Where to open next
Score each district from 1 to 5 and open the highest score first.
| Factor | Weight | Where to look |
|---|---|---|
| Online orders per 1,000 people | 30% | Insights, Network |
| Repeat customers there | 15% | Customers |
| Rent as a share of expected sales | 20% | Site quotes |
| Distance from the warehouse and delivery reliability | 15% | Deliveries |
| A ready manager | 20% | Team onboarding |

## What must be ready before we double
- [ ] A trained deputy for every manager.
- [ ] Two approved suppliers for every core product.
- [ ] Warehouse able to ship three times a normal day.
- [ ] The system tested at the next stage's volume.
- [ ] Money for the opening plus 6 months of costs, without using money owed to suppliers.

## When to close or fix a shop
A shop that misses its plan for 3 months gets a written 90-day plan. If it still loses money after that, the owner decides to move, shrink or close it. Closing a weak shop protects the strong ones.

> **Why:** many retailers fail by opening too fast, not too slowly. The gates keep the speed honest.`,
  },
  {
    ...base, slug: "strat-unit-economics", title: "Profit per order, product and shop", minutes: 6, audience: ["owner", "accountant", "buyer"],
    summary: "How to work out what we truly earn on each order, how much a customer is worth, and when a shop breaks even.",
    open: [{ label: "Finance", href: "/admin/finance" }], related: ["product-pricing", "strat-cash", "sys-finance", "strat-growth"],
    body: `Sales can grow while the company loses money. These sums show the truth. Always take **VAT out of the price first**: a price of Rs. 1,130 contains Rs. 130 of VAT.

## An example online order
These are example figures, not our results.
| Line | Rs. |
|---|---|
| Price paid by the customer | 2,260 |
| Less VAT (13 parts of every 113) | 260 |
| **Net sale** | **2,000** |
| Less cost of the product, landed | 1,000 |
| **Gross profit (50% of net sale)** | **1,000** |
| Less packaging | 40 |
| Less delivery we pay | 130 |
| Less cash collection and payment fees | 30 |
| Less share of failed deliveries and returns | 80 |
| Less advertising for this order | 250 |
| **Left to pay for shops, salaries and profit** | **470** |

## The measures
| Measure | How to work it out | Healthy (proposed) |
|---|---|---|
| Gross margin | (Net sale less landed cost) divided by net sale | 45% or more |
| Contribution per order | Net sale less every cost that order causes | 20% or more of net sale |
| Cost to win a customer | Advertising divided by new customers | Less than first-order contribution before advertising |
| Customer value in a year | Orders per year times contribution per order | 3 times the cost to win them |
| Payback | Months until a customer's contribution covers the cost to win them | 6 months or less |
| Stock turn | Cost of goods sold in a year divided by average stock at cost | 4 or more |

## When does a shop break even?
**Break-even sales = monthly fixed costs divided by contribution rate.** If rent, salaries, power and other fixed costs are Rs. 300,000 a month and the shop keeps 40% of net sales after product cost and other variable costs, it needs Rs. 750,000 of net sales a month. That is about Rs. 847,500 at the till with VAT.

## What to do with a weak number
1. Low gross margin: renegotiate cost, change the fabric supplier, raise the price, or stop the product.
2. High delivery cost: raise order size with outfit suggestions before raising fees.
3. Many refusals: confirm by phone sooner and limit cash on delivery where it keeps failing.
4. Costly advertising: stop the weakest third each week and spend on repeat customers.

Use the planning workbook (docs/planning/Asson-Financial-Plan.xlsx in the project; ask the owner for a copy) to test changes before making them.

> **Rule:** no discount, free delivery offer or new shop is approved without working out its effect here.`,
  },
  {
    ...base, slug: "strat-cash", title: "Cash and funding plan", minutes: 5, audience: ["owner", "accountant"],
    summary: "How we make sure the company never runs out of money: the 13-week forecast, reserves, stock limits and funding rules.",
    open: [{ label: "Payables", href: "/admin/payables" }], related: ["strat-unit-economics", "sys-cash", "sys-payables", "strat-risks"],
    body: `Profitable companies close because they run out of cash. In clothing, money sits in stock for months before it returns.

## The 13-week cash forecast
Every Monday the accountant updates it and the owner reads it.
| Line | Where the number comes from |
|---|---|
| Opening bank and safe balance | Bank and Cash |
| Money in: shop sales, courier remittances | Last 4 weeks' average, adjusted for festivals |
| Money out: suppliers | Payables by due date |
| Money out: salaries, SSF, tax, VAT, rent | Calendar of fixed dates |
| Money out: new stock and openings | Approved purchase orders |
| **Closing balance each week** | Must stay above the reserve |

## The proposed rules
- **Reserve:** keep 3 months of fixed costs in the bank. Never use it for stock.
- **VAT, TDS and SSF are not our money.** Move them to a separate account every week.
- **Stock limit:** total stock at cost is no more than 4 months of expected cost of sales, except before Dashain.
- **Courier money:** chase any remittance more than 7 days late. Pause a courier who is 14 days late.
- **Suppliers:** pay on the agreed date. Ask for 30 days after three good orders.
- **Owner's withdrawals:** a fixed monthly amount, never cash from the till.

## Warning lights
| Light | Sign | Action |
|---|---|---|
| Green | Above reserve for all 13 weeks | Carry on |
| Amber | Goes below reserve within 13 weeks | Freeze non-essential buying; mark down slow stock; chase money owed |
| Red | Goes below one month of fixed costs | Owner approves every payment; talk to suppliers and bank before missing a date |

## Paying for growth
Use money in this order: our own profit, supplier credit, a working-capital loan for seasonal stock, a term loan for shop fit-out, then an investor.
- Borrow for stock only when it will sell before the loan is due.
- Match the loan to the asset: short loans for stock, longer loans for fit-out.
- Before taking an investor, have two years of clean accounts, signed contracts, the trademark, and a clear use for the money.

> **Rule:** a new shop needs its full opening cost and 6 months of running costs in the bank before the lease is signed.`,
  },
  {
    ...base, slug: "strat-organisation", title: "Organisation plan: who we need at each stage", minutes: 5, audience: ["owner", "accountant"],
    summary: "Teams, reporting lines and hiring order from the first ten people to several hundred.",
    related: ["strat-growth", "strat-governance", "hiring-process", "roles-and-access"],
    body: `## Teams by stage
| Team | Stage 1: up to 15 people | Stage 2: 15 to 50 | Stage 3: 50 to 200 | Stage 4: 200 or more |
|---|---|---|---|---|
| Leadership | Owner | Owner, operations manager | Heads of retail, online, product, finance, people | Leadership team, board with outside members |
| Shops | Manager and cashiers | Manager and deputy per shop | Regional managers for 6 to 10 shops | Head of retail, regional teams |
| Warehouse | 1 to 2 people | Lead and shifts | Warehouse manager, stock control | Two or more sites, planning team |
| Product | Owner and buyer | Buyer, quality checker | Buying, design, quality teams | Product head, production |
| Online and marketing | 1 person | Content, performance, care lead | Head of online, team leads | Brand, growth and data teams |
| Finance | Outside accountant | In-house accountant | Finance manager, payables, payroll | Finance head, internal audit |
| People | Owner | Part-time HR | HR manager, trainer | People head, recruiters, training school |
| Technology | Developer | Developer with backup | Small team, support desk | Technology head, security |

## Rules for a healthy structure
- One manager per person, and no more than 8 direct reports.
- The person who asks for money never approves it. The person who counts stock never adjusts it alone.
- Hire the manager before the team, and the deputy before opening another shop.
- Promote from inside when someone is ready: aim for half of new managers.
- Every job has a handbook page, measures and a trained backup.

## Who to hire next
Hire when the work is proved, not when it's hoped for.
| Sign | Hire |
|---|---|
| Online orders above 40 a day for a month | A second packer |
| Care replies late 3 weeks in a row | Another care agent |
| Owner spends over 10 hours a week on shops | Operations manager |
| 4 shops open | Regional manager in training |
| Over 100 purchase orders a year | Quality checker |
| 25 staff | HR person |

## People no company can lose suddenly
For each key person, write who covers for them, what only they know, and where it's written down. Review it every 6 months. This includes the owner: a trusted person must be able to reach the bank, lawyer, developer and landlord contacts in an emergency.`,
  },
  {
    ...base, slug: "strat-governance", title: "Decision rights and approval limits", minutes: 5, audience: ["owner", "accountant"],
    summary: "Who can decide what, up to how much, and which decisions always need two people.",
    related: ["roles-and-access", "strat-organisation", "policy-ethics", "strat-decisions"],
    body: `Clear limits let people act without waiting and stop expensive mistakes. **All amounts are proposed until the owner confirms them.** Where the system already sets a limit, such as till discounts, the system's limit applies.

## Spending limits (each purchase, before VAT)
| Decision | Shop manager | Operations manager | Owner |
|---|---|---|---|
| Petty cash | Up to Rs. 5,000 | Up to Rs. 5,000 | Above |
| Repairs and supplies in budget | Up to Rs. 10,000 | Up to Rs. 50,000 | Above |
| Stock purchase orders in the buying plan | No | Up to Rs. 300,000, with the buyer | Above |
| Anything outside budget | No | No | Always |
| New supplier | No | Recommends | Approves |
| Equipment and fit-out | No | Up to Rs. 50,000 | Above |

## Decisions
| Decision | Proposes | Approves | Must be told |
|---|---|---|---|
| New role or hire | Manager | Owner | Accountant |
| Pay change or bonus | Manager | Owner | Accountant |
| Dismissal | Manager, with evidence | Owner, after legal check | HR |
| New product | Buyer | Owner | Marketing, shops |
| Price change or sale | Buyer | Owner | All shops, before it starts |
| New shop or lease | Operations manager | Owner, after lawyer reviews | Everyone |
| Statement to the press | Marketing | Owner | Care |
| Closing the website or a shop for safety | Anyone on site | Act first, then tell the owner | Everyone affected |

## Always two people
- Bank payments: one prepares, another releases.
- New or changed supplier bank details: confirmed by calling a number we already had.
- Write-offs of stock or cash differences.
- Giving someone more access in the system.
- Opening the safe for a deposit.

## Meetings that run the company
| Meeting | When | Who | Result |
|---|---|---|---|
| Shift start | Daily, 10 minutes | Shop or warehouse team | Today's focus |
| Weekly review | Monday | Team leads | Three actions with names and dates |
| Monthly results | First week | Leads and accountant | Profit, cash, plan changes |
| Quarterly planning | Last week of the quarter | Leadership | Up to 5 company goals |
| Strategy day | Yearly, after year end | Leadership and an outside adviser | Next year's plan |
| Shareholders' meeting | Yearly, by the legal deadline | Shareholders | Accounts approved |

> **Rule:** splitting a purchase to stay under a limit is a breach of this policy.`,
  },
  {
    ...base, slug: "strat-goals", title: "Goals and planning: year, quarter, week", minutes: 5, audience: ["owner", "accountant"],
    summary: "How the strategy becomes a yearly plan, quarterly goals and weekly actions that people finish.",
    related: ["owner-kpis", "owner-rhythm", "strat-one-page", "tpl-decision-memo"],
    body: `## The planning year
| When | What | Result |
|---|---|---|
| Jestha | Review results, research and risks | Strategy day notes |
| Ashadh | Budget and buying plan for next year | Approved budget per location |
| Shrawan | Company goals shared with everyone | Each team's goals |
| Every quarter | Review and reset goals | Up to 5 goals |
| Every Monday | Check progress | 3 actions with names |

## Writing a good goal
A goal says what will be different and how we'll know. It has one owner.
- Weak: improve delivery.
- Strong: deliver 95% of orders on the promised day by the end of the quarter (now 88%). Owner: operations manager.

Score each goal at the end: 100% done, 70% good progress, under 40% missed. Write why. A missed goal with a clear lesson is worth more than an easy one.

## Example goals for the first year
| Quarter | Company goal | Owner |
|---|---|---|
| 1 | Pass the launch gate two weeks in a row | Operations |
| 1 | Every core product passes the quality check, with a second supplier found | Buyer |
| 2 | 1,000 delivered orders, 5% or less refused | Marketing and care |
| 2 | Contribution per order of 20% or more | Accountant |
| 3 | Dashain: no core size out of stock for over 2 days | Buyer |
| 3 | Delivered orders in 35 districts | Marketing |
| 4 | 30% of customers have ordered again | Marketing |
| 4 | Owner away 2 weeks, all standards held | Operations |

## Choosing between projects
Give each idea a score from 1 to 5 for value to customers, value to profit, and confidence, then divide the total by effort from 1 to 5. Start the top three. Everything else waits.

## Stopping things
Each quarter, name one report, product, meeting or project to stop. Capacity is limited, and old work hides the new.

> **Why:** five finished goals move the company further than twenty started ones.`,
  },
  {
    ...base, slug: "strat-risks", title: "Risk register", minutes: 6, audience: ["owner", "accountant"],
    summary: "What could seriously hurt the company, how likely it is, what we do to prevent it, and the first response.",
    related: ["owner-incidents", "strat-cash", "sop-emergency", "crisis-communication"],
    body: `Review this every quarter. Score likelihood and damage from 1 to 5 and multiply. Anything scoring 12 or more needs an action with a name and date. The scores are starting judgements for the owner to adjust.

| Risk | Likely | Damage | Score | Prevention | First response |
|---|---|---|---|---|---|
| Money runs out in stock | 3 | 5 | 15 | 13-week forecast, stock limit | Stop buying, mark down, chase money owed |
| Poor-quality delivery reaches customers | 3 | 4 | 12 | Sealed samples, inspection | Stop sale, recall steps |
| A key supplier fails | 3 | 4 | 12 | Two suppliers per core product | Move orders to the second supplier |
| Theft or fraud | 3 | 4 | 12 | Split duties, counts, cameras | Secure evidence, tell the owner |
| Courier holds our cash or fails | 3 | 4 | 12 | Limit per courier, two couriers | Pause handovers, claim in writing |
| Border closure or import delay | 3 | 4 | 12 | Order early, local options | Use safety stock, tell customers |
| Tax or legal penalty | 3 | 4 | 12 | Compliance calendar | Call the accountant or lawyer that day |
| Losing a key person | 3 | 4 | 12 | Backups, written procedures | Named deputy takes over |
| Owner not available | 2 | 5 | 10 | Emergency file, deputy, limits | Deputy leads with the accountant |
| Earthquake, fire or flood | 2 | 5 | 10 | Drills, insurance, off-site backup | People first, then the emergency steps |
| System down or data lost | 2 | 5 | 10 | Backups, monitoring, offline till | Incident runbook |
| Customer data leaked | 2 | 5 | 10 | Limited access, two-step sign-in | Close access, get legal advice, tell those affected |
| Public complaint spreads online | 3 | 3 | 9 | Fast care replies | Crisis communication steps |
| Festival demand misread | 3 | 3 | 9 | Forecast, early buying | Rebalance stock between shops |
| Brand name copied | 3 | 3 | 9 | Trademark, own photos | Lawyer sends a notice |

## Insurance to review every year
- [ ] Stock, fittings and equipment: fire, earthquake, flood, theft.
- [ ] Cash in the safe and in transit.
- [ ] Staff accident and medical cover required by law.
- [ ] Goods in transit and import shipments.
- [ ] Injury to customers and the public.
- [ ] Vehicles.

Check that the insured value matches today's stock value, especially before Dashain.`,
  },
  {
    ...base, slug: "strat-compliance", title: "Legal and compliance calendar (Nepal)", minutes: 8, audience: ["owner", "accountant"],
    summary: "What the law asks of a clothing company that sells in shops and online, with dates, sources and what our lawyer must confirm.",
    related: ["sys-vat-year", "sys-payroll", "policy-records", "strat-day-one"],
    body: `This page helps us ask the right questions. **It isn't legal advice.** It was checked on 30 December 2026 against the sources listed at the end. Laws change with each budget, so our lawyer and accountant confirm every line once a year.

## Registrations to hold
| Registration | Where | Status |
|---|---|---|
| Company | Office of the Company Registrar | To confirm |
| PAN and VAT | Inland Revenue Department | To confirm |
| Local business registration for each location | Ward or municipality | To confirm |
| E-commerce listing | Department of Commerce portal | To confirm |
| Trademark | Department of Industry | To confirm |
| Social Security Fund employer | SSF | To confirm |

**VAT registration** is required above a yearly turnover of Rs. 50 lakh for goods, or Rs. 30 lakh for services or for goods and services together (2083/84). The standard rate is 13%.

## Selling to customers
The Consumer Protection Act 2075 asks sellers to:
- keep a **price list** customers can clearly see (sections 11 and 20);
- display the **business registration certificate** at the place of sale (section 20);
- give a **bill** for every sale (section 11);
- accept returns of unused goods **within 7 days with the bill**, for other goods or the money back, with no deduction (section 14);
- keep purchase bills for everything we sell and show them when asked (section 15);
- never mislead about quality, content or price (section 16).

**Labels** (section 6), in Nepali or English: producer's name, address and registration number, retail price, batch number, date of manufacture, and the maximum price with all taxes. Imported goods without the required label can't be sold. The importer is responsible for them.

## Selling online
The E-Commerce Act 2081 has applied since April 2025. Law-firm and press summaries say an online seller must:
- [ ] list on the Department of Commerce portal;
- [ ] show business registration, PAN, contact and customer care details on the website;
- [ ] name a contact for complaints, and resolve complaints within 15 days;
- [ ] state delivery, cancellation, return and refund terms clearly;
- [ ] give a full refund when the product doesn't match its description;
- [ ] protect customers' personal data and let them see and correct it.

Sources disagree on the fine for not registering: some say up to Rs. 1 lakh, others up to Rs. 2 lakh. Serious offences carry more. Ask the lawyer for the exact text.

## Employing people
| Topic | Rule to follow | Confirm |
|---|---|---|
| Contract | Written, before work starts | Lawyer |
| Hours | 8 a day, 48 a week, one day off | Lawyer |
| Probation | Up to 6 months | Lawyer |
| Festival allowance | One month's pay each year, in proportion for part of a year | Accountant |
| Social security | 11% from the employee and 20% from us, on basic pay | Accountant |
| Leave | Home, sick, maternity, paternity, mourning, public holidays | Lawyer |
| Notice | 1 day, 7 days or 30 days, by length of service | Lawyer |
| Safety committee | At 20 or more workers | Lawyer |
| Collective bargaining | Rights begin at 10 or more workers | Lawyer |

## The calendar
| When | What | Who |
|---|---|---|
| Every Nepali month | VAT return and payment | Accountant |
| Every Nepali month | TDS and SSF deposits, by the accountant's confirmed date | Accountant |
| Before Dashain | Festival allowance | Accountant |
| Quarterly | Advance income tax instalments | Accountant |
| Within 6 months of year end | Audit, shareholders' meeting, company filing | Accountant, owner |
| Yearly, Shrawan | New tax rates checked; local registrations renewed | Accountant |
| Yearly | Labour audit, insurance, trademark and lease dates | Owner |

Write the exact dates into the accountant's calendar with a reminder 14 days before.

## Questions for the lawyer
1. Do our website terms, returns policy and privacy policy meet both Acts?
2. What must our clothing labels say for goods we make, buy locally and import?
3. Which of our locations need separate registration?
4. Which staff rules must be filed with the Labour Office at our size?
5. What do we do, and how fast, if customer data is leaked?

## Sources
- [Consumer Protection Act 2075, English translation](https://lpr.adb.org/resource/consumer-protection-act-2075-2018-nepal)
- [E-commerce law summary, Law Bhandari](https://lawbhandari.com/publication/e-commerce-law-in-nepal)
- [E-commerce registration, Kathmandu Post](https://kathmandupost.com/money/2025/07/08/nepal-s-online-sellers-must-register-or-pay-up-to-rs200-000-fine)
- [Budget highlights 2083/84, NBSM](https://nbsm.com.np/uploads/large/1783587724623203.pdf)
- [Labour Act highlights, Pioneer Law](https://pioneerlaw.com/labor-act-2017-2074-major-highlights/)
- [Social Security Fund guide, Alpine Law](https://lawalpine.com/blog/social-security-fund-nepal)`,
  },
  {
    ...base, slug: "strat-decisions", title: "Decisions waiting for the owner", minutes: 3, audience: ["owner"],
    summary: "Every proposed number and rule in these plans that needs the owner's yes before it becomes company policy.",
    related: ["strat-governance", "strat-cash", "strat-compliance", "product-pricing"],
    body: `These pages contain proposals. Until the owner confirms a line, treat it as a suggestion. Tick it, change it, and ask the developer to update the page.

## Money
- [ ] Approval limits for shop and operations managers.
- [ ] Reserve of 3 months of fixed costs, and the 4-month stock limit.
- [ ] Contribution target of 20% per order and stock turn of 4.
- [ ] Pricing guide and the lowest margin allowed.
- [ ] Travel and expense limits.

## Growth
- [ ] The five stages, their gates and rough timing.
- [ ] When women's and kids' ranges start.
- [ ] Which district to open next.

## People
- [ ] Staff discount rate and monthly limit.
- [ ] Bonus plan.
- [ ] Gift limit of Rs. 1,000.
- [ ] Who deputises for the owner in an emergency.
- [ ] Who receives harassment reports besides the owner.

## Product and brand
- [ ] Quality limits and measurement tolerances.
- [ ] Fabric weights for each product.
- [ ] Logo, colours and photo style as the brand standard.
- [ ] Marketing budget as a share of sales.

## For the lawyer and accountant
- [ ] Every line in Legal and compliance calendar.
- [ ] The employment contract, warning letter and supplier agreement outlines.
- [ ] How long we keep each type of record.`,
  },
];
