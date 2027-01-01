"use client";

import { ContactShadows, Environment, OrbitControls, useTexture } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { RealisticFurniture, preloadFurniture } from "@/components/RealisticFurniture";
import { assetPath } from "@/lib/asset";
import { getItem } from "@/lib/catalog";
import { collides, footprint, snapToWall } from "@/lib/geometry";
import type { Opening, PlacedItem, RoomAnalysis, ViewMode } from "@/lib/types";
import { roomSize } from "@/lib/types";

type Props = {
  areaM2: number;
  analysis: RoomAnalysis;
  items: PlacedItem[];
  selectedId: string | null;
  view: ViewMode;
  dropKey: number;
  reducedMotion: boolean;
  onSelect: (id: string | null) => void;
  onMove: (id: string, next: { x: number; z: number; rotation: number }) => void;
};

function floorSet(material: string) {
  const text = material.toLowerCase();
  if (text.includes("хавтан") || text.includes("плита") || text.includes("tile") || text.includes("керамик") || text.includes("чулуу")) {
    return "interior_tiles";
  }
  return "herringbone_parquet";
}

function useSurface(kind: string, repeatX: number, repeatY: number) {
  const maps = useTexture({
    map: assetPath(`/textures/${kind}_diff.webp`),
    normalMap: assetPath(`/textures/${kind}_nor.webp`),
    roughnessMap: assetPath(`/textures/${kind}_rough.webp`),
  });
  useMemo(() => {
    for (const texture of [maps.map, maps.normalMap, maps.roughnessMap]) {
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.repeat.set(repeatX, repeatY);
      texture.anisotropy = 4;
      texture.needsUpdate = true;
    }
    maps.map.colorSpace = THREE.SRGBColorSpace;
  }, [maps, repeatX, repeatY]);
  return maps;
}

function CameraRig({
  view,
  widthM,
  lengthM,
  ceilingM,
  reducedMotion,
}: {
  view: ViewMode;
  widthM: number;
  lengthM: number;
  ceilingM: number;
  reducedMotion: boolean;
}) {
  const { camera } = useThree();
  const target = useMemo(() => new THREE.Vector3(), []);
  const goal = useMemo(() => new THREE.Vector3(), []);
  const until = useRef(0);
  useEffect(() => {
    if (view === "top") {
      goal.set(0, Math.max(widthM, lengthM) * 1.85, 0.01);
      target.set(0, 0, 0);
    } else if (view === "walk") {
      goal.set(0, 1.55, lengthM * 0.28);
      target.set(0, 1.4, -lengthM * 0.2);
    } else {
      goal.set(widthM * 0.92, Math.max(ceilingM + 0.85, 3.4), lengthM * 0.98);
      target.set(0, 0.45, 0);
    }
    until.current = performance.now() + (reducedMotion ? 0 : 700);
    if (reducedMotion) {
      camera.position.copy(goal);
      camera.lookAt(target);
    }
  }, [view, widthM, lengthM, ceilingM, camera, goal, target, reducedMotion]);

  useFrame(() => {
    if (reducedMotion || performance.now() > until.current) return;
    camera.position.lerp(goal, 0.12);
    camera.lookAt(target);
  });
  return null;
}

