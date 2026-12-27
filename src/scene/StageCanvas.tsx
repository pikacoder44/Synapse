import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";
import { LINEUP, NARROW_LINEUP, svgUrl, type DioramaId, type Figure } from "./figures";

export interface Picked {
  name: string;
  size: string;
  x: number;
  y: number;
}

export interface StageCanvasProps {
  active: DioramaId;
  /** Fraction of the view the diorama is pushed to the right, to clear the headline. */
  shift: number;
  paused: boolean;
  onReady: () => void;
  onLost: () => void;
  onPick: (picked: Picked) => void;
}

const SPACING = 26;
const ORDER: DioramaId[] = ["scale-guess", "not-color-blind", "human-benchmark"];
const FLOOR_Y = 0;

/** Framerate-independent approach; returns true while still moving. */
function damp(obj: Record<string, number>, key: string, to: number, rate: number, dt: number) {
  obj[key] = THREE.MathUtils.damp(obj[key], to, rate, dt);
  return Math.abs(obj[key] - to) > 0.002;
}

function Lineup({ onPick }: { onPick: StageCanvasProps["onPick"] }) {
  const narrow = useThree((s) => s.size.width < 640);
  return (narrow ? NARROW_LINEUP : LINEUP).map((fig, i) => (
    <Extruded
      key={fig.id}
      fig={fig}
      face={fig.id === "trex" ? "#ff9e37" : "#f4ecdd"}
      side={fig.id === "trex" ? "#a8520c" : "#8b8a86"}
      delay={i * 60}
      onPick={onPick}
    />
  ));
}

function Rig({ active, shift }: Pick<StageCanvasProps, "active" | "shift">) {
  const invalidate = useThree((s) => s.invalidate);
  const gl = useThree((s) => s.gl);
  const view = useRef({ x: ORDER.indexOf(active) * SPACING, yaw: 0, pitch: 0, lift: 0 });
  const pointer = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      pointer.current.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.current.y = (e.clientY / window.innerHeight) * 2 - 1;
      invalidate();
    };
    const wake = () => invalidate();
    window.addEventListener("pointermove", move);
    window.addEventListener("scroll", wake, { passive: true });
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("scroll", wake);
    };
  }, [invalidate]);

  useEffect(() => invalidate(), [active, shift, invalidate]);

  useFrame(({ camera, size }, delta) => {
    const dt = Math.min(delta, 1 / 30);
    const v = view.current;
    const scrolled = Math.min(1, window.scrollY / (gl.domElement.clientHeight * 0.6 || 1));
    let moving = damp(v, "x", ORDER.indexOf(active) * SPACING, 4.5, dt);
    moving = damp(v, "yaw", pointer.current.x * 0.105, 5, dt) || moving;
    moving = damp(v, "pitch", pointer.current.y * 0.06, 5, dt) || moving;
    moving = damp(v, "lift", scrolled, 6, dt) || moving;

    const cam = camera as THREE.PerspectiveCamera;
    const tan = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const aspect = size.width / size.height;
    // Far enough for the whole line-up: 6.6 units tall, or 10.4 wide inside the free part
    const narrow = size.width < 640;
    const half = narrow ? 3.7 : 4.9;
    const dist = Math.max(3 / tan, half / (tan * aspect * (1 - shift))) + v.lift * 4;
    const targetX = v.x - shift * dist * tan * aspect;
    cam.position.set(
      targetX + Math.sin(v.yaw) * dist,
      1.9 + v.pitch * dist * 0.5 + v.lift * 3,
      Math.cos(v.yaw) * dist,
    );
    cam.lookAt(targetX, 2.75, 0);
    if (moving) invalidate();
  });
  return null;
}

