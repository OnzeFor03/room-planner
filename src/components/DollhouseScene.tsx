"use client";

import { ContactShadows, Environment, OrbitControls, useTexture } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { RealisticFurniture } from "@/components/RealisticFurniture";
import { apartmentBounds, type AptRoom } from "@/lib/apartment";
import { assetPath } from "@/lib/asset";
import { getItem } from "@/lib/catalog";

type Props = {
  rooms: AptRoom[];
  selectedId: string | null;
  reducedMotion: boolean;
  flyToId: string | null;
  onSelect: (id: string) => void;
  onArrived: (id: string) => void;
};

function Floor({ room, origin }: { room: AptRoom; origin: { x: number; z: number } }) {
  const tiled = room.analysis.floorMaterial.includes("хавтан");
  const kind = tiled ? "interior_tiles" : "herringbone_parquet";
  const maps = useTexture({
    map: assetPath(`/textures/${kind}_diff.webp`),
    normalMap: assetPath(`/textures/${kind}_nor.webp`),
    roughnessMap: assetPath(`/textures/${kind}_rough.webp`),
  });
  useMemo(() => {
    for (const texture of [maps.map, maps.normalMap, maps.roughnessMap]) {
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.repeat.set(Math.max(1, room.widthM / 1.2), Math.max(1, room.depthM / 1.2));
    }
    maps.map.colorSpace = THREE.SRGBColorSpace;
  }, [maps, room.depthM, room.widthM]);
  const x = room.x + room.widthM / 2 - origin.x;
  const z = room.z + room.depthM / 2 - origin.z;
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.01, z]} receiveShadow>
      <planeGeometry args={[room.widthM, room.depthM]} />
      <meshStandardMaterial
        map={maps.map}
        normalMap={maps.normalMap}
        roughnessMap={maps.roughnessMap}
        color={room.analysis.floorColor}
        roughness={0.64}
      />
    </mesh>
  );
}

function CutawayRoom({
  room,
  origin,
  selected,
  onSelect,
}: {
  room: AptRoom;
  origin: { x: number; z: number };
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const x = room.x + room.widthM / 2 - origin.x;
  const z = room.z + room.depthM / 2 - origin.z;
  const h = 1.18;
  const wall = room.analysis.wallColor;
  const plaster = useTexture({
    map: assetPath("/textures/white_plaster_02_diff.webp"),
    normalMap: assetPath("/textures/white_plaster_02_nor.webp"),
    roughnessMap: assetPath("/textures/white_plaster_02_rough.webp"),
  });
  useMemo(() => {
    for (const texture of [plaster.map, plaster.normalMap, plaster.roughnessMap]) {
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.repeat.set(2, 1);
    }
    plaster.map.colorSpace = THREE.SRGBColorSpace;
  }, [plaster]);
  const wallMat = {
    map: plaster.map,
    normalMap: plaster.normalMap,
    roughnessMap: plaster.roughnessMap,
    color: wall,
    roughness: 0.9,
  };
  return (
    <group>
      <Floor room={room} origin={origin} />
      <mesh position={[x, h / 2, room.z - origin.z]} castShadow receiveShadow>
        <boxGeometry args={[room.widthM, h, 0.08]} />
        <meshStandardMaterial {...wallMat} />
      </mesh>
      <mesh position={[x, h / 2, room.z + room.depthM - origin.z]} castShadow receiveShadow>
        <boxGeometry args={[room.widthM, h, 0.08]} />
        <meshStandardMaterial {...wallMat} />
      </mesh>
      <mesh position={[room.x - origin.x, h / 2, z]} castShadow receiveShadow>
        <boxGeometry args={[0.08, h, room.depthM]} />
        <meshStandardMaterial {...wallMat} />
      </mesh>
      <mesh position={[room.x + room.widthM - origin.x, h / 2, z]} castShadow receiveShadow>
        <boxGeometry args={[0.08, h, room.depthM]} />
        <meshStandardMaterial {...wallMat} />
      </mesh>
      {room.items.map((placed) => {
        const item = getItem(placed.catalogId);
        if (!item) return null;
        return (
          <group key={placed.instanceId} position={[x + placed.x, 0, z + placed.z]} rotation={[0, placed.rotation, 0]}>
            <RealisticFurniture item={item} />
          </group>
        );
      })}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[x, 0.03, z]}
        onPointerDown={(event) => {
          event.stopPropagation();
          onSelect(room.id);
        }}
      >
        <planeGeometry args={[room.widthM * 0.92, room.depthM * 0.92]} />
        <meshBasicMaterial transparent opacity={selected ? 0.12 : 0.001} color="#8c5a3c" />
      </mesh>
    </group>
  );
}

