# ⚛️ RBWR Reactivity Calculator & Live Sync

A comprehensive, physics-accurate web calculator for the Roblox game **RBWR**. 
Features real-time API syncing, advanced transient simulations, and smart reactor type detection based on actual game physics.

🔗 **Live Web App:** [https://stanleytywong0-lab.github.io/RBWRReactivityCalculator/](https://stanleytywong0-lab.github.io/RBWRReactivityCalculator/)

---

## ✨ Features

### 🔄 Live API Sync & Auto Input
- Connects directly to the `rbwr.hotment.dev` API to pull real-time server data.
- **Smart Fuel Guard:** Automatically syncs to the API's "Server Truth" fuel value to ensure 100% accurate reactivity math (bypassing in-game UI rounding).
- **Unit 1 & Unit 2 Support:** Seamlessly switch between units, automatically handling RTP vs APRM offsets.
- **Live server data is provided by hotment.dev under the MIT License.**

### 📊 Advanced Transient Simulator
- **Static Mode:** Instantly calculates the end-state of a hands-off or scheduled intervention.
- **Dynamic Stopwatch:** Real-time simulation with live-updating Iodine, Xenon, and Reactor Period graphs.
- **Fuel Burn Tracking:** Realistic fuel depletion over time based on power output.

### 📝 Snapshot Results & Improvements
- Calculates exact **SomeFactors (Reactivity %)**, Reactor Period, and APRM Rate of Change.
- Provides actionable **Improvement Methods** (e.g., how much reactivity you gain by raising recirculation or waiting for Xenon decay).

---

## 🧪 Beta Mode (Version 71)

Want to test the upcoming **V71 ABWR** and **Natural Circulation** physics before the API officially updates? 

You can activate the Beta Mode by adding `?beta=true` to the end of your URL:

```text
https://stanleytywong0-lab.github.io/RBWRReactivityCalculator/?beta=true