/** One silhouette file as a solid cut-out, about a fifth of its height deep, with a hard cast shadow. */
function Extruded({ fig, face, side, delay, onPick }: { fig: Figure; face: string; side: string; delay: number; onPick: StageCanvasProps["onPick"] }) {
  const [art, setArt] = useState<{ solid: THREE.ExtrudeGeometry; shadow: THREE.ShapeGeometry } | null>(null);
  const group = useRef<THREE.Group>(null);
  const born = useRef(0);
  const invalidate = useThree((s) => s.invalidate);

  useEffect(() => {
    let dead = false;
    let made: { solid: THREE.ExtrudeGeometry; shadow: THREE.ShapeGeometry } | null = null;
    fetch(svgUrl(fig.id))
      .then((r) => r.text())
      .then((text) => {
        if (dead) return;
        const shapes = new SVGLoader().parse(text).paths.flatMap((p) => p.toShapes());
        const box = new THREE.Box2();
        shapes.forEach((s) => s.getPoints().forEach((pt) => box.expandByPoint(pt)));
        const tall = box.max.y - box.min.y;
        const unit = fig.height / tall;
        // Very tall, thin things get less depth, or they turn into slabs
        const depth = tall * Math.min(0.2, 0.8 / fig.height);
        const solid = new THREE.ExtrudeGeometry(shapes, { depth, bevelEnabled: false, curveSegments: 2 });
        const shadow = new THREE.ShapeGeometry(shapes, 2);
        for (const g of [solid, shadow]) {
          g.translate(-(box.min.x + box.max.x) / 2, -box.max.y, g === solid ? -depth / 2 : 0);
          // A half turn rather than a mirror, so faces keep pointing outwards
          g.rotateX(Math.PI);
          g.scale(unit, unit, unit);
        }
        // Lay the shadow on the floor, leaning forward and to the right of its owner
        shadow.applyMatrix4(new THREE.Matrix4().set(1, 0.45, 0, 0, 0, 0, 0, 0.02, 0, 0.45, 1, 0, 0, 0, 0, 1));
        made = { solid, shadow };
        born.current = performance.now() + delay;
        setArt(made);
        invalidate();
      })
      .catch(() => {});
    return () => {
      dead = true;
      made?.solid.dispose();
      made?.shadow.dispose();
    };
  }, [fig, delay, invalidate]);

  useFrame(() => {
    if (!group.current) return;
    const t = THREE.MathUtils.clamp((performance.now() - born.current) / 600, 0, 1);
    group.current.scale.y = Math.max(0.001, 1 - (1 - t) ** 3);
    if (t < 1) invalidate();
  });

  if (!art) return null;
  return (
    <group position={[fig.x, FLOOR_Y, fig.z]} rotation={[0, fig.turn, 0]}>
      <mesh geometry={art.shadow}>
        <meshBasicMaterial color="#06070a" side={THREE.DoubleSide} />
      </mesh>
      <group
        ref={group}
        scale={[1, 0.001, 1]}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation();
          onPick({ name: fig.name, size: fig.size, x: e.nativeEvent.offsetX, y: e.nativeEvent.offsetY });
        }}
        onPointerOver={() => (document.body.style.cursor = "pointer")}
        onPointerOut={() => (document.body.style.cursor = "")}
      >
        <mesh geometry={art.solid}>
          <meshLambertMaterial attach="material-0" color={face} />
          <meshLambertMaterial attach="material-1" color={side} />
        </mesh>
      </group>
    </group>
  );
}

/** 24 solid prisms in true hue order, slowly turning. */
function HueRing({ spinning }: { spinning: boolean }) {
  const ring = useRef<THREE.Group>(null);
  const invalidate = useThree((s) => s.invalidate);
  const colors = useMemo(() => Array.from({ length: 24 }, (_, i) => new THREE.Color().setHSL(i / 24, 1, 0.5, THREE.SRGBColorSpace)), []);
  useEffect(() => {
    if (spinning) invalidate();
  }, [spinning, invalidate]);
  useFrame((_, delta) => {
    if (!spinning || !ring.current) return;
    ring.current.rotation.y += Math.min(delta, 1 / 30) * 0.25;
    invalidate();
  });
  return (
    <group position={[0, 2.3, 0]} rotation={[0.42, 0, -0.12]}>
      <group ref={ring}>
        {colors.map((color, i) => {
          const a = (i / 24) * Math.PI * 2;
          const h = 1.1 + 0.55 * Math.sin(a * 3);
          return (
            <mesh key={i} position={[Math.cos(a) * 3.2, 0, Math.sin(a) * 3.2]} rotation={[0, -a, 0]}>
              <boxGeometry args={[0.55, h, 0.62]} />
              {/* Unlit, so the hue on top is exact; darker sides keep it solid */}
              {[0.55, 0.55, 1, 0.3, 0.75, 0.4].map((shade, face) => (
                <meshBasicMaterial key={face} attach={`material-${face}`} color={color.clone().multiplyScalar(shade)} />
              ))}
            </mesh>
          );
        })}
      </group>
    </group>
  );
}

