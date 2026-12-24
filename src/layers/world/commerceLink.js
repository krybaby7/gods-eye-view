import {
  Cartesian3,
  Color,
  PolylineCollection,
  PointPrimitiveCollection,
  Material,
  ArcType,
  PolylinePipeline,
  Matrix4,
  Transforms,
} from 'cesium';

// Try north up first. In a narrow viewport the right-hand controls can
// cover a country or cut the arc. Test the actual points in the proposed
// camera's local tangent plane before committing to a single flight.
export function tradeHeading(viewer, world, destination, positions) {
  const { clientWidth: width, clientHeight: height } =
    viewer.scene.canvas ?? {};
  const vertical = viewer.camera.frustum.fovy;
  if (!width || !height || !vertical || !world.labelCovered) return 0;
  const focal = height / (2 * Math.tan(vertical / 2));
  const local = Matrix4.inverseTransformation(
    Transforms.eastNorthUpToFixedFrame(destination),
    new Matrix4(),
  );
  const offsets = positions.map((point) => {
    const { x, y, z } = Matrix4.multiplyByPoint(local, point, new Cartesian3());
    return [(x * focal) / -z, (y * focal) / -z];
  });
  for (let step = 0; step <= 18; step++) {
    for (const sign of step ? [1, -1] : [1]) {
      const heading = (sign * step * Math.PI) / 36;
      const cos = Math.cos(heading),
        sin = Math.sin(heading);
      const clear = offsets.every(([east, north], index) => {
        const x = width / 2 + east * cos - north * sin;
        const y = height / 2 - east * sin - north * cos;
        const end = index === 0 || index === offsets.length - 1;
        const dx = end ? 36 : 8,
          dy = end ? 21 : 8;
        return (
          x > dx &&
          x < width - dx &&
          y > dy &&
          y < height - dy &&
          !world.labelCovered(x, y, dx, dy)
        );
      });
      if (clear) return heading;
    }
  }
  return 0;
}

// A single geodesic denotes a relationship. It carries no route, transport
// mode or location evidence. Let the user explicitly frame both ends.
export function createCommerceLink(viewer, world, navigate) {
  let drawn;
  const clear = () => {
    if (!drawn) return;
    const { line, dots } = drawn;
    drawn = null;
    viewer.scene.primitives.remove(line);
    viewer.scene.primitives.remove(dots);
    viewer.scene.requestRender();
  };
  function show(from, to, focus = false) {
    if (!from || !to || from === to) {
      clear();
      return false;
    }
    const a = world.countryCenter(from),
      b = world.countryCenter(to);
    if (!a || !b) {
      clear();
      return false;
    }
    const points = [a, b].map(({ lon, lat }) =>
      Cartesian3.fromDegrees(lon, lat, 55000),
    );
    const angle = Cartesian3.angleBetween(...points);
    // Exact antipodes have no unique shortest arc.
    if (Math.PI - angle < 0.02 || angle < 1e-6) {
      clear();
      return false;
    }
    if (drawn?.from !== from || drawn?.to !== to) {
      clear();
      const positions = PolylinePipeline.generateCartesianArc({
        positions: points,
        height: 55000,
      });
      const line = viewer.scene.primitives.add(new PolylineCollection());
      const dots = viewer.scene.primitives.add(new PointPrimitiveCollection());
      drawn = { from, to, line, dots, positions };
      line.add({
        positions,
        width: 3,
        arcType: ArcType.NONE,
        material: Material.fromType('Color', { color: Color.WHITE }),
      });
      points.forEach((position, i) =>
        dots.add({
          position,
          pixelSize: i ? 13 : 10,
          color: i ? Color.CYAN : Color.WHITE,
          outlineWidth: 2,
          outlineColor: Color.BLACK,
        }),
      );
      viewer.scene.requestRender();
    }
    if (focus) {
      const center = Cartesian3.normalize(
        Cartesian3.midpoint(...points, new Cartesian3()),
        new Cartesian3(),
      );
      const radius = viewer.scene.globe.ellipsoid.maximumRadius;
      const fov = Math.min(
        viewer.camera.frustum.fovy ?? 0.65,
        viewer.camera.frustum.fov ?? 0.65,
      );
      const height = Math.max(
        4800000,
        radius *
          ((1.35 * Math.sin(angle / 2)) / Math.tan(fov / 2) +
            Math.cos(angle / 2) -
            1),
      );
      const destination = Cartesian3.multiplyByScalar(
        center,
        radius + height,
        new Cartesian3(),
      );
      navigate(
        destination,
        tradeHeading(viewer, world, destination, drawn.positions),
      );
    }
    return true;
  }
  return show;
}
