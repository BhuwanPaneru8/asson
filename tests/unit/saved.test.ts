import { describe, expect, it } from "vitest";
import { MAX_SAVED, readSaved, toggleIn } from "@/lib/saved";

const id = (n: number) => `cmproduct${String(n).padStart(6, "0")}`;

describe("hearts kept on the phone", () => {
  it("reads only product ids, once each, whatever is in storage", () => {
    expect(readSaved(JSON.stringify([id(1), id(1), 5, "<script>", id(2)]))).toEqual([id(1), id(2)]);
    for (const bad of [null, "", "{", "{}", "null"]) expect(readSaved(bad)).toEqual([]);
  });
  it("adds newest first, removes on the second tap, and never grows without end", () => {
    expect(toggleIn([id(1)], id(2))).toEqual([id(2), id(1)]);
    expect(toggleIn([id(2), id(1)], id(2))).toEqual([id(1)]);
    const full = [...Array(MAX_SAVED)].map((_, i) => id(i));
    expect(toggleIn(full, id(999))).toHaveLength(MAX_SAVED);
  });
});