function OpeningMesh({
  opening,
  widthM,
  lengthM,
  wallColor,
}: {
  opening: Opening;
  widthM: number;
  lengthM: number;
  wallColor: string;
}) {
  const along = opening.wall === "north" || opening.wall === "south" ? widthM : lengthM;
  const pos = -along / 2 + opening.offset * along;
  const y = opening.sillM + opening.heightM / 2;
  const depth = 0.06;
  let position: [number, number, number] = [pos, y, -lengthM / 2 + 0.02];
  let rotation: [number, number, number] = [0, 0, 0];
  if (opening.wall === "south") position = [pos, y, lengthM / 2 - 0.02];
  if (opening.wall === "west") {
    position = [-widthM / 2 + 0.02, y, pos];
    rotation = [0, Math.PI / 2, 0];
  }
  if (opening.wall === "east") {
    position = [widthM / 2 - 0.02, y, pos];
    rotation = [0, Math.PI / 2, 0];
  }
  return (
    <group position={position} rotation={rotation}>
      {opening.kind === "window" ? (
        <mesh>
          <boxGeometry args={[opening.widthM, opening.heightM, 0.02]} />
          <meshPhysicalMaterial
            color="#d7e7f2"
            roughness={0.04}
            metalness={0}
            transmission={0.72}
            thickness={0.02}
            transparent
            opacity={0.42}
          />
        </mesh>
      ) : opening.kind === "passage" ? null : (
        <mesh castShadow>
          <boxGeometry args={[opening.widthM, opening.heightM, depth]} />
          <meshStandardMaterial
            color={opening.kind === "door" ? "#8d6b4e" : "#d9d3cb"}
            roughness={opening.kind === "door" ? 0.55 : 0.4}
            metalness={opening.kind === "radiator" ? 0.35 : 0.02}
          />
        </mesh>
      )}
      <mesh position={[0, 0, 0.01]}>
        <boxGeometry args={[opening.widthM + 0.08, opening.heightM + 0.08, 0.025]} />
        <meshStandardMaterial color={wallColor} roughness={0.88} />
      </mesh>
    </group>
  );
}

function RoomShell({
  widthM,
  lengthM,
  ceilingM,
  analysis,
  hideNearWalls,
  showCeiling,
}: {
  widthM: number;
  lengthM: number;
  ceilingM: number;
  analysis: RoomAnalysis;
  hideNearWalls: boolean;
  showCeiling: boolean;
}) {
  const floorKind = floorSet(analysis.floorMaterial);
  const floorMaps = useSurface(floorKind, Math.max(1.2, widthM / 1.15), Math.max(1.2, lengthM / 1.15));
  const wallMaps = useSurface("white_plaster_02", Math.max(1, widthM / 1.6), Math.max(1, ceilingM / 1.4));
  const wall = analysis.wallColor;
  const floor = analysis.floorColor;
  const wallProps = {
    map: wallMaps.map,
    normalMap: wallMaps.normalMap,
    roughnessMap: wallMaps.roughnessMap,
    color: wall,
    roughness: 0.92,
    metalness: 0,
  };

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow position={[0, 0, 0]}>
        <planeGeometry args={[widthM, lengthM]} />
        <meshStandardMaterial
          map={floorMaps.map}
          normalMap={floorMaps.normalMap}
          roughnessMap={floorMaps.roughnessMap}
          color={floor}
          roughness={0.62}
          metalness={0.02}
          side={THREE.DoubleSide}
        />
      </mesh>
      {showCeiling ? (
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, ceilingM, 0]} receiveShadow>
          <planeGeometry args={[widthM, lengthM]} />
          <meshStandardMaterial color="#f7f3ee" roughness={0.94} />
        </mesh>
      ) : null}
      <mesh position={[0, ceilingM / 2, -lengthM / 2]} receiveShadow>
        <boxGeometry args={[widthM, ceilingM, 0.08]} />
        <meshStandardMaterial {...wallProps} side={THREE.DoubleSide} />
      </mesh>
      {hideNearWalls ? null : (
        <mesh position={[0, ceilingM / 2, lengthM / 2]} receiveShadow>
          <boxGeometry args={[widthM, ceilingM, 0.08]} />
          <meshStandardMaterial {...wallProps} side={THREE.DoubleSide} />
        </mesh>
      )}
      <mesh position={[-widthM / 2, ceilingM / 2, 0]} receiveShadow>
        <boxGeometry args={[0.08, ceilingM, lengthM]} />
        <meshStandardMaterial {...wallProps} side={THREE.DoubleSide} />
      </mesh>
      {hideNearWalls ? null : (
        <mesh position={[widthM / 2, ceilingM / 2, 0]} receiveShadow>
          <boxGeometry args={[0.08, ceilingM, lengthM]} />
          <meshStandardMaterial {...wallProps} side={THREE.DoubleSide} />
        </mesh>
      )}
      {analysis.openings
        .filter((opening) => !hideNearWalls || (opening.wall !== "south" && opening.wall !== "east"))
        .map((opening) => (
          <OpeningMesh
            key={opening.id}
            opening={opening}
            widthM={widthM}
            lengthM={lengthM}
            wallColor={wall}
          />
        ))}
    </group>
  );
}

