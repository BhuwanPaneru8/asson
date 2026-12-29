import type { HandbookPage } from "../types";

// Product, quality and suppliers: from range plan to recall. Quality limits are proposals until the owner confirms.

const base = { section: "product", version: 1 } as const;

export const PRODUCT: HandbookPage[] = [
  {
    ...base, slug: "product-range", title: "Range plan: what we sell and why", minutes: 5, audience: ["buyer", "owner", "marketing"],
    summary: "How we build a small, strong range: core, seasonal and test products, size ratios, and when to stop a product.",
    open: [{ label: "Insights", href: "/admin/insights" }], related: ["product-calendar", "product-pricing", "sys-insights", "strat-one-page"],
    body: `Fewer products, always in stock, beat many products with missing sizes.

## Three kinds of product
| Kind | Share of buying | Rule |
|---|---|---|
| **Core** | About 70% | Sold all year, never out of stock in main sizes |
| **Seasonal** | About 20% | Bought once or twice, sold through before the season ends |
| **Test** | About 10% | Small quantity, clear decision after 30 days |

## The first range
Shirt, T-shirt, linen trousers and jeans are core. Wind cheater and jacket are seasonal. Classic sweater and winter trousers are winter pieces.

## Before adding a product
Every answer must be yes:
- [ ] Does it go with at least three things we sell?
- [ ] Is it clearly better than what the customer can get nearby for the same price?
- [ ] Do we know the fabric and have we washed it five times?
- [ ] Does it reach our margin after all costs?
- [ ] Can we reorder it within 45 days?
- [ ] What will it replace, or why does the range need one more?

## How many of each size
Start with these shares for 100 pieces, then use our own sales after 8 weeks.
| Tops | S | M | L | XL | XXL |
|---|---|---|---|---|---|
| Pieces | 12 | 28 | 32 | 20 | 8 |

| Trousers (waist) | 28 | 30 | 32 | 34 | 36 | 38 |
|---|---|---|---|---|---|---|
| Pieces | 8 | 20 | 28 | 24 | 14 | 6 |

These are starting points, not market data.

## The first order
- New product: 4 weeks of expected sales, or the supplier's minimum if we'd accept being left with it.
- Core repeat: sales during the supplier's delivery time, plus safety stock, less what we have and what's coming.
- Never buy more only to get a lower price. Unsold stock costs more than the saving.

## Keep, fix or stop (monthly)
| Sold after 8 weeks | Margin good | Margin weak |
|---|---|---|
| Over 60% | Reorder, add a colour | Renegotiate or raise the price |
| 30% to 60% | Improve photos, display, outfit | Mark down, don't reorder |
| Under 30% | Move between shops, then mark down | Stop |

Stop at once for repeated quality faults, whatever the sales.`,
  },
  {
    ...base, slug: "product-calendar", title: "From idea to shelf: the product calendar", minutes: 5, audience: ["buyer", "marketing", "owner"],
    summary: "Every step, owner and date from first idea to the first review, for local, India and China supply.",
    related: ["product-range", "product-samples", "brand-photography", "campaign-playbook"],
    body: `Count back from the day it must be on sale. Times are planning guides: replace them with each supplier's real record.

| Step | Who | Local | India | China or own design |
|---|---|---|---|---|
| Idea and price target | Buyer | Week 0 | Week 0 | Week 0 |
| Supplier quotes and samples | Buyer | Week 1 | Week 2 | Week 4 |
| Wash and wear test, fit | Buyer | Week 2 | Week 4 | Week 7 |
| Final sample approved and sealed | Owner | Week 3 | Week 5 | Week 9 |
| Order placed | Buyer | Week 3 | Week 5 | Week 10 |
| Making or preparing | Supplier | Weeks 3 to 5 | Weeks 5 to 8 | Weeks 10 to 15 |
| Inspection | Quality | Week 5 | Week 8 | Week 15 |
| Transport and customs | Buyer | Week 5 | Weeks 9 to 10 | Weeks 16 to 20 |
| Count, photos, listing | Warehouse, marketing | Week 6 | Week 11 | Week 21 |
| On sale | All | **Week 7** | **Week 12** | **Week 22** |

## Season deadlines
| On sale | For | China order by | India order by | Local order by |
|---|---|---|---|---|
| Start of Bhadra | Dashain | Start of Jestha | Mid Asar | End of Asar |
| Start of Kartik | Winter | Start of Shrawan | Mid Bhadra | End of Bhadra |
| Start of Falgun | Spring | Start of Mangsir | Mid Poush | End of Poush |

Add two weeks where a border, holiday or monsoon could slow the route.

## Gates: we don't move on without them
1. **Price gate:** the target margin works with the full landed cost.
2. **Sample gate:** fit, fabric and wash tests passed.
3. **Order gate:** written order, inside the buying budget.
4. **Quality gate:** inspection passed.
5. **Sale gate:** photos, facts, labels and stock complete.

## After launch
Look at day 7 (photos, price, questions), day 30 (sales by size, returns) and day 60 (reorder, fix or stop).`,
  },
  {
    ...base, slug: "product-fabric", title: "Fabric standards and tests", minutes: 6, audience: ["buyer", "warehouse", "owner"],
    summary: "Target fabrics and weights for each product, simple tests we can do ourselves, and when to use a laboratory.",
    related: ["product-samples", "product-inspection", "brand-photography"],
    body: `**No cheap fabric, ever.** This page turns that promise into checks. The weights are proposed starting ranges in grams per square metre (GSM): confirm them with samples.

| Product | Fabric to look for | Weight |
|---|---|---|
| Shirt | 100% cotton, or cotton with a little linen | 110 to 150 |
| T-shirt | Combed cotton, single jersey | 180 to 220 |
| Linen trousers | Linen, or linen and cotton | 180 to 240 |
| Jeans | Cotton denim, up to 2% elastane | 340 to 440 |
| Wind cheater | Tightly woven nylon or polyester with a finish | 70 to 120 |
| Sweater | Cotton, wool or a wool blend that doesn't itch | Compare with the approved sample |
| Winter trousers | Brushed cotton or a wool blend | 260 to 340 |

## Tests we do ourselves
| Test | How | Pass (proposed) |
|---|---|---|
| **Weight** | Cut a 10 x 10 cm piece, weigh in grams, multiply by 100 | Within 5% of agreed |
| **Shrinkage** | Mark 50 cm each way, wash and dry 3 times, measure | Woven 3% or less, knit 5% or less |
| **Colour in washing** | Wash with a white cotton cloth at 40°C | No clear stain |
| **Colour in rubbing** | Rub 10 times with a dry white cloth, then a damp one | Dry: no mark. Damp: light mark at most |
| **Pilling** | Rub fabric on itself 200 times | No clear bobbles |
| **See-through** | Hold over printed text in daylight | Text can't be read, for shirts in white |
| **Twisting** | Wash a T-shirt 3 times | Side seam moves less than 3 cm |
| **Seam strength** | Pull firmly across the seam by hand | No gap, no broken thread |

Write each result on the sample record, with a photo and the date.

## When to use a laboratory
- Before the first large order of any fabric.
- When the fabric content is unclear. A burn test at home gives a hint, not proof.
- For children's clothes: harmful chemicals, small parts and cords.
- When a claim such as 100% linen or waterproof will be printed.

## What we tell customers
The true content, weight, care and any weakness. Linen creases. Dark denim can lose colour in the first washes. Saying it first builds trust.

> **Rule:** if the fabric delivered isn't the fabric approved, the delivery is rejected, even if it looks similar.`,
  },
  {
    ...base, slug: "product-fit", title: "Sizes and garment measurements", minutes: 5, audience: ["buyer", "marketing", "care", "shop-manager"],
    summary: "How we measure clothes, how much a piece may vary, how sizes step up, and how to fix a size that keeps coming back.",
    related: ["product-samples", "product-inspection", "shop-overview"],
    body: `An Asson L must fit like an Asson L in every colour, from every supplier. The body size guide on the website is the master. Suppliers' own size names don't matter: we relabel if we must.

## How to measure
Lay the garment flat, buttoned, smoothed but not stretched.
| Point | How | May vary by (proposed) |
|---|---|---|
| Chest | Across, 2.5 cm below the armhole, times 2 | 2 cm |
| Shoulder | Seam to seam across the back | 1 cm |
| Body length | Highest shoulder point to hem | 1.5 cm |
| Sleeve | Shoulder seam to cuff | 1 cm |
| Collar | Button to far end of buttonhole | 0.5 cm |
| Waist | Across the top edge, times 2 | 1.5 cm |
| Hip | Across the widest part, times 2 | 2 cm |
| Thigh | Across at the crotch, times 2 | 1.5 cm |
| Inside leg | Crotch seam to hem | 1.5 cm |

## Room to move
The garment is larger than the body. As a guide, add to the chest measurement: slim 6 to 8 cm, regular 10 to 14 cm, relaxed 16 cm or more.

## Steps between sizes
Chest and waist change by about 5 cm for each size, shoulder by 1.2 to 1.5 cm, length by 1.5 to 2 cm. Check the smallest and largest size on real people, not only the middle one.

## Fitting a sample
- [ ] Try it on three people of different builds in the same size.
- [ ] Sit, reach up, bend, walk.
- [ ] Shoulder seam sits at the shoulder edge; no pulling across the buttons.
- [ ] Photograph front, back and side. Write changes in centimetres, not words like bigger.

## When a size keeps coming back
If over 10% of a product is returned for size:
1. Measure 10 pieces from stock against the table.
2. If they're wrong, stop sale and claim from the supplier.
3. If they're right, change the fit advice on the page.
4. Check again after 30 orders.`,
  },
  {
    ...base, slug: "product-samples", title: "Procedure: approving samples", minutes: 4, audience: ["buyer", "owner"],
    summary: "The steps, tests, sealed sample and written specification that stop a good sample becoming a bad delivery.",
    related: ["product-fabric", "product-fit", "supplier-selection", "tpl-supplier-agreement"],
    body: `## Steps
1. **Write what we want** before asking: photos, fabric, weight, colours, sizes, details, target price, quantity, date.
2. **Ask at least three suppliers** for the same thing.
3. **First sample:** check design and fabric. Reply once, with one numbered list of changes.
4. **Test:** weigh, wash 5 times, wear for 2 full days, measure before and after.
5. **Size samples:** smallest, middle and largest.
6. **Final sample:** made in the real fabric, colour, thread, buttons and labels.
7. **Owner approves** and signs the tag with the date.
8. **Seal two:** one for us, one for the supplier. Never sell or wear them.

## The specification that goes with the order
- [ ] Drawing or photo, with every detail marked.
- [ ] Fabric content and weight; colour with a cloth swatch.
- [ ] Measurements for every size, with allowed differences.
- [ ] Stitches: type and number per inch at main seams.
- [ ] Thread, buttons, zip and lining; one spare button.
- [ ] Labels, tags, folding, bag and carton marking.
- [ ] Quality limits and what happens if they're missed.

## Decide
| Result | Action |
|---|---|
| All tests pass | Approve and seal |
| Small change needed | New sample, not a promise |
| Fabric fails | Reject. Good stitching can't save poor fabric |
| Third sample still wrong | Change supplier |

> **Rule:** no bulk order without a sealed sample. The next one will be better is not a specification.`,
  },
  {
    ...base, slug: "product-inspection", title: "Procedure: quality inspection", minutes: 7, audience: ["warehouse", "buyer", "ops-manager"],
    summary: "How many pieces to check, what counts as a fault, when to accept or reject, and what to do next.",
    open: [{ label: "Purchasing", href: "/admin/purchasing" }], related: ["sop-receiving", "product-fit", "product-recall", "supplier-scorecard"],
    body: `Do this after counting a delivery and before any piece is put away. Keep it in a marked area until it passes.

## How many to check
Choose pieces from every carton, size and colour, not from the top. If the delivery is smaller than the sample, check every piece.
| Pieces delivered | Check | Reject at this many major faults | Reject at this many minor faults |
|---|---|---|---|
| Up to 150 | 20 | 2 | 3 |
| 151 to 280 | 32 | 3 | 4 |
| 281 to 500 | 50 | 4 | 6 |
| 501 to 1,200 | 80 | 6 | 8 |
| 1,201 to 3,200 | 125 | 8 | 11 |

**One critical fault rejects the delivery.** The numbers follow the common garment practice of sampling with limits of 2.5% for major and 4% for minor faults. For the first order from a new supplier, check double.

## Types of fault
| Critical | Major | Minor |
|---|---|---|
| Needle or metal in the garment | Hole, stain, broken stitch | Loose thread |
| Sharp or loose part on children's clothes | Wrong size, or outside the allowed difference | Slight crease |
| Mould, or a strong chemical smell | Colour different from the sealed sample | Small uneven stitch, not visible when worn |
| Wrong fabric content on the label | Broken zip, missing button | Tag slightly crooked |

## Checking one piece (about 2 minutes)
1. Compare with the sealed sample: fabric, colour, details.
2. Front, back, inside, under good light.
3. Pull the main seams. Open and close every zip and button.
4. Measure 3 main points. Do this for at least 5 pieces of each size.
5. Label, size, price tag, barcode scan.
6. Feel for anything sharp. Smell it.
7. Record faults with a photo.

## Decide
| Result | Action |
|---|---|
| Pass | Put away. Faulty pieces found go to damaged stock |
| Fail, fixable | Supplier sorts or repairs at their cost within 7 days, then we check again |
| Fail, not fixable | Reject. No payment, or a refund |
| Pass, needed urgently, with known small faults | Only the owner may accept, with a lower price in writing |

> **Rule:** the person who placed the order doesn't decide alone whether it passes.`,
    quiz: [
      { q: "You check 50 pieces from a delivery of 400 and find 4 major faults. What now?", options: ["Accept and remove the 4", "Reject the delivery", "Check 4 more"], answer: 1, why: "For a sample of 50, four major faults means reject. If 50 pieces have 4, the rest will have more." },
      { q: "You find one broken needle tip in a shirt. The other 79 are perfect. What now?", options: ["Remove it and accept", "Reject the delivery and tell the manager", "Record it as minor"], answer: 1, why: "Metal in a garment can injure someone. One critical fault rejects the delivery." },
      { q: "Where do you take the sample from?", options: ["The top carton", "Every carton, size and colour", "Pieces the supplier picks"], answer: 1, why: "Faults hide in one size or one carton. Only a spread sample is fair." },
    ],
  },
  {
    ...base, slug: "product-pricing", title: "Setting prices", minutes: 5, audience: ["owner", "buyer", "accountant"], restricted: "purchasing",
    summary: "The full landed cost, the price formula with VAT, price levels, and the rules for sales and discounts.",
    open: [{ label: "Markdowns", href: "/admin/markdowns" }], related: ["strat-unit-economics", "product-range", "sys-coupons-markdowns"],
    body: `## 1. Find the true cost
**Landed cost** = purchase price + transport + customs duty + agent and bank fees + inspection + labels and packing + an allowance for faulty pieces. VAT we can claim back isn't a cost.

## 2. Work out the price
**Price with VAT = landed cost divided by (1 less target margin), times 1.13.**
| Landed cost | 45% margin | 50% margin | 55% margin |
|---|---|---|---|
| Rs. 300 | 616 | 678 | 753 |
| Rs. 400 | 822 | 904 | 1,004 |
| Rs. 500 | 1,027 | 1,130 | 1,256 |
| Rs. 800 | 1,644 | 1,808 | 2,009 |

**What it means for launch prices:** at a 45% margin, a shirt sold for Rs. 899 must land for about Rs. 437 or less, and jeans at Rs. 999 for about Rs. 486 or less. Check the real landed cost before confirming either price.

## 3. Check it against the customer
- [ ] What does the closest alternative cost, and is ours visibly better?
- [ ] Does it sit sensibly beside our other prices?
- [ ] Is there still a profit on one piece delivered to a remote district and paid in cash?

## Price levels
Keep to a few clear endings and steps, such as 899, 999, 1,299, 1,499, 1,999 and 2,499. Same price online and in every shop.

## Discounts
| Situation | Rule |
|---|---|
| Season ending | Start small and early: 15%, then 25%, then 40% |
| New product | No discount in the first 6 weeks |
| Core product | Discount only in planned campaigns |
| Below cost | Owner only, with the reason written down |

A 20% discount on a 50% margin product cuts gross profit per piece by 40%. You must sell two thirds more pieces just to stand still.

## Review
Check landed cost at every reorder and prices every quarter. When cost rises by over 5%, decide within a week: absorb, raise, or change the supplier.

> **Rule:** never raise a price just before a sale to make the discount look larger.`,
  },
  {
    ...base, slug: "supplier-selection", title: "Finding and approving suppliers", minutes: 5, audience: ["buyer", "owner", "accountant"],
    summary: "Where to look, what to check, how to score, and the trial order that comes before trust.",
    open: [{ label: "Suppliers", href: "/admin/suppliers" }], related: ["supplier-scorecard", "supplier-code", "product-samples", "tpl-supplier-agreement"],
    body: `## Where to look
| Route | Places | Good for |
|---|---|---|
| Nepal | New Road, Mahaboudha, Bhotahity, New Baneshwor; garment factories in the Valley | Speed, small orders, repairs |
| India | Tank Road and Gandhi Nagar in Delhi; Surat | Range, fabric, medium orders |
| China | Baima market in Guangzhou; Shaoxing for fabric | Jackets, technical fabric, larger orders |

## Check before the first order
- [ ] Company registration and PAN or tax number.
- [ ] Bank account in the company's name, confirmed by a call.
- [ ] Visit, or live video of the workplace and stock.
- [ ] Two customers we can call.
- [ ] Proper tax bills on every purchase.
- [ ] Agrees in writing to our Supplier code.
- [ ] Samples pass our tests.

**Stop if:** no bill, payment to a personal account, copied brand goods, children working, or refusing a visit.

## Score (out of 100)
| Part | Points |
|---|---|
| Quality and consistency | 35 |
| Delivery on time | 20 |
| Price and payment terms | 20 |
| Communication and honesty | 15 |
| Working conditions | 10 |

Approve at 70 or more, with at least 25 for quality.

## Build trust in steps
1. **Trial order:** small, checked in full. Pay on passing where possible.
2. **Second order:** normal size, normal check.
3. **Approved:** after three good deliveries. Ask for 30 days' credit.
4. **Partner:** after a year of good scores. Share forecasts and plan together.

## Protect the company
- Two approved suppliers for every core product, neither with over 60% of it.
- Advance payment of no more than 30%, and never the full amount before inspection.
- Prices, dates and quality limits in writing.
- Buyers accept no commission, gifts above the limit or personal favours.

> **Rule:** when a supplier sends new bank details, call the number we already have before paying. This is a common fraud.`,
  },
  {
    ...base, slug: "supplier-scorecard", title: "Supplier scorecard and reviews", minutes: 3, audience: ["buyer", "accountant", "owner"],
    summary: "Five numbers for every supplier, a quarterly conversation, and clear steps when performance drops.",
    open: [{ label: "Suppliers", href: "/admin/suppliers" }], related: ["supplier-selection", "product-inspection", "sys-purchasing"],
    body: `Score every active supplier each quarter from the system's records and inspection sheets.

| Measure | How | Good | Act |
|---|---|---|---|
| Passed first inspection | Deliveries passed, out of all | 95% or more | Under 85% |
| On time | Delivered by the agreed date | 90% or more | Under 75% |
| Complete | Pieces received, out of ordered | 98% or more | Under 95% |
| Customer returns for quality | Out of pieces sold | 1% or less | Over 3% |
| Problems solved | Days to settle a claim | 7 or less | Over 21 |

## Grades
| Grade | Meaning | What happens |
|---|---|---|
| A | All good | More orders, forecasts shared, quicker payment |
| B | One measure off | Agree a fix; check next quarter |
| C | Two or more need action | Written plan, 60 days, smaller orders |
| D | No improvement, or a serious breach | Stop ordering; settle accounts; move to the second supplier |

## The quarterly talk (30 minutes)
1. Show the numbers. Start with what went well.
2. Look at real faulty pieces together.
3. Agree up to three changes with dates.
4. Share what we expect to buy in the next 3 months.
5. Ask what we do that makes their work harder.
6. Write it down and send it the same day.

> **Tip:** pay good suppliers exactly on time. In a market where many pay late, it wins better service than bargaining does.`,
  },
  {
    ...base, slug: "supplier-code", title: "Supplier code of conduct", minutes: 4, audience: ["buyer", "owner", "accountant"],
    summary: "The minimum standards for people, honesty, safety and the environment that every supplier signs.",
    related: ["supplier-selection", "policy-ethics", "tpl-supplier-agreement"],
    body: `Every supplier signs this before the first order. It also applies to anyone they pass our work to.

## People
- No child labour and no forced or bonded labour. Papers and wages are never held back.
- Workers are paid at least the legal minimum, on time, with overtime paid as the law requires.
- Working hours, rest days and leave follow the law.
- No violence, harassment or discrimination. Workers may join or form a union.

## Safety
- Exits open and clear, fire extinguishers working, wiring safe.
- Clean water, toilets, light and air.
- Protection for people using chemicals, cutters or heat.
- Injuries recorded and treated.

## Honest business
- True fabric content, origin and quantity. Proper bills for every sale.
- No copied brands, logos or stolen designs.
- No bribes, commission or gifts to Asson staff.
- Our designs, prices and plans stay private.
- Tell us before moving our work to another workshop.

## Environment
- Follow the law on waste water, chemicals and waste.
- Reuse or sell cutting waste where possible.
- Use as little plastic packaging as the goods allow.

## How we check
We may visit with or without notice and speak to workers in private. When we find a problem:
| Problem | What we do |
|---|---|
| Child or forced labour, danger to life, copied goods | Stop orders at once. For a child, put the child's safety and schooling first, with expert help |
| Unpaid wages, blocked exits | Fix within 7 days, checked by us |
| Other gaps | Written plan within 30 days |

**Our side:** we give clear orders, fair time to make them, and pay on the agreed date. Rushed changes and late payment cause many of the problems this code tries to prevent.

**Signed for the supplier:** name, position, company stamp, date.`,
  },
  {
    ...base, slug: "product-imports", title: "Importing from India and China", minutes: 6, audience: ["buyer", "accountant", "owner"],
    summary: "The steps, papers, costs and risks of bringing clothes into Nepal, and what to confirm with a customs agent.",
    related: ["supplier-selection", "product-pricing", "sys-purchasing", "strat-compliance"],
    body: `Import rules and duty rates change, often with the yearly budget. **Confirm every line with a licensed customs agent and our bank before ordering.** This page was prepared on 30 December 2026.

## Before the first import
- [ ] Company, PAN and VAT registration include trading and import.
- [ ] Ask the Department of Customs or our agent about the importer code (EXIM) and any deposit.
- [ ] Ask the bank which payment methods are allowed for this country and amount, and what papers it needs.
- [ ] Choose a licensed customs agent, with fees in writing.
- [ ] Get the tariff code and duty for each product: knitted and woven clothes are in different chapters.
- [ ] Agree labels with the supplier before making (see Labels and packaging).

## The steps
1. Quote and samples, then the approved specification.
2. Proforma invoice: goods, quantity, price, delivery terms, payment.
3. Payment arranged through the bank.
4. Production, then inspection **before** the goods leave.
5. Transport booked and insured.
6. Papers checked before departure: invoice, packing list, transport paper, certificate of origin, insurance.
7. Customs: agent declares; duty and VAT are paid.
8. Goods received, counted and inspected again.
9. All costs entered against the purchase order, so the landed cost is right.

## What it costs
Press reports in 2025 put basic customs duty on ready-made clothes at about 20%, with 13% VAT on top of the value plus duty. An example, not a quote:
| Line | Rs. for each piece |
|---|---|
| Supplier price | 400 |
| Freight and insurance to the border | 40 |
| **Customs value** | **440** |
| Duty at 20% | 88 |
| Agent, bank, local transport | 25 |
| **Landed cost before VAT** | **553** |
| VAT at 13% of 528, claimed back if we're registered | 69 |

Customs may use its own reference value, which can be higher than our invoice.

## Risks and what to do
| Risk | Action |
|---|---|
| Border or road closed | Order 4 to 8 weeks early for festivals; keep a local supplier |
| Currency moves | Set prices with a 5% allowance |
| Quality wrong on arrival | Inspect before shipping; hold back the last payment |
| Wrong papers | Agent checks copies before goods leave |
| Too much stock | First import is no more than 8 weeks of sales |

> **Rule:** the invoice shows the true price and quantity. Under-invoicing is illegal and we never do it, whoever suggests it.`,
  },
  {
    ...base, slug: "product-packaging", title: "Labels, tags and packaging", minutes: 4, audience: ["buyer", "warehouse", "marketing"],
    summary: "What goes on the garment label and price tag, how a parcel is packed, and how we keep plastic and cost down.",
    open: [{ label: "Labels", href: "/admin/labels" }], related: ["brand-book", "sop-pick-pack", "strat-compliance"],
    body: `## Sewn label
- [ ] Asson, and the size.
- [ ] Fabric content in percentages, adding up to 100.
- [ ] Care: wash temperature, bleach, dry, iron.
- [ ] Country where it was made.

It must stay readable after 20 washes and not scratch.

## Hang tag
- [ ] Product name, colour, size and barcode.
- [ ] Price including VAT, as the maximum retail price.
- [ ] Our company name, address and registration number.
- [ ] Batch number and month made or imported.

Section 6 of the Consumer Protection Act 2075 lists what labels must show, in Nepali or English, and says imported goods can't be sold without it. The lawyer confirms the exact wording for clothes we make, buy locally and import.

## Batch number
Use supplier code, year, month and delivery number, for example KT-83-05-2. It lets us find every piece from one delivery if there's a fault.

## The parcel
1. Check the item against the order: product, colour, size, faults.
2. Fold around a card so the collar stays flat.
3. Tissue or a paper band for gifts. A thin inner bag only when rain is likely.
4. Add the thank-you card with care tips and how to exchange.
5. Outer bag: strong, sealed, plain. No product description outside.
6. Delivery label flat, barcode not on a fold.

## Cost and waste
| Item | Target (proposed) |
|---|---|
| Packaging for each order | Rs. 40 or less |
| Bag size | Smallest that fits: stock three sizes |
| Plastic | Replace inner bags with paper where the weather allows |
| Shop bags | Paper, and only when the customer wants one |

Test any new packaging by sending five parcels to a remote district and back.`,
  },
  {
    ...base, slug: "product-recall", title: "Procedure: stopping sale and recalling a product", minutes: 4, audience: ["ops-manager", "buyer", "warehouse", "shop-manager", "care", "owner"],
    summary: "What to do within the hour, the day and the week when a product may be unsafe or badly faulty.",
    related: ["crisis-communication", "product-inspection", "sop-damaged", "supplier-scorecard"],
    body: `The Consumer Protection Act 2075 makes producers collect and destroy defective products they learn are on the market. We do it even when nobody forces us to.

## When to start
| Sign | Action |
|---|---|
| Anyone hurt: cut, burn, skin reaction | Stop sale at once |
| Metal, mould, or a harmful substance found | Stop sale at once |
| The same serious fault from 3 customers | Stop sale, then investigate |
| Wrong fabric content or label | Stop sale, then relabel or refund |

**Anyone can ask for a stop. Any manager can order one.** Only the owner can lift it.

## Within 1 hour
1. Hide the product on the website and tell all shops to take it off the floor.
2. Hold packed orders that contain it.
3. Put stock in a marked area. Don't destroy it: it's evidence.
4. Look after anyone hurt. Take their details and photos. Don't argue about blame.
5. Tell the owner.

## Within 24 hours
1. Find the batch, and which orders and shops it went to.
2. Check pieces from the same batch and from the one before.
3. Owner decides: safe to sell, refund on request, or full recall. Ask the lawyer whether an authority must be told.
4. For a recall, call or message every customer we can identify. Say: stop wearing it, we'll collect it free, you'll get a full refund.
5. Put a notice on the website, social media and in shops.

## Within 7 days
- Contact people who didn't answer, twice more, in a different way.
- Refund without asking for a bill.
- Claim all costs from the supplier.
- Record pieces sold, returned and still out.

## Close it
The owner closes the recall when everyone has been contacted, the stock is destroyed or returned with proof, the cause is known, and the check that would have caught it is in place.

> **Rule:** when it might hurt someone, stop first and find out afterwards.`,
    quiz: [
      { q: "A customer says a zip cut her child. What is your first step?", options: ["Ask for the bill", "Check she is being looked after, then stop the sale and tell your manager", "Offer an exchange"], answer: 1, why: "People first, then stop the product so nobody else is hurt. Paperwork comes later." },
      { q: "Who can restart sales after a stop?", options: ["Any manager", "The buyer", "Only the owner"], answer: 2, why: "Anyone can ask for a stop, but only the owner lifts it, after seeing the evidence." },
    ],
  },
];
