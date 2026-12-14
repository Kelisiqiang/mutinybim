/** @jest-environment node */
import { searchReference } from "../src";

it.each(["move a railing", "move a stair", "railing path", "add-on placement", "stair run"])(
  "finds the same-level placement example for %s",
  (query) => {
    expect(searchReference(query, 3).map((hit) => hit.name)).toContain("stair-move");
  },
);
