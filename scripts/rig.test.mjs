import test from "node:test";
import assert from "node:assert/strict";
import { Group } from "three";
import { danceStyles, choreography, solve, rig } from "../src/photos/rig.ts";
test("each choreography loops on two beats with distinct movement", () => {
  const signatures = new Set();
  for (const style of danceStyles) {
    const a = choreography(style, 0.3),
      b = choreography(style, 2.3);
    assert.equal(a.length, 24);
    assert(a.every((x, i) => Math.abs(x - b[i]) < 1e-6));
    assert.notDeepEqual(a, choreography(style, 0.85));
    signatures.add(JSON.stringify(a));
  }
  assert.equal(signatures.size, 9);
});
test("mirrored shoulders, elbow and hand movement, confidence and quaternion easing", () => {
  const p = Array.from({ length: 33 }, () => ({
    x: 0,
    y: 0,
    z: 0,
    visibility: 0,
  }));
  function mark(i, x, y) {
    p[i] = { x, y, z: 0, visibility: 1 };
  }
  mark(11, 0.7, 0.45);
  mark(12, 0.3, 0.45);
  mark(14, 0.15, 0.26);
  mark(16, 0.2, 0.12);
  mark(13, 0.72, 0.6);
  mark(15, 0.73, 0.8);
  mark(24, 0.4, 0.6);
  mark(26, 0.31, 0.75);
  mark(28, 0.37, 0.9);
  const j = solve(p, 1, []);
  assert(
    j[0] < -1.9 &&
      Math.abs(j[2]) < 0.3 &&
      Math.abs(j[1]) > 0.6 &&
      Math.abs(j[4]) > 0.1,
  );
  const palm = Array(10).fill(p[16]);
  palm[9] = { x: 0.12, y: 0.05 };
  assert.notEqual(solve(p, 1, [palm])[1], j[1]);
  const root = new Group(),
    head = new Group(),
    arm = new Group();
  head.name = "head";
  arm.name = "arm-1";
  root.add(head, arm);
  const animate = rig(root);
  j[10] = 0.6;
  animate(j, 1 / 60);
  const first = head.rotation.y;
  assert(first > 0 && first < 0.6 && arm.rotation.z < 0);
  for (let i = 0; i < 30; i++) {
    head.rotation.set(0, 0, 0);
    animate(j, 1 / 60);
  }
  assert(head.rotation.y > 0.59);
  p[11].visibility = 0.1;
  assert.equal(solve(p, 1, []), undefined);
});
