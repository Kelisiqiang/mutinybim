/**
 * @jest-environment node
 *
 * Two shared readings the sizing callers rest on (#1113, #1114):
 *  - a drawn slope against a required one, within the tolerance stored run
 *    points allow (they are kept to 0.001 mm), and the by-slope table column
 *    it reads;
 *  - a written connection size as a number, and the size several connections
 *    taken together (a load template's items) keep: the largest of each kind.
 */
import { connectionSizeIn, largestConnectionSizes, slopeColumn, slopeInPerFt, slopeMeets, SLOPE_TOLERANCE_IN_PER_FT } from "../src/index";

const COLUMNS = [0.0625, 0.125, 0.25, 0.5];

describe("slope reading", () => {
  it("a run stored to 0.001 mm at 1/8 in/ft reads a hair under and still meets 1/8", () => {
    // 11.3 ft of plan at 1/8 in/ft falls 35.8775 mm; stored, the fall is 35.877 mm.
    const stored = slopeInPerFt({ start: { x: 701.04, y: 1524, z: -914.4 }, end: { x: -2743.2, y: 1524, z: -950.277 } });
    expect(stored).toBeLessThan(0.125);
    expect(0.125 - stored).toBeLessThan(SLOPE_TOLERANCE_IN_PER_FT);
    expect(slopeMeets(stored, 0.125)).toBe(true);
    expect(slopeColumn(COLUMNS, stored)).toBe(1);
  });

  it("the nominal slopes read their own columns", () => {
    expect(COLUMNS.map((s) => slopeColumn(COLUMNS, s))).toEqual([0, 1, 2, 3]);
    expect(slopeColumn(COLUMNS, 0.249998)).toBe(2);
    expect(slopeColumn(COLUMNS, 0.3)).toBe(2);
  });

  it("control: a pipe really flatter than the slope does not meet it", () => {
    expect(slopeMeets(0.12, 0.125)).toBe(false);
    expect(slopeColumn(COLUMNS, 0.12)).toBe(0);
    expect(slopeMeets(0.125 - 2 * SLOPE_TOLERANCE_IN_PER_FT, 0.125)).toBe(false);
    expect(slopeColumn(COLUMNS, 0.05)).toBe(-1);
    expect(slopeColumn(COLUMNS, 0)).toBe(-1);
  });
});

describe("connection sizes", () => {
  it("reads the sizes a fixture schedule writes", () => {
    expect(['3"', '1-1/2"', "1 1/2 in", "3/4", '1-1/4"', "2.5", "4 in.", "2"].map(connectionSizeIn)).toEqual([3, 1.5, 1.5, 0.75, 1.25, 2.5, 4, 2]);
  });

  it("answers null for text that isn't a size in inches", () => {
    expect([undefined, null, "", "DN50", "see spec", "0", '1/0"'].map(connectionSizeIn)).toEqual([null, null, null, null, null, null, null]);
  });

  it("an invalid mixed fraction cannot set the waste connection minimum", () => {
    expect(['4-1/0"', "3 1/00", "2--1/2"].map(connectionSizeIn)).toEqual([null, null, null]);
    expect(largestConnectionSizes({ w: '4-1/0"' }, { w: '2"' })).toEqual({ w: '2"' });
  });

  it("several connections together keep the largest of each kind; sizes never add", () => {
    expect(largestConnectionSizes({ w: '3"', cw: '1/2"' }, { w: '1-1/4"', cw: '3/4"', hw: '1/2"' })).toEqual({ w: '3"', cw: '3/4"', hw: '1/2"' });
    expect(largestConnectionSizes(undefined, { w: '2"' })).toEqual({ w: '2"' });
    expect(largestConnectionSizes({ w: "DN80" }, { w: '2"' })).toEqual({ w: '2"' });
    expect(largestConnectionSizes({ w: '2"' }, undefined)).toEqual({ w: '2"' });
  });
});
