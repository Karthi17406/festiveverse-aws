import { voice } from "./voice";
import { dance } from "./dance";
import { Html, useAnimations } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import { Group, MathUtils } from "three";
import { useOutfit } from "../world/outfit";
import { usePeers, type Member } from "./useRooms";

type ProfileLink = { viewProfile?: (id: string) => void };
function Peer({ member, viewProfile }: { member: Member } & ProfileLink) {
  const { scene, animations } = useOutfit(member.coat);
  const { actions } = useAnimations(animations, scene);
  const action = usePeers((s) => s.poses[member.id]?.action);
  const group = useRef<Group>(null!);
  useEffect(() => {
    if (!action) return;
    const clip = actions[action];
    clip?.reset().fadeIn(0.18).play();
    return () => {
      clip?.fadeOut(0.18);
    };
  }, [action, actions]);
  useFrame((_, dt) => {
    const p = usePeers.getState().poses[member.id],
      g = group.current;
    if (!p || !g) return;
    const t = g.visible ? 1 - Math.exp(-14 * dt) : 1;
    dance(scene, member);
    g.visible = true;
    for (const k of ["x", "y", "z"] as const)
      g.position[k] = MathUtils.lerp(g.position[k], p[k], t);
    const delta = p.heading - g.rotation.y;
    g.rotation.y += Math.atan2(Math.sin(delta), Math.cos(delta)) * t;
  });
  const speaking = voice((s) => s.ids.includes(member.id));
  const ready = usePeers((s) => !!s.poses[member.id]);
  return ready ? (
    <group ref={group} visible={false} scale={0.955}>
      <primitive object={scene} dispose={null} />
      <Html
        center
        zIndexRange={[2, 1]}
        position={[0, 2.25, 0]}
        style={{
          pointerEvents: viewProfile ? "auto" : "none",
          whiteSpace: "nowrap",
          background: speaking ? "#006956" : "#10203fd9",
          color: "#ffedbc",
          padding: "3px 10px",
          borderRadius: 16,
        }}
      >
        {speaking ? "◉ " : ""}
        {viewProfile ? (
          <button
            type="button"
            aria-label={"View profile of " + member.name}
            onClick={() => viewProfile(member.id)}
            style={{
              display: "inline",
              width: "auto",
              height: "auto",
              background: "transparent",
              border: 0,
              boxShadow: "none",
              padding: 0,
              font: "inherit",
            }}
          >
            {member.name}
          </button>
        ) : (
          member.name
        )}
        {" · Lv "}
        {member.level ?? 1}
      </Html>
    </group>
  ) : null;
}
export function Peers({
  members,
  id,
  viewProfile,
}: { members: Member[]; id: string } & ProfileLink) {
  return members
    .filter((m) => m.id !== id && m.online)
    .map((m) => (
      <Peer key={m.id + m.coat} member={m} viewProfile={viewProfile} />
    ));
}
