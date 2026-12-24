import {
  Cartesian3,
  Color,
  PolylineCollection,
  PointPrimitiveCollection,
  Material,
  ArcType,
  PolylinePipeline,
} from 'cesium';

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
      drawn = { from, to, line, dots };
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
      navigate(
        Cartesian3.multiplyByScalar(center, radius + height, new Cartesian3()),
      );
    }
    return true;
  }
  return show;
}
