import { describe, expect, it } from "vitest";
import { verdict } from "@/lib/recruitment-shared";

const s = (honesty: number, rest = 3) => ({ honesty, customer: rest, accuracy: rest, skills: rest, attitude: rest });

describe("interview verdict", () => {
  it("needs two scorecards, an average of 3, no 1s and honesty of at least 3", () => {
    expect(verdict([]).pass).toBe(false);
    expect(verdict([s(4)]).problems).toEqual(["1 more scorecard needed (at least 2 interviewers)"]);
    expect(verdict([s(3), s(3)])).toMatchObject({ pass: true, average: 3 });
    expect(verdict([s(4), { ...s(4, 4), skills: 1 }]).problems).toEqual(["someone scored a 1"]);
    expect(verdict([s(3, 2), s(3, 2)]).pass).toBe(false);
    // a high average never covers for honesty
    expect(verdict([s(2, 4), s(4, 4)]).problems).toEqual(["honesty is below 3"]);
  });
});
