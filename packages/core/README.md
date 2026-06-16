# @web-unity-bridge/core

@web-unity-bridge/core is a JavaScript library designed to integrate Unity games and experiences seamlessly into web environments. This library provides a structured way to load and interact with Unity instances within a web page, handling script loading, canvas rendering, and event management.

This project was inspired by the [react-unity-webgl](https://github.com/jeffreylanters/react-unity-webgl)
 library, which facilitates the integration of Unity with React applications. We have adapted and extended its principles to create a more tailored solution for our specific use cases in web environments.

## Features

- Script Loading: Dynamically load and manage Unity scripts.
- Canvas Rendering: Automate the setup of a canvas for - Unity rendering.
- Event Management: Facilitate adding and removing event listeners.
- Progress Tracking: Monitor and report loading progression of the Unity instance.

## Install

```bash
npm install @web-unity-bridge/core
```

## Usage

To use @web-unity-bridge/core, follow these steps:

### 1. Set Up Configuration

Create a configuration object for your Unity instance specifying necessary parameters like the path to the Unity build.

```javascript
const unityConfig = {
  loaderUrl: "Build/unity.loader.js",
  dataUrl: "Build/unity.data",
  frameworkUrl: "Build/unity.framework.js",
  codeUrl: "Build/unity.wasm",
};
```

### 2. Initialize UnityMethod

Instantiate UnityMethod with a target HTML element and the Unity configuration.

```javascript
import BridgeCore from '@web-unity-bridge/core';

const unityContainer = document.getElementById("unity-div");
const bridgeCore = new BridgeCore(unityContainer, unityConfig);
```

### 3. Event Handling

Add event listeners to handle custom events or loading progress.

```javascript
bridgeCore.statusAddEventListener("loaded", () => {
  console.log("Unity loaded successfully!");
});

bridgeCore.statusAddEventListener("progress", (progress) => {
  console.log(`Loading progress: ${progress}%`);
});

// Surfaces a loader-script failure or a rejected createUnityInstance call.
bridgeCore.statusAddEventListener("error", (error) => {
  console.error("Unity failed to load:", error.message);
});
```

The `status` property reflects the current lifecycle state: `"Loading"`,
`"Loaded"`, `"Error"`, or `"Idle"`.

### 4. Interacting with Unity

Use `send()` to message Unity. It waits for nothing — calls made before Unity
finishes loading are queued and flushed automatically once it is ready, and
object parameters are JSON-encoded for you.

```javascript
// Queued if Unity is still loading, sent immediately once ready.
bridgeCore.send('GameManager', 'Start');
bridgeCore.send('Player', 'SetProfile', { name: 'Ada', level: 3 }); // auto JSON
```

If you need to await readiness explicitly (e.g. before reading state), use
`whenReady()`. It resolves when Unity is ready and rejects if loading failed or
the bridge was unloaded first.

```javascript
await bridgeCore.whenReady();
```

The raw instance is still available as `bridgeCore.unityInstance` once loaded.

### 5. Communication from Unity to Javascript

Subscribe with `on()` (and `off()` to unsubscribe). Pass an event map type for
compile-time-checked payloads.

```typescript
const bridge = new BridgeCore<{ SetScore: number }>(container, unityConfig);

const onScore = (score) => console.log('SetScore>>', score);
bridge.on('SetScore', onScore);
bridge.off('SetScore', onScore); // same callback reference
```

Dispatch an event from a JSLib. The legacy global `dispatchUnityWebGLEvent` fans
the event out to every live instance on the page:

```javascript
mergeInto(LibraryManager.library, {
  SetScore: function (score) {
    try {
      window.dispatchUnityWebGLEvent("SetScore", score);
    } catch (e) {
      console.warn("Failed to dispatch event");
    }
  },
});
```

#### Targeting a single instance

When several Unity instances share a page, route an event to exactly one of them
instead of fanning out. Each bridge exposes a stable `bridgeCore.instanceId`, and
the page-level `window.__webUnityBridge` API can dispatch by instance id or by the
owning canvas (available in a JSLib as `Module.canvas`):

```javascript
mergeInto(LibraryManager.library, {
  SetScore: function (score) {
    // Routes only to the instance whose canvas this build renders into.
    window.__webUnityBridge.dispatchByCanvas(Module.canvas, "SetScore", score);
  },
});
```

> Multiple `BridgeCore` instances can coexist on a single page. The global
> dispatcher is installed once and every instance registers and unregisters
> itself, so creating or tearing one instance down never disables the others. A
> shared loader `<script>` is reference-counted and only removed once the last
> instance using it unloads.

### 6. Tearing Down

Call `unload()` when you are done with the instance (e.g. on route change or
component unmount). It quits Unity and releases the canvas, listeners, and loader
script in a safe order, and resolves once teardown is complete.

```javascript
await bridgeCore.unload();
```

> `unmount()` remains as a deprecated, non-awaitable alias of `unload()`.

## Contributing

Contributions are welcome! Feel free to open issues or submit pull requests on our GitHub repository.

## License

This project is licensed under the MIT License - see the LICENSE file for details.
