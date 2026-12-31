import { useLocalization } from "../context/LocalizationContext";
/**
 * 3D Cabinet Preview Component
 * With construction style controls and accessory positioning
 */

import React, { useRef, useEffect, useState, useCallback } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls';

// Construction styles
const CONSTRUCTION_STYLES = {
  SIDES_ON_BOTTOM: 'sides_on_bottom',
  // Sides sit on top of bottom panel
  BOTTOM_BETWEEN_SIDES: 'bottom_between',
  // Bottom recessed between sides (standard)
  BOTTOM_OVER_SIDES: 'bottom_over_sides' // Bottom extends past sides
};
const Cabinet3DViewer = ({
  cabinet = {},
  width = '100%',
  height = 500,
  onPartSelect,
  onConfigChange
}) => {
  const containerRef = useRef(null);
  const sceneRef = useRef(null);
  const rendererRef = useRef(null);
  const cameraRef = useRef(null);
  const controlsRef = useRef(null);
  const cabinetGroupRef = useRef(null);
  const animationRef = useRef(null);
  const leftDoorPivotRef = useRef(null);
  const rightDoorPivotRef = useRef(null);
  const [selectedPart, setSelectedPart] = useState(null);
  const [doorOpen, setDoorOpen] = useState(false);
  const [showControls, setShowControls] = useState(false);

  // Configuration state
  const [config, setConfig] = useState({
    constructionStyle: CONSTRUCTION_STYLES.BOTTOM_BETWEEN_SIDES,
    bottomLift: 0,
    // mm lift from floor (toe kick)
    sideRecess: 0,
    // mm recess from front
    shelfSetback: 20,
    // mm shelf setback from front
    doorOverlay: 'full',
    // full, half, inset
    hingePositionTop: 100,
    // mm from top
    hingePositionBottom: 100,
    // mm from bottom
    handleHeight: 100,
    // mm from top of door
    doorOpenAngle: 110 // degrees
  });
  const {
    width_mm = 600,
    height_mm = 720,
    depth_mm = 560,
    thickness_mm = 18,
    door_count = 1,
    shelf_count = 1,
    material_color = '#c9a66b'
  } = cabinet;
  const scale = 0.01;
  const w = width_mm * scale;
  const h = height_mm * scale;
  const d = depth_mm * scale;
  const t = (thickness_mm || 18) * scale;

  // Update config
  const updateConfig = (key, value) => {
    const newConfig = {
      ...config,
      [key]: value
    };
    setConfig(newConfig);
    if (onConfigChange) onConfigChange(newConfig);
  };

  // Build cabinet function
  const buildCabinet = useCallback(() => {
    if (!sceneRef.current) return;

    // Remove old cabinet
    if (cabinetGroupRef.current) {
      sceneRef.current.remove(cabinetGroupRef.current);
    }
    const group = new THREE.Group();
    cabinetGroupRef.current = group;
    const color = new THREE.Color(material_color);
    const panelMaterial = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.4,
      metalness: 0.1
    });
    const backMaterial = new THREE.MeshStandardMaterial({
      color: 0xe8e0d5,
      roughness: 0.6
    });
    const hardwareMaterial = new THREE.MeshStandardMaterial({
      color: 0x888888,
      roughness: 0.3,
      metalness: 0.8
    });

    // Helper to create panel
    const createPanel = (pw, ph, pd, name) => {
      const geometry = new THREE.BoxGeometry(pw, ph, pd);
      const mesh = new THREE.Mesh(geometry, panelMaterial.clone());
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData = {
        name
      };
      return mesh;
    };

    // Helper to create hinge
    const createHinge = () => {
      const hingeGroup = new THREE.Group();
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.05, 16), hardwareMaterial);
      cup.rotation.x = Math.PI / 2;
      hingeGroup.add(cup);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, 0.05), hardwareMaterial);
      arm.position.z = -0.15;
      hingeGroup.add(arm);
      return hingeGroup;
    };
    const halfW = w / 2;
    const halfH = h / 2;
    const halfD = d / 2;

    // Calculate positions based on construction style
    let sideHeight = h;
    let sideYOffset = 0;
    let bottomWidth = w - t * 2;
    let bottomYOffset = -halfH + t / 2;
    let topYOffset = halfH - t / 2;
    const bottomLiftScale = (config.bottomLift || 0) * scale;
    switch (config.constructionStyle) {
      case CONSTRUCTION_STYLES.SIDES_ON_BOTTOM:
        // Sides sit on bottom - bottom is full width
        bottomWidth = w;
        sideHeight = h - t;
        sideYOffset = t / 2;
        break;
      case CONSTRUCTION_STYLES.BOTTOM_OVER_SIDES:
        // Bottom extends past sides
        bottomWidth = w + t * 2;
        break;
      case CONSTRUCTION_STYLES.BOTTOM_BETWEEN_SIDES:
      default:
        // Standard - bottom between sides
        bottomWidth = w - t * 2;
        break;
    }

    // Left side panel
    const leftSide = createPanel(t, sideHeight, d, 'Left Side');
    leftSide.position.set(-halfW + t / 2, sideYOffset, 0);
    group.add(leftSide);

    // Right side panel
    const rightSide = createPanel(t, sideHeight, d, 'Right Side');
    rightSide.position.set(halfW - t / 2, sideYOffset, 0);
    group.add(rightSide);

    // Bottom panel
    const bottom = createPanel(bottomWidth, t, d, 'Bottom');
    bottom.position.set(0, bottomYOffset + bottomLiftScale, 0);
    group.add(bottom);

    // Top panel
    const top = createPanel(w - t * 2, t, d, 'Top');
    top.position.set(0, topYOffset, 0);
    group.add(top);

    // Back panel
    const backGeom = new THREE.BoxGeometry(w - t * 2, h - t * 2, t / 2);
    const back = new THREE.Mesh(backGeom, backMaterial);
    back.position.set(0, 0, -halfD + t / 4);
    back.userData = {
      name: 'Back Panel'
    };
    back.castShadow = true;
    group.add(back);

    // Shelves with setback
    const shelfSetbackScale = (config.shelfSetback || 20) * scale;
    for (let i = 0; i < shelf_count; i++) {
      const shelfY = -halfH + t + (h - t * 2) / (shelf_count + 1) * (i + 1);
      const shelfDepth = d - t - shelfSetbackScale;
      const shelf = createPanel(w - t * 2.2, t * 0.9, shelfDepth, `Shelf ${i + 1}`);
      shelf.position.set(0, shelfY, -shelfSetbackScale / 2);
      group.add(shelf);
    }

    // Doors with proper hinge pivots
    if (door_count >= 1) {
      const doorHeight = h - t * 2 - 0.04;
      const gap = 0.02;
      const hingeTopOffset = (config.hingePositionTop || 100) * scale;
      const hingeBottomOffset = (config.hingePositionBottom || 100) * scale;
      if (door_count === 1) {
        const doorWidth = w - t * 2 - 0.02;
        const leftDoorPivot = new THREE.Group();
        leftDoorPivot.position.set(-halfW + t, 0, halfD);
        leftDoorPivotRef.current = leftDoorPivot;
        const leftDoor = createPanel(doorWidth, doorHeight, t, 'Door');
        leftDoor.position.set(doorWidth / 2, 0, t / 2);
        leftDoorPivot.add(leftDoor);

        // Add hinges
        const topHinge = createHinge();
        topHinge.position.set(0.1, doorHeight / 2 - hingeTopOffset, 0);
        leftDoorPivot.add(topHinge);
        const bottomHinge = createHinge();
        bottomHinge.position.set(0.1, -doorHeight / 2 + hingeBottomOffset, 0);
        leftDoorPivot.add(bottomHinge);
        group.add(leftDoorPivot);
      } else {
        const doorWidth = (w - t * 2 - gap) / 2 - 0.01;

        // Left door
        const leftDoorPivot = new THREE.Group();
        leftDoorPivot.position.set(-halfW + t, 0, halfD);
        leftDoorPivotRef.current = leftDoorPivot;
        const leftDoor = createPanel(doorWidth, doorHeight, t, 'Left Door');
        leftDoor.position.set(doorWidth / 2, 0, t / 2);
        leftDoorPivot.add(leftDoor);
        const leftTopHinge = createHinge();
        leftTopHinge.position.set(0.1, doorHeight / 2 - hingeTopOffset, 0);
        leftDoorPivot.add(leftTopHinge);
        const leftBottomHinge = createHinge();
        leftBottomHinge.position.set(0.1, -doorHeight / 2 + hingeBottomOffset, 0);
        leftDoorPivot.add(leftBottomHinge);
        group.add(leftDoorPivot);

        // Right door
        const rightDoorPivot = new THREE.Group();
        rightDoorPivot.position.set(halfW - t, 0, halfD);
        rightDoorPivotRef.current = rightDoorPivot;
        const rightDoor = createPanel(doorWidth, doorHeight, t, 'Right Door');
        rightDoor.position.set(-doorWidth / 2, 0, t / 2);
        rightDoorPivot.add(rightDoor);
        const rightTopHinge = createHinge();
        rightTopHinge.position.set(-0.1, doorHeight / 2 - hingeTopOffset, 0);
        rightTopHinge.rotation.y = Math.PI;
        rightDoorPivot.add(rightTopHinge);
        const rightBottomHinge = createHinge();
        rightBottomHinge.position.set(-0.1, -doorHeight / 2 + hingeBottomOffset, 0);
        rightBottomHinge.rotation.y = Math.PI;
        rightDoorPivot.add(rightBottomHinge);
        group.add(rightDoorPivot);
      }
    }
    sceneRef.current.add(group);
  }, [w, h, d, t, shelf_count, door_count, material_color, config]);

  // Rebuild when config changes
  useEffect(() => {
    if (sceneRef.current) {
      buildCabinet();
    }
  }, [config, buildCabinet]);
  useEffect(() => {
    if (!containerRef.current) return;
    const container = containerRef.current;
    const containerWidth = container.clientWidth || 800;
    const containerHeight = height;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf5f5f5);
    sceneRef.current = scene;
    const camera = new THREE.PerspectiveCamera(45, containerWidth / containerHeight, 0.1, 1000);
    camera.position.set(10, 8, 14);
    cameraRef.current = camera;
    const renderer = new THREE.WebGLRenderer({
      antialias: true
    });
    renderer.setSize(containerWidth, containerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.minDistance = 5;
    controls.maxDistance = 30;
    controls.target.set(0, 0, 0);
    controlsRef.current = controls;
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
    scene.add(ambientLight);
    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
    directionalLight.position.set(10, 15, 10);
    directionalLight.castShadow = true;
    scene.add(directionalLight);
    const fillLight = new THREE.DirectionalLight(0xffffff, 0.4);
    fillLight.position.set(-10, 5, -5);
    scene.add(fillLight);
    const gridHelper = new THREE.GridHelper(20, 20, 0x999999, 0xdddddd);
    gridHelper.position.y = -h / 2 - 0.5;
    scene.add(gridHelper);
    buildCabinet();
    const animate = () => {
      animationRef.current = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();
    const handleResize = () => {
      if (!container) return;
      const newWidth = container.clientWidth;
      camera.aspect = newWidth / containerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(newWidth, containerHeight);
    };
    window.addEventListener('resize', handleResize);
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();
    const onClick = event => {
      const rect = renderer.domElement.getBoundingClientRect();
      mouse.x = (event.clientX - rect.left) / rect.width * 2 - 1;
      mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(mouse, camera);
      const intersects = raycaster.intersectObjects(scene.children, true);
      if (intersects.length > 0) {
        const obj = intersects[0].object;
        if (obj.userData && obj.userData.name) {
          setSelectedPart(prev => prev === obj.userData.name ? null : obj.userData.name);
          if (onPartSelect) onPartSelect(obj.userData.name);
        }
      }
    };
    renderer.domElement.addEventListener('click', onClick);
    return () => {
      cancelAnimationFrame(animationRef.current);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('click', onClick);
      if (container && renderer.domElement) {
        container.removeChild(renderer.domElement);
      }
      renderer.dispose();
    };
  }, [height, buildCabinet, h, onPartSelect]);

  // Toggle doors
  const toggleDoors = () => {
    const newDoorOpen = !doorOpen;
    setDoorOpen(newDoorOpen);
    const targetAngle = newDoorOpen ? config.doorOpenAngle * Math.PI / 180 : 0;
    const duration = 300;
    const startTime = Date.now();
    const currentLeftAngle = leftDoorPivotRef.current?.rotation.y || 0;
    const currentRightAngle = rightDoorPivotRef.current?.rotation.y || 0;
    const animateDoors = () => {
      const elapsed = Date.now() - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      if (leftDoorPivotRef.current) {
        leftDoorPivotRef.current.rotation.y = currentLeftAngle + (-targetAngle - currentLeftAngle) * eased;
      }
      if (rightDoorPivotRef.current) {
        rightDoorPivotRef.current.rotation.y = currentRightAngle + (targetAngle - currentRightAngle) * eased;
      }
      if (progress < 1) {
        requestAnimationFrame(animateDoors);
      }
    };
    animateDoors();
  };
  const controlPanelStyle = {
    position: 'absolute',
    top: 16,
    right: 16,
    background: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 8,
    padding: 16,
    width: 280,
    maxHeight: height - 40,
    overflowY: 'auto',
    boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
    zIndex: 20,
    fontSize: 13
  };
  const labelStyle = {
    display: 'block',
    marginBottom: 4,
    fontWeight: 500,
    color: '#333'
  };
  const inputStyle = {
    width: '100%',
    padding: '6px 8px',
    border: '1px solid #ddd',
    borderRadius: 4,
    marginBottom: 12
  };
  const selectStyle = {
    ...inputStyle
  };
  return <div style={{
    width,
    position: 'relative'
  }}>
            <div ref={containerRef} style={{
      width: '100%',
      height,
      borderRadius: 8,
      overflow: 'hidden',
      background: '#f5f5f5'
    }} />

            {/* Bottom Controls */}
            <div style={{
      position: 'absolute',
      bottom: 16,
      left: 16,
      display: 'flex',
      gap: 8,
      zIndex: 10
    }}>
                <button onClick={toggleDoors} style={{
        padding: '8px 16px',
        background: 'rgba(37, 99, 235, 0.9)',
        color: 'white',
        border: 'none',
        borderRadius: 6,
        cursor: 'pointer',
        fontSize: 14,
        fontWeight: 500
      }}>
                    {doorOpen ? '🚪 Close' : '🚪 Open'}
                </button>
                <button onClick={() => setShowControls(!showControls)} style={{
        padding: '8px 16px',
        background: showControls ? 'rgba(16, 185, 129, 0.9)' : 'rgba(107, 114, 128, 0.9)',
        color: 'white',
        border: 'none',
        borderRadius: 6,
        cursor: 'pointer',
        fontSize: 14,
        fontWeight: 500
      }}>{t("auto._settings")}</button>
            </div>

            {/* Settings Panel */}
            {showControls && <div style={controlPanelStyle}>
                    <h4 style={{
        margin: '0 0 16px 0',
        borderBottom: '1px solid #eee',
        paddingBottom: 8
      }}>{t("auto._cabinet_configuration")}</h4>

                    <label style={labelStyle}>{t("auto.construction_style")}</label>
                    <select style={selectStyle} value={config.constructionStyle} onChange={e => updateConfig('constructionStyle', e.target.value)}>
                        <option value={CONSTRUCTION_STYLES.BOTTOM_BETWEEN_SIDES}>{t("auto.bottom_between_sides_standard")}</option>
                        <option value={CONSTRUCTION_STYLES.SIDES_ON_BOTTOM}>{t("auto.sides_on_bottom")}</option>
                        <option value={CONSTRUCTION_STYLES.BOTTOM_OVER_SIDES}>{t("auto.bottom_over_sides")}</option>
                    </select>

                    <label style={labelStyle}>{t("auto.bottom_lift_toe_kick_mm")}</label>
                    <input type="number" style={inputStyle} value={config.bottomLift} onChange={e => updateConfig('bottomLift', Number(e.target.value))} min={0} max={200} />

                    <label style={labelStyle}>{t("auto.shelf_setback_mm")}</label>
                    <input type="number" style={inputStyle} value={config.shelfSetback} onChange={e => updateConfig('shelfSetback', Number(e.target.value))} min={0} max={100} />

                    <h5 style={{
        margin: '16px 0 8px 0',
        borderTop: '1px solid #eee',
        paddingTop: 12
      }}>{t("auto._hardware_positions")}</h5>

                    <label style={labelStyle}>{t("auto.top_hinge_from_top_mm")}</label>
                    <input type="number" style={inputStyle} value={config.hingePositionTop} onChange={e => updateConfig('hingePositionTop', Number(e.target.value))} min={50} max={300} />

                    <label style={labelStyle}>{t("auto.bottom_hinge_from_bottom_mm")}</label>
                    <input type="number" style={inputStyle} value={config.hingePositionBottom} onChange={e => updateConfig('hingePositionBottom', Number(e.target.value))} min={50} max={300} />

                    <label style={labelStyle}>{t("auto.door_open_angle")}</label>
                    <input type="range" style={{
        width: '100%',
        marginBottom: 4
      }} value={config.doorOpenAngle} onChange={e => updateConfig('doorOpenAngle', Number(e.target.value))} min={45} max={170} />
                    <div style={{
        textAlign: 'center',
        marginBottom: 12,
        color: '#666'
      }}>
                        {config.doorOpenAngle}°
                    </div>
                </div>}

            {/* Part Info */}
            {selectedPart && !showControls && <div style={{
      position: 'absolute',
      top: 16,
      right: 16,
      background: 'rgba(0, 0, 0, 0.85)',
      color: 'white',
      padding: 16,
      borderRadius: 8,
      minWidth: 180,
      zIndex: 10
    }}>
                    <h4 style={{
        margin: '0 0 8px 0'
      }}>📐 {selectedPart}</h4>
                    <p style={{
        margin: 0,
        fontSize: 12,
        opacity: 0.8
      }}>{t("auto.click_parts_to_select_drag_to")}</p>
                </div>}

            {/* Dimensions */}
            <div style={{
      position: 'absolute',
      top: 16,
      left: 16,
      background: 'rgba(0, 0, 0, 0.75)',
      color: 'white',
      padding: '8px 12px',
      borderRadius: 6,
      fontSize: 13,
      zIndex: 10
    }}>
                <strong>{width_mm} × {height_mm} × {depth_mm}{t("auto.mm")}</strong>
                <div style={{
        fontSize: 11,
        opacity: 0.7,
        marginTop: 2
      }}>
                    {door_count}{t("auto.door")}{door_count > 1 ? 's' : ''} • {shelf_count}{t("auto.shelf")}{shelf_count > 1 ? 'ves' : ''}
                </div>
            </div>
        </div>;
};
export default Cabinet3DViewer;