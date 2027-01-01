"use client";

import { ContactShadows, Environment, OrbitControls, useTexture } from "@react-three/drei";
import { Canvas, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { RealisticFurniture, preloadFurniture } from "@/components/RealisticFurniture";
import { apartmentBounds, type AptRoom } from "@/lib/apartment";
import { assetPath } from "@/lib/asset";
import { getItem } from "@/lib/catalog";
import { snapPlacement, type Guide, type WallDistances } from "@/lib/layout-intel";
import { wallShared } from "@/lib/plan-edit";
import type { Opening, WallId } from "@/lib/types";

export type DragHud = {
  distances: WallDistances;
  guides: Guide[];
} | null;

type Props = {
  rooms: AptRoom[];
  selectedRoomId: string | null;
  selectedItemId: string | null;
  pendingCatalogId: string | null;
  reducedMotion: boolean;
  active: boolean;
  onSelectRoom: (id: string) => void;
  onSelectItem: (roomId: string, itemId: string | null) => void;
  onMoveItem: (roomId: string, itemId: string, pose: { x: number; z: number; rotation: number }) => void;
  onDropItem: (roomId: string, catalogId: string, pose: { x: number; z: number; rotation: number }) => void;
  onGestureStart: () => void;
  onDragHud: (hud: DragHud) => void;
  onPendingConsumed: () => void;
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

const WALL_H = 2.4;

function wallSegments(length: number, openings: Opening[]) {
  const cuts = openings
    .map((opening) => {
      const center = opening.offset * length;
      return { start: Math.max(0.02, center - opening.widthM / 2), end: Math.min(length - 0.02, center + opening.widthM / 2) };
    })
    .filter((cut) => cut.end - cut.start > 0.08)
    .sort((a, b) => a.start - b.start);
  const segments: { start: number; end: number }[] = [];
  let cursor = 0;
  for (const cut of cuts) {
    if (cut.start > cursor + 0.04) segments.push({ start: cursor, end: cut.start });
    cursor = Math.max(cursor, cut.end);
  }
  if (length - cursor > 0.04) segments.push({ start: cursor, end: length });
  return segments;
}

function WallRun({
  room,
  wall,
  origin,
  wallMat,
  skip,
}: {
  room: AptRoom;
  wall: WallId;
  origin: { x: number; z: number };
  wallMat: Record<string, unknown>;
  skip: boolean;
}) {
  if (skip) return null;
  const horizontal = wall === "north" || wall === "south";
  const length = horizontal ? room.widthM : room.depthM;
  const openings = room.analysis.openings.filter((opening) => opening.wall === wall);
  const segments = wallSegments(length, openings);
  return (
    <group>
      {segments.map((segment) => {
        const mid = (segment.start + segment.end) / 2;
        const size = segment.end - segment.start;
        const position: [number, number, number] = horizontal
          ? [room.x + mid - origin.x, WALL_H / 2, (wall === "north" ? room.z : room.z + room.depthM) - origin.z]
          : [(wall === "west" ? room.x : room.x + room.widthM) - origin.x, WALL_H / 2, room.z + mid - origin.z];
        return (
          <mesh key={`${wall}-${segment.start}`} position={position} castShadow receiveShadow>
            <boxGeometry args={horizontal ? [size, WALL_H, 0.08] : [0.08, WALL_H, size]} />
            <meshStandardMaterial {...wallMat} />
          </mesh>
        );
      })}
      {openings.map((opening) => {
        const center = opening.offset * length;
        const along = horizontal ? room.x + center - origin.x : room.z + center - origin.z;
        const fixed = horizontal ? (wall === "north" ? room.z : room.z + room.depthM) - origin.z : (wall === "west" ? room.x : room.x + room.widthM) - origin.x;
        const position: [number, number, number] = horizontal ? [along, 0, fixed] : [fixed, 0, along];
        const rotation: [number, number, number] = horizontal ? [0, 0, 0] : [0, Math.PI / 2, 0];
        return (
          <group key={opening.id} position={position} rotation={rotation}>
            {opening.kind === "window" ? (
              <>
                <mesh position={[0, opening.sillM / 2, 0]} castShadow>
                  <boxGeometry args={[opening.widthM, opening.sillM, 0.08]} />
                  <meshStandardMaterial {...wallMat} />
                </mesh>
                <mesh position={[0, opening.sillM + opening.heightM + (WALL_H - opening.sillM - opening.heightM) / 2, 0]} castShadow>
                  <boxGeometry args={[opening.widthM, Math.max(0.08, WALL_H - opening.sillM - opening.heightM), 0.08]} />
                  <meshStandardMaterial {...wallMat} />
                </mesh>
                <mesh position={[0, opening.sillM + opening.heightM / 2, 0]}>
                  <boxGeometry args={[opening.widthM, opening.heightM, 0.03]} />
                  <meshPhysicalMaterial color="#d7e7f2" roughness={0.05} transmission={0.55} transparent opacity={0.45} />
                </mesh>
              </>
            ) : opening.kind === "passage" ? (
              <mesh position={[0, opening.heightM + (WALL_H - opening.heightM) / 2, 0]} castShadow>
                <boxGeometry args={[opening.widthM, Math.max(0.08, WALL_H - opening.heightM), 0.08]} />
                <meshStandardMaterial {...wallMat} />
              </mesh>
            ) : (
              <>
                <mesh position={[0, opening.heightM + (WALL_H - opening.heightM) / 2, 0]} castShadow>
                  <boxGeometry args={[opening.widthM, Math.max(0.08, WALL_H - opening.heightM), 0.08]} />
                  <meshStandardMaterial {...wallMat} />
                </mesh>
                <mesh position={[0, opening.heightM / 2, 0.01]} castShadow>
                  <boxGeometry args={[opening.widthM * 0.92, opening.heightM * 0.96, 0.04]} />
                  <meshStandardMaterial color="#8d6b4e" roughness={0.55} />
                </mesh>
              </>
            )}
          </group>
        );
      })}
    </group>
  );
}

function RoomShell({
  room,
  rooms,
  origin,
  selectedRoom,
  selectedItemId,
  onSelectRoom,
  onSelectItem,
  onDragStart,
  onRotateStart,
}: {
  room: AptRoom;
  rooms: AptRoom[];
  origin: { x: number; z: number };
  selectedRoom: boolean;
  selectedItemId: string | null;
  onSelectRoom: (id: string) => void;
  onSelectItem: (roomId: string, itemId: string | null) => void;
  onDragStart: (roomId: string, itemId: string) => void;
  onRotateStart: (roomId: string, itemId: string) => void;
}) {
  const x = room.x + room.widthM / 2 - origin.x;
  const z = room.z + room.depthM / 2 - origin.z;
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
    color: room.analysis.wallColor,
    roughness: 0.9,
  };
  return (
    <group>
      <Floor room={room} origin={origin} />
      {(["north", "south", "east", "west"] as WallId[]).map((wall) => (
        <WallRun
          key={wall}
          room={room}
          wall={wall}
          origin={origin}
          wallMat={wallMat}
          skip={(wall === "south" || wall === "east") && wallShared(room, wall, rooms)}
        />
      ))}
      {room.items.map((placed) => {
        const item = getItem(placed.catalogId);
        if (!item) return null;
        const selected = placed.instanceId === selectedItemId;
        return (
          <group
            key={placed.instanceId}
            position={[x + placed.x, 0, z + placed.z]}
            rotation={[0, placed.rotation, 0]}
            onPointerDown={(event) => {
              event.stopPropagation();
              onSelectRoom(room.id);
              onSelectItem(room.id, placed.instanceId);
              onDragStart(room.id, placed.instanceId);
            }}
          >
            <RealisticFurniture item={item} />
            {selected ? (
              <>
                <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                  <ringGeometry args={[Math.max(item.widthCm, item.depthCm) / 200 + 0.05, Math.max(item.widthCm, item.depthCm) / 200 + 0.1, 32]} />
                  <meshBasicMaterial color="#8c5a3c" />
                </mesh>
                <mesh
                  position={[0, 0.18, Math.max(item.depthCm, item.widthCm) / 200 + 0.28]}
                  onPointerDown={(event) => {
                    event.stopPropagation();
                    onRotateStart(room.id, placed.instanceId);
                  }}
                >
                  <sphereGeometry args={[0.09, 16, 16]} />
                  <meshStandardMaterial color="#8c5a3c" />
                </mesh>
              </>
            ) : null}
          </group>
        );
      })}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[x, 0.03, z]}
        onPointerDown={(event) => {
          event.stopPropagation();
          onSelectRoom(room.id);
          onSelectItem(room.id, null);
        }}
      >
        <planeGeometry args={[room.widthM * 0.96, room.depthM * 0.96]} />
        <meshBasicMaterial transparent opacity={selectedRoom ? 0.08 : 0.001} color="#8c5a3c" />
      </mesh>
    </group>
  );
}

