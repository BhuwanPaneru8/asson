import type { HandbookPage } from "../types";

export const SYSTEM_STOCK: HandbookPage[] = [
  {
    slug: "sys-products",
    section: "system",
    title: "Products and the catalogue",
    summary: "Adding and editing products, sizes and colours, photos, prices, import, and Nepali names.",
    audience: ["buyer", "marketing", "owner", "ops-manager"],
    minutes: 6,
    version: 2,
    open: [{ label: "Products", href: "/admin/products" }, { label: "Import", href: "/admin/products/import" }, { label: "Nepali names", href: "/admin/nepali" }],
    related: ["sys-inventory", "sys-coupons-markdowns", "sys-lookbook-reviews"],
    body: `## A product and its variants
A **product** is the design (Oxford Button-Down Shirt). Its **variants** are every colour × size combination (Sky Blue / M). Each variant has its own SKU, barcode, stock per location and home bin. The editor generates all colour × size combinations at once.

## What every product needs
- **Name and description** written to the brand voice: honest, specific, calm.
- **Fabric and composition**, **fit** (Tailored, Regular, Relaxed), **care** instructions and detail points. "No cheap fabric, ever" depends on these being right.
- **Photos** to the photo standard: clean background, true colour, front, back, detail and on-body. Upload in the editor.
- **Category**, **collections**, **tags** (for search) and **gender**.
- **Price** (including 13% VAT) and **MRP** if there's a compare-at price.
- **Cost** (owner only): shown with the margin it gives. Costs normally come from purchasing and production automatically.
- **Nepali name** (optional): what Nepali-language shoppers see.
- **Complete the look**: other products that go with it.
- **Status**: Draft (hidden), Active (on sale), Archived.

## Bulk import
Products → Import adds or updates many products at once from a spreadsheet. **Nothing changes until you've checked the preview**, which shows every new product, update and error.

## Barcodes and labels
Each SKU gets a Code 128 barcode. Print shelf or swing-tag labels from Labels.

## Who changes what
- **Marketing**: names, descriptions, photos, tags and the lookbook. Prices, sizes and status are shown but locked.
- **Buyer**: everything above, plus prices, new products and sizes, publishing, markdowns and import.
- **Costs** need finance access, and **opening stock** needs stock-adjustment access. Otherwise a new size starts at 0 and stock arrives through purchasing.

> **Rule:** only the owner and the buyer change prices. A price change takes effect everywhere at once: website and every till. For a sale, use Markdowns, which starts and ends by itself and puts prices back safely.`,
  },
  {
    slug: "sys-inventory",
    section: "system",
    title: "Inventory: one stock ledger for everything",
    summary: "Stock per location, why every change needs a reason, and how adjustments work.",
    audience: ["warehouse", "shop-manager", "ops-manager", "buyer", "owner"],
    minutes: 5,
    version: 1,
    open: [{ label: "Inventory", href: "/admin/inventory" }],
    related: ["sys-transfers", "sys-counts", "sys-damaged", "sys-purchasing"],
    body: `There is **one stock ledger** for the whole company. Every unit is at one location (a shop, the warehouse, a fulfilment centre), and every movement is recorded: sold, returned, received, transferred, counted, adjusted, damaged, produced.

## Reading inventory
Inventory shows each variant's stock per location, what's reserved for orders, and what's available. **Low stock** is flagged (3 or fewer of an active product). Click through to see the full movement history of one item: who, what, when and why.

## Adjusting stock
Only managers adjust stock (on each item's row in Inventory: the location, how many in or out, and the **reason**: Received, Count correction, Damaged, Return restock or Entered by mistake). Every adjustment is recorded with who and when. Units taken out as Count correction or Damaged count as **lost stock** in the profit figures; use **Entered by mistake** to undo a wrong entry. Prefer the proper flow when there is one:
| Situation | Use |
|---|---|
| Goods from a supplier | Purchasing → receive (not an adjustment) |
| Moving between locations | Transfers |
| Full count of a shelf or shop | Stock counts |
| Damaged item | Damaged stock (or adjustment "Damaged") |
| Customer return | The till or the order's return flow |

## Why this matters
Accurate stock is the base of everything: the website only sells what exists, replenishment sends the right sizes, buyers reorder the right amounts, and profit is calculated on real costs. Our target is **99.5% accuracy** between system and shelf. A nightly stock check compares the ledger against stock levels and alerts on any drift.

> **Rule:** never "fix" stock to match what you think it should be. Count it, record what you counted, and let a manager approve the difference.`,
    quiz: [
      { q: "You find 2 shirts in the back room that the system says don't exist. What do you do?", options: ["Sell them as normal", "Tell a manager: they count the shelf and record the correction", "Add them to a transfer"], answer: 1, why: "Every stock change has a reason and a person. A count correction records the found stock so the ledger stays true." },
    ],
  },
  {
    slug: "sys-transfers",
    section: "system",
    title: "Transfers and replenishment",
    summary: "Moving stock between locations and keeping every shop stocked from its own sales.",
    audience: ["warehouse", "shop-manager", "ops-manager", "buyer", "owner"],
    minutes: 6,
    version: 1,
    open: [{ label: "Transfers", href: "/admin/transfers" }, { label: "Replenishment", href: "/admin/replenishment" }],
    related: ["sop-transfers", "sys-inventory", "sys-insights", "sys-buying"],
    body: `## Transfers
A transfer moves stock from one location to another.
1. **New transfer**: pick the route (from and to), scan what goes in the box.
2. **Send**: stock leaves the source as soon as it's sent. It's "in transit": not at either location.
3. **Receive**: the receiving location scans what actually arrived. Stock arrives **only as counted**. Shortages and extras are recorded and flagged.

> **Why:** if transfers moved stock on paper, a box that fell off a bus would still be "in Pokhara". Counting in at the other end keeps stock true.

## Replenishment: keeping shops stocked automatically
Each shop's target stock for every size is calculated from **that shop's own sales speed**. Replenishment compares targets with what each shop has (and what's already on the way) and suggests:
- **Restock** from the nearest warehouse, keeping a reserve there for online orders;
- **Rebalance**: move unsold stock from a shop where it isn't selling to one where it is.

One click turns suggestions into transfer drafts. It can also draft them every night by itself; a person still checks and sends them.

A **new product** has no sales speed yet, so its first share-out is planned in [Buying plan → First allocation](/admin/buying/allocation). Replenishment takes over once it sells.

## Selling across the network
A shop can **order for a customer** from another location's stock (see Point of sale). Online orders are filled from the best location automatically. So a size sitting in Butwal can sell to a customer in Pokhara the same day.`,
  },
  {
    slug: "sys-counts",
    section: "system",
    title: "Stock counts",
    summary: "Blind counts while the shop stays open, with differences approved by a manager.",
    audience: ["cashier", "warehouse", "shop-manager", "ops-manager", "owner"],
    minutes: 4,
    version: 1,
    open: [{ label: "Stock counts", href: "/admin/counts" }],
    related: ["sop-stock-count", "sys-inventory", "sys-bins-picking"],
    body: `Counts check that the system matches the shelves.

- **Blind**: counters don't see what the system expects. They count what's really there.
- **The shop stays open**: sales during the count are allowed for automatically.
- **By area**: a whole location, some bins, a category or chosen products. Count sheets come in walking (bin) order.
- **Differences** (variances) are shown to a manager after counting, with their value at cost. The manager **approves** them (stock becomes what was counted) or asks for a recount.
- **Two people for big differences**: if the owner has switched this rule on in [Approvals](/admin/approvals), the person who submitted a count can't also approve it when it changes stock by more than the limit. Gains and losses are added up, so a gain never hides a loss.

## How often
| What | How often |
|---|---|
| Fast sellers and high-value items | Weekly cycle count |
| A whole shop | Monthly |
| The warehouse | By zone through the month; full count at fiscal year end |

> **Why:** cycle counting a little every week keeps accuracy at 99.5% without closing for a big count. Repeated losses on the same items show where to look for theft or process errors.`,
  },
  {
    slug: "sys-damaged",
    section: "system",
    title: "Damaged stock",
    summary: "Every damaged unit counted until someone decides: repair, write off, or back to the supplier.",
    audience: ["shop-manager", "warehouse", "ops-manager", "buyer", "owner"],
    minutes: 3,
    version: 1,
    open: [{ label: "Damaged stock", href: "/admin/damaged" }],
    related: ["sop-damaged", "sys-payables"],
    body: `Everything that came back damaged (store returns, exchanges, parcels back from couriers) or was taken off sale by staff is **off sale and counted here** per location, until a manager decides:
- **Repaired**: back on sale.
- **Written off**: gone, with the reason (shows as a cost).
- **Back to the supplier**: sent back, and the credit we expect is tracked until their credit note arrives in Payables.

> **Why:** damaged goods are money. Without a register, they sit in a corner for months, then vanish. The register shows how much is waiting, and supplier quality problems show up in their scorecard.`,
  },
  {
    slug: "sys-purchasing",
    section: "system",
    title: "Purchasing, suppliers and costing",
    summary: "Ordering from suppliers, receiving by count, landed cost, and how we know the true cost of everything.",
    audience: ["buyer", "warehouse", "accountant", "owner", "ops-manager"],
    minutes: 7,
    version: 1,
    open: [{ label: "Purchasing", href: "/admin/purchasing" }, { label: "Suppliers", href: "/admin/suppliers" }],
    related: ["sop-receiving", "sys-payables", "sys-insights", "sys-production", "sys-buying"],
    body: `## Purchase orders
1. **Draft** a purchase order (PO) for a supplier: products, sizes, quantities, prices. Reorder suggestions fill it from sales speed (enough for about 45 days, minus what's already on order). "Customers waiting" shows demand from back-in-stock requests.
2. **Ordered**: sent to the supplier.
3. **Receive**: count what arrived. Record shortfalls and damaged pieces (quality check). Stock goes up by what was **counted**. A PO can be received in parts (Partial) until complete, or cancelled.

**Budgets:** if placing an order goes over the season's buying budget, the system says by how much and asks before going on. Going over is allowed, and it's recorded with your name. See [Buying plan](/admin/buying).

**Spending limit:** the owner can set an amount above which an order needs a second person. **Place order** then says so, and you press **Ask for approval** with a note. Someone who may approve spending says yes in [Approvals](/admin/approvals), which places the order, or no with a reason. Changing the items, supplier or costs withdraws the request, so what was approved is what gets bought. Orders you placed with the same supplier in the last 7 days count together.

## Landed cost and average cost
- **Landed cost** spreads freight, customs and other charges over the items, so cost includes getting them here.
- **Weighted-average cost**: each new receipt is averaged with the stock already held. Every sale records the cost at the moment it sold, so profit is exact even when costs change.
- Costs are **owner-only** in the product editor, shown with the margin.

## Suppliers
Each supplier has a scorecard: what we've spent, how much arrived damaged or short, lead times. Use it before reordering.

## Supplier bills
The supplier's bill is recorded against what was received and goes to Payables. A PAN on the bill lets us claim the input VAT.

> **Rule:** never sign a supplier's delivery paper before counting. Shortages recorded after signing are hard to claim.`,
  },
  {
    slug: "sys-buying",
    section: "system",
    title: "Buying plan: budgets and first allocation",
    summary: "How much we may still spend on stock this season, and how a new product is shared out to the shops.",
    audience: ["buyer", "ops-manager", "accountant", "owner"],
    minutes: 6,
    version: 1,
    open: [{ label: "Buying plan", href: "/admin/buying" }, { label: "First allocation", href: "/admin/buying/allocation" }],
    related: ["sys-purchasing", "sys-transfers", "sys-insights", "job-buyer"],
    body: `## Open-to-buy: what's left to spend
A **season** is a range of dates when goods are due, such as Dashain or Winter. Seasons can't overlap. Each season has a buying budget per category, at landed cost (the price plus freight and other charges).

| Column | What it means |
|---|---|
| Budget | What we planned to spend |
| Committed | Placed purchase orders that haven't arrived yet |
| Received | Goods that arrived and passed the quality check |
| Open-to-buy | Budget minus committed minus received: what's left |

- An order belongs to the season its **expected delivery** falls in. No date? The day it was placed counts.
- An order line uses the budget of its own category, or of the nearest category above it that has one.
- Drafts are shown but use no budget. Rejected pieces and cancelled orders use none either.
- Only purchase orders count. Our own production doesn't.

**Going over:** when placing an order, or adding to a placed one, would go over, the system says by how much and asks. You can go on; the activity log keeps who did and the amount.

## Store grades and size curves
**First allocation** reads our sales history:
- **Grade**: A shops sell clearly more units a day than the average shop, C shops clearly fewer, B is in between. A shop open less than four weeks counts as B.
- **Size curve**: the share of each size sold in that kind of product. A shop with enough sales of its own leans towards its own curve.

## Sharing out a new product
1. Receive the product into the warehouse.
2. Open [First allocation](/admin/buying/allocation) and choose the product.
3. The plan gives A shops the most and C shops the least, split by size. Part stays in the warehouse for online orders and refills.
4. Change any number you know better.
5. **Draft transfers**: one draft per shop. Nothing moves until the warehouse checks and sends them.

> **Why:** too much in the wrong shop ends in a markdown, and too little in the right one loses sales. Holding some back lets the first weeks' sales decide where the rest goes.`,
    quiz: [
      { q: "An order would go Rs 10,000 over the season's budget. What happens?", options: ["It can't be placed", "The system asks; you can go on, and it's recorded", "The budget grows by itself"], answer: 1, why: "Going over is a decision, not an error: it's allowed, with your name and the amount in the activity log." },
      { q: "Which goods use up the open-to-buy?", options: ["Placed orders and goods received", "Drafts", "Rejected pieces"], answer: 0, why: "Drafts are only ideas, and rejected pieces aren't ours to pay for." },
    ],
  },
  {
    slug: "sys-production",
    section: "system",
    title: "Own production (fabric to finished pieces)",
    summary: "Making our own products: materials stock, bills of materials, production orders and true cost per piece.",
    audience: ["buyer", "owner", "ops-manager", "accountant"],
    minutes: 5,
    version: 1,
    open: [{ label: "Production", href: "/admin/production" }, { label: "Materials", href: "/admin/production/materials" }, { label: "Bills of materials", href: "/admin/production/products" }],
    related: ["sys-purchasing", "sys-payables"],
    body: `For products we make ourselves with workshops:

## Materials
Fabric and trims are stocked at locations like any stock, at weighted-average cost. Receiving with the supplier's invoice number also records their bill.

## Bill of materials
For each product we make: the fabric and trims **one piece** uses, and the workshop's **stitching charge**.

## Production orders
1. **Plan** pieces per size for one workshop. It starts as a draft: nothing leaves the shelf yet.
2. **Issue materials**: everything the order needs, plus a cutting allowance, leaves our stock to the workshop.
3. **Count deliveries** as finished pieces come back, with rejects recorded.
4. **Close** when done (or close short, or cancel). Finished pieces enter stock at their **real cost**: materials used plus stitching. The workshop's bill goes to Payables automatically.

> **Why:** making our own clothes is how we offer high quality at fair prices. Knowing the true cost per piece, including waste and rejects, is how we keep it profitable.`,
  },
];
