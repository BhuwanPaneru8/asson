import type { HandbookPage } from "../types";

// Brand and marketing: how Asson looks, sounds and wins customers. Visual tokens come from docs/Design.md.

const base = { section: "brand", version: 1 } as const;

export const BRAND: HandbookPage[] = [
  {
    ...base, slug: "brand-book", title: "Brand book: who we are and how we look", minutes: 5, audience: "all",
    summary: "Our promise, personality, logo, colours and type, so every shop, post, parcel and page feels like one company.",
    related: ["welcome", "brand-voice", "brand-photography", "product-packaging"],
    body: `**Tagline:** Classic clothing. Quality fabric. Fair prices.

**Promise:** You don't need to worry about your clothing sense from now. We'll take care of you.

**Personality:** a calm expert. Honest, warm and precise. Never pushy.

## The logo
- The logo is **asson.** in lowercase, with the full stop in terracotta.
- Leave clear space around it at least as wide as the letter o.
- Use it in ink on light backgrounds or white on dark ones.
- Don't stretch, tilt, outline or shadow it, change the letters, or place it on a busy photo.

## Colours
| Name | Code | Use |
|---|---|---|
| Paper | #fbfaf8 | Backgrounds |
| Ink | #141414 | Text, buttons, the logo |
| Cloud | #f3f1ed | Quiet panels |
| Terracotta | #8a3b24 | The logo dot, sale prices, small moments |

About 70% paper and white, 25% ink and greys, 5% terracotta. If a design feels loud, remove terracotta first.

## Type and layout
- Headlines in Fraunces; everything else in the website's plain text font. One headline per design.
- Sentence case, not capitals. Plenty of empty space. Line things up.
- One message per poster, post or sign.

## Where it must look right
| Place | Standard |
|---|---|
| Shopfront | Logo only: no product lists, no phone numbers across the sign |
| Shop inside | Clean, bright, sorted by outfit; prices on every item |
| Price tag and label | Same layout for every product |
| Parcel | Plain outer bag, folded garment, thank-you card |
| Social media | Same photo style and voice as the website |
| Uniform | Asson clothes from the current range, with a name badge |

## Check before anything is published
- [ ] Is the logo correct with clear space?
- [ ] Are only our colours used?
- [ ] Is there one clear message?
- [ ] Is every price, fabric and date true today?
- [ ] Would a calm expert say this?`,
    quiz: [
      { q: "A poster feels too loud. What do you remove first?", options: ["White space", "Terracotta", "The price"], answer: 1, why: "Terracotta is for small moments only, about 5% of a design." },
      { q: "A shop wants its phone number across the main sign. What do you say?", options: ["Fine if it's small", "No, the sign carries the logo only", "Yes, it helps customers"], answer: 1, why: "Every shopfront looks the same: the logo and nothing else." },
    ],
  },
  {
    ...base, slug: "brand-voice", title: "How we write and speak", minutes: 4, audience: ["marketing", "care", "shop-manager", "cashier", "owner"],
    summary: "Words we use and avoid, ready replies for common messages, and how to write in Nepali and English.",
    related: ["brand-book", "social-selling", "sop-care-cases"],
    body: `Short sentences. The benefit first. Exact facts about fabric, fit, money and time.

| Say | Don't say |
|---|---|
| Heavyweight cotton that softens with every wash | Amazing premium quality!!! |
| Only 2 left in M | Hurry, selling fast! |
| It arrives on Tuesday | It will come soon |
| We sent the wrong size. We're sorry, and we'll collect it tomorrow | Sorry for any inconvenience caused |
| This fabric creases easily. Iron it slightly damp | No issues with this fabric |

## Rules for claims
- Name the fabric and its percentage only when the supplier has confirmed it in writing.
- Only 2 left must be the real stock number.
- An old price beside a sale price must be a price we really charged.
- Never say best, number one or 100% guaranteed. We can't prove it.
- Never promise a delivery day the system doesn't show.

## Nepali and English
- Reply in the language and script the customer used.
- Use the polite form (tapai) with everyone.
- Keep size, colour and product names the same as on the website.
- Have a second person read any printed Nepali before it goes to print.

## Ready replies
**Is this available?** Yes, the white shirt is in stock in L and XL. It's Rs. 899. You can order it here: (link). Would you like help with your size?

**What size should I take?** What's your chest measurement in inches, and do you like a close or loose fit? I'll tell you the best size.

**Can you lower the price?** Our prices are the same for everyone, so you never pay more than the next person. I can tell you if there's an offer running today.

**My order is late.** I'm sorry, you should have had it by now. I'm checking with the courier and will call you before 4 today, even if there's no news.

**The fabric isn't what I expected.** Thank you for telling us. You can return it unworn with its tags within 7 days. Shall I arrange it now?`,
  },
  {
    ...base, slug: "brand-photography", title: "Procedure: product photos and listings", minutes: 6, audience: ["marketing", "buyer", "owner"],
    summary: "The exact shots, light, naming, measurements and words every product needs before it goes on sale.",
    open: [{ label: "Products", href: "/admin/products" }], related: ["sys-products", "brand-voice", "product-calendar", "product-fit"],
    body: `Customers can't touch the fabric online. The photos and facts have to do that job.

## Before the shoot
- [ ] Use a piece from the delivered stock, not the first sample.
- [ ] Press it, remove loose threads, check buttons and stains.
- [ ] Plan the outfit using other Asson products.
- [ ] Get signed permission from every model, including where and how long we can use the photos.

## The seven shots
| Shot | Shows |
|---|---|
| 1. Front, full body | The look |
| 2. Back | The fit from behind |
| 3. Side or walking | How it hangs |
| 4. Close-up of collar, cuff or waist | The finish |
| 5. Fabric close-up in daylight | Texture and thickness |
| 6. Laid flat | True shape and colour |
| 7. As part of an outfit | How to wear it |

Add a 10-second video of the fabric moving for core products.

## Light and editing
- Daylight or white light, plain warm-white background, camera at chest height.
- Correct the brightness and colour until it matches the garment **beside the screen**.
- Never reshape the body or the garment, or hide a flaw in the fabric.
- Same crop and proportion for every product.

## The listing
- [ ] Name: type, key feature, colour. For example: Oxford shirt, white.
- [ ] First sentence: why someone would want it.
- [ ] Fabric, percentage, weight, thickness, stretch.
- [ ] Fit, and the model's height and size worn.
- [ ] Garment measurements for every size.
- [ ] Care: wash, dry, iron.
- [ ] Price, sizes, colours and stock from the system.
- [ ] Two products that go with it.

## Final check by a second person
Hold the garment beside the page on a phone. Compare colour, buttons, pockets, fabric and price. Publish only if everything matches.

> **Rule:** never use another brand's or supplier's photos. It misleads the customer, and the photo isn't ours.`,
  },
  {
    ...base, slug: "marketing-plan", title: "Marketing plan and budget", minutes: 6, audience: ["marketing", "owner"],
    summary: "How we bring people in, turn them into customers and bring them back, with targets and a weekly budget routine.",
    open: [{ label: "Insights", href: "/admin/insights" }], related: ["campaign-playbook", "content-calendar", "repeat-customers", "sys-marketing"],
    body: `Good marketing brings the right people to a product and service that already work. Repeat orders are the best proof.

## The journey
| Step | What we do | What we measure |
|---|---|---|
| **See us** | Short videos, creators, shopfront, search | People reached, cost per 1,000 |
| **Consider** | Product pages, size help, reviews | Product views, messages, bag rate |
| **Buy** | Clear delivery, cash on delivery, simple checkout | Orders, cost per order |
| **Come back** | Follow-up, points, new arrivals | Second order within 90 days |
| **Tell others** | Reviews, customer photos | Reviews, orders from friends |

## Where the money goes (proposed)
Start with 8% to 12% of net sales, and never more than the profit per order allows.
| Share | Use |
|---|---|
| 50% | Ads for the best-selling products |
| 20% | Photos, video and content |
| 15% | Creators and local events |
| 10% | Bringing existing customers back |
| 5% | Testing something new |

## The weekly routine (Monday)
1. For each advert, write down spend, orders **delivered**, and refusals. An order that's refused isn't a sale.
2. Work out the cost for each delivered order.
3. Stop the weakest third. Move that money to the best third, raising it by no more than 20% at a time.
4. Start two new creative tests: change one thing only, such as the first three seconds.
5. Check stock before raising spend. Don't advertise a product with missing core sizes.

## The year
| Season | Focus |
|---|---|
| Baisakh to Asar | New year, summer basics, linen |
| Shrawan to Bhadra | Rain, light layers, Teej gifts |
| Asoj to Kartik | Dashain and Tihar: the biggest weeks |
| Mangsir to Magh | Wedding season, jackets, sweaters |
| Falgun to Chaitra | End of winter sale, spring arrivals |

## Don't
- Buy followers, likes or reviews.
- Send messages to people who haven't agreed to them.
- Run a discount to hide a product, price or stock problem.`,
  },
  {
    ...base, slug: "content-calendar", title: "Content plan: what to post every week", minutes: 5, audience: ["marketing"],
    summary: "Five content themes, a weekly posting rhythm, 30 ready ideas and a batch-making day that keeps us consistent.",
    related: ["marketing-plan", "brand-voice", "brand-photography"],
    body: `## Five themes
1. **Wear it:** one piece, three outfits.
2. **Fabric truth:** what it is, how it feels, how it washes.
3. **Fit help:** choosing a size, how trousers should sit.
4. **Behind Asson:** sourcing, checking, packing, people.
5. **Customers:** reviews and photos, with permission.

## The week
| Day | Post | Theme |
|---|---|---|
| Sunday | Short video: outfits for the work week | Wear it |
| Monday | Fabric close-up with one fact | Fabric truth |
| Tuesday | Answer a real customer question | Fit help |
| Wednesday | New or returning product | Wear it |
| Thursday | Making, checking or packing | Behind Asson |
| Friday | Weekend look, with price and sizes | Wear it |
| Saturday | A customer's review or photo | Customers |

Add stories daily: stock updates, questions, shop life.

## 30 ideas
- **Outfits:** one white shirt five ways; office to dinner; three looks under Rs. 3,000; what to wear for a first interview; a wedding guest without a suit; dressing for Kathmandu's cold mornings and warm afternoons.
- **Fabric:** linen after ten washes; cotton against polyester in the sun; what fabric weight means; the crease test; why shirts shrink; how to read a label.
- **Fit:** measure your chest in 20 seconds; where a shoulder seam sits; three jeans fits on one person; when to size up; how to hem trousers; the most common size mistake.
- **Behind the scenes:** a delivery rejected and why; how we fold; a day in the warehouse; visiting a fabric market; choosing one design from fifty; a stock count.
- **Trust:** what happens when you return something; how cash on delivery works; a mistake we fixed; where parcels went this week; meet the person who packs your order; five questions we get every day.

## Making it: one day a fortnight
1. Choose 12 ideas and write the first line of each.
2. Film everything in one day, by outfit.
3. Edit with captions, since many people watch without sound.
4. A second person checks price, stock, facts and permission.
5. Schedule two weeks ahead. Leave room for news.

## Every month
Look at saves, shares, product visits and orders, not just likes. Make more of the top three. Drop the bottom three.`,
  },
  {
    ...base, slug: "campaign-playbook", title: "Playbook: launching a product or campaign", minutes: 5, audience: ["marketing", "buyer", "ops-manager", "owner"],
    summary: "The four-week launch plan, one-page brief, go or no-go check and review that every campaign uses.",
    open: [{ label: "Coupons", href: "/admin/coupons" }], related: ["marketing-plan", "owner-festival", "sys-coupons-markdowns", "tpl-project-brief"],
    body: `## The one-page brief
- [ ] Goal: one number and a date.
- [ ] Who it's for, and what they want.
- [ ] The one message.
- [ ] Products, sizes, stock and margin.
- [ ] Offer, start and end time, and what it costs us.
- [ ] Channels, budget and who does what.
- [ ] What would make us stop.

## The plan
| When | Work | Who |
|---|---|---|
| 4 weeks before | Brief approved; stock confirmed | Marketing, buyer |
| 3 weeks before | Photos, video, product pages | Marketing |
| 2 weeks before | Creators have products; adverts ready; shop display planned | Marketing, shops |
| 1 week before | Care team briefed; coupon tested on the website and at the till | All |
| 1 day before | Go or no-go meeting | Owner or operations manager |
| Launch day | Check a real order in the first hour; answer comments | Marketing, care |
| Days 2 to 7 | Daily stock, orders, delivery and advert check | Marketing |
| Day 14 | Review | All |

## Go or no-go
All must be yes:
- [ ] Core sizes in stock for at least two weeks of expected sales.
- [ ] Price, offer and end time correct everywhere.
- [ ] Margin after the offer is still acceptable to the owner.
- [ ] Warehouse and care have enough people.
- [ ] Every claim is true, with proof kept.
- [ ] Links tested on a phone.

## The review
| Question | Answer |
|---|---|
| Orders delivered against the goal | |
| Profit after product, delivery, offer and advertising | |
| New customers, and cost for each | |
| Returns and refusals | |
| What to repeat | |
| What to stop | |

> **Rule:** end an offer when we said it would end. A deadline that keeps moving teaches customers to wait.`,
  },
  {
    ...base, slug: "social-selling", title: "Procedure: selling through messages", minutes: 4, audience: ["care", "marketing", "shop-manager"],
    summary: "Turning Instagram, Facebook, TikTok and WhatsApp chats into proper orders, safely and quickly.",
    open: [{ label: "Customer care", href: "/admin/care" }], related: ["brand-voice", "sop-confirm-orders", "sys-care"],
    body: `1. **Reply fast.** Within 15 minutes in working hours. Outside them, an automatic reply says when we're back.
2. **Answer the question asked first**, with price and real stock from the system.
3. **Help with size.** Ask for chest or waist in inches and how they like it to fit.
4. **Send the product link.** The best order is one the customer places on the website, with their own address and confirmation.
5. **Offer one matching piece**, once.
6. **Follow up once** the next day if they went quiet. Then leave it.
7. **Log a case** if they have a problem with an order.

## Keep it safe
- Take money only through our official channels. Never through a personal wallet or bank account.
- Never ask for a password, card number or one-time code.
- Don't show another customer's name, address or order.
- Fake Asson pages: take a screenshot, report the page, tell marketing.

## Public comments
| Comment | What to do |
|---|---|
| A question | Answer in public, so others see it |
| Price? | Give the price in public. Don't write price in inbox |
| A complaint | Apologise in public, solve it in private, then update in public |
| Abuse or threats | Don't argue. Screenshot, hide, tell your manager |
| A false claim | One calm reply with the fact |

Never delete an honest complaint.

## Measure weekly
Reply time, chats that became delivered orders, common questions. A question asked ten times belongs on the product page.`,
  },
  {
    ...base, slug: "partners-creators", title: "Working with creators and partners", minutes: 4, audience: ["marketing", "owner"],
    summary: "Choosing creators, fair terms, honest labels, and local partnerships with colleges, offices and events.",
    related: ["marketing-plan", "campaign-playbook", "policy-ethics"],
    body: `## Choosing a creator
Score each from 1 to 5. Work with those scoring 20 or more out of 25.
| Check | Look for |
|---|---|
| Audience | Mostly in Nepal, in our age range |
| Real engagement | Comments from real people, not repeated emojis |
| Style | Would they wear Asson without being paid? |
| Trust | Honest about products, no harmful content |
| Reliability | Replies on time, clear about terms |

Ask for a screenshot of their audience by country and age. Big follower numbers alone mean little.

## Start small
1. Send one product, with no promise of a good review.
2. If it fits, agree one paid video with a personal coupon code.
3. After three good results, offer a three-month agreement.

## Put it in writing
- [ ] What they make, how many, and by when.
- [ ] Fee, tax deduction and payment date.
- [ ] Where and how long we can use the content.
- [ ] The post says clearly that it's a paid partnership or gift.
- [ ] Only true claims, with facts from us.
- [ ] What happens if either side cancels or behaves badly.

## Local partners
| Partner | Offer |
|---|---|
| Colleges | Styling talk, student event, campus creators |
| Offices | Team clothing in bulk, a fitting day at work |
| Hotels and cafes | Staff basics, a shared photo day |
| Local events | A small stand with size help and a QR code to the website |

Bulk orders need the owner's price approval, a sample signed off, and half the payment in advance.

> **Rule:** never pay for a fake review, and never ask someone to hide that they were paid.`,
  },
  {
    ...base, slug: "repeat-customers", title: "Bringing customers back", minutes: 4, audience: ["marketing", "care", "shop-manager", "owner"],
    summary: "The messages, timing and service habits that turn a first order into a regular customer.",
    open: [{ label: "Customers", href: "/admin/customers" }], related: ["sys-customers-loyalty", "marketing-plan", "strat-customers"],
    body: `A second order costs far less to win than a first. Our target is 30% of customers ordering again.

## After the first order
| When | What | Aim |
|---|---|---|
| Delivery day | Order arrived message with care tips | Reassure |
| Day 3 | Ask if the size and fabric are right | Catch problems early |
| Day 10 | Ask for a review | Help others choose |
| Day 30 | One product that goes with what they bought | Second order |
| Day 75 | New arrivals in their size | Second order |
| Day 150 | We've missed you, with one useful reason to return | Win back |

Only send marketing to people who agreed to it, and stop the same day they ask.

## Groups of customers
| Group | Who | What to do |
|---|---|---|
| New | First order in the last 30 days | Make sure it went well |
| Regular | 2 to 4 orders in a year | Early look at new arrivals |
| Best | Top 10% by spend | Personal contact, first access, a thank-you |
| Going quiet | Nothing for 120 days | One good reason to return |
| Unhappy | Return or complaint in the last 30 days | Service only, no marketing |

## In the shop
- Ask for a phone number to add points, and explain why.
- Look at what they bought before, then suggest what goes with it.
- Tell them when their size will be back, and call when it is.

## Measure monthly
- Customers with a second order within 90 days.
- Reasons for not returning, from five phone calls.
- Orders from messages, and how many people unsubscribed.

> **Tip:** the strongest message we can send is an order that arrived on time and fitted.`,
  },
  {
    ...base, slug: "crisis-communication", title: "When something goes wrong in public", minutes: 4, audience: ["marketing", "care", "owner", "ops-manager", "shop-manager"],
    summary: "Who speaks, what to say in the first hour, and ready statements for service, quality, safety and data problems.",
    related: ["owner-incidents", "product-recall", "sop-emergency", "brand-voice"],
    body: `Stay calm, be honest, act fast. People forgive mistakes more easily than silence or excuses.

## How serious is it?
| Level | Example | Who leads |
|---|---|---|
| 1 | One angry post | Care, same day |
| 2 | Many complaints, or a post spreading fast | Marketing, within 1 hour |
| 3 | Injury, data leak, legal claim, news coverage | Owner, at once |

## The first hour (levels 2 and 3)
1. Save evidence: screenshots, times, links.
2. Pause all adverts and scheduled posts.
3. Find the facts. Write down what we know and don't know.
4. One person speaks for us: the owner, or someone the owner names. Everyone else says: I'll pass this to the right person, who will answer you today.
5. Publish a first statement, even if short.
6. Give care staff the exact words to use.
7. Say when the next update comes, and keep to it.

## What a good statement has
What happened, who is affected, what we've done, what they should do now, when we'll update. No blame, no guesses, no excuses. For injury, data or legal matters, the lawyer reads it first, without delaying safety advice.

## Ready statements
**Late deliveries:** Orders placed between (dates) are running late because (reason). We're sorry. We've messaged everyone affected with a new date. You can cancel for a full refund by replying to that message.

**Quality problem:** We've found a fault in (product), sold between (dates). Please stop wearing it. We'll collect it free and give you a full refund. Contact us at (details).

**Website problem:** Our website isn't working properly. Orders already placed are safe. We'll update you here by (time).

**Personal data:** On (date) we learned that (what happened). The information involved is (list). We've (action). Please (what to do). We're contacting everyone affected directly.

## Afterwards
Within 7 days, write what happened, why, what we changed, and who checks that it stays fixed.

> **Rule:** never delete criticism, blame a customer, or say no comment.`,
  },
];