function PlacedFurniture({
  placed,
  selected,
  dropKey,
  reducedMotion,
  onSelect,
  onDragStart,
}: {
  placed: PlacedItem;
  selected: boolean;
  dropKey: number;
  reducedMotion: boolean;
  onSelect: (id: string) => void;
  onDragStart: (id: string) => void;
}) {
  const item = getItem(placed.catalogId);
  const group = useRef<THREE.Group>(null);
  const born = useRef(performance.now());
  useEffect(() => {
    born.current = performance.now();
  }, [dropKey, placed.instanceId]);
  useFrame(() => {
    if (!group.current) return;
    if (reducedMotion) {
      group.current.position.y = 0;
      return;
    }
    const t = Math.min(1, (performance.now() - born.current) / 520);
    const spring = 1 - Math.pow(1 - t, 3);
    group.current.position.y = (1 - spring) * 0.28;
  });
  if (!item) return null;
  return (
    <group
      ref={group}
      position={[placed.x, 0, placed.z]}
      rotation={[0, placed.rotation, 0]}
      onPointerDown={(event) => {
        event.stopPropagation();
        onSelect(placed.instanceId);
        onDragStart(placed.instanceId);
      }}
    >
      <RealisticFurniture item={item} />
      {selected ? (
        <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[Math.max(item.widthCm, item.depthCm) / 200 + 0.04, Math.max(item.widthCm, item.depthCm) / 200 + 0.08, 28]} />
          <meshBasicMaterial color="#8c5a3c" />
        </mesh>
      ) : null}
    </group>
  );
}