function FlyRig({
  rooms,
  origin,
  flyToId,
  reducedMotion,
  onArrived,
}: {
  rooms: AptRoom[];
  origin: { x: number; z: number };
  flyToId: string | null;
  reducedMotion: boolean;
  onArrived: (id: string) => void;
}) {
  const { camera } = useThree();
  const done = useRef<string | null>(null);
  const started = useRef(0);
  const goal = useMemo(() => new THREE.Vector3(), []);
  const look = useMemo(() => new THREE.Vector3(), []);
  useEffect(() => {
    done.current = null;
    started.current = performance.now();
  }, [flyToId]);
  useFrame(() => {
    if (!flyToId || done.current === flyToId) return;
    const room = rooms.find((entry) => entry.id === flyToId);
    if (!room) return;
    const x = room.x + room.widthM / 2 - origin.x;
    const z = room.z + room.depthM / 2 - origin.z;
    goal.set(x + room.widthM * 0.35, 2.4, z + room.depthM * 0.55);
    look.set(x, 0.6, z);
    const elapsed = performance.now() - started.current;
    if (reducedMotion || elapsed > 1100) {
      camera.position.copy(goal);
      camera.lookAt(look);
      done.current = flyToId;
      onArrived(flyToId);
      return;
    }
    camera.position.lerp(goal, 0.1);
    camera.lookAt(look);
    if (camera.position.distanceTo(goal) < 0.35) {
      done.current = flyToId;
      onArrived(flyToId);
    }
  });
  return null;
}

function Body(props: Props) {
  const bounds = apartmentBounds(props.rooms);
  const origin = { x: (bounds.minX + bounds.maxX) / 2, z: (bounds.minZ + bounds.maxZ) / 2 };
  const span = Math.max(bounds.width, bounds.depth, 6);
  const { gl } = useThree();
  useEffect(() => {
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = 1.02;
  }, [gl]);

  return (
    <>
      <color attach="background" args={["#e7ddd2"]} />
      <Environment files={assetPath("/hdri/studio.hdr")} environmentIntensity={0.7} />
      <hemisphereLight args={["#fff7ee", "#cbbba8", 0.38]} />
      <directionalLight position={[6, 10, 4]} intensity={1.25} castShadow shadow-mapSize-width={1024} shadow-mapSize-height={1024} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
        <planeGeometry args={[span * 2.4, span * 2.4]} />
        <meshStandardMaterial color="#d9cbbd" roughness={0.95} />
      </mesh>
      {props.rooms.map((room) => (
        <CutawayRoom
          key={room.id}
          room={room}
          origin={origin}
          selected={props.selectedId === room.id}
          onSelect={props.onSelect}
        />
      ))}
      <ContactShadows opacity={0.35} scale={span * 1.8} blur={2.6} far={2.2} resolution={512} />
      <FlyRig
        rooms={props.rooms}
        origin={origin}
        flyToId={props.flyToId}
        reducedMotion={props.reducedMotion}
        onArrived={props.onArrived}
      />
      <OrbitControls
        makeDefault
        enabled={!props.flyToId}
        maxPolarAngle={Math.PI / 2.15}
        minDistance={3}
        maxDistance={span * 2.4}
        target={[0, 0.4, 0]}
      />
    </>
  );
}

export default function DollhouseScene(props: Props) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  if (!ready) return <div className="scene-skeleton" />;
  const bounds = apartmentBounds(props.rooms);
  const span = Math.max(bounds.width, bounds.depth, 6);
  return (
    <Canvas
      shadows
      dpr={[1, 1.45]}
      camera={{ position: [span * 0.85, span * 0.95, span * 1.05], fov: 40, near: 0.05, far: 80 }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      style={{ touchAction: "none" }}
    >
      <Body {...props} />
    </Canvas>
  );
}
