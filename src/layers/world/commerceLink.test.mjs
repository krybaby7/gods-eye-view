import assert from 'node:assert/strict';
import test from 'node:test';
import { Cartesian3, Ellipsoid, PrimitiveCollection } from 'cesium';
import { createCommerceLink, tradeHeading } from './commerceLink.js';

test('globe draws just the selected link, frames it on request, and releases it on exit', (t) => {
  // Cesium checks browser image classes while initializing its color material.
  for (const type of [
    'HTMLCanvasElement',
    'HTMLImageElement',
    'HTMLVideoElement',
    'ImageBitmap',
    'OffscreenCanvas',
  ]) {
    if (type in globalThis) continue;
    globalThis[type] = class {};
    t.after(() => {
      delete globalThis[type];
    });
  }
  const primitives = new PrimitiveCollection();
  t.after(() => primitives.destroy());
  const viewer = {
    scene: {
      primitives,
      globe: { ellipsoid: Ellipsoid.WGS84 },
      requestRender() {},
    },
    camera: { frustum: { fov: 1, fovy: 0.7 } },
  };
  const centers = {
    EGY: { lon: 30, lat: 27 },
    RUS: { lon: 94, lat: 61 },
    UKR: { lon: 31, lat: 49 },
    antipode: { lon: -150, lat: -27 },
  };
  const moves = [];
  const show = createCommerceLink(
    viewer,
    { countryCenter: (code) => centers[code] },
    (destination) => moves.push(destination),
  );
  assert.ok(show('RUS', 'EGY'));
  assert.equal(moves.length, 0);
  assert.equal(primitives.length, 2);
  const arcs = primitives.get(0);
  assert.equal(arcs.length, 1);
  const line = arcs.get(0);
  assert.ok(line.positions.length > 2);
  const dots = primitives.get(1);
  assert.equal(dots.length, 2);
  assert.ok(Cartesian3.distance(dots.get(0).position, line.positions[0]) < 1);
  assert.ok(
    Cartesian3.distance(dots.get(1).position, line.positions.at(-1)) < 1,
  );
  assert.ok(show('RUS', 'EGY', true));
  assert.equal(moves.length, 1);
  assert.ok(Cartesian3.magnitude(moves[0]) > Ellipsoid.WGS84.maximumRadius);
  assert.equal(primitives.get(0), arcs);
  assert.ok(show('UKR', 'EGY'));
  assert.equal(primitives.length, 2);
  assert.ok(arcs.isDestroyed() && dots.isDestroyed());
  assert.equal(show(), false);
  assert.equal(primitives.length, 0);
  for (const id of ['EGY', 'antipode', 'absent'])
    assert.equal(show('EGY', id, true), false);
  assert.equal(primitives.length, 0);
  assert.equal(moves.length, 1);
});

test('a framed link stays north up unless an endpoint or segment would be hidden', () => {
  const viewer = {
    scene: { canvas: { clientWidth: 640, clientHeight: 790 } },
    camera: { frustum: { fovy: Math.PI / 3 } },
  };
  const destination = Cartesian3.fromDegrees(0, 0, 6_000_000);
  const points = [
    Cartesian3.fromDegrees(-18, -15),
    Cartesian3.fromDegrees(0, 0),
    Cartesian3.fromDegrees(18, 15),
  ];
  const heading = (covered) =>
    tradeHeading(viewer, { labelCovered: covered }, destination, points);
  assert.equal(
    heading(() => false),
    0,
  );
  let last;
  const actual = heading((x, y, dx, dy) => {
    last = [x, y];
    return x + dx > 450 && y + dy > 120 && y - dy < 390;
  });
  assert.ok(actual > 0 && actual < Math.PI / 2);
  assert.ok(last[0] + 36 <= 450 || last[1] + 21 <= 120);
  assert.equal(
    heading(() => true),
    0,
  );
});
