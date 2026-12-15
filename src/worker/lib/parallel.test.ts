import { describe, expect, it } from "vitest";
import { allInOrder } from "./parallel";

const later = <T>(ms: number, fn: () => T) =>
  new Promise<T>((resolve, reject) =>
    setTimeout(() => {
      try {
        resolve(fn());
      } catch (err) {
        reject(err);
      }
    }, ms),
  );

describe("allInOrder", () => {
  it("returns every value in input order", async () => {
    await expect(allInOrder([later(5, () => 1), Promise.resolve("b"), undefined])).resolves.toEqual(
      [1, "b", undefined],
    );
  });

  it("throws the earliest listed failure, not the first to settle", async () => {
    const slowFirst = later(10, () => {
      throw new Error("first");
    });
    const fastSecond = later(0, () => {
      throw new Error("second");
    });
    await expect(allInOrder([slowFirst, fastSecond])).rejects.toThrow("first");
  });

  it("waits for every task before throwing", async () => {
    let finished = false;
    const fail = Promise.reject(new Error("no"));
    const slow = later(5, () => {
      finished = true;
    });
    await expect(allInOrder([fail, slow])).rejects.toThrow("no");
    expect(finished).toBe(true);
  });
});