function findRoom(rooms: AptRoom[], origin: { x: number; z: number }, point: THREE.Vector3) {
  const ax = point.x + origin.x;
  const az = point.z + origin.z;
  return rooms.find((room) => ax >= room.x && ax <= room.x + room.widthM && az >= room.z && az <= room.z + room.depthM) ?? null;
}

function localPoint(room: AptRoom, origin: { x: number; z: number }, point: THREE.Vector3) {
  return {
    x: point.x + origin.x - (room.x + room.widthM / 2),
    z: point.z + origin.z - (room.z + room.depthM / 2),
  };
}

function Body(props: Props & { origin: { x: number; z: number }; span: number }) {
  const { camera, gl } = useThree();
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const pointer = useMemo(() => new THREE.Vector2(), []);
  const floor = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), []);
  const hit = useMemo(() => new THREE.Vector3(), []);
  const drag = useRef<{ roomId: string; itemId: string } | null>(null);
  const rotate = useRef<{ roomId: string; itemId: string } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [guides, setGuides] = useState<{ roomId: string; guides: Guide[] } | null>(null);
  const pinch = useRef<{ angle: number; rotation: number } | null>(null);

  useEffect(() => {
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = 1.02;
  }, [gl]);

  useEffect(() => {
    const catalog = props.rooms.flatMap((room) => room.items.flatMap((placed) => {
      const item = getItem(placed.catalogId);
      return item ? [item] : [];
    }));
    preloadFurniture(catalog);
  }, [props.rooms]);

  useEffect(() => {
    const element = gl.domElement;
      const setPointer = (clientX: number, clientY: number) => {
      const rect = element.getBoundingClientRect();
      if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return false;
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      return Boolean(raycaster.ray.intersectPlane(floor, hit));
    };

    const move = (event: PointerEvent) => {
      if (!drag.current && !rotate.current) return;
      if (!setPointer(event.clientX, event.clientY)) return;
      const active = drag.current ?? rotate.current;
      if (!active) return;
      const room = props.rooms.find((entry) => entry.id === active.roomId);
      const placed = room?.items.find((entry) => entry.instanceId === active.itemId);
      const item = placed ? getItem(placed.catalogId) : undefined;
      if (!room || !placed || !item) return;
      const local = localPoint(room, props.origin, hit);
      if (rotate.current) {
        const rotation = Math.atan2(local.x - placed.x, local.z - placed.z);
        props.onMoveItem(room.id, placed.instanceId, { x: placed.x, z: placed.z, rotation });
        return;
      }
      const snapped = snapPlacement(room, item, { x: local.x, z: local.z, rotation: placed.rotation }, room.items.filter((entry) => entry.instanceId !== placed.instanceId));
      props.onMoveItem(room.id, placed.instanceId, snapped);
      setGuides({ roomId: room.id, guides: snapped.guides });
      props.onDragHud({ distances: snapped.distances, guides: snapped.guides });
    };

    const up = (event: PointerEvent) => {
      if (props.pendingCatalogId && setPointer(event.clientX, event.clientY)) {
        const room = findRoom(props.rooms, props.origin, hit);
        const item = getItem(props.pendingCatalogId);
        if (room && item) {
          const local = localPoint(room, props.origin, hit);
          const snapped = snapPlacement(room, item, { x: local.x, z: local.z, rotation: 0 }, room.items);
          props.onDropItem(room.id, item.id, snapped);
        }
        props.onPendingConsumed();
      }
      drag.current = null;
      rotate.current = null;
      setDragging(false);
      setGuides(null);
      props.onDragHud(null);
    };

    const touchMove = (event: TouchEvent) => {
      if (event.touches.length !== 2 || !props.selectedItemId || !props.selectedRoomId) return;
      const a = event.touches[0];
      const b = event.touches[1];
      const angle = Math.atan2(b.clientY - a.clientY, b.clientX - a.clientX);
      const room = props.rooms.find((entry) => entry.id === props.selectedRoomId);
      const placed = room?.items.find((entry) => entry.instanceId === props.selectedItemId);
      if (!room || !placed) return;
      if (!pinch.current) pinch.current = { angle, rotation: placed.rotation };
      const next = pinch.current.rotation + (angle - pinch.current.angle);
      props.onMoveItem(room.id, placed.instanceId, { x: placed.x, z: placed.z, rotation: next });
      event.preventDefault();
    };
    const touchEnd = () => {
      pinch.current = null;
    };

    element.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    element.addEventListener("touchmove", touchMove, { passive: false });
    element.addEventListener("touchend", touchEnd);
    return () => {
      element.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      element.removeEventListener("touchmove", touchMove);
      element.removeEventListener("touchend", touchEnd);
    };
  }, [camera, floor, gl, hit, pointer, props, raycaster]);

  return (
    <>
      <color attach="background" args={["#e7ddd2"]} />
      <Environment files={assetPath("/hdri/studio.hdr")} environmentIntensity={0.7} />
      <hemisphereLight args={["#fff7ee", "#cbbba8", 0.38]} />
      <directionalLight position={[6, 10, 4]} intensity={1.25} castShadow shadow-mapSize-width={1024} shadow-mapSize-height={1024} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
        <planeGeometry args={[props.span * 2.4, props.span * 2.4]} />
        <meshStandardMaterial color="#d9cbbd" roughness={0.95} />
      </mesh>
      {guides ? (() => {
        const room = props.rooms.find((entry) => entry.id === guides.roomId);
        if (!room) return null;
        const cx = room.x + room.widthM / 2 - props.origin.x;
        const cz = room.z + room.depthM / 2 - props.origin.z;
        return guides.guides.map((guide, index) => (
          <mesh
            key={`${guide.axis}-${guide.at}-${index}`}
            position={guide.axis === "x" ? [cx + guide.at, 0.04, cz] : [cx, 0.04, cz + guide.at]}
          >
            <boxGeometry args={guide.axis === "x" ? [0.015, 0.01, room.depthM] : [room.widthM, 0.01, 0.015]} />
            <meshBasicMaterial color="#8c5a3c" />
          </mesh>
        ));
      })() : null}
      {props.rooms.map((room) => (
        <RoomShell
          key={room.id}
          room={room}
          rooms={props.rooms}
          origin={props.origin}
          selectedRoom={props.selectedRoomId === room.id}
          selectedItemId={props.selectedItemId}
          onSelectRoom={props.onSelectRoom}
          onSelectItem={props.onSelectItem}
            onDragStart={(roomId, itemId) => {
            props.onGestureStart();
            drag.current = { roomId, itemId };
            setDragging(true);
          }}
          onRotateStart={(roomId, itemId) => {
            props.onGestureStart();
            rotate.current = { roomId, itemId };
            setDragging(true);
          }}
        />
      ))}
      <ContactShadows opacity={0.35} scale={props.span * 1.8} blur={2.6} far={2.2} resolution={512} />
      <OrbitControls
        makeDefault
        enabled={!dragging && !props.pendingCatalogId}
        maxPolarAngle={Math.PI / 2.15}
        minDistance={3}
        maxDistance={props.span * 2.4}
        target={[0, 0.4, 0]}
      />
    </>
  );
}

export default function ApartmentEditor(props: Props) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  if (!ready || props.rooms.length === 0) return <div className="scene-skeleton" />;
  const bounds = apartmentBounds(props.rooms);
  const origin = { x: (bounds.minX + bounds.maxX) / 2, z: (bounds.minZ + bounds.maxZ) / 2 };
  const span = Math.max(bounds.width, bounds.depth, 6);
  return (
    <Canvas
      shadows
      dpr={[1, 1.45]}
      camera={{ position: [span * 0.85, span * 0.95, span * 1.05], fov: 40, near: 0.05, far: 80 }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      frameloop={props.active ? "always" : "never"}
      style={{ touchAction: "none" }}
    >
      <Body {...props} origin={origin} span={span} />
    </Canvas>
  );
}

