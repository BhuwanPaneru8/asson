import type { HandbookPage } from "../types";

// Procedures that aren't tied to one screen: selling, safety, emergencies, theft, equipment, spending, continuity.

const base = { section: "procedures", version: 1 } as const;

export const PROCEDURES_COMPANY: HandbookPage[] = [
  {
    ...base, slug: "sop-selling", title: "Procedure: serving a customer in the shop", minutes: 5, audience: ["cashier", "shop-manager"],
    summary: "The six steps from hello to goodbye, good questions to ask, and how to answer the most common doubts.",
    related: ["conduct", "sop-till", "brand-voice", "product-fit"],
    body: `We help people choose well. We don't push. A customer who leaves with the right thing, or with nothing but good advice, comes back.

## The six steps
1. **Welcome** within one minute: Namaste, have a look around. I'm here if you need a size.
2. **Ask** one open question: What are you looking for today? Where will you wear it?
3. **Show** two or three choices, not ten. Put the fabric in their hands and say one true thing about it.
4. **Fit:** bring the size you think is right and the next one. Check shoulders, waist and length with them.
5. **Complete:** offer one piece that goes with it: These trousers go well with that shirt. Would you like to see them together?
6. **Close and thank:** confirm the size, explain care and the 7-day return, ask for their number for points, and say goodbye.

## Common doubts
| They say | You say |
|---|---|
| It's expensive | It's heavyweight cotton, so it keeps its shape. Would you like to compare it with this one? |
| Can you give a discount? | Our prices are the same for everyone. If there's an offer, I'll always tell you |
| I'm not sure about the size | Try both. If it's wrong at home, bring it back unworn within 7 days |
| I'll think about it | Of course. I can write down the size and name for you |
| It isn't in stock in my size | I'll check our other shops and the website now |

## When it's busy
- Look up and say: I'll be with you in two minutes. Then keep to it.
- One person stays at the till, one at the fitting rooms, the rest on the floor.
- Serve in order. Help older people, parents with small children and disabled customers with what they need.

## Fitting rooms
- Count the pieces in and out. Check for pins, stains and rubbish after each person.
- Knock and speak before going near a curtain. Nobody films or photographs there.
- Put rejected pieces back on the rail within 15 minutes.

## Measure
Visitors who buy, pieces per sale, and what people asked for that we didn't have. Write the last one down every day: the buyer reads it.`,
    quiz: [
      { q: "A customer asks for a discount and there's no offer. What do you say?", options: ["I'll ask my manager for one", "Prices are the same for everyone; I'll always tell you about offers", "Only if you buy two"], answer: 1, why: "Fixed fair prices are part of our promise. Bargaining with one customer is unfair to the next." },
      { q: "How many choices do you show first?", options: ["Two or three", "Everything we have", "One"], answer: 0, why: "Too many choices make it harder to decide. Two or three good ones help." },
    ],
  },
  {
    ...base, slug: "sop-warehouse-day", title: "Procedure: the warehouse day", minutes: 4, audience: ["warehouse", "ops-manager"],
    summary: "Opening, order waves, handover, tidying and closing the warehouse, with the numbers to hit each day.",
    open: [{ label: "Fulfilment", href: "/admin/fulfilment" }], related: ["sop-pick-pack", "sop-courier-handover", "sop-receiving", "sop-health-safety"],
    body: `## Opening (15 minutes)
- [ ] Doors, lights, cameras and floor checked. Nothing blocks an exit.
- [ ] Printers, scanners, scales and internet working. Labels and bags for the day.
- [ ] Look at Today: orders to pack, late orders, deliveries expected, transfers.
- [ ] 10-minute team talk: jobs, one safety point, yesterday's mistakes.

## The rhythm
| Time | Work |
|---|---|
| Morning | Late orders first, then first picking wave |
| Late morning | Receive and inspect deliveries |
| Midday | Second wave; parcels ready for the first courier |
| Afternoon | Transfers to shops, returns, putaway |
| Before courier cut-off | Last wave; count parcels against the handover list |
| Last hour | Bin counts, tidy, refill packing tables |

Adjust the times to our couriers' cut-offs and write them on the wall.

## Good habits
- One order, one tray. Never mix two orders on a table.
- Scan, don't trust your memory.
- Anything on the floor for over an hour has the wrong place, or no place.
- Damaged, returned and rejected goods each have a marked area.
- Report low bags, labels and tape when there's a week left.

## Closing
- [ ] Every order due today has left, or has a written reason and the customer has been told.
- [ ] Handover list signed by the courier.
- [ ] Returns recorded. Trays empty.
- [ ] Heaters, irons and machines off. Windows and doors locked. Alarm on.

## Daily numbers
| Measure | Target |
|---|---|
| Orders packed on the promised day | 98% or more |
| Wrong item sent | Fewer than 1 in 300 |
| Bin counts correct | 99.5% or more |
| Deliveries put away within 24 hours | 100% |`,
  },
  {
    ...base, slug: "sop-emergency", title: "Procedure: fire, earthquake and medical emergency", minutes: 5, audience: "all",
    summary: "What to do in the first minutes of a fire, earthquake, injury or threat, and the drills that prepare us.",
    related: ["sop-health-safety", "sop-continuity", "crisis-communication", "tpl-incident"],
    body: `**People first. Stock, cash and equipment never matter more than a person.**

| Call | Number |
|---|---|
| Police | 100 |
| Fire | 101 |
| Ambulance | 102 |

Write the nearest hospital, the landlord and the manager's number beside these, on the wall by every till and exit.

## Fire
1. Shout fire. Get everyone out by the nearest safe exit. No lifts.
2. Call 101 with the address and a landmark.
3. Use an extinguisher only if the fire is smaller than a waste bin, you're trained and your exit is behind you.
4. Close doors behind you if you can. Stay low in smoke.
5. Meet at the meeting point. Count staff. Ask customers if anyone is missing.
6. Nobody goes back in until the fire service says so.

## Earthquake
1. **Drop, cover, hold on.** Get under a strong table, or beside an inside wall, away from glass, shelves and mirrors.
2. Stay inside while it shakes. Don't run for the stairs.
3. When it stops, turn off power and gas if it's safe, and walk out.
4. Go to open ground, away from walls, signs and wires. Count everyone.
5. Expect aftershocks. Don't go back until the building is checked.
6. Text rather than call: messages get through more easily.

## Someone is hurt or ill
1. Make sure the place is safe. Call 102 if it's serious.
2. Not breathing: start chest compressions if you're trained, and send someone for help.
3. Bleeding: press firmly with a clean cloth.
4. Don't move someone with a possible neck or back injury.
5. Stay with them. Keep others away. Tell the manager.

## Robbery or threat
Give them what they ask for. Don't chase or argue. Remember faces, clothes and direction. When they've gone, lock the door, call 100, touch nothing, and tell the owner.

## Be ready
- [ ] Meeting point known by every person on the shift.
- [ ] Drill every 3 months, once a year with customers' areas included.
- [ ] Extinguishers, first aid box and torch checked monthly.
- [ ] Tall shelves fixed to the wall. Heavy things low.
- [ ] Two trained first aiders in each location.
- [ ] Emergency contact for every staff member.

Record what happened the same day with the incident report.`,
    quiz: [
      { q: "The ground starts shaking while you're at the till. What do you do first?", options: ["Run outside", "Drop, cover and hold on", "Lock the cash drawer"], answer: 1, why: "Most injuries come from falling objects and from running. Take cover until the shaking stops." },
      { q: "A robber asks for the cash. What do you do?", options: ["Give it to them", "Press them to leave", "Chase them outside"], answer: 0, why: "Money can be replaced. No one should risk being hurt for it." },
      { q: "Which number is the fire service?", options: ["100", "101", "102"], answer: 1, why: "101 is fire, 100 is police and 102 is ambulance." },
    ],
  },
  {
    ...base, slug: "sop-health-safety", title: "Procedure: a safe workplace every day", minutes: 4, audience: "all",
    summary: "Daily habits, safe lifting, ladders, steaming and electrics, monthly checks, and reporting a danger.",
    open: [{ label: "Issues", href: "/admin/issues" }], related: ["policy-safety", "sop-emergency", "sop-maintenance"],
    body: `Everyone may stop work that looks dangerous. Nobody will be blamed for it.

## Every day
- [ ] Exits, stairs and electric panels are clear.
- [ ] Floor is dry. Spills are wiped at once and marked.
- [ ] No wires across walkways, no overloaded sockets.
- [ ] Boxes stacked no higher than your shoulder, heavy ones at the bottom.
- [ ] Pins, blades and hooks put away.

## Safe ways to work
| Job | How |
|---|---|
| Lifting | Check the weight. Bend your knees, keep the box close, don't twist. Over 20 kg needs two people or a trolley |
| Ladder | Flat floor, fully open, someone nearby. Never stand on the top step, a chair or a shelf |
| Box cutter | Cut away from your body. Blade in when you put it down |
| Steamer and iron | Never leave it on. Test on cloth, not on a person's clothes. Off at the wall after use |
| Electrics | Dry hands. Broken plug or smell: switch off and report. Only an electrician repairs |
| Fitting out or painting | Closed to customers, with air and protection |
| Working alone | Tell the manager when you start and finish. No ladders or heavy lifting |

## Look after yourself
- Change position every hour. Sit when there are no customers, if your job allows.
- Take your breaks. Drink water.
- Pregnant or unwell? Tell your manager, who changes your tasks.

## Monthly check (manager)
- [ ] Extinguishers full, in date and easy to reach.
- [ ] First aid box full. Torch works.
- [ ] Emergency lights and alarm tested.
- [ ] Shelves, rails, mirrors and signs firmly fixed.
- [ ] Toilet, drinking water and staff area clean.
- [ ] Last month's problems fixed.

## If something is wrong
Make it safe, keep people away, report it in Issues with a photo. **A near miss counts:** report the box that almost fell. For any injury, fill in the incident report the same day.`,
    quiz: [
      { q: "A box nearly falls on a colleague but misses. What do you do?", options: ["Nothing, nobody was hurt", "Report it and fix how the boxes are stacked", "Wait to see if it happens again"], answer: 1, why: "A near miss is a free warning. Fixing it now prevents the next one from hurting someone." },
    ],
  },
  {
    ...base, slug: "sop-theft", title: "Procedure: preventing and handling theft", minutes: 5, audience: ["shop-manager", "cashier", "warehouse", "ops-manager"],
    summary: "Making theft difficult, what to do if you suspect a customer or colleague, and how to handle fake notes and fraud.",
    related: ["sop-stock-count", "sop-cash-bank", "conduct", "policy-discipline"],
    body: `Good service is the best protection: thieves avoid shops where someone says hello.

## Every day
- Greet everyone. Offer help to anyone holding many pieces.
- Keep expensive items in sight of the till, away from the door.
- Count pieces into fitting rooms.
- Check that empty hangers match sales.
- Stockroom locked. Bags and coats kept off the shop floor.

## If you think someone is stealing
1. Stay polite. Offer help: Shall I take that to the till for you?
2. Tell a colleague. Never leave the till open.
3. If they put it back, let it go.
4. If they leave with it, **don't touch, block, search or chase them**. Note the time, description and direction.
5. Save the camera recording. Tell the manager, who decides whether to call the police.
6. Never accuse someone in front of others or post their picture online.

## If the loss is inside
- Don't investigate alone and don't warn the person. Tell the owner directly.
- The owner secures records, cameras and stock counts, and follows the discipline policy.
- Treat everyone as innocent until the facts are clear.

Signs worth a look: many voids or refunds by one person, no-sale drawer openings, round-number shortages, stock differences after the same shift, someone who never takes a day off.

## Fake notes and fraud
| Trick | What to do |
|---|---|
| Suspected fake note | Politely ask for another. Don't accept it. If you already have it, keep it apart and tell the manager |
| Quick change: confusing you while you count | Stop, close the drawer, start again slowly |
| Fake payment screenshot | Goods leave only when the money shows in **our** account |
| Call from the bank or head office asking for a code | Hang up. Call the number you know |
| Return of an item we didn't sell | Check the bill or order. Be polite, and get the manager |

## Numbers
Stock loss should be under 0.5% of sales. The manager looks at counts, voids, refunds and discounts by person every week.

> **Rule:** no product is worth getting hurt for.`,
    quiz: [
      { q: "Someone runs out with a jacket. What do you do?", options: ["Chase them", "Note the details, save the video, tell the manager", "Post their photo on Facebook"], answer: 1, why: "Chasing puts you and others in danger, and posting a photo can break the law if you're wrong." },
      { q: "A customer shows a payment screenshot, but our account shows nothing. What now?", options: ["Hand over the goods", "Wait until the money shows in our account", "Take their phone number and trust them"], answer: 1, why: "Screenshots are easy to fake. Goods leave when the money has arrived." },
    ],
  },
  {
    ...base, slug: "sop-maintenance", title: "Procedure: cleaning, repairs and equipment", minutes: 4, audience: ["shop-manager", "warehouse", "ops-manager", "cashier"],
    summary: "Cleaning routine, service calendar, how fast repairs must happen, and the list of equipment we own.",
    open: [{ label: "Issues", href: "/admin/issues" }], related: ["sop-health-safety", "sop-issues", "sop-it-support"],
    body: `## Cleaning
| When | What |
|---|---|
| Before opening | Floor, door glass, till, mirrors, fitting rooms |
| Every 2 hours | Quick look: floor, fitting rooms, toilet |
| Closing | Rubbish out, floor, dust on rails |
| Weekly | Shelves, lights, stockroom, windows |
| Monthly | Behind furniture, sign, air filters, deep clean |

## Service calendar
| Item | How often | Who |
|---|---|---|
| Fire extinguishers | Look monthly, service yearly | Licensed company |
| Electrics | Yearly | Electrician |
| Air conditioner or heater | Before summer and winter | Technician |
| Battery backup | Test monthly | Manager |
| Cameras and recording | Check weekly that it plays back | Manager |
| Sign and lights | Weekly look | Shop |
| Steamers and irons | Clean monthly | Shop |
| Water tank and toilet | Every 3 months | Cleaner |

## How fast we repair
| Problem | Act within |
|---|---|
| Danger: sparks, leak, broken glass, blocked exit | Now. Close the area |
| Shop can't trade: till, power, shutter | 4 hours |
| Customers notice: light, mirror, air | 48 hours |
| Everything else | 7 days |

Report in Issues with a photo. For repairs over Rs. 10,000, get two quotes unless it's urgent. Keep the bill and warranty.

## Equipment list
For everything worth over Rs. 5,000, keep: number on a sticker, what it is, where it is, serial number, bought when and for how much, warranty end, who uses it. Check the list every 6 months. When something moves, is lent, breaks or is sold, update it the same day.

> **Tip:** if the same thing breaks three times in a year, replace it. Price the next repair against a new one first.`,
  },
  {
    ...base, slug: "sop-it-support", title: "Procedure: computers, tills and internet", minutes: 4, audience: ["shop-manager", "ops-manager", "cashier", "warehouse", "owner"],
    summary: "Quick fixes for the most common problems, who to call, setting up a new device and dealing with a lost one.",
    related: ["sop-security", "sys-system-health", "sop-continuity", "owner-tech"],
    body: `## Try this first
| Problem | Do this |
|---|---|
| Page won't load | Open another website. If that fails, it's the internet: switch to the phone hotspot |
| Internet down at the till | Keep selling: follow the offline steps on the till page. Don't clear the browser |
| Printer silent | Power, paper, cable, then turn it off and on |
| Scanner doesn't read | Clean the glass, plug in again, type the code by hand |
| Can't sign in | Check caps lock and the time on the phone. Ask the owner to reset it. Never borrow a login |
| Price or stock looks wrong | Don't change it. Report it with a screenshot |

## Asking for help
Report in Issues: what you were doing, what happened, the exact message, the time, a screenshot. Hide customers' details in the picture.
| How bad | Example | First answer |
|---|---|---|
| Everyone stopped | Website or all tills down | 15 minutes, call |
| One shop stopped | One till down | 1 hour |
| Slow or annoying | Printer jam | Same day |
| Idea | A new report | Weekly review |

## A new device
- [ ] On the equipment list with a named person.
- [ ] Screen lock and automatic updates on. Disk encryption on.
- [ ] Only the programs the job needs.
- [ ] Person signs in with their own account and two-step sign-in where needed.
- [ ] Shop device: guest use off, passwords never saved.

## Lost or stolen device
1. Tell the owner now, at any hour.
2. Owner ends that person's sessions and resets the password.
3. Lock or wipe the device from its account.
4. Report to the police. Write an incident report.
5. If customer information was on it, the owner calls the lawyer.

## Shop internet
Keep staff and customer Wi-Fi apart. Change the Wi-Fi password when someone leaves. Have a second connection from a different company, and test it on the first of every month.`,
  },
  {
    ...base, slug: "sop-spending", title: "Procedure: buying supplies and claiming expenses", minutes: 4, audience: "all",
    summary: "How to ask for something, who approves it, what bill you need, and how staff get their money back.",
    related: ["strat-governance", "policy-expenses", "sop-cash-bank", "sys-payables"],
    body: `This covers everything except clothes for sale: bags, cleaning, repairs, travel, software, equipment.

## Before spending
1. **Check** whether we already have it.
2. **Ask** your manager: what, why, how much, by when.
3. **Quotes:** one up to Rs. 10,000; two up to Rs. 50,000; three above. Not needed in an emergency.
4. **Approval** in writing before ordering.
5. **Order** in the company's name, with our PAN on the bill.

These quote limits are proposed until the owner confirms them.

## When it arrives
- [ ] Count and check it.
- [ ] Get a proper tax bill, not only an estimate or a delivery note.
- [ ] Give the bill to the accountant the same day.
- [ ] Add equipment to the equipment list.

The person who ordered isn't the person who pays.

## Petty cash
Small daily needs, up to Rs. 5,000 each. Record it in Cash straight away with a photo of the bill. No bill is possible for a porter or local bus: write who, why and how much, and the manager signs. Never use till cash for private needs, even for an hour.

## Getting your own money back
1. Ask before you spend.
2. Send the bill and reason within 7 days.
3. Manager approves. Nobody approves their own.
4. You're paid within 7 days of approval.

## Regular payments and subscriptions
The accountant keeps one list: rent, internet, software, insurance, with the cost, renewal date and owner. Every 3 months ask: do we still use it? Cancel what we don't.

> **Rule:** no approval and no bill means the company may not pay it back.`,
  },
  {
    ...base, slug: "sop-lost-property", title: "Procedure: lost property and lost children", minutes: 2, audience: ["cashier", "shop-manager"],
    summary: "Keeping found items safe, giving them back to the right person, and looking after a child who is alone.",
    related: ["sop-selling", "sop-emergency"],
    body: `## Something is found
1. With a colleague, write what it is, where, when and who found it. Open a bag only to look for a name.
2. Put it in the locked drawer with a label. Cash and phones go in the safe.
3. If there's a name or number, call the person.
4. Bank card: call the bank's number on the card. Passport or citizenship card: hand to the police after 3 days.
5. Don't describe the item on social media beyond: We found something in our shop today. Tell us what you lost.

## Someone comes for it
- Ask them to describe it before you show it.
- Phone: they unlock it. Bag: they name what's inside.
- Write their name and number. They sign.

Keep items for 60 days. After that, the manager gives usable things to a charity and records it. Hand cash and valuables to the police. Staff never keep or buy found items.

## A child alone
1. Stay with the child in the open shop, with a second colleague present. Never take them outside or into a back room.
2. Ask their name and who they came with.
3. Tell staff at the doors. Don't announce the child's name aloud.
4. After 10 minutes, or if you're worried, call the police on 100.
5. Before the child leaves, make sure they know the adult. Write down the adult's name and number.

## A lost parent
If a parent says a child is missing: get a description, watch every door, search the shop at once, and call the police if the child isn't found within 5 minutes.`,
  },
  {
    ...base, slug: "sop-continuity", title: "Procedure: keeping going when something fails", minutes: 5, audience: ["ops-manager", "shop-manager", "warehouse", "owner"],
    summary: "Ready plans for a power cut, no internet, system failure, courier strike, road closure or a closed building.",
    related: ["owner-incidents", "sop-it-support", "sop-emergency", "strat-risks"],
    body: `| What fails | Keep going by | Longest acceptable | Who leads |
|---|---|---|---|
| Power | Battery for the till, light and router; close safely if dark | 4 hours | Shop manager |
| Internet | Phone hotspot, then the till's offline mode | 1 day | Shop manager |
| Our system | Paper sales sheet; enter everything later | 2 hours | Owner |
| Courier | Move orders to the second courier; tell customers | 1 day | Operations manager |
| Roads, strike or curfew | Pause promises for those districts; hold parcels safely | As long as needed | Operations manager |
| Warehouse closed | Ship from the largest shop | 2 days | Operations manager |
| Shop closed | Move staff and pickups to the nearest shop | 7 days | Operations manager |
| Many staff ill | Shorter hours; people trained in two jobs | 3 days | Shop manager |
| Bank or payment service | Cash and the second bank | 2 days | Accountant |

## The first 30 minutes
1. Make people safe.
2. Name one leader.
3. Decide: wait, switch, or close.
4. Tell staff, then the customers affected, with a time for the next update.
5. Write down the time and each decision.

## Paper sales sheet
Keep 50 copies in every shop. Columns: time, product code, size, colour, quantity, price, how paid, customer's number, your name. Take exact cash. No returns until the system is back. When it's back, two people enter the sheets, compare the total with the cash, and keep the papers.

## The emergency box, in every location
- [ ] Printed contacts: staff, landlord, courier, electrician, internet company, insurance.
- [ ] Sales sheets, pens, calculator, price list.
- [ ] Torch, batteries, power bank, charged phone with data.
- [ ] First aid box, water.
- [ ] Copy of the insurance policy numbers.

## Test it
Every 6 months, practise one failure for an hour without warning. Write down what didn't work and fix it within 2 weeks.`,
  },
  {
    ...base, slug: "sop-meetings", title: "Procedure: meetings and written updates", minutes: 3, audience: "all",
    summary: "Short, useful meetings with a purpose, a leader and named actions, and when to write instead.",
    related: ["strat-governance", "operating-rhythm", "tpl-meeting", "tpl-weekly-report"],
    body: `## Do we need to meet?
| Need | Best way |
|---|---|
| Share news | Announcement in the system |
| Ask one person | Message or call |
| Decide something with real choices | Meeting with a one-page memo |
| Solve a problem together | Meeting, up to 45 minutes |
| Something personal or difficult | In private, face to face |

## Before
- Invite only people who decide, know or do. Eight at most.
- Send the question and papers the day before. No question means no meeting.

## During
1. Start on time, even if someone is late.
2. The leader reads the goal: By the end we'll have decided...
3. Look at last week's actions first: done or not done.
4. Hear the quietest person before the most senior.
5. Decide. If you can't, name who decides and by when.
6. In the last 5 minutes, read each action aloud: who, what, date.

## After
Send actions within an hour. An action has **one** name, not a team.

## The daily 10 minutes, standing
- Yesterday: one number, one good thing, one mistake.
- Today: target, jobs, what's new.
- Anything blocking you?

## Disagreeing
Say it in the room, with a reason and another idea. Once the decision is made, everyone supports it. If new facts appear, ask to look again.

> **Tip:** once a quarter, cancel every regular meeting for a week. Only bring back the ones people miss.`,
  },
  {
    ...base, slug: "sop-improvement", title: "Procedure: fixing causes and improving how we work", minutes: 4, audience: "all",
    summary: "Finding the real cause of a repeated problem, testing a better way, and changing the handbook so it stays fixed.",
    open: [{ label: "Issues", href: "/admin/issues" }], related: ["how-we-run", "sop-issues", "tpl-procedure", "strat-goals"],
    body: `Fixing the same problem twice is a sign that the way of working is wrong, not the person.

## When to use this
The same problem three times in a month, any safety problem, or one mistake that cost over Rs. 10,000.

## Five steps
1. **Describe it** in one sentence with a number: 14 orders in June went out with the wrong size.
2. **Go and look.** Watch the work and talk to the people who do it.
3. **Ask why, about five times:**
   Wrong size sent. Why? The picker took the wrong one. Why? L and XL are in the same bin. Why? New stock had no bin. Why? Nobody gives new products a bin before they arrive. **That's the cause.**
4. **Test one change** in one place for two weeks. Measure before and after.
5. **Keep it:** update the handbook page, train everyone, and check again after 30 days.

## Stronger and weaker fixes
| Strength | Fix |
|---|---|
| Strongest | Make the mistake impossible: the scan blocks the wrong item |
| Strong | Remove the step, or let the system do it |
| Medium | Checklist, label, colour, better layout |
| Weak | Training and reminders only |
| Not a fix | Be more careful |

## Ideas from everyone
- Put ideas in Issues at any time. Managers answer each one within 7 days: yes, not now, or no, with the reason.
- Small ideas that cost nothing: try them today and tell your manager.
- Each month we thank the person whose idea helped most, in front of everyone.

## Keeping the handbook true
- Every page has a responsible person. They read it every 6 months.
- If the page and real life differ, decide which is right and change the other the same week.
- A new way of working isn't finished until its page is updated.`,
    quiz: [
      { q: "The same picking mistake happens three times. What is the best fix?", options: ["Tell the picker to be careful", "Find the cause and make the mistake harder to make", "Move the picker to another job"], answer: 1, why: "The same mistake usually means the process allows it. Change the process and it stops for everyone." },
    ],
  },
];
