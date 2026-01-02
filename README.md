# 🛠️ Scraparatus

**Scraparatus** is a modular engineering and flight simulation game built with **Three.js** and **Ammo.js**. Players design, build, and pilot custom-made vessels through various environments, testing their engineering skills against realistic physics and competitive challenges.

---

## 🚀 Features

### 🔧 Modular Vessel Builder
*   **Intuitive Drag-and-Drop Construction:** Build complex machines from a library of specialized parts.
*   **Part Categories:**
    *   **Hulls:** The structural backbone of your vessel.
    *   **Thrusters:** Propulsion systems with configurable thrust levels.
    *   **Fuel Tanks:** Manage your weight-to-fuel ratio for optimal flight time.
    *   **Landing Gear:** Specialized skids and shock absorbers for safe landings.
    *   **Dynamic Joints:** Motors, ball-sockets, and suspension systems for advanced mechanical builds.
*   **Smart Socket System:** Parts snap together via a custom-designed socket system, ensuring structural integrity and logical connections.

### 🌌 Physics-Based Simulation
*   **Realistic Flight Dynamics:** Powered by **Ammo.js** (WebAssembly), featuring rigid body dynamics, complex joint constraints, and real-time G-force tracking.
*   **Fuel Consumption:** High-thrust maneuvers burn fuel exponentially faster—balance power with efficiency.
*   **Destruction System:** High-impact crashes result in spectacular vessel disintegration and debris simulation.

### 🎮 Game Modes
*   **Altitude Challenge:** Reach the highest possible altitude and land safely. Your score is a product of your maximum altitude and the total mass of your vessel.
*   **Multiplayer VS:** Compete head-to-head in real-time. Share room codes, sync builds, and see who can conquer the skies in the competitive Altitude Challenge.
*   **Sandbox Mode:** Limitless building. Test experimental designs, custom part configurations, and stress-test the physics engine.
*   **Flight Training:** Master the nuances of piloting a custom-built apparatus.

### 🎨 Visuals & Environments
*   **High-End Rendering:** Utilizes PBR (Physically Based Rendering), VSM Shadow Maps for smooth gradients, and ACES Filmic Tone Mapping.
*   **Dynamic Environments:** Choose between the **Cyber Grid**, **Outer Space**, or **Cosmic Nebula**, each with unique lighting and atmospheric effects.
*   **Post-Processing:** Bloom effects, custom hologram shaders, and thruster particle systems.

---

## 🛠️ Technical Architecture

Scraparatus features a modern, decoupled architecture designed for extensibility:

### 🛰️ Core Systems
*   **EventBus:** A centralized, type-safe event system (`src/core/Events.js`) that facilitates communication between decoupled subsystems.
*   **GameModeManager:** Manages the lifecycle of different game modes, handling state transitions, UI configurations, and mode-specific logic.
*   **MultiplayerClient:** Real-time synchronization using **Socket.io**, featuring binary transform compression and smooth interpolation for remote vessels.

### 🏗️ Subsystems
*   **Simulator:** The physics orchestration layer. Handles Ammo.js world stepping, part-to-physics mapping, and collision detection.
*   **Builder:** A specialized mode for vessel assembly, featuring grid snapping, part rotation, and persistent save/load functionality.
*   **PartManager:** Central registry for GLTF-based parts, managing their physical properties (mass, thrust, drag) and socket definitions.
*   **Editor:** A powerful internal tool for defining connection points (sockets) directly on 3D models.

---

## ⌨️ Controls

### 🏗️ Builder Mode
*   **Left Click:** Place selected part.
*   **Right Click:** Rotate part before placement.
*   **R:** Quick rotate.
*   **Del / Backspace:** Remove hovered part.
*   **Orbit Controls:** Right-click and drag to rotate camera, scroll to zoom.

### 🚀 Pilot Controls
*   **Space / Shift:** Primary Thrust / Upward control.
*   **W / A / S / D:** Pitch and Roll.
*   **Q / E:** Yaw.
*   **Custom Keybinds:** Any part can be rebound to specific keys via the Part Details panel.

---

## 🛠️ Technology Stack
*   **Engine:** [Three.js](https://threejs.org/)
*   **Physics:** [Ammo.js](https://github.com/kripken/ammo.js/) (Bullet Physics port)
*   **Networking:** [Socket.io](https://socket.io/)
*   **UI:** Custom CSS/JS components with a futuristic "Cyber" aesthetic.
*   **Tools:** lil-gui (for debugging), Vite (build tool).

---

Developed by Jon's Workshop.
