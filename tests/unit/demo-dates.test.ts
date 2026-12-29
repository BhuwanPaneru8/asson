import { describe, expect, it } from "vitest";
import { missedShiftDay } from "../../prisma/demo/people";
import { addDays, monthOf, weekday } from "../../prisma/demo/shared";

const DECIDED_DAYS = 45; // absenceList's default: how far back the Missed shifts page lists decisions

describe("demo seed: Ram's missed shift", () => {
  it("is last month, not a Saturday, and still on the Missed shifts page whatever day the seed runs", () => {
    for (let today = "2026-01-01"; today <= "2032-12-31"; today = addDays(today, 1)) {
      const day = missedShiftDay(today);
      expect(monthOf(day), today).toBe(monthOf(addDays(`${monthOf(today)}-01`, -1)));
      expect(weekday(day), today).not.toBe(6);
      expect(day >= addDays(today, -(DECIDED_DAYS - 2)), `${today}: ${day}`).toBe(true); // two days spare
    }
  });

  it("at the edges of a month", () => {
    expect(missedShiftDay("2026-12-29")).toBe("2026-11-20");
    expect(missedShiftDay("2026-12-31")).toBe("2026-11-20");
    expect(missedShiftDay("2027-01-01")).toBe("2026-12-20");
    expect(missedShiftDay("2027-03-01")).toBe("2027-02-21"); // the 20th is a Saturday
    expect(missedShiftDay("2027-03-31")).toBe("2027-02-21");
  });
});