function Arcade({ onPick }: { onPick: StageCanvasProps["onPick"] }) {
  const dome = useRef<THREE.Group>(null);
  const [lit, setLit] = useState(false);
  const pressedAt = useRef(-1e6);
  const invalidate = useThree((s) => s.invalidate);
  useFrame(() => {
    const t = (performance.now() - pressedAt.current) / 260;
    if (!dome.current) return;
    dome.current.position.y = t < 1 ? -0.45 * Math.sin(Math.PI * t) : 0;
    if (t < 1) invalidate();
    else if (lit) setLit(false);
  });
  const lime = lit ? "#f4ffe0" : "#bef050";
  return (
    <group position={[0, 0, 0]}>
      <mesh position={[0, 0.45, 0]}>
        <cylinderGeometry args={[2.9, 3.1, 0.9, 48]} />
        <meshLambertMaterial color="#2a2e37" />
      </mesh>
      <group
        ref={dome}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation();
          pressedAt.current = performance.now();
          setLit(true);
          invalidate();
          onPick({ name: "Reflex button", size: "Try it below", x: e.nativeEvent.offsetX, y: e.nativeEvent.offsetY });
        }}
        onPointerOver={() => (document.body.style.cursor = "pointer")}
        onPointerOut={() => (document.body.style.cursor = "")}
      >
        <mesh position={[0, 1.4, 0]}>
          <cylinderGeometry args={[2.2, 2.25, 1, 48]} />
          <meshLambertMaterial color={lime} />
        </mesh>
        <mesh position={[0, 1.9, 0]} scale={[1, 0.34, 1]}>
          <sphereGeometry args={[2.2, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshLambertMaterial color={lime} />
        </mesh>
      </group>
    </group>
  );
}

/** The measuring floor. Lines fade out before the horizon and under the headline. */
function Floor({ shift }: { shift: number }) {
  const geometry = useMemo(() => {
    const points: number[] = [];
    const colors: number[] = [];
    const color = new THREE.Color("#4a505c");
    const vertex = (x: number, z: number) => {
      // Position within its own diorama, so each one fades the same way
      const local = x - Math.round(x / SPACING) * SPACING;
      const back = THREE.MathUtils.smoothstep(z, -11, -1);
      const left = shift ? THREE.MathUtils.smoothstep(local, -7, -2) : 1;
      points.push(x, 0, z);
      colors.push(color.r, color.g, color.b, back * left);
    };
    for (let x = -18; x <= SPACING * 2 + 18; x += 1.5) for (let z = -11; z < 6; z += 1) (vertex(x, z), vertex(x, z + 1));
    for (let z = -9.5; z <= 6; z += 1.5) for (let x = -18; x < SPACING * 2 + 18; x += 1.5) (vertex(x, z), vertex(x + 1.5, z));
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 4));
    return g;
  }, [shift]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <lineSegments geometry={geometry} position={[0, FLOOR_Y - 0.01, 0]}>
      <lineBasicMaterial vertexColors transparent depthWrite={false} />
    </lineSegments>
  );
}

export default function StageCanvas({ active, shift, paused, onReady, onLost, onPick }: StageCanvasProps) {
  return (
    <Canvas
      flat
      frameloop={paused ? "never" : "demand"}
      dpr={[1, 1.5]}
      camera={{ fov: 32, position: [0, 2.5, 14], near: 0.5, far: 120 }}
      gl={{ antialias: true, alpha: true, powerPreference: "low-power" }}
      style={{ touchAction: "pan-y" }}
      onCreated={({ gl }) => {
        // Unmounting also loses the context; only a canvas still on the page counts
        gl.domElement.addEventListener("webglcontextlost", () => gl.domElement.isConnected && onLost());
        onReady();
      }}
    >
      <ambientLight intensity={1.5} />
      <directionalLight position={[-4, 8, 9]} intensity={1.7} />
      <directionalLight position={[8, 3, -2]} intensity={0.5} />
      <Rig active={active} shift={shift} />
      <Floor shift={shift} />
      <Lineup onPick={onPick} />
      <group position={[SPACING, 0, 0]}>
        <HueRing spinning={active === "not-color-blind" && !paused} />
      </group>
      <group position={[SPACING * 2, 0, 0]}>
        <Arcade onPick={onPick} />
      </group>
    </Canvas>
  );
}