function SceneBody(props: Props) {
  const { widthM, lengthM } = roomSize(props.areaM2, props.analysis.aspectRatio);
  const dragId = useRef<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const { camera, gl } = useThree();
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const pointer = useMemo(() => new THREE.Vector2(), []);
  const floor = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), []);
  const hit = useMemo(() => new THREE.Vector3(), []);
  const compact = typeof window !== "undefined" && window.innerWidth < 760;

  useEffect(() => {
    const catalog = props.items.flatMap((placed) => {
      const item = getItem(placed.catalogId);
      return item ? [item] : [];
    });
    preloadFurniture(catalog);
  }, [props.items]);

  useEffect(() => {
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = 1.04;
    gl.outputColorSpace = THREE.SRGBColorSpace;
  }, [gl]);

  useEffect(() => {
    const element = gl.domElement;
    const move = (event: PointerEvent) => {
      if (!dragId.current) return;
      const rect = element.getBoundingClientRect();
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      if (!raycaster.ray.intersectPlane(floor, hit)) return;
      const current = props.items.find((item) => item.instanceId === dragId.current);
      const catalog = current ? getItem(current.catalogId) : undefined;
      if (!current || !catalog) return;
      const snapped = snapToWall(
        { ...footprint(catalog, current), x: hit.x, z: hit.z },
        widthM,
        lengthM,
      );
      const candidate = footprint(catalog, { ...current, ...snapped });
      const others = props.items
        .filter((item) => item.instanceId !== current.instanceId)
        .flatMap((item) => {
          const other = getItem(item.catalogId);
          if (!other || other.category === "rug" || catalog.category === "rug") return [];
          return [footprint(other, item)];
        });
      if (collides(candidate, others, widthM, lengthM)) return;
      props.onMove(current.instanceId, snapped);
    };
    const up = () => {
      dragId.current = null;
      setDragging(false);
    };
    element.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      element.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [camera, floor, gl, hit, pointer, props, raycaster, widthM, lengthM]);

  const lightPos: [number, number, number] =
    props.analysis.lightFrom === "south"
      ? [0, props.analysis.ceilingM - 0.2, lengthM / 2 - 0.2]
      : props.analysis.lightFrom === "east"
        ? [widthM / 2 - 0.2, props.analysis.ceilingM - 0.2, 0]
        : props.analysis.lightFrom === "west"
          ? [-widthM / 2 + 0.2, props.analysis.ceilingM - 0.2, 0]
          : [0, props.analysis.ceilingM - 0.2, -lengthM / 2 + 0.2];

  return (
    <>
      <color attach="background" args={["#efe7dc"]} />
      <Environment files={assetPath("/hdri/studio.hdr")} environmentIntensity={0.72} />
      <hemisphereLight args={["#fff6ea", "#cbbba8", 0.42]} />
      <ambientLight intensity={0.12} />
      <directionalLight
        position={lightPos}
        intensity={1.55}
        castShadow
        shadow-mapSize-width={compact ? 1024 : 2048}
        shadow-mapSize-height={compact ? 1024 : 2048}
        shadow-bias={-0.00025}
        shadow-camera-near={0.5}
        shadow-camera-far={18}
        shadow-camera-left={-6}
        shadow-camera-right={6}
        shadow-camera-top={6}
        shadow-camera-bottom={-6}
      />
      <RoomShell
        widthM={widthM}
        lengthM={lengthM}
        ceilingM={props.analysis.ceilingM}
        analysis={props.analysis}
        hideNearWalls={props.view === "orbit"}
        showCeiling={props.view === "walk"}
      />
      {props.items.map((placed) => (
        <PlacedFurniture
          key={placed.instanceId}
          placed={placed}
          selected={props.selectedId === placed.instanceId}
          dropKey={props.dropKey}
          reducedMotion={props.reducedMotion}
          onSelect={props.onSelect}
          onDragStart={(id) => {
            dragId.current = id;
            setDragging(true);
          }}
        />
      ))}
      <ContactShadows
        position={[0, 0.012, 0]}
        opacity={0.42}
        scale={Math.max(widthM, lengthM) * 1.35}
        blur={2.4}
        far={1.6}
        resolution={compact ? 256 : 512}
        frames={props.reducedMotion ? 1 : Infinity}
      />
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.001, 0]}
        onPointerDown={() => props.onSelect(null)}
      >
        <planeGeometry args={[widthM, lengthM]} />
        <meshBasicMaterial transparent opacity={0} />
      </mesh>
      <CameraRig
        view={props.view}
        widthM={widthM}
        lengthM={lengthM}
        ceilingM={props.analysis.ceilingM}
        reducedMotion={props.reducedMotion}
      />
      <OrbitControls
        makeDefault
        enabled={!dragging}
        enablePan={props.view !== "walk"}
        enableRotate={props.view !== "top"}
        minDistance={1.2}
        maxDistance={props.view === "walk" ? Math.min(widthM, lengthM) * 0.48 : Math.max(widthM, lengthM) * 2.2}
        maxPolarAngle={props.view === "top" ? 0.05 : Math.PI / 2.05}
        target={props.view === "walk" ? [0, 1.35, 0] : [0, 0.4, 0]}
      />
    </>
  );
}

export default function RoomScene(props: Props) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  if (!ready) return <div className="scene-skeleton" />;
  return (
    <Canvas
      shadows
      dpr={[1, 1.5]}
      camera={{ position: [3.4, 4.2, 4.2], fov: 42, near: 0.05, far: 40 }}
      gl={{ antialias: true, powerPreference: "high-performance", toneMapping: THREE.ACESFilmicToneMapping }}
      onPointerMissed={() => props.onSelect(null)}
      style={{ touchAction: "none" }}
    >
      <SceneBody {...props} />
    </Canvas>
  );
}
