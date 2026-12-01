import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { useApp } from "../context/AppContext";
import type { OrbState } from "../types/api";
import { LivingOrb } from "./LivingOrb";

interface LivingScene3DProps {
  state?: OrbState;
  className?: string;
}

function hasWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return !!(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

export const LivingScene3D: React.FC<LivingScene3DProps> = ({
  state = "idle",
  className = "h-56 w-56 sm:h-64 sm:w-64",
}) => {
  const { theme, reduceMotion } = useApp();
  const containerRef = useRef<HTMLDivElement>(null);
  const [webglOk, setWebglOk] = useState(true);
  const stateRef = useRef<OrbState>(state);
  stateRef.current = state;

  useEffect(() => {
    const prefersReduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion || prefersReduced || !hasWebGL()) {
      setWebglOk(false);
      return;
    }
    setWebglOk(true);

    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || 240;
    const height = container.clientHeight || 240;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.z = 3.8;

    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      powerPreference: "low-power",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(width, height);
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const isDark = theme === "dark";
    const primaryHex = isDark ? 0xe86a33 : 0xc85328;
    const secondaryHex = isDark ? 0x846c96 : 0xd97724;

    // Inner sculptural thermal wireframe core
    const coreGeo = new THREE.IcosahedronGeometry(1.02, 2);
    const coreMat = new THREE.MeshBasicMaterial({
      color: primaryHex,
      wireframe: true,
      transparent: true,
      opacity: isDark ? 0.42 : 0.35,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    scene.add(coreMesh);

    // Outer organic particle shell (360 particles for CPU/low-GPU efficiency)
    const count = 360;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const c1 = new THREE.Color(primaryHex);
    const c2 = new THREE.Color(secondaryHex);

    for (let i = 0; i < count; i++) {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / count);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      const r = 1.24 + (i % 5) * 0.04;
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = r * Math.cos(phi);

      const mixed = c1.clone().lerp(c2, (i % 10) / 10);
      colors[i * 3] = mixed.r;
      colors[i * 3 + 1] = mixed.g;
      colors[i * 3 + 2] = mixed.b;
    }

    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    particleGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));

    const particleMat = new THREE.PointsMaterial({
      size: 0.045,
      vertexColors: true,
      transparent: true,
      opacity: 0.88,
    });
    const particles = new THREE.Points(particleGeo, particleMat);
    scene.add(particles);

    let pointerX = 0;
    let pointerY = 0;
    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointerX = ((e.clientX - rect.left) / rect.width - 0.5) * 0.6;
      pointerY = ((e.clientY - rect.top) / rect.height - 0.5) * 0.6;
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    let isVisible = true;
    const observer = new IntersectionObserver(
      (entries) => {
        isVisible = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.05 }
    );
    observer.observe(container);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 240;
      const h = container.clientHeight || 240;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    let rafId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      if (document.hidden || !isVisible) return;

      const t = clock.getElapsedTime();
      const speed = stateRef.current === "processing" ? 0.85 : 0.22;

      coreMesh.rotation.y = t * speed + pointerX;
      coreMesh.rotation.x = Math.sin(t * 0.4) * 0.25 + pointerY;
      const pulse = 1 + Math.sin(t * (stateRef.current === "processing" ? 3.5 : 1.4)) * 0.035;
      coreMesh.scale.setScalar(pulse);

      particles.rotation.y = -t * (speed * 0.7) + pointerX * 0.5;
      particles.rotation.z = t * 0.08;

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("resize", onResize);
      coreGeo.dispose();
      coreMat.dispose();
      particleGeo.dispose();
      particleMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [theme, reduceMotion]);

  if (!webglOk || reduceMotion) {
    return (
      <div className={`flex items-center justify-center ${className}`}>
        <LivingOrb size="lg" state={state} />
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      aria-label="ContextAI Living Intelligence 3D Entity"
      className={`relative select-none ${className}`}
    />
  );
};

export default LivingScene3D;
